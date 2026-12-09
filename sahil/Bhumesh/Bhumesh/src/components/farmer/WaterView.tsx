"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { fmtNum } from "@/lib/format";
import { referenceEt0 } from "@/lib/agronomy";
import { boundedJson, commandAcknowledged, nextEnvelope, postOptions, RequestLane, sourceReady, validCommand } from "./safety";
import { START_LIMIT_VARS, cautionText, commandFailureCopy } from "./messages";
import { mergeWaterHistory, parseWaterHistory, standaloneWaterEvents, type WaterHistory } from "./water-history";
import type { CommandState } from "@/lib/types";
import { cx } from "@/components/ui";
import { ActionButton, Note, Section, Sheet, Tag, ValueRow } from "./ui";
import { FarmerField3D } from "./FarmerField3D";
import {
  canStartWater,
  commandForNode,
  fmtAgo,
  fmtClock,
  fmtDateShort,
  latestDecision,
  spanText,
  valveState,
  waterStateKey,
  waterStartBody,
  waterStopBody,
  type FarmerViewProps,
} from "./model";

type HistoryState = "loading" | "ready" | "error";
type CommandResponse = { ok?: boolean; accepted?: boolean; code?: string; command?: CommandState };

/**
 * Water is the decision surface. The gauge shows storage against the action
 * threshold; the command surface records an emulated valve schedule and never
 * claims that water was delivered.
 */
export function WaterView(props: FarmerViewProps) {
  return <WaterRemote key={`${props.plot.id}:${props.pole?.nodeId ?? "none"}`} {...props} />;
}

function WaterRemote({ lang, plot, pole, snapshot, online }: FarmerViewProps) {
  const tr = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const nodeId = pole?.nodeId ?? null;
  const decision = latestDecision(snapshot, plot.id);
  const reading = nodeId !== null ? snapshot.latest?.[String(nodeId)] ?? null : null;

  const [now, setNow] = useState(() => snapshot.now);
  const [override, setOverride] = useState<CommandState | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<{ tone: "positive" | "danger"; key: string; vars?: Record<string, string | number> } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stateReady, setStateReady] = useState(false);
  const [historyData, setHistoryData] = useState<WaterHistory>({ runs: null, water: [], nextBefore: null });
  const runs = historyData.runs;
  const history = standaloneWaterEvents(historyData);
  const [historyState, setHistoryState] = useState<HistoryState>("loading");
  const busyRef = useRef(false);
  const histories = useRef(new RequestLane());
  const reads = useRef(new RequestLane());
  const mutations = useRef(new RequestLane());
  const commandRef = useRef<CommandState | null>(null);

  const snapshotCommand = commandForNode(snapshot, nodeId);
  const command =
    override?.nodeId === nodeId && (!snapshotCommand || override.updatedAt >= snapshotCommand.updatedAt)
      ? override
      : snapshotCommand;
  const valve = valveState(command, now);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadState = useCallback(async () => {
    if (nodeId === null || busyRef.current) return;
    const token = reads.current.begin();
    try {
      const data = await boundedJson<CommandResponse>(`/api/command?node=${nodeId}`, { cache: "no-store" }, token.signal);
      if (!reads.current.current(token)) return;
      if (data.ok !== true || !validCommand(data.command, nodeId, Date.now())) throw new Error("unknown output");
      if (!commandRef.current || data.command.updatedAt >= commandRef.current.updatedAt) {
        commandRef.current = data.command;
        setOverride(data.command);
      }
      // A validated command state is known even when no valve command was ever
      // issued (`valve: null` means closed, not unknown). Treating null as
      // unknown disabled Start on every freshly reset field.
      setStateReady(true);
    } catch {
      if (reads.current.current(token)) setStateReady(false);
    }
  }, [nodeId]);

  const loadHistory = useCallback(async (before?: string, background = false) => {
    if (nodeId === null) return;
    const token = histories.current.begin();
    if (!background) setHistoryState("loading");
    try {
      const data = await boundedJson<unknown>(`/api/water/history?node=${nodeId}&limit=20${before ? `&before=${encodeURIComponent(before)}` : ""}`, { cache: "no-store" }, token.signal);
      if (!histories.current.current(token)) return;
      const parsed = parseWaterHistory(data, nodeId, Date.now());
      setHistoryData(current => before ? mergeWaterHistory(current, parsed) : parsed);
      setHistoryState("ready");
    } catch {
      if (!histories.current.current(token)) return;
      setHistoryState("error");
    }
  }, [nodeId]);

  useEffect(() => {
    void loadHistory();
    void loadState();
    return () => { histories.current.cancel(); reads.current.cancel(); mutations.current.cancel(); };
  }, [loadHistory, loadState]);

  useEffect(() => {
    if (!valve?.open) return;
    const timer = setInterval(() => void loadState(), 2000);
    return () => clearInterval(timer);
  }, [valve?.open, loadState]);

  useEffect(() => {
    if (!valve?.open) return;
    const timer = setInterval(() => { if (!busyRef.current) void loadHistory(undefined, true); }, 10_000);
    return () => clearInterval(timer);
  }, [valve?.open, loadHistory]);

  async function send(isStop: boolean): Promise<void> {
    if (nodeId === null) return;
    if (!isStop && (!decision || busyRef.current || !online || !stateReady || !sourceReady(snapshot, pole, Date.now()) || !canStartWater(decision) || valve?.open)) {
      setConfirmOpen(false);
      setResult({ tone: "danger", key: "safety.startBlocked", vars: START_LIMIT_VARS });
      return;
    }
    reads.current.cancel();
    histories.current.cancel();
    const token = mutations.current.begin();
    busyRef.current = true;
    setBusy(true);
    setStopping(isStop);
    setConfirmOpen(false);
    const sentAt = Date.now();
    try {
      const body = isStop ? waterStopBody(nodeId) : waterStartBody(nodeId, decision!.minutes);
      const data = await boundedJson<CommandResponse>("/api/command", postOptions({ ...body, ...nextEnvelope(nodeId) }), token.signal);
      if (!mutations.current.current(token)) return;
      if (data.ok !== true || !validCommand(data.command, nodeId, Date.now())) throw new Error("invalid response");
      if (!commandRef.current || data.command.updatedAt >= commandRef.current.updatedAt) {
        commandRef.current = data.command;
        setOverride(data.command);
      }
      if (data.accepted === false || data.code === "obsolete-command") {
        setResult({ tone: "danger", key: "safety.obsolete" });
        return;
      }
      if (!commandAcknowledged(data, nodeId, isStop ? "close" : "open", sentAt)) throw new Error("not acknowledged");
      setResult({ tone: "positive", key: isStop ? "water.stopped" : "water.started" });
    } catch (error) {
      if (mutations.current.current(token)) {
        setStateReady(false);
        setResult({ tone: "danger", ...commandFailureCopy(error, isStop ? "water.stopNotConfirmed" : "water.notConfirmed") });
      }
    } finally {
      if (mutations.current.current(token)) {
        busyRef.current = false;
        setBusy(false);
        setStopping(false);
        void loadState();
        void loadHistory();
      }
    }
  }
  const start = () => send(false);
  const stop = () => send(true);

  const stored = decision?.storedMm ?? plot.storedMm;
  const threshold = decision?.madMm ?? null;
  const taw = decision?.tawMm ?? plot.tawMm;
  const gap = threshold === null ? null : Math.abs(stored - threshold);
  const below = threshold !== null && stored < threshold;
  const storedPct = taw > 0 ? Math.min(100, (stored / taw) * 100) : 0;
  const thresholdPct = threshold !== null && taw > 0 ? Math.min(100, (threshold / taw) * 100) : null;
  const gaugeText = tr("water.gaugeText", {
    stored: fmtNum(stored, 1),
    taw: fmtNum(taw, 1),
    threshold: fmtNum(threshold, 1),
    gap: fmtNum(gap, 1),
    side: below ? tr("water.below") : tr("water.above"),
  });

  const startAllowed = online && stateReady && sourceReady(snapshot, pole, now) && canStartWater(decision) && !busy && !valve?.open;
  const blockedReason = !online
    ? tr("water.offline")
    : !stateReady || !sourceReady(snapshot, pole, now)
      ? tr("safety.startBlocked", START_LIMIT_VARS)
    : !decision
      ? tr("water.recoNone")
      : !decision.shouldIrrigate
        ? tr("today.jobIrrigationHold")
        : !canStartWater(decision)
          ? tr("water.recoNone")
          : valve?.open
            ? tr("water.active")
            : null;

  const balance = snapshot.weather.daily.map((day) => ({
    date: day.date,
    et0: day.et0Mm ?? referenceEt0(day).et0Mm,
    rain: day.rainMm,
  }));

  return (
    <div className="farmer-view-grid">
      <Section title={tr("guard.stateTitle")} aside={<Tag tone="emulated">{tr("state.emulated")}</Tag>}>
        <Note>{tr(waterStateKey(command, valve))}</Note>
        {/*
          Stop stays mounted and enabled whatever the state: it is the only
          control that closes the valve, so hiding it when the page thinks the
          valve is idle would remove the operator's escape hatch on a stale or
          failed read. It is only demoted in tone while nothing is open.
        */}
        {nodeId !== null && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ActionButton tone={valve?.open ? "danger" : "secondary"} onClick={() => void stop()}>
              {tr("water.stop")}
            </ActionButton>
            {valve?.open && <Note>{tr("water.active")}</Note>}
            {stopping && <Note>{tr("safety.sendingStop")}</Note>}
            {!stateReady && <ActionButton onClick={() => void loadState()}>{tr("action.retry")}</ActionButton>}
          </div>
        )}
        {!stateReady && <Note tone="attention" className="mt-2">{tr("safety.startBlocked", START_LIMIT_VARS)}</Note>}
      </Section>
      <Section
        title={tr("water.gauge")}
        hint={
          decision
            ? tr("water.method", {
                source: decision.kcSource === "ndvi" ? tr("water.kcNdvi") : tr("water.kcStage"),
              })
            : tr("water.recoNone")
        }
      >
        <div
          role="meter"
          aria-label={tr("water.gauge")}
          aria-valuemin={0}
          aria-valuemax={Math.max(1, Math.round(taw))}
          aria-valuenow={Math.round(stored)}
          aria-valuetext={gaugeText}
        >
          <div
            className="relative h-5 w-full overflow-hidden rounded-full border border-farmer-divider bg-farmer-canvas"
            aria-hidden
          >
            <div
              className={cx("h-full", below ? "bg-farmer-attention/70" : "bg-farmer-action/70")}
              style={{ width: `${storedPct}%` }}
            />
            {thresholdPct !== null && (
              <div
                className="absolute top-0 h-full w-0.5 bg-farmer-danger"
                style={{ left: `${thresholdPct}%` }}
              />
            )}
          </div>
        </div>
        <dl className="mt-3">
          <ValueRow label={tr("water.stored")} value={`${fmtNum(stored, 1)} mm`} />
          <ValueRow
            label={tr("water.threshold")}
            value={threshold === null ? "—" : `${fmtNum(threshold, 1)} mm`}
          />
          <ValueRow
            label={below ? tr("water.deficit") : tr("water.surplus")}
            value={gap === null ? "—" : `${fmtNum(gap, 1)} mm`}
          />
          <ValueRow label={tr("water.totalAvailable")} value={`${fmtNum(taw, 1)} mm`} />
        </dl>
        <p className="mt-2 text-[14px] leading-[22px] text-farmer-ink-soft">{gaugeText}</p>
        {decision && snapshot.now - decision.timestamp > 10 * 60_000 && (
          <Note tone="attention" className="mt-2">
            {tr("water.decisionAge", { ago: fmtAgo(lang, snapshot.now, decision.timestamp) })}
          </Note>
        )}
      </Section>

      <FarmerField3D
        lang={lang}
        plot={plot}
        pole={pole}
        reading={reading}
        decision={decision}
        valveOpen={Boolean(valve?.open)}
      />

      {valve?.open && (
        <Section
          title={tr("water.active")}
          aside={<Tag tone="emulated">{tr("state.emulated")}</Tag>}
          className="border-l-4"
        >
          <div aria-live="polite">
            <p className="text-[16px] font-medium leading-6 text-farmer-ink">
              {valve.remainingMs === 0 ? tr("safety.awaitingClosure") : tr("water.scheduledNotDelivered")}
            </p>
          </div>
          <dl className="mt-2">
            <ValueRow
              label={tr("water.stopTimeLabel")}
              value={valve.until === null ? "—" : fmtClock(valve.until)}
            />
            <ValueRow label={tr("water.remainingLabel")} value={spanText(valve.remainingMs)} />
            <ValueRow label={tr("water.elapsedLabel")} value={spanText(valve.elapsedMs)} />
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton tone="danger" onClick={() => void stop()}>
              {tr("water.stop")}
            </ActionButton>
          </div>
          <Note className="mt-2">{tr("water.activeNote")}</Note>
        </Section>
      )}

      <div aria-live="polite">
        {result && <Note tone={result.tone}>{tr(result.key, result.vars)}</Note>}
      </div>

      <Section
        title={tr("water.reco")}
        aside={<Tag tone="sim">{tr("state.simulated")}</Tag>}
        hint={decision ? tr("water.method", {
          source: decision.kcSource === "ndvi" ? tr("water.kcNdvi") : tr("water.kcStage"),
        }) : undefined}
      >
        {decision ? (
          <>
            <dl>
              <ValueRow label={tr("water.netDepth")} value={`${fmtNum(decision.netMm, 1)} mm`} />
              <ValueRow label={tr("water.grossDepth")} value={`${fmtNum(decision.grossMm, 1)} mm`} />
              <ValueRow label={tr("water.netWater")} value={`${fmtNum(decision.netLitres, 0)} L`} />
              <ValueRow label={tr("water.grossWater")} value={`${fmtNum(decision.litres, 0)} L`} />
              <ValueRow
                label={tr("water.duration")}
                value={`${fmtNum(decision.minutes, 0)} min`}
              />
              <ValueRow label={tr("water.flow")} value={`${fmtNum(decision.flowLpm, 0)} L/min`} />
              <ValueRow
                label={tr("water.efficiency")}
                value={`${fmtNum(decision.efficiency * 100, 0)}%`}
              />
              <ValueRow label={tr("water.cropUse")} value={`${fmtNum(decision.etcMm, 1)} mm`} />
            </dl>
            <Note className="mt-2">{tr("water.recoLimits")}</Note>
            {decision.warnings.length > 0 && (
              <div className="mt-3 rounded-md border border-farmer-attention/30 bg-farmer-attention-soft/60 px-3 py-2">
                <p className="text-[14px] font-medium leading-[22px] text-farmer-attention">
                  {tr("water.warnings")}
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {decision.warnings.map((warning) => (
                    <li key={warning} className="text-[14px] leading-[22px] text-farmer-attention">
                      {cautionText(lang, warning)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <ActionButton
                tone="primary"
                onClick={() => setConfirmOpen(true)}
                disabled={!startAllowed}
              >
                {tr("water.start")}
              </ActionButton>
              {valve?.open && (
                <ActionButton tone="danger" onClick={() => void stop()}>
                  {tr("water.stop")}
                </ActionButton>
              )}
            </div>
            {blockedReason && <Note className="mt-2">{blockedReason}</Note>}
          </>
        ) : (
          <Note>{tr("water.recoNone")}</Note>
        )}
      </Section>

      <Section title={tr("water.inputs")}>
        <dl>
          <ValueRow
            label={tr("water.inputProbe")}
            value={
              decision?.probeDerived && decision.probeFraction !== null
                ? `${fmtNum(decision.probeFraction * 100, 1)}%`
                : tr("water.probeMissing")
            }
          />
          <ValueRow
            label={tr("water.inputTaw")}
            value={`${fmtNum(taw, 1)} mm`}
            hint={
              decision
                ? decision.tawSource === "probe"
                  ? tr("water.sourceProbe")
                  : tr("water.sourceSoilCard")
                : undefined
            }
          />
          <ValueRow
            label={tr("water.inputKc")}
            value={decision ? fmtNum(decision.kc, 3) : "—"}
            hint={
              decision
                ? decision.kcSource === "ndvi"
                  ? tr("water.kcNdvi")
                  : tr("water.kcStage")
                : undefined
            }
          />
          <ValueRow label={tr("water.inputWeather")} value={tr("water.inputWeatherValue")} />
        </dl>
      </Section>

      <Section title={tr("water.balance")} hint={tr("water.balanceNote")}>
        {balance.length === 0 ? (
          <Note>{tr("water.recoNone")}</Note>
        ) : (
          <div className="space-y-3">
            <WaterBalanceChart rows={balance} caption={tr("water.balanceCaption")} et0Label={tr("water.et0")} rainLabel={tr("water.rain")} />
            <table className="w-full border-collapse text-[14px]">
              <caption className="sr-only">{tr("water.balanceCaption")}</caption>
              <thead>
                <tr className="text-left text-[12px] text-farmer-ink-soft">
                  <th scope="col" className="py-1 font-medium">
                    {tr("water.day")}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {tr("water.et0")}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {tr("water.rain")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {balance.map((row) => (
                  <tr key={row.date} className="border-t border-farmer-divider/70">
                    <th scope="row" className="py-1 text-left font-normal text-farmer-ink-soft">
                      {fmtDateShort(lang, row.date)}
                    </th>
                    <td className="tabular py-1 text-right">{fmtNum(row.et0, 1)} mm</td>
                    <td className="tabular py-1 text-right">{fmtNum(row.rain, 1)} mm</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={tr("water.history")} aside={<ActionButton size="sm" onClick={() => void loadHistory()} disabled={busy}>{tr("action.retry")}</ActionButton>}>
        {historyState === "ready" && runs === null && <Note tone="attention">{tr("water.runsUnavailable")}</Note>}
        {historyState === "ready" && runs && <ul className="divide-y divide-farmer-divider/70">
          {runs.map(run => <li key={run.id} className="py-2.5">
            <div className="flex flex-wrap items-center gap-2"><span className="tabular text-[14px] font-medium text-farmer-ink">{fmtClock(run.startedAt)}</span><Tag>{tr(`water.run.${run.status}`)}</Tag></div>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-farmer-divider/70 bg-farmer-canvas/60 px-2.5 py-2">
                <dt className="block text-[12px] leading-4 text-farmer-ink-soft [overflow-wrap:anywhere]">{tr("water.scheduledGross")}</dt>
                <dd className="tabular mt-0.5 block text-[15px] font-semibold leading-5 text-farmer-ink">{`${fmtNum(run.scheduledGrossLitres, 0)} L`}</dd>
              </div>
              <div className="rounded-lg border border-farmer-divider/70 bg-farmer-canvas/60 px-2.5 py-2">
                <dt className="block text-[12px] leading-4 text-farmer-ink-soft [overflow-wrap:anywhere]">{tr("water.scheduledNet")}</dt>
                <dd className="tabular mt-0.5 block text-[15px] font-semibold leading-5 text-farmer-ink">{`${fmtNum(run.scheduledNetLitres, 0)} L`}</dd>
              </div>
              <div className="rounded-lg border border-farmer-divider/70 bg-farmer-canvas/60 px-2.5 py-2">
                <dt className="block text-[12px] leading-4 text-farmer-ink-soft [overflow-wrap:anywhere]">{tr("water.appliedGross")}</dt>
                <dd className="tabular mt-0.5 block text-[15px] font-semibold leading-5 text-farmer-ink">{`${fmtNum(run.appliedGrossLitres, 0)} L`}</dd>
              </div>
              <div className="rounded-lg border border-farmer-divider/70 bg-farmer-canvas/60 px-2.5 py-2">
                <dt className="block text-[12px] leading-4 text-farmer-ink-soft [overflow-wrap:anywhere]">{tr("water.appliedNet")}</dt>
                <dd className="tabular mt-0.5 block text-[15px] font-semibold leading-5 text-farmer-ink">{`${fmtNum(run.appliedNetLitres, 0)} L`}</dd>
              </div>
            </dl>
          </li>)}
        </ul>}
        {historyState === "error" ? (
          <Note tone="danger">{tr("water.historyError")}</Note>
        ) : historyState === "loading" ? (
          <Note>{tr("shell.loading")}</Note>
        ) : history.length === 0 && !runs?.length ? (
          <Note>{tr("water.historyNone")}</Note>
        ) : history.length > 0 ? (
          <ul className="divide-y divide-farmer-divider/70">
            {history.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
              >
                <span className="tabular text-[14px] leading-[22px] text-farmer-ink">
                  {fmtClock(event.timestamp)} · {fmtNum(event.litres, 0)} L
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <Tag tone="neutral">
                    {event.origin === "manual-pour" && event.basis === "pour-volume" ? tr("water.manualPour") :
                      event.origin === "emulated-run" ? tr("water.runDelta") : tr("water.legacyRecord")}
                  </Tag>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {historyData.nextBefore && historyState === "ready" && <div className="mt-3">
          <ActionButton onClick={() => void loadHistory(historyData.nextBefore!)} disabled={busy}>{tr("water.olderHistory")}</ActionButton>
        </div>}
        <Note className="mt-2">{tr("water.historyLimits")}</Note>
      </Section>

      <Sheet
        open={confirmOpen}
        title={tr("water.confirmTitle")}
        closeLabel={tr("action.close")}
        onClose={() => setConfirmOpen(false)}
      >
        <dl>
          <ValueRow label={tr("water.confirmField")} value={plot.name.split(" · ")[0]} />
          <ValueRow
            label={tr("water.confirmDuration")}
             value={`${fmtNum(decision?.minutes ?? 0, 0)} min`}
          />
          <ValueRow
            label={tr("water.confirmQuantity")}
            value={`${fmtNum(decision?.netLitres ?? 0, 0)} L`}
          />
        </dl>
        <Note tone="attention" className="mt-3">
          {tr("water.confirmOutput")}
        </Note>
        <Note className="mt-2">{tr("water.confirmBody")}</Note>
        <div className="mt-4 flex flex-wrap gap-2">
          {!startAllowed && <Note tone="attention">{tr("safety.startBlocked", START_LIMIT_VARS)}</Note>}
          <ActionButton tone="primary" onClick={() => void start()} disabled={!startAllowed}>
            {tr("water.confirmStart")}
          </ActionButton>
          <ActionButton onClick={() => setConfirmOpen(false)}>{tr("action.cancel")}</ActionButton>
        </div>
      </Sheet>
    </div>
  );
}

function WaterBalanceChart({
  rows,
  caption,
  et0Label,
  rainLabel,
}: {
  rows: { date: string; et0: number; rain: number }[];
  caption: string;
  et0Label: string;
  rainLabel: string;
}) {
  const maxVal = Math.max(1, ...rows.flatMap((r) => [r.et0, r.rain]));
  const w = 320;
  const h = 92;
  const padY = 10;
  const chartH = h - padY * 2;
  const groupW = w / Math.max(1, rows.length);
  const barW = Math.min(12, Math.max(4, groupW * 0.3));

  return (
    <div className="rounded-xl border border-farmer-divider/80 bg-farmer-canvas/70 p-2.5">
      <div className="mb-1.5 flex items-center justify-end gap-3 text-[12px] text-farmer-ink-soft">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#0b6e4f]" aria-hidden />
          {et0Label}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#0284c7]" aria-hidden />
          {rainLabel}
        </span>
      </div>
      <svg
        role="img"
        aria-label={caption}
        viewBox={`0 0 ${w} ${h}`}
        className="block h-24 w-full"
        preserveAspectRatio="none"
      >
        <line x1={0} y1={h - padY} x2={w} y2={h - padY} stroke="#ced9d2" strokeWidth={1} />
        {rows.map((row, idx) => {
          const cxBar = idx * groupW + groupW / 2;
          const et0H = (row.et0 / maxVal) * chartH;
          const rainH = (row.rain / maxVal) * chartH;
          return (
            <g key={row.date}>
              <rect
                x={cxBar - barW - 1}
                y={h - padY - et0H}
                width={barW}
                height={Math.max(1.5, et0H)}
                rx={2}
                fill="#0b6e4f"
              />
              <rect
                x={cxBar + 1}
                y={h - padY - rainH}
                width={barW}
                height={Math.max(1.5, rainH)}
                rx={2}
                fill="#0284c7"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
