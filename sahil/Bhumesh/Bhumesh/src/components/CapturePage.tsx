"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useField } from "@/lib/useField";
import { Badge, Button, Chip, cx } from "@/components/ui";
import { fmtNum, fmtConf } from "@/lib/format";
import { PHOTO_PRIVACY, thumbnailDataUrl, useDiagnosisSave } from "@/lib/diagnosis-save";

type Phase = "idle" | "running" | "done" | "error";

/**
 * The phone as the field camera.
 *
 * It is not a remote shutter: the phone runs the same ONNX model as the laptop
 * Inference runs in-browser; a 320px thumbnail is sent to the gateway and saved
 * for expert review; original image is not uploaded.
 */
export function CapturePage() {
  const { snapshot } = useField();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [plotId, setPlotId] = useState("plot-c");
  const persistence = useDiagnosisSave();
  const supported = snapshot?.plots.find((p) => p.id === plotId)?.crop === "paddy";
  const [result, setResult] = useState<{
    label: string;
    code: number;
    confidence: number;
    abstained: boolean;
    reason: string | null;
    latencyMs: number;
    ood: number;
  } | null>(null);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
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
        `Camera blocked: ${e instanceof Error ? e.message : "permission denied"}. Phone cameras require a trusted secure context (HTTPS); on an isolated trusted LAN, use a gallery photo instead.`,
      );
    }
  }, []);

  const run = useCallback(
    async (source: HTMLCanvasElement | HTMLImageElement, thumb: string) => {
      if (!supported) { setResult(null); setError("Unsupported crop. This model diagnoses paddy only; OOD does not reliably detect wheat/mustard."); return; }
      if (persistence.state.busy) return;
      setPhase("running");
      setError(null);
      try {
        const inference = await import("@/lib/ml/inference");
        const prediction = await inference.predict(source);
        setResult({
          label: prediction.label,
          code: prediction.classCode,
          confidence: prediction.confidence,
          abstained: prediction.abstained,
          reason: prediction.abstainReason,
          latencyMs: prediction.latencyMs,
          ood: prediction.oodScore,
        });
        setPhase("done");

        await persistence.save(thumb, {
          plotId,
          classCode: prediction.classCode,
          confidence: prediction.confidence,
          abstained: prediction.abstained,
          oodScore: prediction.oodScore,
          top3: inference.toWireTop3(prediction.top3),
          latencyMs: prediction.latencyMs,
          source: "gateway",
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "inference failed");
        setPhase("error");
      }
    },
    [plotId, supported, persistence],
  );

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const full = canvas.toDataURL("image/jpeg", 0.85);
    setImageUrl(full);

    void run(canvas, thumbnailDataUrl(canvas) ?? "");
  }, [run]);

  const onFile = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      setImageUrl(url);
      const img = new Image();
      img.onload = () => {
        void run(img, thumbnailDataUrl(img) ?? "");
      };
      img.src = url;
    },
    [run],
  );

  return (
    <main className="min-h-dvh bg-green-950 text-paper">
      <div className="mx-auto w-full max-w-[520px] px-3 pb-8 pt-3">
        <header className="flex items-center justify-between">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.22em] text-paper/50">BHUMESH · कैमरा</div>
            <div className="font-display text-[20px] leading-tight">पत्ती की जाँच</div>
          </div>
          <Link href="/farmer" className="rounded border border-paper/25 px-2 py-1 text-[10px] text-paper/80">
            खेत
          </Link>
        </header>

        <div className="mt-3 overflow-hidden rounded-xl border border-paper/20 bg-black">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="captured leaf" className="block max-h-[62vh] w-full object-contain" />
          ) : (
            <video ref={videoRef} playsInline muted className={cx("block max-h-[62vh] w-full object-contain", !streaming && "hidden")} />
          )}
          {!imageUrl && !streaming && (
            <div className="flex h-[46vh] flex-col items-center justify-center gap-2 px-6 text-center">
              <div className="font-display text-[18px]">एक पत्ती भरें</div>
              <div className="text-[11px] leading-relaxed text-paper/60">
                कैमरा खोलें, पत्ती को फ्रेम में भरें, और तस्वीर लें। मॉडल इसी फ़ोन पर चलता है।
              </div>
            </div>
          )}
          {phase === "running" && (
            <div className="flex items-center justify-center gap-2 py-2">
              <span className="live-dot h-2 w-2 rounded-full bg-green-300" />
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper/70">inferring on device</span>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {!streaming && !imageUrl && (
            <Button tone="primary" onClick={start}>
              कैमरा खोलें
            </Button>
          )}
          {streaming && !imageUrl && (
            <Button tone="primary" onClick={capture} disabled={!supported || persistence.state.busy || phase === "running"}>
              तस्वीर लें
            </Button>
          )}
          <label className="inline-flex cursor-pointer items-center rounded-md border border-paper/25 bg-paper/5 px-3 py-1.5 text-[12px]">
            गैलरी
            <input
                 type="file"
                 disabled={!supported || persistence.state.busy || phase === "running"}
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFile(file);
              }}
            />
          </label>
          {imageUrl && (
            <Button
              onClick={() => {
                setImageUrl(null);
                setResult(null);
                 setPhase("idle");
                 persistence.clear();
              }}
            >
              फिर से
            </Button>
          )}
        </div>

        {error && (
          <div className="mt-2 rounded-lg border border-rust/50 bg-[#3a1712] px-2.5 py-2 text-[11px] leading-snug text-rust-soft">
            {error}
          </div>
        )}

        {!supported && <p className="mt-2 text-[11px] text-amber-soft">Unsupported crop: paddy only. No wheat/mustard diagnosis is available.</p>}
        <p className="mt-2 text-[10px] text-paper/60">{PHOTO_PRIVACY}</p>
        {(persistence.state.error || persistence.state.busy) && <div className="mt-2 text-[11px] text-amber-soft">{persistence.state.error ?? "Saving thumbnail and diagnosis…"}{persistence.state.error && <Button onClick={() => void persistence.retry()}>Retry saving</Button>}</div>}
        {result && supported && (
          <section
            className={cx(
              "mt-3 rounded-xl border p-3",
              result.abstained ? "border-amber/60 bg-[#3a2c12]" : "border-green-400/40 bg-green-900",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-paper/55">
                  {result.abstained ? "मॉडल नहीं जानता" : "निदान"}
                </div>
                <div className="mt-0.5 font-display text-[22px] leading-tight">
                  {result.abstained ? "विशेषज्ञ से पूछें" : result.label}
                </div>
              </div>
              <div className="text-right">
                <div className="tabular text-[26px] leading-none">{fmtConf(result.confidence)}</div>
                {result.code === 6 && <div className="text-[9px] text-paper/50">P(not a leaf)</div>}
                <div className="text-[9px] text-paper/50">{result.latencyMs} ms</div>
              </div>
            </div>
            {result.reason && <p className="mt-1.5 text-[11px] leading-snug text-paper/75">{result.reason}</p>}
            {result.abstained && <p className="mt-1 text-[10px] text-paper/60">Tentative model result: {result.label} — not an accepted diagnosis.</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip tone={result.abstained ? "amber" : "green"}>{result.abstained ? "abstained" : "accepted"}</Chip>
              <Chip tone="neutral">OOD {fmtNum(result.ood, 2)}</Chip>
              <Chip tone="neutral">class {result.code}</Chip>
            </div>
            {result.abstained && (
              <div className="mt-2 text-[10.5px] text-paper/60">
                 {persistence.state.uploaded && persistence.state.saved ? "Expert photograph queued — thumbnail and diagnosis saved." : "Expert photograph not queued yet — thumbnail and diagnosis must both be saved."}
              </div>
            )}
          </section>
        )}

        <div className="mt-3 flex items-center gap-2">
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-paper/40">plot</span>
          <select
            value={plotId}
            disabled={phase === "running" || persistence.state.busy}
            onChange={(e) => { setPlotId(e.target.value); setResult(null); persistence.clear(); }}
            className="rounded border border-paper/25 bg-green-950 px-1.5 py-1 text-[11px] text-paper"
          >
            {(snapshot?.plots ?? [{ id: "plot-c", name: "Plot C" }]).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name.split(" · ")[0]}
              </option>
            ))}
          </select>
          <Badge kind="real">on-device</Badge>
        </div>
      </div>
    </main>
  );
}
