"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Lightbulb, Radio, ShieldAlert, Square, Volume2 } from "lucide-react";
import type { FieldSnapshot, Plot, Pole } from "@/lib/types";
import { Badge, Button, Chip, Empty, KeyValue, Panel, Stat, cx } from "@/components/ui";
import { PoleModel3D } from "@/components/three/PoleModel3D";
import { fmtTime, relative } from "@/lib/format";
import {
  boundedJson,
  nextEnvelope,
  postOptions,
  RequestLane,
  sourceReady,
  validGuard,
} from "@/components/farmer/safety";
import {
  eventOutputs,
  guardAutoBody,
  guardDetectBody,
  guardStartBody,
  guardStopBody,
  nodeIdForPlot,
  outcomeLabel,
  outputNames,
  poleForPlot,
  remainingSeconds,
  triggerLabel,
  type DeterrenceBody,
  type DeterrenceResponse,
} from "@/components/farmer/model";

const PRESET_SECONDS = [10, 20, 30, 60] as const;
type OutputMode = "siren" | "strobe" | "both";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot?: (id: string) => void;
  onRefresh?: () => void;
}

export function GuardDashboardView({ snapshot, selectedPlotId, onSelectPlot, onRefresh }: Props) {
  const activePlot =
    snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0] ?? null;
  const activePole = activePlot ? poleForPlot(activePlot, snapshot.poles) : null;
  const nodeId = activePlot ? nodeIdForPlot(activePlot, snapshot.poles) : null;

  return (
    <GuardRemote
      key={`${activePlot?.id ?? "none"}:${nodeId ?? "none"}`}
      snapshot={snapshot}
      activePlot={activePlot}
      activePole={activePole}
      nodeId={nodeId}
      onSelectPlot={onSelectPlot}
      onRefresh={onRefresh}
    />
  );
}

function GuardRemote({
  snapshot,
  activePlot,
  activePole,
  nodeId,
  onSelectPlot,
  onRefresh,
}: {
  snapshot: FieldSnapshot;
  activePlot: Plot | null;
  activePole: Pole | null;
  nodeId: number | null;
  onSelectPlot?: (id: string) => void;
  onRefresh?: () => void;
}) {
  const [remote, setRemote] = useState<DeterrenceResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<OutputMode>("both");
  const [seconds, setSeconds] = useState<number>(20);
  const [notice, setNotice] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [clock, setClock] = useState<number>(snapshot.now);

  const busyRef = useRef(false);
  const readsRef = useRef(new RequestLane());
  const mutationsRef = useRef(new RequestLane());
  const remoteRef = useRef<DeterrenceResponse | null>(null);

  const loadGuard = useCallback(async () => {
    if (nodeId === null || busyRef.current) return;
    const token = readsRef.current.begin();
    try {
      const data = await boundedJson<DeterrenceResponse>(
        `/api/deterrence?node=${nodeId}`,
        { cache: "no-store" },
        token.signal,
      );
      if (!readsRef.current.current(token)) return;
      if (!validGuard(data, nodeId, Date.now())) throw new Error("Invalid guard payload");
      if (remoteRef.current && data.state.updatedAt < remoteRef.current.state.updatedAt) return;
      remoteRef.current = data;
      setRemote(data);
      setLoadFailed(false);
    } catch {
      if (!readsRef.current.current(token)) return;
      setLoadFailed(true);
    }
  }, [nodeId]);

  useEffect(() => {
    busyRef.current = false;
    setBusy(false);
    remoteRef.current = null;
    setRemote(null);
    setNotice(null);
    setLoadFailed(false);
    void loadGuard();
    return () => {
      readsRef.current.cancel();
      mutationsRef.current.cancel();
    };
  }, [loadGuard]);

  const state = remote?.state ?? null;
  const outputsActive = Boolean(state && (state.siren || state.strobe));
  const hasPendingEvent = remote?.events[0]?.outcome === "pending";

  useEffect(() => {
    if (!outputsActive && !hasPendingEvent) return;
    const timer = setInterval(() => void loadGuard(), 2_000);
    return () => clearInterval(timer);
  }, [outputsActive, hasPendingEvent, loadGuard]);

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  const sendCommand = useCallback(
    async (body: DeterrenceBody, okMessage: string) => {
      const isStop = body.action === "stop";
      if (
        !isStop &&
        (busyRef.current ||
          !remoteRef.current ||
          loadFailed ||
          !sourceReady(snapshot, activePole, Date.now()))
      ) {
        return;
      }
      readsRef.current.cancel();
      const token = mutationsRef.current.begin();
      busyRef.current = true;
      setBusy(true);
      const sentAt = Date.now();
      try {
        const data = await boundedJson<DeterrenceResponse>(
          "/api/deterrence",
          postOptions({ ...body, ...nextEnvelope(body.nodeId) }),
          token.signal,
        );
        if (!mutationsRef.current.current(token)) return;
        if (!validGuard(data, body.nodeId, Date.now())) throw new Error("Invalid response");
        if (!remoteRef.current || data.state.updatedAt >= remoteRef.current.state.updatedAt) {
          remoteRef.current = data;
          setRemote(data);
        }
        if (data.accepted === false || data.code === "obsolete-command") {
          setNotice({ tone: "danger", text: "Command superseded by newer gateway state." });
          return;
        }
        const s = data.state;
        const matches = isStop
          ? !s.siren && !s.strobe
          : body.action === "auto"
            ? s.autoArmed === body.autoArmed
            : body.action === "start"
              ? s.siren === body.siren && s.strobe === body.strobe && (s.until ?? 0) > sentAt
              : s.siren && s.strobe && (s.until ?? 0) > sentAt;
        if (!matches || s.updatedAt < sentAt - 5_000) {
          throw new Error("Gateway did not acknowledge the requested state.");
        }
        setNotice({ tone: "ok", text: okMessage });
        onRefresh?.();
      } catch (err) {
        if (!mutationsRef.current.current(token)) return;
        setLoadFailed(true);
        const msg = err instanceof Error ? err.message : "Gateway command failed";
        setNotice({
          tone: "danger",
          text: isStop ? `Stop confirmation interrupted: ${msg}` : msg,
        });
      } finally {
        if (mutationsRef.current.current(token)) {
          busyRef.current = false;
          setBusy(false);
          void loadGuard();
        }
      }
    },
    [snapshot, activePole, loadFailed, loadGuard, onRefresh],
  );

  const canStart =
    nodeId !== null &&
    Boolean(remote) &&
    !loadFailed &&
    !busy &&
    sourceReady(snapshot, activePole, clock);

  const countdownSec = remainingSeconds(state, clock);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4df] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-soft text-[#92400e]">
            <ShieldAlert size={18} />
          </div>
          <div>
            <h1 className="text-[16px] font-semibold leading-tight text-ink">
              Perimeter Guard Desk
            </h1>
            <p className="text-[12px] text-ink-soft">
              Emulated deterrence controller synced with pole telemetry
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {snapshot.plots.length > 0 && (
            <select
              aria-label="Select plot for deterrence"
              value={activePlot?.id ?? ""}
              onChange={(e) => onSelectPlot?.(e.target.value)}
              className="rounded-lg border border-[#ced9d2] bg-paper-2 px-2.5 py-1.5 text-[12px] font-medium text-ink"
            >
              {snapshot.plots.map((plot) => (
                <option key={plot.id} value={plot.id}>
                  {plot.name.split(" · ")[0]} ({plot.crop})
                </option>
              ))}
            </select>
          )}
          <Badge kind={outputsActive ? "danger" : activePole?.mode === "simulated" ? "emulated" : "real"}>
            {outputsActive ? "Outputs active" : activePole?.mode ?? "unassigned"}
          </Badge>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={cx(
            "rounded-lg border px-3.5 py-2 text-[12.5px] font-medium",
            notice.tone === "ok"
              ? "border-green-600/25 bg-green-100 text-green-900"
              : "border-rust/30 bg-rust-soft text-rust",
          )}
        >
          {notice.text}
        </div>
      )}

      {loadFailed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber/40 bg-amber-soft px-3.5 py-2 text-[12px] text-[#92400e]">
          <span>Unable to reach the deterrence gateway endpoint. Emergency Stop remains available.</span>
          <Button size="sm" onClick={() => void loadGuard()}>
            Retry read
          </Button>
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-[1.15fr_1fr]">
        <Panel
          title="Deterrence outputs"
          subtitle={
            activePlot
              ? `${activePlot.name.split(" · ")[0]} · Node ${nodeId ?? "—"}`
              : "Select a field plot"
          }
          badge={
            state ? (
              <Badge kind={state.autoArmed ? "ok" : "neutral"}>
                Auto-arm: {state.autoArmed ? "On" : "Off"}
              </Badge>
            ) : undefined
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Active state"
              value={outputNames("en", state)}
              tone={outputsActive ? "rust" : "ink"}
              hint={outputsActive ? `${countdownSec} s remaining` : "Standby"}
            />
            <Stat
              label="Estimated draw"
              value={remote ? remote.batteryCostPct.toFixed(2) : "—"}
              unit="%"
              hint="Per deterrence burst"
            />
            <Stat
              label="Pole link"
              value={activePole?.status ?? "offline"}
              tone={activePole?.status === "online" ? "green" : "amber"}
              hint={state?.updatedAt ? `Updated ${relative(state.updatedAt, clock)}` : "Waiting for read"}
            />
          </div>

          <div className="mt-4 space-y-3 rounded-xl border border-[#e3eae6] bg-paper/70 p-3.5">
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-ink-soft">Output channels</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Deterrence output mode">
                {([
                  { id: "siren", label: "Siren", icon: Volume2 },
                  { id: "strobe", label: "Strobe", icon: Lightbulb },
                  { id: "both", label: "Both", icon: Bell },
                ] as const).map((item) => {
                  const Icon = item.icon;
                  const selected = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setMode(item.id)}
                      className={cx(
                        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition",
                        selected
                          ? "border-green-800 bg-green-800 text-white"
                          : "border-[#ced9d2] bg-white text-ink hover:bg-paper-2",
                      )}
                    >
                      <Icon size={14} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[12px] font-medium text-ink-soft">Burst duration</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Deterrence burst duration">
                {PRESET_SECONDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={seconds === s}
                    onClick={() => setSeconds(s)}
                    className={cx(
                      "tabular rounded-lg border px-3 py-1 text-[12px] font-medium transition",
                      seconds === s
                        ? "border-ink bg-ink text-white"
                        : "border-[#ced9d2] bg-white text-ink-soft hover:bg-paper-2",
                    )}
                  >
                    {s} s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                tone="primary"
                disabled={!canStart}
                onClick={() => {
                  if (nodeId === null) return;
                  void sendCommand(
                    guardStartBody(
                      nodeId,
                      { siren: mode !== "strobe", strobe: mode !== "siren" },
                      seconds,
                    ),
                    `Started ${mode} for ${seconds} s.`,
                  );
                }}
              >
                <Radio size={14} />
                Start outputs
              </Button>
              <Button
                tone="danger"
                onClick={() => {
                  if (nodeId === null) return;
                  void sendCommand(guardStopBody(nodeId), "All deterrence outputs stopped.");
                }}
              >
                <Square size={14} />
                Stop outputs
              </Button>
              <Button
                disabled={!canStart}
                onClick={() => {
                  if (nodeId === null) return;
                  void sendCommand(
                    guardAutoBody(nodeId, !(state?.autoArmed ?? false)),
                    `Night auto-arm ${state?.autoArmed ? "disabled" : "enabled"}.`,
                  );
                }}
              >
                Auto-arm: {state?.autoArmed ? "On" : "Off"}
              </Button>
              <Button
                disabled={!canStart}
                onClick={() => {
                  if (nodeId === null) return;
                  void sendCommand(guardDetectBody(nodeId), "Simulated motion trigger recorded.");
                }}
              >
                Simulate motion
              </Button>
            </div>
          </div>
        </Panel>

        <Panel
          title="Recent deterrence events"
          subtitle="Audited activations from gateway state"
          badge={<Chip tone="neutral">{remote?.events.length ?? 0} events</Chip>}
        >
          {!remote || remote.events.length === 0 ? (
            <Empty>No deterrence activations logged on this node yet.</Empty>
          ) : (
            <div className="space-y-2">
              {remote.events.slice(0, 8).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#e3eae6] bg-paper/60 px-3 py-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-ink">
                      {triggerLabel("en", ev.trigger)} — {eventOutputs("en", ev)}
                    </div>
                    <div className="text-[11px] text-ink-soft">
                      {fmtTime(ev.timestamp)} · {relative(ev.timestamp, clock)}
                    </div>
                  </div>
                  <Badge
                    kind={
                      ev.outcome === "pending"
                        ? "warn"
                        : ev.outcome === "stopped"
                          ? "neutral"
                          : "ok"
                    }
                  >
                    {outcomeLabel("en", ev.outcome)}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          {state && (
            <div className="mt-3 border-t border-[#e3eae6] pt-3">
              <KeyValue
                rows={[
                  { k: "Siren hardware", v: state.siren ? "Engaged (emulated)" : "Off" },
                  { k: "Strobe LED", v: state.strobe ? "Flashing (emulated)" : "Off" },
                  { k: "Auto-arm policy", v: state.autoArmed ? "Enabled at dusk" : "Manual only" },
                ]}
              />
            </div>
          )}
        </Panel>
      </div>

      {activePole && (
        <Panel
          title="Pole deterrence 3D preview"
          subtitle="Live beacon, acoustic pulse rings & nilgai deterrent zone"
          dense
        >
          <PoleModel3D
            pole={activePole}
            plot={activePlot}
            reading={snapshot.latest?.[String(activePole.nodeId)] ?? null}
            command={snapshot.commands.find((c) => c.nodeId === activePole.nodeId) ?? null}
            guardActive={outputsActive || Boolean(notice?.text.toLowerCase().includes("motion"))}
            sirenOn={Boolean(state?.siren)}
            strobeOn={Boolean(state?.strobe)}
            compact
            height={235}
          />
        </Panel>
      )}
    </div>
  );
}
