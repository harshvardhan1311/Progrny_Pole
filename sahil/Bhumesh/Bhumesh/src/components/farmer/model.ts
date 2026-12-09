/**
 * Pure helpers for the farmer product.
 *
 * No React and no fetch here: plot→pole mapping, localised dates and the exact
 * request bodies sent to the gateway. Keeping them separate makes the wiring
 * testable without a DOM (the vitest environment is `node`).
 */

import { t, type Lang } from "@/lib/i18n";
import { compass } from "@/lib/format";
import { DISEASE_BY_ID, DISEASE_CLASSES, type DiseaseClass } from "@/lib/types";
import type {
  Alert,
  CommandState,
  Crop,
  DeterrenceEvent,
  DeterrenceState,
  Diagnosis,
  FieldSnapshot,
  GrowthStage,
  Plot,
  Pole,
  WaterDecision,
  WaterEvent,
} from "@/lib/types";

export type Tab = "today" | "water" | "crop" | "guard" | "more";

export const TABS: Tab[] = ["today", "water", "crop", "guard", "more"];

export function tabLabel(lang: Lang, tab: Tab): string {
  return t(lang, `nav.${tab}`);
}

export interface FarmerViewProps {
  lang: Lang;
  plot: Plot;
  pole: Pole | null;
  snapshot: FieldSnapshot;
  /** SSE stream open. New starts are refused while this is false. */
  online: boolean;
  onNavigate: (tab: Tab) => void;
  onOpenLanguage: () => void;
  onOpenService?: (service: "schemes" | "market" | "ledger") => void;
}

/* ------------------------------------------------------------ plot → pole */

/**
 * `Plot.poleId` is the pole record id ("pole-1"); the deterrence and command
 * APIs address `Pole.nodeId` (1). Derive the node from the snapshot so a new
 * plot or pole needs no UI change, and never hard-code a node number.
 */
export function poleForPlot(plot: Plot | null, poles: Pole[]): Pole | null {
  if (!plot) return null;
  return (
    poles.find((p) => p.id === plot.poleId) ??
    poles.find((p) => p.plotId === plot.id) ??
    null
  );
}

export function nodeIdForPlot(plot: Plot | null, poles: Pole[]): number | null {
  return poleForPlot(plot, poles)?.nodeId ?? null;
}

/* --------------------------------------------------------------- language */

export function cropName(lang: Lang, crop: Crop): string {
  return t(lang, `cropName.${crop}`);
}

export function stageName(lang: Lang, stage: GrowthStage): string {
  return t(lang, `stage.${stage}`);
}

export function alertRole(alert: Alert, plotId: string): "source" | "recipient" {
  return alert.plotId === plotId ? "source" : "recipient";
}

export function alertText(lang: Lang, alert: Alert, fallbackLabel: string): string {
  // Use the local reviewed template. API strings are not a dependable language
  // contract and can be English even in messageHi/messageDo fields.
  return t(lang, "alert.message", {
    label: fallbackLabel,
    dir: compass(alert.windDirDeg),
    speed: alert.windSpeedKmh.toFixed(0),
  });
}

/** Disease names are official class labels, not runtime translation. */
export function diseaseLabel(lang: Lang, alert: Alert): string {
  const known = DISEASE_BY_ID.get(alert.diseaseId);
  if (!known) return t(lang, "safety.unknownClass");
  return classLabel(lang, known);
}

export function classLabel(lang: Lang, disease: DiseaseClass): string {
  if (lang === "hi") return disease.labelHi;
  if (lang === "doi") return disease.labelDo;
  return disease.label;
}

/** Classes the paddy head was trained on, including healthy and not-a-leaf. */
export function paddyClasses(): DiseaseClass[] {
  return DISEASE_CLASSES.filter(
    (disease) => disease.crop === "paddy" || disease.code === 0 || disease.code === 6,
  );
}

/* ------------------------------------------------------------ date & time */

function monthName(lang: Lang, monthIndex: number): string {
  return t(lang, `month.${monthIndex + 1}`);
}

function parseIso(iso: string): Date | null {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function fmtDateShort(lang: Lang, iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = parseIso(iso);
  if (!date) return iso;
  return t(lang, "date.short", { day: date.getDate(), month: monthName(lang, date.getMonth()) });
}

export function fmtDateLong(lang: Lang, iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = parseIso(iso);
  if (!date) return iso;
  return t(lang, "date.long", {
    day: date.getDate(),
    month: monthName(lang, date.getMonth()),
    year: date.getFullYear(),
  });
}

export function fmtClock(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Localised freshness text; the clock reference is the snapshot's `now`. */
export function fmtAgo(lang: Lang, now: number, ts: number | null | undefined): string {
  if (!ts) return t(lang, "fresh.never");
  const seconds = Math.max(0, Math.round((now - ts) / 1000));
  if (seconds < 10) return t(lang, "fresh.justNow");
  if (seconds < 60) return t(lang, "fresh.seconds", { n: seconds });
  if (seconds < 3600) return t(lang, "fresh.minutes", { n: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t(lang, "fresh.hours", { n: Math.floor(seconds / 3600) });
  return t(lang, "fresh.days", { n: Math.floor(seconds / 86_400) });
}

/**
 * Duration for countdowns. Units are canonical Latin text (h / min / s), never
 * translated, per the feature contract.
 */
export function spanText(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, "0")} min`;
  if (minutes > 0) return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
  return `${seconds} s`;
}

/* ------------------------------------------------------------- water model */

export function latestDecision(
  snapshot: FieldSnapshot,
  plotId: string | null,
): WaterDecision | null {
  if (!plotId) return null;
  const rows = snapshot.decisions.filter((decision) => decision.plotId === plotId);
  if (rows.length === 0) return null;
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best));
}

export function commandForNode(
  snapshot: FieldSnapshot,
  nodeId: number | null,
): FieldSnapshot["commands"][number] | null {
  if (nodeId === null) return null;
  return snapshot.commands.find((c) => c.nodeId === nodeId) ?? null;
}

export interface ValveState {
  open: boolean;
  until: number | null;
  remainingMs: number;
  elapsedMs: number;
}

/** The gateway's command record, not a claim that water moved. */
export function valveState(
  command: CommandState | null,
  now: number,
): ValveState | null {
  if (!command) return null;
  const until = command.valveUntil ?? null;
  const open = command.valve === "open";
  return {
    open,
    until,
    remainingMs: open && until !== null ? Math.max(0, until - now) : 0,
    elapsedMs: Math.max(0, now - command.updatedAt),
  };
}

/**
 * Status line for the gateway's command record.
 *
 * `valve: null` means no valve command was ever recorded, which is a known
 * closed state - not an unknown one. Showing "Unknown" there contradicted an
 * enabled Start on every freshly reset field.
 */
export function waterStateKey(
  command: CommandState | null,
  valve: ValveState | null,
):
  | "safety.valveClosed"
  | "safety.valveNotCommanded"
  | "safety.awaitingClosure"
  | "water.scheduledNotDelivered"
  | "state.unknown" {
  if (command?.valve === "close") return "safety.valveClosed";
  if (command?.valve === null) return "safety.valveNotCommanded";
  if (valve?.open) {
    return valve.remainingMs === 0
      ? "safety.awaitingClosure"
      : "water.scheduledNotDelivered";
  }
  return "state.unknown";
}

export interface WaterStartBody {
  nodeId: number;
  valve: "open";
  minutes: number;
}

export function canStartWater(decision: WaterDecision | null): boolean {
  return Boolean(
    decision &&
      decision.shouldIrrigate &&
      Number.isFinite(decision.minutes) &&
      decision.minutes >= 0.2 &&
      decision.minutes <= 1440,
  );
}

/**
 * The duration and the quantity must describe the same application, so both
 * come from one recommendation. The server recomputes nothing: it schedules the
 * requested minutes and records the decision's net litres.
 */
export function waterStartBody(nodeId: number, minutes: number): WaterStartBody {
  if (!Number.isFinite(minutes) || minutes < 0.2 || minutes > 1440) {
    throw new Error("duration outside the gateway's 0.2–1440 minute range");
  }
  return { nodeId, valve: "open", minutes: Math.round(minutes * 100) / 100 };
}

export function waterStopBody(nodeId: number): { nodeId: number; valve: "close" } {
  return { nodeId, valve: "close" };
}

export function waterHistoryFor(events: WaterEvent[], nodeId: number | null): WaterEvent[] {
  if (nodeId === null) return [];
  return events
    .filter((event) => event.nodeId === nodeId)
    .slice()
    .sort((a, b) => b.timestamp - a.timestamp);
}

/* ------------------------------------------------------------- deterrence */

export interface DeterrenceResponse {
  ok: boolean;
  accepted?: boolean;
  code?: string;
  state: DeterrenceState;
  events: DeterrenceEvent[];
  batteryCostPct: number;
}

export type DeterrenceAction = "start" | "stop" | "auto" | "detect-sim";

export interface DeterrenceBody {
  nodeId: number;
  action: DeterrenceAction;
  siren?: boolean;
  strobe?: boolean;
  seconds?: number;
  autoArmed?: boolean;
}

export function guardStartBody(
  nodeId: number,
  outputs: { siren: boolean; strobe: boolean },
  seconds: number,
): DeterrenceBody {
  if (!outputs.siren && !outputs.strobe) throw new Error("start requires an output");
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
    throw new Error("seconds must be a whole number between 1 and 300");
  }
  return {
    nodeId,
    action: "start",
    siren: outputs.siren,
    strobe: outputs.strobe,
    seconds,
  };
}

export function guardStopBody(nodeId: number): DeterrenceBody {
  return { nodeId, action: "stop" };
}

export function guardAutoBody(nodeId: number, autoArmed: boolean): DeterrenceBody {
  return { nodeId, action: "auto", autoArmed };
}

export function guardDetectBody(nodeId: number): DeterrenceBody {
  return { nodeId, action: "detect-sim" };
}

export function outputsActive(state: DeterrenceState | null, now: number): boolean {
  return Boolean(
    state && state.until !== null && state.until > now && (state.siren || state.strobe),
  );
}

export function remainingSeconds(state: DeterrenceState | null, now: number): number {
  if (!state?.until) return 0;
  return Math.max(0, Math.ceil((state.until - now) / 1000));
}

export function outputNames(
  lang: Lang,
  state: DeterrenceState | null,
): string {
  if (!state) return t(lang, "guard.outputsNone");
  const parts: string[] = [];
  if (state.siren) parts.push(t(lang, "guard.outputsSiren"));
  if (state.strobe) parts.push(t(lang, "guard.outputsStrobe"));
  return parts.length > 0 ? parts.join(" + ") : t(lang, "guard.outputsNone");
}

export function triggerLabel(lang: Lang, trigger: DeterrenceEvent["trigger"]): string {
  return trigger === "auto-sim"
    ? t(lang, "guard.triggerSim")
    : t(lang, "guard.triggerManual");
}

export function outcomeLabel(lang: Lang, outcome: DeterrenceEvent["outcome"]): string {
  switch (outcome) {
    case "pending":
      return t(lang, "guard.outcomePending");
    case "stopped":
      return t(lang, "guard.outcomeStopped");
    case "expired":
      return t(lang, "guard.outcomeExpired");
    case "animal-left-sim":
      return t(lang, "guard.outcomeLeft");
    default: {
      const never: never = outcome;
      return String(never);
    }
  }
}

export function eventOutputs(lang: Lang, event: DeterrenceEvent): string {
  const parts: string[] = [];
  if (event.siren) parts.push(t(lang, "guard.outputsSiren"));
  if (event.strobe) parts.push(t(lang, "guard.outputsStrobe"));
  return parts.length > 0 ? parts.join(" + ") : t(lang, "guard.outputsNone");
}

/* --------------------------------------------------------------- diagnosis */

/** Snapshot diagnoses are newest-first, but do not rely on that here. */
export function latestDiagnosisFor(
  snapshot: FieldSnapshot,
  plotId: string | null,
): Diagnosis | null {
  if (!plotId) return null;
  const rows = snapshot.diagnoses.filter((d) => d.plotId === plotId);
  if (rows.length === 0) return null;
  return rows.reduce((best, row) => (row.timestamp > best.timestamp ? row : best));
}

export type LeafVerdict = "accepted" | "uncertain" | "not-leaf";

export function leafVerdict(abstained: boolean, classCode: number): LeafVerdict {
  if (classCode === 6) return "not-leaf";
  return abstained ? "uncertain" : "accepted";
}
