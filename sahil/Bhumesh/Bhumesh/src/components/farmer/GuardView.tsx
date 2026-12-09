"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { boundedJson, nextEnvelope, postOptions, RequestLane, sourceReady, validGuard } from "./safety";
import { START_LIMIT_VARS, commandFailureCopy } from "./messages";
import { ActionButton, Note, Section, Tag, ValueRow } from "./ui";
import {
  eventOutputs,
  fmtAgo,
  guardAutoBody,
  guardDetectBody,
  guardStartBody,
  guardStopBody,
  nodeIdForPlot,
  outcomeLabel,
  outputNames,
  remainingSeconds,
  triggerLabel,
  type DeterrenceBody,
  type DeterrenceResponse,
  type FarmerViewProps,
} from "./model";

const PRESETS = [10, 20, 30, 60] as const;
type OutputChoice = "siren" | "strobe" | "both";

/**
 * Guard drives an emulated remote at the plot's pole. The node is derived from
 * the plot; the state is read from the gateway on open and every two seconds
 * while an output is active. No PIR, siren or strobe exists.
 */
export function GuardView(props: FarmerViewProps) {
  return <GuardRemote key={`${props.plot.id}:${props.pole?.nodeId ?? "none"}`} {...props} />;
}

function GuardRemote({ lang, plot, pole, snapshot, online }: FarmerViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const nodeId = nodeIdForPlot(plot, snapshot.poles);

  const [remote, setRemote] = useState<DeterrenceResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState<number>(20);
  const [choice, setChoice] = useState<OutputChoice>("both");
  const [result, setResult] = useState<{ tone: "positive" | "danger"; key: string; vars?: Record<string, string | number> } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [clock, setClock] = useState(0);

  const busyRef = useRef(false);
  const reads = useRef(new RequestLane());
  const mutations = useRef(new RequestLane());
  const remoteRef = useRef<DeterrenceResponse | null>(null);
  const now = clock || snapshot.now;

  const load = useCallback(async () => {
    if (nodeId === null || busyRef.current) return;
    const token = reads.current.begin();
    try {
      const data = await boundedJson<DeterrenceResponse>(`/api/deterrence?node=${nodeId}`, { cache: "no-store" }, token.signal);
      if (!reads.current.current(token)) return;
      if (!validGuard(data, nodeId, Date.now())) throw new Error("invalid guard state");
      if (remoteRef.current && data.state.updatedAt < remoteRef.current.state.updatedAt) return;
      remoteRef.current = data;
      setRemote(data);
      setLoadFailed(false);
    } catch {
      if (!reads.current.current(token)) return;
      setLoadFailed(true);
    }
  }, [nodeId]);

  // One read on mount and on every plot change.
  useEffect(() => {
    setRemote(null);
    setResult(null);
    setLoadFailed(false);
    void load();
    return () => { reads.current.cancel(); mutations.current.cancel(); };
  }, [load]);

  const state = remote?.state ?? null;
  const active = Boolean(state && (state.siren || state.strobe));
  const pending = remote?.events[0]?.outcome === "pending";

  // Poll while an output is active, and until the gateway closes the event.
  useEffect(() => {
    if (!active && !pending) return;
    const id = setInterval(() => void load(), 2000);
    return () => clearInterval(id);
  }, [active, pending, load]);

  // The clock drives countdown/readiness text only; it never acknowledges closure.
  useEffect(() => {
    setClock(Date.now());
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const act = useCallback(
    async (body: DeterrenceBody, successKey: string) => {
      const isStop = body.action === "stop";
      if (!isStop && (busyRef.current || !online || !remoteRef.current || loadFailed || !sourceReady(snapshot, pole, Date.now()))) return;
      reads.current.cancel();
      const token = mutations.current.begin();
      busyRef.current = true;
      setBusy(true);
      setStopping(isStop);
      const sentAt = Date.now();
      try {
        const data = await boundedJson<DeterrenceResponse>("/api/deterrence", postOptions({ ...body, ...nextEnvelope(body.nodeId) }), token.signal);
        if (!mutations.current.current(token)) return;
        if (!validGuard(data, body.nodeId, Date.now())) throw new Error("invalid guard response");
        if (!remoteRef.current || data.state.updatedAt >= remoteRef.current.state.updatedAt) {
          remoteRef.current = data;
          setRemote(data);
        }
        if (data.accepted === false || data.code === "obsolete-command") {
          setResult({ tone: "danger", key: "safety.obsolete" });
          return;
        }
        const s = data.state;
        const matches = isStop ? !s.siren && !s.strobe : body.action === "auto" ? s.autoArmed === body.autoArmed :
          body.action === "start" ? s.siren === body.siren && s.strobe === body.strobe && (s.until ?? 0) > sentAt :
          s.siren && s.strobe && (s.until ?? 0) > sentAt;
        if (!matches || s.updatedAt < sentAt - 5_000) throw new Error("not acknowledged");
        setResult({ tone: "positive", key: successKey });
      } catch (error) {
        if (mutations.current.current(token)) {
          setLoadFailed(true);
          setResult({ tone: "danger", ...commandFailureCopy(error, isStop ? "safety.stopUnconfirmed" : "guard.notConfirmed") });
        }
      } finally {
        if (mutations.current.current(token)) {
          busyRef.current = false;
          setBusy(false);
          setStopping(false);
          void load();
        }
      }
    },
    [online, snapshot, pole, loadFailed, load],
  );

  const start = () => {
    if (nodeId === null) return;
    const outputs = { siren: choice !== "strobe", strobe: choice !== "siren" };
    void act(guardStartBody(nodeId, outputs, seconds), "guard.startConfirmed");
  };

  const stop = () => {
    if (nodeId === null) return;
    void act(guardStopBody(nodeId), "guard.stopConfirmed");
  };

  const simulate = () => {
    if (nodeId === null) return;
    void act(guardDetectBody(nodeId), "guard.simStarted");
  };

  const toggleAuto = () => {
    if (nodeId === null) return;
    void act(guardAutoBody(nodeId, !state?.autoArmed), "guard.autoConfirmed");
  };

  const untilPassed = Boolean(state?.until !== null && state?.until !== undefined && state.until <= now);
  const startLabel =
    choice === "siren"
      ? tr("guard.startSiren")
      : choice === "strobe"
        ? tr("guard.startStrobe")
        : tr("guard.startBoth");
  const events = remote?.events ?? [];
  const ready = online && Boolean(remote) && !loadFailed && sourceReady(snapshot, pole, now);

  return (
    <div className="farmer-view-grid">
      <Note tone="attention">{tr("guard.emulated")}</Note>

      {nodeId === null ? (
        <Section title={tr("guard.stateTitle")}>
          <Note tone="danger">{tr("guard.noPole")}</Note>
        </Section>
      ) : (
        <>
          <Section
            title={tr("guard.stateTitle")}
            hint={tr("guard.stateNote")}
            className={active ? "border-l-4 border-l-farmer-danger" : undefined}
            aside={
              <Tag tone={active ? "danger" : "emulated"}>
                {tr("guard.node", {
                  pole: pole?.id.replace(/[^0-9]/g, "") ?? "—",
                  node: nodeId,
                })}
              </Tag>
            }
          >
            {loadFailed && !remote ? (
              <Note tone="danger">{tr("guard.stateFailed")}</Note>
            ) : !remote ? (
              <Note>{tr("shell.loading")}</Note>
            ) : (
              <>
                <div aria-live="polite">
                  {active && untilPassed ? (
                    <p className="text-[16px] leading-6 text-farmer-ink">{tr("safety.awaitingClosure")}</p>
                  ) : active ? (
                    <p className="text-[18px] font-medium leading-7 text-farmer-ink">
                      {tr("guard.outputsActive", { outputs: outputNames(lang, state) })}
                    </p>
                  ) : (
                    <p className="text-[16px] leading-6 text-farmer-ink">{tr("guard.outputsNone")}</p>
                  )}
                </div>

                {/* A finished expiry is history, not the current state: the line above
                    must never keep claiming an old event. Kept as context only. */}
                {!active && events[0]?.outcome === "expired" && (
                  <p className="mt-1 text-[14px] leading-5 text-farmer-ink-soft">{tr("guard.expired")}</p>
                )}

                {active && (
                  <p className="tabular mt-1 text-[20px] leading-7 text-farmer-ink">
                    {tr("guard.remaining", { seconds: remainingSeconds(state, now) })}
                  </p>
                )}

                <dl className="mt-2">
                  <ValueRow
                    label={tr("guard.pattern")}
                    value={
                      <span lang="en" className="font-normal">
                        {state?.pattern ?? "—"}
                      </span>
                    }
                  />
                  <ValueRow
                    label={tr("guard.autoTitle")}
                    value={state?.autoArmed ? tr("guard.armed") : tr("guard.notArmed")}
                  />
                  <ValueRow
                    label={tr("guard.lastEvent")}
                    value={
                      events[0]
                        ? fmtAgo(lang, now, events[0].timestamp)
                        : tr("guard.noEvents")
                    }
                  />
                </dl>

                {loadFailed && <Note tone="danger" className="mt-2">{tr("guard.stateFailed")}</Note>}
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <ActionButton tone={active ? "danger" : "secondary"} onClick={stop}>{tr("guard.stopOutputs")}</ActionButton>
              {stopping && <Note>{tr("safety.sendingStop")}</Note>}
              {loadFailed && <ActionButton onClick={() => void load()}>{tr("action.retry")}</ActionButton>}
            </div>
          </Section>

          <div aria-live="polite">
            {result && <Note tone={result.tone}>{tr(result.key, result.vars)}</Note>}
          </div>

          <Section
            title={tr("guard.presetLabel")}
            aside={<Tag tone="emulated">{tr("state.emulated")}</Tag>}
          >
            <div role="group" aria-label={tr("guard.presetLabel")} className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const selected = seconds === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSeconds(preset)}
                    className={[
                      "farmer-focus tabular min-h-12 rounded-[10px] border px-4 text-[16px] font-medium",
                      selected
                        ? "border-farmer-action bg-farmer-positive text-farmer-action underline decoration-2 underline-offset-4"
                        : "border-farmer-divider bg-farmer-surface text-farmer-ink hover:bg-farmer-canvas",
                    ].join(" ")}
                  >
                    {preset} s
                  </button>
                );
              })}
            </div>

            <h3 className="mt-4 text-[14px] font-medium leading-[22px] text-farmer-ink">
              {tr("guard.outputs")}
            </h3>
            <div role="group" aria-label={tr("guard.outputs")} className="mt-1 flex flex-wrap gap-2">
              {(
                [
                  { id: "siren", label: tr("guard.siren") },
                  { id: "strobe", label: tr("guard.strobe") },
                  { id: "both", label: tr("guard.both") },
                ] as { id: OutputChoice; label: string }[]
              ).map((option) => {
                const selected = choice === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setChoice(option.id)}
                    className={[
                      "farmer-focus min-h-12 rounded-[10px] border px-4 text-[16px] font-medium",
                      selected
                        ? "border-farmer-action bg-farmer-positive text-farmer-action underline decoration-2 underline-offset-4"
                        : "border-farmer-divider bg-farmer-surface text-farmer-ink hover:bg-farmer-canvas",
                    ].join(" ")}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <ActionButton tone="primary" onClick={start} disabled={!ready || busy}>
                {busy ? tr("guard.inFlight") : startLabel}
              </ActionButton>
            </div>
            {!online && <Note className="mt-2">{tr("guard.offline")}</Note>}
            {online && !ready && <Note tone="attention" className="mt-2">{tr("safety.startBlocked", START_LIMIT_VARS)}</Note>}
          </Section>

          <Section title={tr("guard.autoTitle")} hint={tr("guard.autoBody")}>
            <button
              type="button"
              aria-pressed={Boolean(state?.autoArmed)}
              onClick={toggleAuto}
              disabled={!ready || busy}
              className={[
                "farmer-focus flex min-h-12 w-full items-center justify-between gap-3 rounded-[10px] border px-4 text-left text-[16px] font-medium",
                state?.autoArmed
                  ? "border-farmer-action bg-farmer-positive text-farmer-action"
                  : "border-farmer-divider bg-farmer-surface text-farmer-ink hover:bg-farmer-canvas",
              ].join(" ")}
            >
              <span>{state?.autoArmed ? tr("guard.autoOn") : tr("guard.autoOff")}</span>
              <span className="text-[14px] font-normal text-farmer-ink-soft">
                {state?.autoArmed ? tr("guard.armed") : tr("guard.notArmed")}
              </span>
            </button>
            {!online && <Note className="mt-2">{tr("guard.offline")}</Note>}
            <Note className="mt-2">{tr("guard.idlePattern")}</Note>
          </Section>

          <Section title={tr("guard.simTitle")} hint={tr("guard.simNote")}>
            <ActionButton onClick={simulate} disabled={!ready || busy || !state?.autoArmed}>
              {tr("guard.simulateMotion")}
            </ActionButton>
            {!state?.autoArmed && <Note className="mt-2">{tr("guard.armBeforeSim")}</Note>}
          </Section>

          <Section title={tr("guard.batteryEstimate")}>
            <p className="tabular text-[20px] leading-7 text-farmer-ink">
              {remote ? tr("guard.batteryValue", { pct: remote.batteryCostPct }) : tr("state.unknown")}
            </p>
            <Note className="mt-1">{tr("guard.batteryAssumption")}</Note>
            <Note className="mt-1">{tr("guard.effectiveness")}</Note>
          </Section>

          <Section title={tr("guard.history")}>
            {events.length === 0 ? (
              <Note>{tr("guard.noEvents")}</Note>
            ) : (
              <ul className="divide-y divide-farmer-divider/70">
                {events.slice(0, 6).map((event) => (
                  <li key={event.id} className="py-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="tabular text-[14px] leading-[22px] text-farmer-ink">
                        {fmtAgo(lang, now, event.timestamp)} · {event.seconds} s
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Tag tone="neutral">{triggerLabel(lang, event.trigger)}</Tag>
                        <Tag tone={event.outcome === "pending" ? "attention" : "neutral"}>
                          {outcomeLabel(lang, event.outcome)}
                        </Tag>
                      </span>
                    </div>
                    <p className="mt-0.5 text-[14px] leading-[22px] text-farmer-ink-soft">
                      {eventOutputs(lang, event)} · <span lang="en">{event.pattern}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Note className="mt-2">{tr("guard.historyLimits")}</Note>
          </Section>
        </>
      )}
    </div>
  );
}
