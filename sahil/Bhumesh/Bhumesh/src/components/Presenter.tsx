"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { FieldSnapshot, WaterDecision } from "@/lib/types";
import { useField, postJson } from "@/lib/useField";
import { Badge, Button, Chip, Panel, Stat, cx } from "@/components/ui";
import { fmtConf, fmtNum, fmtTime, relative } from "@/lib/format";
import { PHOTO_PRIVACY, thumbnailDataUrl, useDiagnosisSave } from "@/lib/diagnosis-save";

interface Fixture {
  file: string;
  trueClassCode: number;
  note: string;
}

interface ModelCard {
  ok: boolean;
  head: { decision: { acceptProb: number }; metrics: Record<string, number> } | null;
  fixtures: Fixture[] | null;
  note: string | null;
}

type Result = Awaited<ReturnType<typeof import("@/lib/ml/inference").predict>>;

export function Presenter() {
  const { snapshot, connected, error, refresh } = useField();
  const [card, setCard] = useState<ModelCard | null>(null);
  // Start at 0, not Date.now(): the server render has no business inventing a
  // timestamp the client will disagree with (that is a hydration mismatch).
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const [leafResult, setLeafResult] = useState<Result | null>(null);
  const [leafImage, setLeafImage] = useState<string | null>(null);
  const [leafMs, setLeafMs] = useState<number | null>(null);
  const [abstainResult, setAbstainResult] = useState<Result | null>(null);
  const [abstainImage, setAbstainImage] = useState<string | null>(null);
  const leafSave = useDiagnosisSave();
  const abstainSave = useDiagnosisSave();

  const [pourBefore, setPourBefore] = useState<WaterDecision | null>(null);
  const [pourAfter, setPourAfter] = useState<WaterDecision | null>(null);
  const [pourMs, setPourMs] = useState<number | null>(null);

  const startedAt = useRef(Date.now());

  useEffect(() => {
    fetch("/api/model-card", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: ModelCard) => setCard(data))
      .catch(() => setCard(null));
  }, []);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Load the backbone and build the ONNX session before the first photo, so the
  // latency shown on Test 1 is the cost of inference, not of the page load.
  useEffect(() => {
    // Best-effort: if the model is absent, Test 1 will report it clearly.
    import("@/lib/ml/inference")
      .then((m) => m.warmUp())
      .catch(() => undefined);
  }, []);

  const note = useCallback((line: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString("en-GB", { hour12: false })}  ${line}`, ...prev].slice(0, 40));
  }, []);

  const fixtures = card?.fixtures ?? [];
  const diseaseFixtures = useMemo(
    () => fixtures.filter((f) => f.trueClassCode !== 6 && f.trueClassCode !== 255 && !f.file.startsWith("low-confidence")),
    [fixtures],
  );
  const oodFixtures = useMemo(() => fixtures.filter((f) => f.trueClassCode === 6 || f.trueClassCode === 255), [fixtures]);
  const lowLeafFixtures = fixtures.filter((f) => f.file.startsWith("low-confidence"));

  const plot = snapshot?.plots.find((p) => p.id === "plot-a") ?? null;
  const pole = snapshot?.poles.find((p) => p.id === plot?.poleId) ?? null;
  const ricePlot = snapshot?.plots.find((p) => p.id === "plot-c" && p.crop === "paddy") ?? null;
  const decision = snapshot?.decisions.find((d) => d.plotId === plot?.id) ?? null;

  const stale = snapshot?.stats.lastFrameAt ? now - snapshot.stats.lastFrameAt > 20_000 : true;

  const runInference = useCallback(
    async (url: string, which: "leaf" | "abstain") => {
      if (busy || leafSave.state.busy || abstainSave.state.busy) return;
      if (!ricePlot) { note("Paddy Plot C unavailable; inference association blocked."); return; }
      setBusy(which);
      try {
        const inference = await import("@/lib/ml/inference");
        const img = new Image();
        img.src = url;
        await img.decode();
        const result = await inference.predict(img);
        if (which === "leaf") {
          setLeafImage(url);
          setLeafResult(result);
          setLeafMs(result.latencyMs);
        } else {
          setAbstainImage(url);
          setAbstainResult(result);
        }
        note(
          `${which === "leaf" ? "Test 1" : "Test 3"}: ${result.label} · ${(result.confidence * 100).toFixed(0)}% · ${result.latencyMs} ms${
            result.abstained ? " · ABSTAINED" : ""
          }`,
        );

        // Keep the photograph with the diagnosis. An abstention is only useful
        // to the expert if they can see the image the model refused.
        await (which === "leaf" ? leafSave : abstainSave).save(thumbnailDataUrl(img), {
            plotId: ricePlot.id,
            poleId: ricePlot.poleId,
            classCode: result.classCode,
            confidence: result.confidence,
            abstained: result.abstained,
            oodScore: result.oodScore,
            top3: inference.toWireTop3(result.top3),
            latencyMs: result.latencyMs,
            source: "demo",
          });
          refresh();
      } catch (e) {
        note(`Inference failed: ${e instanceof Error ? e.message : "unknown"}`);
      } finally {
        setBusy(null);
      }
    },
    [note, ricePlot, refresh, leafSave, abstainSave, busy],
  );

  const onUpload = useCallback(
    (file: File, which: "leaf" | "abstain") => {
      const url = URL.createObjectURL(file);
      void runInference(url, which);
    },
    [runInference],
  );

  const pourWater = useCallback(async () => {
    if (!pole || !decision) return;
    setBusy("pour");
    setPourBefore(null);
    setPourAfter(null);
    setPourMs(null);
    const t0 = performance.now();
    try {
      // Make sure the twin has a state for every pole before pouring.
      await postJson("/api/sim/tick", { steps: 1 });
      const before = (await fetch("/api/state", { cache: "no-store" }).then((r) => r.json())) as FieldSnapshot;
      const b = before.decisions.find((d) => d.plotId === plot?.id) ?? null;
      setPourBefore(b);

      await postJson("/api/sim/water", { nodeId: pole.nodeId, litres: 2 });
      const tick = await postJson<{ decisions: WaterDecision[] }>("/api/sim/tick", { steps: 14 });
      const a = tick.decisions.find((d) => d.plotId === plot?.id) ?? null;
      setPourAfter(a);
      setPourMs(Math.round(performance.now() - t0));
      note(
        `Test 2: 2 L into node ${pole.nodeId} → stored ${fmtNum(b?.storedMm, 1)} → ${fmtNum(a?.storedMm, 1)} mm, ${
          a?.shouldIrrigate ? "still IRRIGATE" : "now HOLD"
        }`,
      );
      refresh();
    } catch (e) {
      note(`Pour failed: ${e instanceof Error ? e.message : "unknown"}`);
    } finally {
      setBusy(null);
    }
  }, [decision, note, plot?.id, pole, refresh]);

  const reset = useCallback(async () => {
    setBusy("reset");
    try {
      await fetch("/api/reset", { method: "POST" });
      await postJson("/api/sim/tick", { steps: 1 });
      setLeafResult(null);
      setLeafImage(null);
      setAbstainResult(null);
      setAbstainImage(null);
      setPourBefore(null);
      setPourAfter(null);
      setPourMs(null);
      setLog([]);
      leafSave.clear(); abstainSave.clear();
      startedAt.current = Date.now();
      refresh();
      note("Demo reset to the seeded baseline.");
    } finally {
      setBusy(null);
    }
  }, [note, refresh]);

  const flipped = Boolean(pourBefore?.shouldIrrigate && pourAfter && !pourAfter.shouldIrrigate);
  const modelOk = card?.ok === true;
  const frameCount = snapshot?.stats.frames ?? 0;

  return (
    <main className="min-h-dvh pb-10">
      <header className="sticky top-0 z-20 border-b border-ink/12 bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.22em] text-ink-faint">BHUMESH · presenter</div>
            <div className="font-display text-[18px] leading-tight text-green-900">Three live tests</div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={cx("h-2 w-2 rounded-full", connected ? (stale ? "bg-amber" : "bg-green-600 live-dot") : "bg-rust")} />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-faint">
              {connected ? (stale ? "twin idle" : "frames arriving") : "offline"}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="tabular font-mono text-[11px] text-ink-soft">{fmtTime(now)}</span>
            <Link href="/" className="rounded-md border border-ink/20 bg-paper-2 px-2.5 py-1 text-[11px] hover:bg-paper-3">
              Dashboard
            </Link>
            <Link href="/sim" className="rounded-md border border-green-800 bg-green-800 px-2.5 py-1 text-[11px] font-medium text-paper hover:bg-green-700">
              Field twin
            </Link>
            <Link href="/farmer" className="rounded-md border border-ink/20 bg-paper-2 px-2.5 py-1 text-[11px] hover:bg-paper-3">
              Farmer app
            </Link>
            <Link href="/expert" className="rounded-md border border-ink/20 bg-paper-2 px-2.5 py-1 text-[11px] hover:bg-paper-3">
              Expert desk
            </Link>
            <Button size="sm" tone="primary" onClick={reset} disabled={busy !== null || leafSave.state.busy || abstainSave.state.busy}>
              {busy === "reset" ? "Resetting…" : "Reset demo"}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1280px] px-3 py-3">
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Panel dense title="Frames" subtitle="gateway counter">
            <Stat label="Received" value={frameCount} hint={`last ${snapshot?.stats.lastFrameAt ? relative(snapshot.stats.lastFrameAt, now) : "never"}`} />
          </Panel>
          <Panel dense title="Pole A1" subtitle="the node the ESP32 will replace">
            <Stat label="Simulated battery" value={fmtNum(snapshot?.latest["1"]?.battery, 2)} unit="V" hint="synthetic voltage · hardware pending" />
          </Panel>
          <Panel dense title="Leaf model" subtitle="MobileNetV2 + trained head">
            <Stat
              label={modelOk ? "Loaded" : "Not built"}
              value={modelOk ? "ready" : "—"}
              hint={modelOk ? `accept floor ${(card?.head?.decision.acceptProb ?? 0) * 100}%` : "run npm run ml:fetch && ml:train"}
              tone={modelOk ? "green" : "rust"}
            />
          </Panel>
          <Panel dense title="Irrigation" subtitle="plot A · FAO-56">
            <Stat
              label={decision?.shouldIrrigate ? "Action" : "Action"}
              value={decision?.shouldIrrigate ? "IRRIGATE" : "HOLD"}
              hint={`${fmtNum(decision?.storedMm, 1)} mm stored · MAD ${fmtNum(decision?.madMm, 0)} mm`}
              tone={decision?.shouldIrrigate ? "amber" : "green"}
            />
          </Panel>
        </div>

        <p className="mb-2 text-[10px] text-ink-faint">{PHOTO_PRIVACY} <a href="/fixtures/credits.json" target="_blank" rel="noreferrer" className="underline">Curated demonstration image credits</a></p>
        {error && (
          <div className="mb-3 rounded-md border border-rust/30 bg-rust-soft/30 px-2.5 py-1.5 text-[11px] text-rust">{error}</div>
        )}

        <div className="grid gap-3 lg:grid-cols-3">
          {/* TEST 1 */}
          <Panel
            title="Test 1 · diseased leaf"
            subtitle="paddy Plot C · measured label, confidence and latency"
            badge={<Badge kind="real">real model</Badge>}
            className={cx(leafResult && !leafResult.abstained && "ring-1 ring-green-600/30")}
          >
            <div className="flex h-[150px] items-center justify-center overflow-hidden rounded-md border border-ink/12 bg-green-950/90">
              {leafImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={leafImage} alt="leaf under test" className="h-full w-full object-contain" />
              ) : (
                <div className="px-3 text-center text-[11px] leading-snug text-green-100/70">
                  Pick a public-dataset rice leaf, or upload a rice leaf. Wheat and mustard are unsupported; OOD is not a reliable crop guard.
                </div>
              )}
            </div>

            {leafResult ? (
              <div className="mt-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-[19px] leading-tight text-green-900">
                      {leafResult.abstained ? "abstained" : leafResult.label}
                    </div>
                    <div className="text-[10px] text-ink-faint">class code {leafResult.classCode}</div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-[26px] leading-none text-green-800">{fmtConf(leafResult.confidence)}</div>
                    <div className="text-[9px] text-ink-faint">calibrated</div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Chip tone={leafMs !== null && leafMs < 1000 ? "green" : "rust"}>{leafMs ?? "—"} ms</Chip>
                  <Chip tone={leafMs !== null && leafMs < 1000 ? "green" : "rust"}>
                    {leafMs !== null && leafMs < 1000 ? "under 1 s" : "over budget"}
                  </Chip>
                  <Chip tone="neutral">OOD {fmtNum(leafResult.oodScore, 2)}</Chip>
                </div>
                <div className="mt-1.5 space-y-0.5">
                  {leafResult.top3.slice(1).map((t) => (
                    <div key={t.code} className="flex items-center justify-between text-[10px] text-ink-faint">
                      <span className="truncate">{t.label}</span>
                      <span className="tabular">{fmtConf(t.p)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-[11px] text-ink-faint">
                {modelOk ? "Choose an image — the result appears here and on the dashboard." : card?.note ?? "Loading model…"}
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              {diseaseFixtures.filter((f) => f.file.endsWith("-1.jpg")).map((f) => (
                <button
                  key={f.file}
                  onClick={() => void runInference(`/fixtures/${f.file}`, "leaf")}
                  disabled={!modelOk || busy !== null}
                  className="overflow-hidden rounded border border-ink/15 transition hover:border-green-700 disabled:opacity-40"
                  title={f.note}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/fixtures/${f.file}`} alt={f.note} className="h-12 w-12 object-cover" />
                </button>
              ))}
              <label className="inline-flex cursor-pointer items-center rounded border border-ink/20 bg-paper-2 px-2 py-1 text-[10.5px] hover:bg-paper-3">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUpload(file, "leaf");
                  }}
                />
              </label>
            </div>
            {busy === "leaf" && <div className="mt-1 text-[10px] text-ink-faint">running inference…</div>}
            <details className="mt-2 text-[10px]"><summary>Optional harder leaf examples</summary><div className="flex flex-wrap gap-1">{diseaseFixtures.filter((f) => f.file.endsWith("-2.jpg")).map((f) => <button key={f.file} disabled={busy !== null || leafSave.state.busy} onClick={() => void runInference(`/fixtures/${f.file}`, "leaf")}>{f.file}</button>)}</div></details>
            {(leafSave.state.error || leafSave.state.busy) && <p className="mt-2 text-[11px] text-rust">{leafSave.state.error ?? "Saving thumbnail and diagnosis…"}{leafSave.state.error && <Button onClick={() => void leafSave.retry()}>Retry saving</Button>}</p>}
            {!busy && diseaseFixtures.length > 0 && (
              <div className="mt-1 text-[9.5px] leading-snug text-ink-faint">
                Each class has two: the first is its clearest held-out image, the second its hardest correct one — the
                second can legitimately fall below the acceptance floor and abstain.
              </div>
            )}
          </Panel>

          {/* TEST 2 */}
          <Panel
            title="Test 2 · pour water"
            subtitle="moisture rises and the irrigation decision changes"
            badge={<Badge kind="emulated">twin + real engine</Badge>}
            className={cx(flipped && "ring-1 ring-green-600/30")}
          >
            <div className="space-y-2">
              <div className="rounded-md border border-ink/10 bg-paper-2/50 p-2">
                <div className="flex items-center justify-between text-[10px] text-ink-faint">
                  <span>before</span>
                  <span>{pourBefore ? `${fmtNum(pourBefore.probeFraction ?? 0, 2)} probe` : "—"}</span>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between">
                  <span className="tabular text-[17px] text-ink">{fmtNum(pourBefore?.storedMm ?? decision?.storedMm, 1)} mm</span>
                  <Chip tone={(pourBefore?.shouldIrrigate ?? decision?.shouldIrrigate) ? "amber" : "green"}>
                    {(pourBefore?.shouldIrrigate ?? decision?.shouldIrrigate) ? "IRRIGATE" : "HOLD"}
                  </Chip>
                </div>
              </div>

              <div className="flex items-center justify-center">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">2 litres poured</span>
              </div>

              <div className="rounded-md border border-ink/10 bg-paper-2/50 p-2">
                <div className="flex items-center justify-between text-[10px] text-ink-faint">
                  <span>after</span>
                  <span>{pourAfter ? `${fmtNum(pourAfter.probeFraction ?? 0, 2)} probe` : "—"}</span>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between">
                  <span className="tabular text-[17px] text-ink">{fmtNum(pourAfter?.storedMm, 1)} mm</span>
                  <Chip tone={pourAfter ? (pourAfter.shouldIrrigate ? "amber" : "green") : "neutral"}>
                    {pourAfter ? (pourAfter.shouldIrrigate ? "IRRIGATE" : "HOLD") : "—"}
                  </Chip>
                </div>
              </div>

              <Button tone="primary" onClick={pourWater} disabled={busy !== null || !pole} className="w-full">
                {busy === "pour" ? "Pouring and advancing…" : "Pour 2 L into Pole A1"}
              </Button>

              {flipped && (
                <div className="rounded border border-green-600/30 bg-green-100/60 px-2 py-1.5 text-[10.5px] leading-snug text-green-900">
                  Decision flipped IRRIGATE → HOLD in {pourMs} ms. The twin moved the probe; the decision came from the
                  FAO-56 engine, not from a hard-coded banner.
                </div>
              )}
              {pourAfter && !flipped && (
                <div className="rounded border border-amber/40 bg-amber-soft/30 px-2 py-1.5 text-[10.5px] leading-snug text-[#7a4d05]">
                  Probe rose to {fmtNum(pourAfter.probeFraction ?? 0, 2)}; stored is {fmtNum(pourAfter.storedMm, 1)} mm against
                  a MAD of {fmtNum(pourAfter.madMm, 0)} mm — still below the line. Pour again or reset.
                </div>
              )}
              {stale && !pourAfter && (
                <div className="text-[10px] leading-snug text-ink-faint">
                  No frames yet. This button advances the server-side twin, so it works without a second terminal.
                </div>
              )}
            </div>
          </Panel>

          {/* TEST 3 */}
          <Panel
            title="Test 3 · low-confidence leaf"
            subtitle="paddy Plot C · abstention; separate not-leaf contrast"
            badge={<Badge kind="warn">honest failure</Badge>}
            className={cx(abstainResult?.abstained && "ring-1 ring-amber/50")}
          >
            <div className="flex h-[150px] items-center justify-center overflow-hidden rounded-md border border-ink/12 bg-green-950/90">
              {abstainImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={abstainImage} alt="out-of-distribution image" className="h-full w-full object-contain" />
              ) : (
                <div className="px-3 text-center text-[11px] leading-snug text-green-100/70">
                  Pick the curated low-confidence rice leaf. Negatives below are a separate not-leaf contrast.
                </div>
              )}
            </div>

            {abstainResult ? (
              <div className="mt-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-[19px] leading-tight text-green-900">
                      {abstainResult.abstained ? "I do not know" : abstainResult.label}
                    </div>
                    <div className="text-[10px] text-ink-faint">
                      {abstainResult.abstained ? (abstainSave.state.saved && abstainSave.state.uploaded ? "expert photograph queued" : "expert photograph not queued yet") : "model answered — pick a harder image"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="tabular text-[26px] leading-none text-ink">{fmtConf(abstainResult.confidence)}</div>
                    <div className="text-[9px] text-ink-faint">
                      {abstainResult.classCode === 6 ? "P(not a leaf)" : "calibrated"}
                    </div>
                  </div>
                </div>
                <p className="mt-1 text-[10px] text-ink-faint">Tentative model result: {abstainResult.label}{abstainResult.abstained ? " — not an accepted diagnosis" : ""}</p>
                <div className="mt-1 space-y-0.5">{abstainResult.top3.map((t) => <div key={t.code} className="flex justify-between text-[10px] text-ink-faint"><span>{t.label}</span><span>{fmtConf(t.p)}</span></div>)}</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Chip tone={abstainResult.abstained ? "amber" : "neutral"}>{abstainResult.abstained ? "abstained" : "accepted"}</Chip>
                  <Chip tone={abstainResult.oodScore > 0.3 ? "rust" : "neutral"}>OOD {fmtNum(abstainResult.oodScore, 2)}</Chip>
                  <Chip tone="neutral">{abstainResult.latencyMs} ms</Chip>
                </div>
                {abstainResult.abstainReason && (
                  <div className="mt-1.5 rounded border border-amber/40 bg-amber-soft/30 px-2 py-1.5 text-[10.5px] leading-snug text-[#7a4d05]">
                    {abstainResult.abstainReason}
                  </div>
                )}
                {abstainResult.abstained && (
                  <Link
                    href="/expert"
                    className="mt-2 inline-flex items-center rounded-md border border-rust bg-rust px-2 py-1 text-[11px] font-medium text-paper hover:brightness-110"
                  >
                    Open the expert desk →
                  </Link>
                )}
              </div>
            ) : (
              <div className="mt-2 text-[11px] text-ink-faint">
                {modelOk ? "Pick a low-confidence leaf — probabilities are measured, not hardcoded." : card?.note ?? "Loading model…"}
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              {[...lowLeafFixtures, ...oodFixtures.slice(0, 4)].map((f) => (
                <button
                  key={f.file}
                  onClick={() => void runInference(`/fixtures/${f.file}`, "abstain")}
                  disabled={!modelOk || busy !== null}
                  className="overflow-hidden rounded border border-ink/15 transition hover:border-amber disabled:opacity-40"
                  title={f.note}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/fixtures/${f.file}`} alt={f.note} className="h-12 w-12 object-cover" />
                </button>
              ))}
              <label className="inline-flex cursor-pointer items-center rounded border border-ink/20 bg-paper-2 px-2 py-1 text-[10.5px] hover:bg-paper-3">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUpload(file, "abstain");
                  }}
                />
              </label>
            </div>
            {busy === "abstain" && <div className="mt-1 text-[10px] text-ink-faint">running inference…</div>}
            {(abstainSave.state.error || abstainSave.state.busy) && <p className="mt-2 text-[11px] text-rust">{abstainSave.state.error ?? "Saving thumbnail and diagnosis…"}{abstainSave.state.error && <Button onClick={() => void abstainSave.retry()}>Retry saving</Button>}</p>}
            <p className="mt-1 text-[10px] text-ink-faint">Soil/wall/hand/sky: high-confidence P(not a leaf) contrast, not low-confidence leaves.</p>
          </Panel>
        </div>

        {/* SIMULATIONS */}
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <Panel
            title="Simulation A · two-season yield"
            subtitle="the same plot, last season and this one"
            badge={<Badge kind="sim">simulated</Badge>}
          >
            <p className="text-[11px] leading-relaxed text-ink-soft">
              A water-driven yield twin using the FAO-33 response factor: last season&apos;s synthetic yield against this
              season&apos;s forecast, with water, heat and disease losses separated. It is a scenario model, not a trained
              yield predictor, and the panel says so.
            </p>
            <Link
              href="/#identity"
              className="mt-2 inline-flex items-center rounded-md border border-ink/20 bg-paper-2 px-2.5 py-1 text-[11px] hover:bg-paper-3"
            >
              Open the season view →
            </Link>
          </Panel>

          <Panel
            title="Simulation B · village alert map"
            subtitle="downwind plume against the radius baseline"
            badge={<Badge kind="sim">simulated geometry</Badge>}
          >
            <p className="text-[11px] leading-relaxed text-ink-soft">
              Eight neighbouring farms, today&apos;s wind, and two advisory shapes side by side: the circle every existing
              radius baseline, and a downwind ellipse for compatible crops. Geometric overlap is not confirmed exposure;
              all farms, weather and seed evidence are synthetic.
            </p>
            <Link
              href="/#alerts-demo"
              className="mt-2 inline-flex items-center rounded-md border border-ink/20 bg-paper-2 px-2.5 py-1 text-[11px] hover:bg-paper-3"
            >
              Open the synthetic map comparison →
            </Link>
          </Panel>
        </div>

        {/* LOG + SCRIPT */}
        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_1.1fr]">
          <Panel title="Presenter log" subtitle="what actually happened, in order" dense>
            {log.length === 0 ? (
              <div className="text-[11px] text-ink-faint">Nothing run yet. Start with Test 1.</div>
            ) : (
              <ul className="max-h-[220px] space-y-1 overflow-y-auto pr-1">
                {log.map((line, i) => (
                  <li key={i} className="font-mono text-[10px] leading-snug text-ink-soft">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Three minutes, six beats" subtitle="say it in this order" dense>
            <ol className="space-y-1.5 text-[11px] leading-snug text-ink-soft">
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">0:00</span> The problem:
                a farmer cannot see root-zone water or a spore plume. One pole, one gateway, one decision.
              </li>
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">0:30</span> Test 1 — a
                paddy leaf is labelled in-browser; latency is measured, not guaranteed. A 320px thumbnail is saved at the gateway.
              </li>
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">1:15</span> Test 2 — pour
                water; the probe moves, the FAO-56 engine flips IRRIGATE to HOLD.
              </li>
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">1:50</span> Test 3 — show
                a low-confidence rice leaf; show the actual tentative probabilities. Expert photograph is queued only after both saves succeed.
              </li>
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">2:25</span> The two
                simulations, labelled: two-season yield and the village plume map.
              </li>
              <li>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">2:45</span> What is real
                and what is not: codec, engine, model and dashboard run; zero ESP32 connected, all three poles software twins; hardware/firmware pending.
              </li>
            </ol>
          </Panel>
        </div>
      </div>
    </main>
  );
}
