"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FieldSnapshot } from "@/lib/types";
import { Badge, Button, Chip, Empty, Panel, Stat, cx } from "@/components/ui";
import { fmtConf, fmtNum } from "@/lib/format";
import { PHOTO_PRIVACY, thumbnailDataUrl } from "@/lib/diagnosis-save";
import { RequestLane } from "@/components/farmer/safety";
import { usePhotoSave } from "@/components/farmer/usePhotoSave";
import { ExpertQueueSection } from "./ExpertQueueSection";

interface HeadMetrics {
  valAccuracy?: number;
  macroF1?: number;
  eceAfter?: number;
  eceBefore?: number;
  nTrain?: number;
  nVal?: number;
  nClasses?: number;
}

interface ModelCardResponse {
  ok: boolean;
  head: {
    backbone: string;
    inputSize: number;
    featureDim: number;
    temperature: number;
    decision: { acceptProb: number; abstainProb: number };
    metrics: HeadMetrics;
    sources: { dataset: string; license: string; n: number; url: string }[];
    classes: { code: number; id: string; label: string }[];
  } | null;
  report: Record<string, unknown> | null;
  fixtures: { file: string; trueClassCode: number; note: string }[] | null;
  note: string | null;
}

interface Fixture {
  file: string;
  trueClassCode: number;
  note: string;
}

type Phase = "idle" | "warming" | "running" | "done" | "error";

export function DiagnosisView({
  snapshot,
  selectedPlotId,
  onSelectPlot,
  onRefresh,
}: {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
  onRefresh?: () => void;
}) {
  const [localPlotId, setLocalPlotId] = useState(
    () => selectedPlotId ?? snapshot.plots[0]?.id ?? "plot-a",
  );
  const activePlotId = selectedPlotId ?? localPlotId;

  const [card, setCard] = useState<ModelCardResponse | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/model-card", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as ModelCardResponse;
      })
      .then((data) => {
        if (!controller.signal.aborted) setCard(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCard(null);
      });
    return () => controller.abort();
  }, []);

  return (
    <DiagnosisPanel
      key={activePlotId}
      snapshot={snapshot}
      plotId={activePlotId}
      card={card}
      onSelectPlot={(next) => {
        setLocalPlotId(next);
        onSelectPlot?.(next);
      }}
      onRefresh={onRefresh}
    />
  );
}

function DiagnosisPanel({
  snapshot,
  plotId,
  card,
  onSelectPlot,
  onRefresh,
}: {
  snapshot: FieldSnapshot;
  plotId: string;
  card: ModelCardResponse | null;
  onSelectPlot: (id: string) => void;
  onRefresh?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const photosRef = useRef(new RequestLane());

  const [streaming, setStreaming] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<
    | (Awaited<ReturnType<typeof import("@/lib/ml/inference").predict>>)
    | null
  >(null);
  const [saliency, setSaliency] = useState<number[][] | null>(null);
  const persistence = usePhotoSave();
  const supported = snapshot.plots.find((p) => p.id === plotId)?.crop === "paddy";

  useEffect(() => {
    const photos = photosRef.current;
    return () => {
      photos.cancel();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStreaming(true);
    } catch (e) {
      setError(
        `Camera unavailable: ${e instanceof Error ? e.message : "permission denied"}. Use Upload or a demo image instead.`,
      );
    }
  }, []);

  const runOn = useCallback(
    async (
      source: HTMLCanvasElement | HTMLImageElement,
      token = photosRef.current.begin(),
    ) => {
      if (!supported) {
        setPrediction(null);
        setError("Unsupported crop: paddy only. OOD does not reliably detect wheat/mustard.");
        return;
      }
      if (persistence.state.busy) return;
      setPhase("warming");
      setError(null);
      setSaliency(null);
      try {
        const inference = await import("@/lib/ml/inference");
        if (!photosRef.current.current(token)) return;
        setPhase("running");
        const result = await inference.predict(source);
        if (!photosRef.current.current(token)) return;
        setPrediction(result);
        setPhase("done");

        await persistence.save(thumbnailDataUrl(source), {
          plotId,
          poleId: snapshot.plots.find((p) => p.id === plotId)?.poleId ?? "pole-1",
          classCode: result.classCode,
          confidence: result.confidence,
          abstained: result.abstained,
          oodScore: result.oodScore,
          top3: inference.toWireTop3(result.top3),
          latencyMs: result.latencyMs,
          source: "gateway",
        });
      } catch (e) {
        if (!photosRef.current.current(token)) return;
        setError(e instanceof Error ? e.message : "inference failed");
        setPhase("error");
      }
    },
    [plotId, snapshot.plots, supported, persistence],
  );

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const token = photosRef.current.begin();
    persistence.clear();
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    setImageUrl(canvas.toDataURL("image/jpeg", 0.85));
    void runOn(canvas, token);
  }, [runOn, persistence]);

  const onFile = useCallback(
    (file: File) => {
      const token = photosRef.current.begin();
      persistence.clear();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setImageUrl(url);
      const img = new Image();
      img.onload = () => {
        if (photosRef.current.current(token)) void runOn(img, token);
      };
      img.onerror = () => {
        if (photosRef.current.current(token)) {
          setError("Could not decode image.");
          setPhase("error");
        }
      };
      img.src = url;
    },
    [runOn, persistence],
  );

  const runFixture = useCallback(
    (fixture: Fixture) => {
      const token = photosRef.current.begin();
      persistence.clear();
      const url = `/fixtures/${fixture.file}`;
      setImageUrl(url);
      const img = new Image();
      img.onload = () => {
        if (photosRef.current.current(token)) void runOn(img, token);
      };
      img.src = url;
    },
    [runOn, persistence],
  );

  const explain = useCallback(async () => {
    if (!imageUrl) return;
    const token = photosRef.current.begin();
    try {
      const inference = await import("@/lib/ml/inference");
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = imageUrl;
      await img.decode();
      if (!photosRef.current.current(token)) return;
      const result = await inference.saliency(img, 5);
      if (photosRef.current.current(token)) setSaliency(result.values);
    } catch {
      // explanation is optional
    }
  }, [imageUrl]);

  const modelMissing = card !== null && !card.ok;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 xl:grid-cols-[1.3fr_1fr]">
        <Panel
          title="Leaf capture"
          subtitle={PHOTO_PRIVACY}
          badge={<Badge kind="real">on-device inference</Badge>}
          actions={
            <select
              aria-label="Select plot for diagnosis"
              value={plotId}
              disabled={phase === "running" || phase === "warming" || persistence.state.busy}
              onChange={(e) => {
                photosRef.current.cancel();
                persistence.clear();
                onSelectPlot(e.target.value);
              }}
              className="rounded-lg border border-[#ced9d2] bg-paper-2 px-2.5 py-1 text-[12px] font-medium text-ink"
            >
              {snapshot.plots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name.split(" · ")[0]}
                </option>
              ))}
            </select>
          }
        >
          <div className="relative overflow-hidden rounded-md border border-ink/15 bg-[#0e1f18]">
            {imageUrl ? (
              <div className={saliency ? "relative mx-auto aspect-square w-full max-w-[360px]" : "relative"}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="captured leaf"
                  className={
                    saliency
                      ? "block h-full w-full object-cover object-center"
                      : "block max-h-[380px] w-full object-contain"
                  }
                />
                {saliency && (
                  <div
                    className="pointer-events-none absolute inset-0 grid"
                    style={{ gridTemplateColumns: `repeat(${saliency.length}, 1fr)` }}
                  >
                    {saliency.flatMap((row, y) =>
                      row.map((v, x) => (
                        <div
                          key={`${x}-${y}`}
                          style={{ background: `rgba(181,69,47,${(v * 0.55).toFixed(3)})` }}
                        />
                      )),
                    )}
                  </div>
                )}
              </div>
            ) : (
              <video
                ref={videoRef}
                playsInline
                muted
                className={cx("block max-h-[380px] w-full object-contain", !streaming && "hidden")}
              />
            )}
            {!imageUrl && !streaming && (
              <div className="flex h-[240px] flex-col items-center justify-center gap-2 text-center">
                <div className="font-display text-[17px] text-green-100">Point the camera at one leaf</div>
                <div className="max-w-xs text-[11px] leading-relaxed text-green-100/70">
                  Fill the frame, keep the leaf in focus, avoid shadows. The model was trained on single-leaf crops.
                </div>
              </div>
            )}
            {(phase === "warming" || phase === "running") && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-green-950/70">
                <div className="live-dot h-2.5 w-2.5 rounded-full bg-green-300" />
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-green-100">
                  {phase === "warming" ? "loading mobilenetv2" : "inferring"}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {!streaming && (
              <Button tone="primary" onClick={startCamera} disabled={modelMissing}>
                Start camera
              </Button>
            )}
            {streaming && (
              <>
                <Button tone="primary" onClick={capture} disabled={modelMissing || !supported || persistence.state.busy || phase === "running"}>
                  Capture leaf
                </Button>
                <Button
                  onClick={() => {
                    streamRef.current?.getTracks().forEach((t) => t.stop());
                    setStreaming(false);
                  }}
                >
                  Stop camera
                </Button>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              disabled={!supported || persistence.state.busy || phase === "running"}
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFile(file);
                e.target.value = "";
              }}
            />
            <Button
              disabled={!supported || persistence.state.busy || phase === "running"}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload image
            </Button>
            {imageUrl && (
              <Button
                onClick={() => {
                  photosRef.current.cancel();
                  if (objectUrlRef.current) {
                    URL.revokeObjectURL(objectUrlRef.current);
                    objectUrlRef.current = null;
                  }
                  setImageUrl(null);
                  setPrediction(null);
                  setSaliency(null);
                  setError(null);
                  setPhase("idle");
                  persistence.clear();
                }}
              >
                Clear
              </Button>
            )}
          </div>

          {!supported && <p className="mt-2 text-[11px] text-rust">Unsupported crop: paddy only. Select Plot C for rice diagnosis.</p>}
          {(persistence.state.error || persistence.state.busy) && (
            <div className="mt-2 text-[11px] text-rust">
              {persistence.state.error ?? "Saving thumbnail and diagnosis…"}
              {persistence.state.error && <Button onClick={() => void persistence.retry()}>Retry saving</Button>}
            </div>
          )}
          {error && (
            <div className="mt-2 rounded border border-rust/30 bg-rust-soft/30 px-2 py-1.5 text-[10.5px] text-rust">{error}</div>
          )}

          {card?.fixtures && card.fixtures.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-ink-faint">
                <span>Curated test fixtures</span>
                <a href="/fixtures/credits.json" target="_blank" rel="noreferrer" className="text-green-800 underline">
                  Image credits
                </a>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {card.fixtures.map((f) => (
                  <button
                    key={f.file}
                    type="button"
                    onClick={() => runFixture(f)}
                    className="shrink-0 overflow-hidden rounded border border-ink/15 transition hover:border-green-700"
                    disabled={!supported || persistence.state.busy || phase === "running" || phase === "warming"}
                    title={f.note}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/fixtures/${f.file}`} alt={f.note} className="h-14 w-14 object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {modelMissing && (
            <div className="mt-2 rounded border border-amber/40 bg-amber-soft/30 px-2 py-1.5 text-[10.5px] text-[#7a4d05]">
              {card?.note ?? "Model artifacts missing."}
            </div>
          )}
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel
            title="Diagnosis"
            subtitle={persistence.state.saved ? "Thumbnail and diagnosis saved to field identity" : "Inference result — persistence tracked separately"}
            badge={prediction ? <Badge kind={prediction.abstained ? "warn" : "real"}>{prediction.abstained ? "abstained" : "confident"}</Badge> : undefined}
          >
            {!prediction || !supported ? (
              <Empty>Capture a leaf to run the model.</Empty>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-[19px] leading-tight text-green-900">
                      {prediction.abstained ? "I do not know" : prediction.label}
                    </div>
                    <div className="text-[10.5px] text-ink-faint">
                      {prediction.abstained ? (persistence.state.saved && persistence.state.uploaded ? "expert photograph queued" : "expert photograph not queued yet") : `class code ${prediction.classCode}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-[26px] leading-none text-green-800">
                      {fmtConf(prediction.confidence)}
                    </div>
                    <div className="text-[9.5px] text-ink-faint">{prediction.classCode === 6 ? "P(not a leaf)" : "calibrated"}</div>
                  </div>
                </div>

                <div className="space-y-1">
                  {prediction.top3.map((t) => (
                    <div key={t.code} className="flex items-center gap-2">
                      <span className="w-[124px] shrink-0 truncate text-[10.5px] text-ink-soft">{t.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
                        <div className="h-full rounded-full bg-green-600" style={{ width: `${t.p * 100}%` }} />
                      </div>
                      <span className="tabular w-9 text-right text-[10px] text-ink-faint">{fmtConf(t.p)}</span>
                    </div>
                  ))}
                </div>

                {prediction.abstained && (
                  <div className="rounded border border-amber/40 bg-amber-soft/30 px-2 py-1.5">
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#7a4d05]">abstention reason</div>
                    <div className="mt-0.5 text-[10.5px] leading-snug text-[#7a4d05]">{prediction.abstainReason}</div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Latency" value={prediction.latencyMs} unit="ms" tone={prediction.latencyMs < 1000 ? "green" : "rust"} />
                  <Stat label="OOD score" value={fmtNum(prediction.oodScore, 2)} hint="higher = less familiar" />
                  <Stat label="Entropy" value={fmtNum(prediction.entropy, 2)} hint={`T = ${fmtNum(prediction.temperature, 2)}`} />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={explain} disabled={!imageUrl}>
                    Explain (occlusion)
                  </Button>
                  {prediction.abstained && (
                    <a
                      href="/expert"
                      className="inline-flex items-center rounded-md border border-rust bg-rust px-2 py-1 text-[11px] font-medium text-white hover:brightness-110"
                    >
                      {persistence.state.saved && persistence.state.uploaded ? "Expert photograph queued →" : "Expert desk (not queued yet) →"}
                    </a>
                  )}
                </div>
                {saliency && (
                  <div className="text-[10px] leading-snug text-ink-faint">
                    Red patches mark center-cropped regions whose occlusion dropped confidence most — occlusion saliency over the 224&sup2; model view, not Grad-CAM.
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Model card" subtitle="what this model is, and what it is not" dense>
            {!card?.head ? (
              <Empty>{card?.note ?? "Loading model card…"}</Empty>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="shrink-0 text-ink-faint">backbone</span>
                    <span className="text-right text-ink">{card.head.backbone}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="shrink-0 text-ink-faint">input</span>
                    <span className="text-right text-ink">
                      {card.head.inputSize}² · {card.head.featureDim}-d
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="text-ink-faint">val accuracy</span>
                    <span className="text-ink">
                      {card.head.metrics?.valAccuracy !== undefined
                        ? `${(card.head.metrics.valAccuracy * 100).toFixed(1)}%`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="text-ink-faint">test macro F1</span>
                    <span className="text-ink">
                      {card.head.metrics?.macroF1 !== undefined ? card.head.metrics.macroF1.toFixed(3) : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="text-ink-faint">validation ECE</span>
                    <span className="text-ink">
                      {card.head.metrics?.eceAfter !== undefined ? card.head.metrics.eceAfter.toFixed(3) : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
                    <span className="text-ink-faint">accept floor</span>
                    <span className="text-ink">{(card.head.decision.acceptProb * 100).toFixed(0)}%</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {card.head.classes.map((c) => (
                    <Chip key={c.code} tone="neutral">
                      {c.label}
                    </Chip>
                  ))}
                </div>
                {card.head.sources?.length > 0 && (
                  <ul className="space-y-0.5">
                    {card.head.sources.map((s) => (
                      <li key={s.dataset} className="text-[9.5px] leading-snug text-ink-faint">
                        · {s.dataset} ({s.n} images, {s.license})
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[9.5px] leading-snug text-ink-faint">
                  Lab and public-field images. Accuracy here is validation accuracy, not field accuracy; the model card in{" "}
                  <code className="font-mono">ml/MODEL_CARD.md</code> lists the domain gap and the failure modes.
                </p>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <ExpertQueueSection snapshot={snapshot} onRefresh={onRefresh} compact />
    </div>
  );
}
