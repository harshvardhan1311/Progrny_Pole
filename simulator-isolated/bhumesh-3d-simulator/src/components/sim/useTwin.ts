"use client";

/**
 * The field twin's state & command bridge.
 *
 * Every control on /sim routes through the same gateway endpoints as /farmer, /
 * and /demo so numbers cannot drift. Non-gateway visual overrides inside the
 * Sandbox are kept strictly inside `env` and flagged via `hasPreviewOverride`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CommandState,
  FieldSnapshot,
  Plot,
  Pole,
  Reading,
  WaterDecision,
  WaterRun,
} from "@/lib/types";
import { useField, postJson } from "@/lib/useField";
import { persistDiagnosis, thumbnailDataUrl } from "@/lib/diagnosis-save";
import { predict, toWireTop3 } from "@/lib/ml/inference";
import {
  canStartWater,
  guardAutoBody,
  guardDetectBody,
  guardStartBody,
  guardStopBody,
  latestDecision,
  nodeIdForPlot,
  outputsActive,
  remainingSeconds,
  valveState,
  waterStartBody,
  waterStopBody,
  type DeterrenceBody,
  type DeterrenceResponse,
} from "@/components/farmer/model";
import { nextEnvelope, postOptions, validCommand, validGuard } from "@/components/farmer/safety";
import {
  attemptPirDispatch,
  classifySseSyncActions,
  createLatestRequestGuard,
  defaultEnvPreview,
  deriveSimTelemetry,
  isTargetContextValid,
  resolveLeafScanMode,
  selectActiveFault,
  type AnimalPhase,
  type EnvPreview,
  type FaultKind,
  type HotspotId,
  type SimDerivedTelemetry,
  type SimView,
} from "./simModel";

export type { AnimalPhase, EnvPreview, FaultKind, HotspotId, SimDerivedTelemetry, SimView };
export type Tone = "positive" | "attention" | "danger";

export interface TwinMessage {
  tone: Tone;
  text: string;
}

export interface Twin {
  snapshot: FieldSnapshot | null;
  connected: boolean;
  plot: Plot | null;
  pole: Pole | null;
  reading: Reading | null;
  readingSeq: number;
  nodeId: number | null;
  decision: WaterDecision | null;
  activeRun: WaterRun | null;
  command: CommandState | null;
  guard: DeterrenceResponse | null;
  fault: FaultKind;
  telemetry: SimDerivedTelemetry;
  valve: ReturnType<typeof valveState>;
  now: number;
  busy: string | null;
  message: TwinMessage | null;
  view: SimView;
  setView: (view: SimView) => void;
  cutaway: boolean;
  setCutaway: (next: boolean) => void;
  xray: boolean;
  setXray: (next: boolean) => void;
  inspectHotspots: boolean;
  setInspectHotspots: (next: boolean) => void;
  selectedHotspot: HotspotId | null;
  setSelectedHotspot: (id: HotspotId | null) => void;
  audioEnabled: boolean;
  setAudioEnabled: (next: boolean) => void;
  env: EnvPreview;
  setEnv: (patch: Partial<EnvPreview>) => void;
  clearEnvOverride: () => void;
  scanPulseAt: number;
  animal: AnimalPhase;
  triggerAnimal: () => void;
  animalEnteredPir: () => boolean;
  animalArrived: () => void;
  animalGone: () => void;
  clearAnimal: () => void;
  arm: (armed: boolean) => void;
  fireManual: () => void;
  stopOutputs: () => void;
  startWater: () => void;
  testValve: () => void;
  stopWater: () => void;
  pourWater: () => void;
  drySoil: () => void;
  scanLeaf: () => void;
  injectFault: (kind: FaultKind) => void;
  resetDemo: () => void;
  active: boolean;
  armed: boolean;
  remaining: number;
  storedMm: number;
  tawMm: number;
  thresholdMm: number | null;
  storedPct: number;
  plotCount: number;
  selectPlot: (id: string) => void;
  plotId: string | null;
}

const POLL_MS = 2500;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${src}`));
    img.src = src;
  });
}

export function useTwin(): Twin {
  const { snapshot, connected, lastEvent, refresh } = useField();
  const [plotId, setPlotId] = useState<string | null>(null);
  const [command, setCommand] = useState<CommandState | null>(null);
  const [guard, setGuard] = useState<DeterrenceResponse | null>(null);
  const [faults, setFaults] = useState<Array<{ nodeId: number; kind: FaultKind; ts: number }>>([]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<TwinMessage | null>(null);
  const [viewState, setViewState] = useState<SimView>("overview");
  const [cutaway, setCutaway] = useState(false);
  const [xray, setXray] = useState(false);
  const [inspectHotspots, setInspectHotspots] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [env, setEnvState] = useState<EnvPreview>(() => defaultEnvPreview());
  const [animal, setAnimal] = useState<AnimalPhase>("away");
  const [scanPulseAt, setScanPulseAt] = useState(0);

  const busyRef = useRef(false);
  const nodeRef = useRef<number | null>(null);
  const plotIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const faultPollGuardRef = useRef(createLatestRequestGuard());
  const faultAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      faultAbortRef.current?.abort();
    };
  }, []);

  const setView = useCallback((next: SimView) => {
    setViewState(next);
    if (next === "cutaway") setCutaway(true);
  }, []);

  const setEnv = useCallback((patch: Partial<EnvPreview>) => {
    setEnvState((prev) => ({ ...prev, ...patch }));
  }, []);

  const clearEnvOverride = useCallback(() => {
    setEnvState(defaultEnvPreview());
    setMessage({ tone: "positive", text: "Environment synced back to live gateway data." });
  }, []);

  const plot = useMemo(() => {
    if (!snapshot) return null;
    return snapshot.plots.find((p) => p.id === plotId) ?? snapshot.plots[0] ?? null;
  }, [snapshot, plotId]);

  useEffect(() => {
    if (!snapshot || plotId) return;
    const needsWater = snapshot.plots.find((candidate) =>
      snapshot.decisions.some((row) => row.plotId === candidate.id && row.shouldIrrigate),
    );
    const preferred = needsWater ?? snapshot.plots.find((p) => p.id === "plot-a") ?? snapshot.plots[0];
    if (preferred) setPlotId(preferred.id);
  }, [snapshot, plotId]);

  const pole = snapshot && plot ? snapshot.poles.find((p) => p.id === plot.poleId) ?? null : null;
  const nodeId = snapshot ? nodeIdForPlot(plot, snapshot.poles) : null;
  nodeRef.current = nodeId;
  plotIdRef.current = plot?.id ?? null;
  const decision = snapshot && plot ? latestDecision(snapshot, plot.id) : null;
  const reading = nodeId !== null && snapshot ? snapshot.latest[String(nodeId)] ?? null : null;
  const activeRun =
    nodeId !== null && snapshot?.waterRuns
      ? snapshot.waterRuns.find((r) => r.nodeId === nodeId && r.status === "running") ?? null
      : null;

  const loadCommand = useCallback(async () => {
    const target = nodeId;
    if (target === null) return;
    try {
      const res = await fetch(`/api/command?node=${target}`, { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; command?: unknown };
      if (!mountedRef.current || nodeRef.current !== target) return;
      if (data.ok === true && validCommand(data.command, target, Date.now())) {
        setCommand(data.command);
      }
    } catch {
      /* the next poll retries */
    }
  }, [nodeId]);

  const loadGuard = useCallback(async () => {
    const target = nodeId;
    if (target === null) return;
    try {
      const res = await fetch(`/api/deterrence?node=${target}`, { cache: "no-store" });
      const data = (await res.json()) as unknown;
      if (!mountedRef.current || nodeRef.current !== target) return;
      if (validGuard(data, target, Date.now())) setGuard(data);
    } catch {
      /* the next poll retries */
    }
  }, [nodeId]);

  const loadPendingFaults = useCallback(async () => {
    const reqSeq = faultPollGuardRef.current.next();
    faultAbortRef.current?.abort();
    const controller = new AbortController();
    faultAbortRef.current = controller;
    try {
      const res = await fetch(`/api/sim/pending?since=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = (await res.json()) as { ok?: boolean; faults?: Array<{ nodeId: number; kind: FaultKind; ts: number }> };
      if (!mountedRef.current || !faultPollGuardRef.current.isCurrent(reqSeq)) return;
      if (data.ok === true && Array.isArray(data.faults)) {
        setFaults(data.faults);
      }
    } catch {
      /* aborted superseding poll or transient error — next poll retries */
    }
  }, []);

  useEffect(() => {
    setCommand(null);
    setGuard(null);
    setAnimal("away");
    setEnvState((prev) => ({
      ...prev,
      cropOverride: null,
      diseaseOverride: null,
      soilOverridePct: null,
    }));
    void loadCommand();
    void loadGuard();
    void loadPendingFaults();
    const id = setInterval(() => {
      void loadCommand();
      void loadGuard();
      void loadPendingFaults();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [loadCommand, loadGuard, loadPendingFaults]);

  // Immediate SSE resync when /farmer or /demo mutates state
  useEffect(() => {
    if (!lastEvent) return;
    const sync = classifySseSyncActions(lastEvent.type);
    if (sync.command) void loadCommand();
    if (sync.guard) void loadGuard();
    if (sync.faults) void loadPendingFaults();
  }, [lastEvent, loadCommand, loadGuard, loadPendingFaults]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const active = outputsActive(guard?.state ?? null, now);
  useEffect(() => {
    if (active) {
      setAnimal((prev) => (prev === "approach" || prev === "linger" ? "flee" : prev));
    }
  }, [active]);

  const valve = valveState(command, now);
  const armed = guard?.state.autoArmed === true;
  const fault = useMemo(() => selectActiveFault(faults, nodeId, now), [faults, nodeId, now]);
  const telemetry = useMemo(
    () =>
      deriveSimTelemetry({
        plot,
        pole,
        reading,
        decision,
        guardCostPct: guard?.batteryCostPct ?? 0,
        fault,
        activeRun,
        env,
      }),
    [plot, pole, reading, decision, guard, fault, activeRun, env],
  );

  const runGuard = useCallback(
    async (body: DeterrenceBody, success: string) => {
      const target = nodeId;
      if (target === null || busyRef.current) return;
      busyRef.current = true;
      setBusy(body.action);
      try {
        const res = await fetch("/api/deterrence", postOptions({ ...body, ...nextEnvelope(target) }));
        const data = (await res.json()) as unknown;
        if (!res.ok) {
          const err = data as { error?: string; code?: string };
          if (err.code === "stale-input") {
            throw new Error("Input reading is stale (check gateway-offline fault or wait 3 s for next twin frame).");
          }
          throw new Error(err.error ?? `HTTP ${res.status}`);
        }
        if (!mountedRef.current || nodeRef.current !== target) return;
        if (!validGuard(data, target, Date.now())) throw new Error("invalid guard response");
        setGuard(data);
        setMessage({ tone: "positive", text: success });
      } catch (error) {
        if (mountedRef.current) {
          setMessage({
            tone: "danger",
            text: error instanceof Error ? error.message : "The gateway did not confirm the command.",
          });
        }
      } finally {
        busyRef.current = false;
        if (mountedRef.current) {
          setBusy(null);
          void loadGuard();
        }
      }
    },
    [nodeId, loadGuard],
  );

  const openOrCloseValve = useCallback(
    async (isStop: boolean, minutes: number, success: string) => {
      const target = nodeId;
      if (target === null || busyRef.current) return;
      busyRef.current = true;
      setBusy(isStop ? "stop-water" : "start-water");
      const sentAt = Date.now();
      try {
        const body = isStop ? waterStopBody(target) : waterStartBody(target, minutes);
        const res = await fetch("/api/command", postOptions({ ...body, ...nextEnvelope(target) }));
        const data = (await res.json()) as {
          ok?: boolean;
          accepted?: boolean;
          code?: string;
          command?: unknown;
          error?: string;
        };
        if (!res.ok) {
          if (data.code === "stale-input") {
            throw new Error("Valve blocked: stale sensor input (clear gateway-offline fault or wait for next twin frame).");
          }
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        if (!mountedRef.current || nodeRef.current !== target) return;
        if (data.ok !== true || !validCommand(data.command, target, Date.now())) {
          throw new Error("invalid command response");
        }
        if (data.accepted === false || data.code === "obsolete-command") {
          throw new Error("A newer command superseded this one.");
        }
        if (data.command.valve !== (isStop ? "close" : "open") || data.command.updatedAt < sentAt - 5_000) {
          throw new Error("The gateway did not acknowledge the valve.");
        }
        setCommand(data.command);
        setMessage({ tone: "positive", text: success });
        refresh();
      } catch (error) {
        if (mountedRef.current) {
          setMessage({
            tone: "danger",
            text: error instanceof Error ? error.message : "The gateway did not confirm the valve.",
          });
        }
      } finally {
        busyRef.current = false;
        if (mountedRef.current) {
          setBusy(null);
          void loadCommand();
        }
      }
    },
    [nodeId, loadCommand, refresh],
  );

  const startWater = useCallback(() => {
    if (!decision || !canStartWater(decision)) {
      setMessage({
        tone: "attention",
        text: "Plot is above action threshold. Use Bench-test valve (2 min) or Dry -soil first.",
      });
      return;
    }
    void openOrCloseValve(false, decision.minutes, "Valve opened for scheduled irrigation (emulated).");
  }, [decision, openOrCloseValve]);

  const testValve = useCallback(() => {
    if (pole && pole.mode !== "simulated") {
      setMessage({ tone: "attention", text: "Bench-test override is restricted to simulated poles." });
      return;
    }
    void openOrCloseValve(false, 2, "Bench-test valve opened for 2 min — flow meter & drip rig active.");
  }, [pole, openOrCloseValve]);

  const stopWater = useCallback(() => {
    void openOrCloseValve(true, 0, "Valve closed.");
  }, [openOrCloseValve]);

  const triggerAnimal = useCallback(() => {
    if (nodeId === null) return;
    setMessage(null);
    setAnimal("approach");
  }, [nodeId]);

  const animalEnteredPir = useCallback(() => {
    const target = nodeId;
    return attemptPirDispatch(target === null || busyRef.current, () => {
      setAnimal("flee");
      void runGuard(guardDetectBody(target!), "PIR sector tripped — siren and strobe fired (emulated).");
    });
  }, [nodeId, runGuard]);

  const animalArrived = useCallback(() => {
    if (nodeId === null) return;
    if (!guard?.state.autoArmed) {
      setAnimal("linger");
      setMessage({
        tone: "attention",
        text: "Animal waiting in +Z PIR zone. Arm auto-deterrence or fire manual Siren + strobe.",
      });
      return;
    }
    setAnimal("flee");
    void runGuard(guardDetectBody(nodeId), "PIR motion detected — siren and strobe fired (emulated).");
  }, [nodeId, guard, runGuard]);

  const animalGone = useCallback(() => setAnimal("away"), []);
  const clearAnimal = useCallback(() => setAnimal("away"), []);

  const arm = useCallback(
    (next: boolean) => {
      if (nodeId === null) return;
      void runGuard(guardAutoBody(nodeId, next), next ? "Auto-deterrence armed." : "Auto-deterrence disarmed.");
    },
    [nodeId, runGuard],
  );

  const fireManual = useCallback(() => {
    if (nodeId === null) return;
    void runGuard(guardStartBody(nodeId, { siren: true, strobe: true }, 20), "Siren and strobe active for 20 s.");
  }, [nodeId, runGuard]);

  const stopOutputs = useCallback(() => {
    if (nodeId === null) return;
    void runGuard(guardStopBody(nodeId), "Outputs stopped.");
  }, [nodeId, runGuard]);

  const pourWater = useCallback(async () => {
    const target = nodeId;
    if (target === null || busyRef.current) return;
    busyRef.current = true;
    setBusy("pour");
    try {
      await postJson("/api/sim/water", { nodeId: target, litres: 20, source: "virtual" });
      await postJson("/api/sim/tick", { steps: 14 });
      refresh();
      if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
        setEnvState((prev) => ({ ...prev, soilOverridePct: null }));
        setMessage({ tone: "positive", text: "Poured 20 L and stepped 14 ticks — root-zone wetting propagated." });
      }
    } catch (error) {
      if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
        setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Pour failed." });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  }, [nodeId, refresh]);

  const drySoil = useCallback(async () => {
    const target = nodeId;
    if (target === null || busyRef.current) return;
    busyRef.current = true;
    setBusy("dry");
    try {
      await postJson("/api/sim/tick", { drySteps: 10, dryNodeId: target });
      refresh();
      if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
        setEnvState((prev) => ({ ...prev, soilOverridePct: null }));
        setMessage({ tone: "positive", text: "Simulated accelerated evapotranspiration (-10 dry steps)." });
      }
    } catch (error) {
      if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
        setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Dry-down tick failed." });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  }, [nodeId, refresh]);

  const scanLeaf = useCallback(async () => {
    if (!plot || !pole || busyRef.current) return;
    const targetPlotId = plot.id;
    const targetNode = pole.nodeId;
    const mode = resolveLeafScanMode(telemetry.crop);
    setScanPulseAt(Date.now());

    if (mode === "preview-only") {
      const code = telemetry.crop === "wheat" ? 1 : 5;
      setEnvState((prev) => ({
        ...prev,
        diseaseOverride: prev.diseaseOverride === code ? 0 : code,
      }));
      setMessage({
        tone: "attention",
        text: `PREVIEW OVERRIDE: simulated ${telemetry.crop} optical scan (backend ONNX diagnoses paddy only).`,
      });
      return;
    }

    busyRef.current = true;
    setBusy("scan");
    try {
      const img = await loadImage("/fixtures/paddy-blast-1.jpg");
      const pred = await predict(img);
      const dataUrl = thumbnailDataUrl(img);
      const id = `sim-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
      let saveError: string | null = null;
      await persistDiagnosis(
        {
          id,
          dataUrl,
          saved: false,
          payload: {
            plotId: targetPlotId,
            poleId: pole.id,
            classCode: pred.classCode,
            confidence: pred.confidence,
            abstained: pred.abstained,
            oodScore: pred.oodScore,
            top3: toWireTop3(pred.top3),
            latencyMs: pred.latencyMs,
            source: "demo",
          },
        },
        (st) => {
          if (st.error) saveError = st.error;
        },
      );
      if (saveError) throw new Error(saveError);
      refresh();
      if (isTargetContextValid(mountedRef.current, targetNode, nodeRef.current) && plotIdRef.current === targetPlotId) {
        setMessage({
          tone: "positive",
          text: `Real ONNX leaf scan saved: ${pred.label} (${Math.round(pred.confidence * 100)}%, ${pred.latencyMs} ms).`,
        });
      }
    } catch (error) {
      if (isTargetContextValid(mountedRef.current, targetNode, nodeRef.current) && plotIdRef.current === targetPlotId) {
        setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Leaf scan failed." });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  }, [plot, pole, telemetry.crop, refresh]);

  const injectFault = useCallback(
    async (kind: FaultKind) => {
      const target = nodeId;
      if (target === null || busyRef.current) return;
      busyRef.current = true;
      setBusy("fault");
      try {
        await postJson("/api/sim/fault", { nodeId: target, kind });
        if (kind !== "gateway-offline") {
          await postJson("/api/sim/tick", { steps: 1 });
        }
        await loadPendingFaults();
        refresh();
        if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
          setMessage({
            tone: kind === "none" ? "positive" : "attention",
            text: kind === "none" ? "Fault cleared." : `Fault active on node ${target}: ${kind} (30 s window).`,
          });
        }
      } catch (error) {
        if (isTargetContextValid(mountedRef.current, target, nodeRef.current)) {
          setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Fault injection failed." });
        }
      } finally {
        busyRef.current = false;
        if (mountedRef.current) setBusy(null);
      }
    },
    [nodeId, loadPendingFaults, refresh],
  );

  const resetDemo = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy("reset");
    try {
      await postJson("/api/reset", {});
      setEnvState(defaultEnvPreview());
      setAnimal("away");
      await loadCommand();
      await loadGuard();
      await loadPendingFaults();
      refresh();
      if (mountedRef.current) {
        setMessage({ tone: "positive", text: "Gateway demo database and twin state reset." });
      }
    } catch (error) {
      if (mountedRef.current) {
        setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Reset failed." });
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(null);
    }
  }, [loadCommand, loadGuard, loadPendingFaults, refresh]);

  const storedMm = decision?.storedMm ?? plot?.storedMm ?? 0;
  const tawMm = decision?.tawMm ?? plot?.tawMm ?? 0;
  const thresholdMm = decision?.madMm ?? null;
  const storedPct = tawMm > 0 ? Math.max(0, Math.min(100, (storedMm / tawMm) * 100)) : 0;

  return {
    snapshot,
    connected,
    plot,
    pole,
    reading,
    readingSeq: reading?.seq ?? pole?.seq ?? 0,
    nodeId,
    decision,
    activeRun,
    command,
    guard,
    fault,
    telemetry,
    valve,
    now,
    busy,
    message,
    view: viewState,
    setView,
    cutaway,
    setCutaway,
    xray,
    setXray,
    inspectHotspots,
    setInspectHotspots,
    selectedHotspot,
    setSelectedHotspot,
    audioEnabled,
    setAudioEnabled,
    env,
    setEnv,
    clearEnvOverride,
    scanPulseAt,
    animal,
    triggerAnimal,
    animalEnteredPir,
    animalArrived,
    animalGone,
    clearAnimal,
    arm,
    fireManual,
    stopOutputs,
    startWater,
    testValve,
    stopWater,
    pourWater,
    drySoil,
    scanLeaf,
    injectFault,
    resetDemo,
    active,
    armed,
    remaining: remainingSeconds(guard?.state ?? null, now),
    storedMm,
    tawMm,
    thresholdMm,
    storedPct,
    plotCount: snapshot?.plots.length ?? 0,
    selectPlot: setPlotId,
    plotId: plot?.id ?? null,
  };
}
