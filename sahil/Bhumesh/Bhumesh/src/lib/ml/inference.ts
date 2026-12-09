"use client";
import { resizeRgb } from "./preprocess";

/**
 * On-device leaf diagnosis.
 *
 * Inference runs in-browser; consumers send a 320px thumbnail to the gateway
 * for expert review, not the original. MobileNetV2 features are computed in
 * the browser with ONNX Runtime Web, and a small trained softmax head (exported
 * as plain JSON by `ml/train_head.py`) turns the features into a calibrated
 * class probability. Calibration is temperature scaling; abstention combines a
 * probability floor with an out-of-distribution score.
 */

export interface HeadClass {
  code: number;
  id: string;
  label: string;
}

export interface HeadJson {
  version: number;
  backbone: string;
  inputSize: number;
  featureDim: number;
  featureOutputName?: string | null;
  preprocess: {
    mean: [number, number, number];
    std: [number, number, number];
    layout: "NCHW" | "NHWC";
    scale: number;
  };
  classes: HeadClass[];
  weights: number[][];
  bias: number[];
  temperature: number;
  ood: {
    method: string;
    centroids: number[][];
    threshold: number;
  };
  decision: { acceptProb: number; abstainProb: number };
  metrics: Record<string, number>;
  sources: { dataset: string; license: string; n: number; url: string }[];
}

export interface Prediction {
  classCode: number;
  label: string;
  confidence: number;
  top3: { code: number; label: string; p: number }[];
  abstained: boolean;
  abstainReason: string | null;
  oodScore: number;
  entropy: number;
  temperature: number;
  latencyMs: number;
}

type Source = HTMLCanvasElement | HTMLVideoElement | HTMLImageElement | ImageBitmap;

interface OrtModule {
  env: {
    wasm: { wasmPaths: string; numThreads: number; simd: boolean };
    logLevel: string;
  };
  InferenceSession: {
    create: (
      path: string,
      options: Record<string, unknown>,
    ) => Promise<{
      inputNames: readonly string[];
      outputNames: readonly string[];
      run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array; dims: number[] }>>;
      release?: () => Promise<void>;
    }>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
}

let ortPromise: Promise<OrtModule> | null = null;
let headPromise: Promise<HeadJson> | null = null;
let sessionPromise: Promise<Awaited<ReturnType<OrtModule["InferenceSession"]["create"]>>> | null = null;

/** Cache an async singleton loader while clearing rejected promises so retries can recover. */
function memoizeAsync<T>(
  get: () => Promise<T> | null,
  set: (next: Promise<T> | null) => void,
  loader: () => Promise<T>,
): Promise<T> {
  const cached = get();
  if (cached) return cached;
  const pending = loader().catch((error) => {
    if (get() === pending) set(null);
    throw error;
  });
  set(pending);
  return pending;
}

async function getOrt(): Promise<OrtModule> {
  return memoizeAsync(
    () => ortPromise,
    (next) => { ortPromise = next; },
    async () => {
      const mod = await import("onnxruntime-web/wasm");
      const ort = (mod as unknown as { default?: OrtModule }).default ?? (mod as unknown as OrtModule);
      ort.env.wasm.wasmPaths = "/ort/";
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.logLevel = "error";
      return ort;
    },
  );
}

export async function loadHead(): Promise<HeadJson> {
  return memoizeAsync(
    () => headPromise,
    (next) => { headPromise = next; },
    async () => {
      const res = await fetch("/models/head.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`head.json not found (${res.status}). Run the ml pipeline.`);
      return (await res.json()) as HeadJson;
    },
  );
}

export async function loadSession() {
  return memoizeAsync(
    () => sessionPromise,
    (next) => { sessionPromise = next; },
    async () => {
      const [ort] = await Promise.all([getOrt(), loadHead()]);
      return ort.InferenceSession.create("/models/mobilenetv2-features.onnx", {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
    },
  );
}

export async function modelReady(): Promise<{ ok: boolean; head?: HeadJson; error?: string }> {
  try {
    const head = await loadHead();
    return { ok: true, head };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "model unavailable" };
  }
}

function toCanvas(source: Source, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  const w = "videoWidth" in source ? source.videoWidth : "naturalWidth" in source ? source.naturalWidth : source.width;
  const h = "videoHeight" in source ? source.videoHeight : "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!w || !h) throw new Error("image has no pixels yet");
  if (w * h > 20_000_000) throw new Error("Image exceeds 20 megapixels; choose a smaller image.");
  const native = document.createElement("canvas");
  native.width = w; native.height = h;
  const nativeCtx = native.getContext("2d", { willReadFrequently: true });
  if (!nativeCtx) throw new Error("2D canvas unavailable");
  // Explicit RGB contract: transparent inputs are composited on black; decoder
  // orientation/color handling may differ from PIL. JPEG is preferred for comparisons.
  nativeCtx.fillStyle = "#000";
  nativeCtx.fillRect(0, 0, w, h);
  nativeCtx.drawImage(source, 0, 0);
  const rgba = nativeCtx.getImageData(0, 0, w, h).data;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = rgba[i * 4 + c];
  const resized = resizeRgb(rgb, w, h, size);
  const data = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { for (let c = 0; c < 3; c++) data.data[i * 4 + c] = resized[i * 3 + c]; data.data[i * 4 + 3] = 255; }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

function tensorFromCanvas(canvas: HTMLCanvasElement, head: HeadJson): Float32Array {
  const size = head.inputSize;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  const { data } = ctx.getImageData(0, 0, size, size);
  const out = new Float32Array(3 * size * size);
  const { mean, std, scale } = head.preprocess;
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 3; c++) {
      const v = data[i * 4 + c] * scale;
      out[c * size * size + i] = (v - mean[c]) / std[c];
    }
  }
  return out;
}

function softmax(logits: number[], temperature: number): number[] {
  const t = temperature > 0 ? temperature : 1;
  const scaled = logits.map((l) => l / t);
  const max = Math.max(...scaled);
  const exps = scaled.map((l) => Math.exp(l - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function featuresToLogits(features: number[], head: HeadJson): number[] {
  const nClasses = head.classes.length;
  const logits = new Array<number>(nClasses).fill(0);
  const dim = Math.min(head.featureDim, features.length);
  for (let c = 0; c < nClasses; c++) {
    let sum = head.bias[c] ?? 0;
    const column = head.weights[c];
    if (column) {
      for (let i = 0; i < dim; i++) sum += column[i] * features[i];
    }
    logits[c] = sum;
  }
  return logits;
}

async function runFeatures(canvas: HTMLCanvasElement, head: HeadJson): Promise<number[]> {
  const ort = await getOrt();
  const session = await loadSession();
  const tensor = tensorFromCanvas(canvas, head);
  const inputName = session.inputNames[0];
  const feeds: Record<string, unknown> = {
    [inputName]: new ort.Tensor("float32", tensor, [1, 3, head.inputSize, head.inputSize]),
  };
  const outputs = await session.run(feeds);
  const name =
    (head.featureOutputName && outputs[head.featureOutputName] && head.featureOutputName) ||
    session.outputNames[0];
  const output = outputs[name];
  if (!output) throw new Error("model produced no output");
  return Array.from(output.data);
}

function entropyOf(probs: number[]): number {
  let h = 0;
  for (const p of probs) if (p > 0) h -= p * Math.log(p);
  return h;
}

export async function predict(source: Source): Promise<Prediction> {
  // Model download and session creation are setup, not inference: warm them up
  // first so the reported latency is the cost of one photograph, not of the
  // first page load. The presenter page calls `warmUp()` on mount for the same
  // reason — a cold start must never be presented as steady-state latency.
  const head = await loadHead();
  await loadSession();
  const started = performance.now();
  const canvas = toCanvas(source, head.inputSize);
  const features = await runFeatures(canvas, head);
  const logits = featuresToLogits(features, head);
  const probs = softmax(logits, head.temperature);

  const ranked = head.classes
    .map((c, i) => ({ code: c.code, label: c.label, p: probs[i] }))
    .sort((a, b) => b.p - a.p);

  const best = ranked[0];
  let oodScore = 0;
  if (head.ood?.centroids?.length) {
    let bestSim = -1;
    for (const centroid of head.ood.centroids) {
      const sim = cosine(features, centroid);
      if (sim > bestSim) bestSim = sim;
    }
    oodScore = 1 - bestSim;
  }

  const entropy = entropyOf(probs);
  const maxP = best.p;
  let abstained = false;
  let abstainReason: string | null = null;

  if (best.code === 6) {
    abstained = true;
    abstainReason = "Image is not a leaf — no crop diagnosis is possible.";
  } else if (maxP < head.decision.acceptProb) {
    abstained = true;
    abstainReason = `Calibrated confidence ${(maxP * 100).toFixed(0)}% is below the ${(head.decision.acceptProb * 100).toFixed(0)}% acceptance floor.`;
  } else if (head.ood.threshold > 0 && oodScore > head.ood.threshold) {
    abstained = true;
    abstainReason = `Out-of-distribution score ${oodScore.toFixed(2)} exceeds ${head.ood.threshold.toFixed(2)} — the image is unlike the training set.`;
  }

  return {
    classCode: best.code,
    label: best.label,
    confidence: maxP,
    top3: ranked.slice(0, 3),
    abstained,
    abstainReason,
    oodScore,
    entropy,
    temperature: head.temperature,
    latencyMs: Math.round(performance.now() - started),
  };
}

/**
 * Occlusion saliency: cover one patch at a time and measure how far the
 * predicted class probability falls. Slow but honest, and it needs no gradient
 * support from the runtime. 5 × 5 grid = 25 extra forward passes.
 */
export async function saliency(
  source: Source,
  grid = 5,
): Promise<{ grid: number; values: number[][] }> {
  const head = await loadHead();
  const size = head.inputSize;
  const base = toCanvas(source, size);
  const baseFeatures = await runFeatures(base, head);
  const baseLogits = featuresToLogits(baseFeatures, head);
  const baseProbs = softmax(baseLogits, head.temperature);
  const target = baseProbs.indexOf(Math.max(...baseProbs));

  const ctx = base.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  const original = ctx.getImageData(0, 0, size, size);
  const patch = Math.round(size / grid);
  const values: number[][] = [];

  for (let gy = 0; gy < grid; gy++) {
    const row: number[] = [];
    for (let gx = 0; gx < grid; gx++) {
      const copy = document.createElement("canvas");
      copy.width = size;
      copy.height = size;
      const cctx = copy.getContext("2d", { willReadFrequently: true });
      if (!cctx) throw new Error("2D canvas unavailable");
      cctx.putImageData(original, 0, 0);
      cctx.fillStyle = "rgba(128,128,128,1)";
      cctx.fillRect(gx * patch, gy * patch, patch, patch);
      const features = await runFeatures(copy, head);
      const probs = softmax(featuresToLogits(features, head), head.temperature);
      row.push(Math.max(0, baseProbs[target] - probs[target]));
    }
    values.push(row);
  }

  const max = Math.max(...values.flat(), 1e-6);
  return { grid, values: values.map((row) => row.map((v) => v / max)) };
}

/**
 * The wire shape `/api/diagnose` expects. The browser prediction calls the field
 * `code`; the stored diagnosis calls it `classCode`. Converting here keeps that
 * mismatch from silently writing nulls into every saved ranking.
 */
export function toWireTop3(
  top3: Prediction["top3"],
): { classCode: number; label: string; p: number }[] {
  return top3.map((t) => ({ classCode: t.code, label: t.label, p: t.p }));
}

export async function warmUp(): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = 224;
  canvas.height = 224;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#3f6b3f";
    ctx.fillRect(0, 0, 224, 224);
  }
  await predict(canvas);
}
