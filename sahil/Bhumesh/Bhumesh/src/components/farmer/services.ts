/**
 * Farmer service helpers: bounded reads, per-field request identity, payload
 * validation and the pure presentation rules shared by the scheme and market
 * screens.
 *
 * No React and no store import here. The gateway payloads are narrowed before
 * the UI trusts them, and every "null means not recorded" field stays null:
 * nothing in this module turns a missing figure into zero.
 */

import { t, type Lang } from "@/lib/i18n";
import type { Crop } from "@/lib/types";
import type {
  LocalizedText,
  Scheme,
  SchemeMatch,
  SchemeProfile,
  SchemeRule,
  SchemeVerdict,
} from "@/lib/schemes/types";
import type { SchemeQuestion } from "@/lib/schemes/questions";
import type {
  MandiStatus,
  MspCropYear,
  MspRow,
  SeasonLedger,
} from "@/lib/market/types";
import { REQUEST_MS, RequestLane, type RequestToken } from "./safety";

/* --------------------------------------------------------------- transport */

export type RequestFailure =
  | "aborted"
  | "rejected"
  | "not-found"
  | "invalid-json"
  | "network"
  | "timeout";

export type ReadResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: RequestFailure };

/**
 * Bounded JSON read that keeps the HTTP status. `boundedJson` in safety.ts
 * throws one error for every failure; the service screens must tell a 400 from
 * a 404, malformed JSON and a lost network so the retry copy can be honest.
 */
export async function readJson<T>(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  timeoutMs = REQUEST_MS,
): Promise<ReadResult<T>> {
  if (signal.aborted) return { ok: false, failure: "aborted" };

  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });

  const timeout = new Promise<ReadResult<T>>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      resolve({ ok: false, failure: "timeout" });
    }, timeoutMs);
  });

  const request = (async (): Promise<ReadResult<T>> => {
    try {
      const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
      if (res.status === 400) return { ok: false, failure: "rejected" };
      if (res.status === 404) return { ok: false, failure: "not-found" };
      if (!res.ok) return { ok: false, failure: "network" };
      try {
        return { ok: true, data: (await res.json()) as T };
      } catch {
        return { ok: false, failure: "invalid-json" };
      }
    } catch {
      if (signal.aborted) return { ok: false, failure: "aborted" };
      return { ok: false, failure: timedOut ? "timeout" : "network" };
    }
  })();

  try {
    return await Promise.race([request, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

const FAILURE_KEY: Record<RequestFailure, string> = {
  aborted: "error.aborted",
  rejected: "error.rejected",
  "not-found": "error.notFound",
  "invalid-json": "error.invalidJson",
  network: "error.network",
  timeout: "error.timeout",
};

export function failureText(lang: Lang, failure: RequestFailure): string {
  return t(lang, FAILURE_KEY[failure]);
}

/**
 * One in-flight read per field. `begin` cancels the previous read; `current`
 * refuses a response whose field or generation has been superseded. Both are
 * checked, so a late response cannot be rendered under another field.
 */
export interface FieldToken extends RequestToken {
  plotId: string;
}

export class FieldLane {
  private lane = new RequestLane();
  private plotId: string | null = null;

  begin(plotId: string): FieldToken {
    this.plotId = plotId;
    return { ...this.lane.begin(), plotId };
  }

  current(token: FieldToken, plotId: string): boolean {
    return this.plotId === plotId && token.plotId === plotId && this.lane.current(token);
  }

  cancel(): void {
    this.lane.cancel();
    this.plotId = null;
  }
}

/* -------------------------------------------------------------- validation */

export interface SchemesGet {
  ok: true;
  schemes: Scheme[];
  questions: SchemeQuestion[];
  snapshotDate: string;
  disclaimer: string;
  gaps: string[];
}

export interface SchemesPost {
  ok: true;
  profile: SchemeProfile;
  matches: SchemeMatch[];
}

export interface MarketGet {
  ok: true;
  snapshotDate: string;
  msp: MspRow[];
  mandi: MandiStatus;
  ledger: SeasonLedger;
  disclaimer: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isLocalized(value: unknown): value is LocalizedText {
  if (!isRecord(value)) return false;
  return (
    typeof value.en === "string" &&
    typeof value.hi === "string" &&
    typeof value.doi === "string"
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isLocalizedArray(value: unknown): value is LocalizedText[] {
  return Array.isArray(value) && value.every(isLocalized);
}

const WINDOWS = new Set(["continuous", "seasonal", "closedCheck", "unknown"]);
const GATES = new Set(["verified", "unverified", "not-required"]);
const VERIFIED = new Set(["official", "proxy", "official-linked", "secondary"]);
const VERDICTS = new Set(["likely", "check", "unlikely"]);
const WEIGHTS = new Set(["required", "supporting"]);
const KINDS = new Set(["profile", "answer", "dataset"]);

function isScheme(value: unknown): value is Scheme {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.authority === "string" &&
    typeof value.url === "string" &&
    isLocalized(value.summary) &&
    typeof value.benefit === "string" &&
    (value.localizedBenefit === undefined || isLocalized(value.localizedBenefit)) &&
    isStringArray(value.documents) &&
    (value.localizedDocuments === undefined || isLocalizedArray(value.localizedDocuments)) &&
    typeof value.window === "string" &&
    WINDOWS.has(value.window) &&
    typeof value.windowNote === "string" &&
    (value.localizedWindowNote === undefined || isLocalized(value.localizedWindowNote)) &&
    typeof value.stateGate === "string" &&
    GATES.has(value.stateGate) &&
    typeof value.stateGateNote === "string" &&
    (value.localizedGateNote === undefined || isLocalized(value.localizedGateNote)) &&
    typeof value.verified === "string" &&
    VERIFIED.has(value.verified) &&
    typeof value.fetchedOn === "string" &&
    (value.deadline === null || typeof value.deadline === "string") &&
    isStringArray(value.notes) &&
    (value.localizedNotes === undefined || isLocalizedArray(value.localizedNotes))
  );
}

function isQuestion(value: unknown): value is SchemeQuestion {
  if (!isRecord(value)) return false;
  return (
    typeof value.schemeId === "string" &&
    typeof value.key === "string" &&
    isLocalized(value.label) &&
    (value.hint === undefined || isLocalized(value.hint))
  );
}

function isRule(value: unknown): value is SchemeRule {
  if (!isRecord(value)) return false;
  return (
    typeof value.key === "string" &&
    typeof value.weight === "string" &&
    WEIGHTS.has(value.weight) &&
    typeof value.kind === "string" &&
    KINDS.has(value.kind) &&
    (value.ok === true || value.ok === false || value.ok === null)
  );
}

function isMatch(value: unknown): value is SchemeMatch {
  if (!isRecord(value)) return false;
  return (
    typeof value.schemeId === "string" &&
    typeof value.verdict === "string" &&
    VERDICTS.has(value.verdict) &&
    Array.isArray(value.reasons) &&
    value.reasons.every(isRule) &&
    isStringArray(value.documents) &&
    (value.deadline === null || typeof value.deadline === "string") &&
    typeof value.url === "string" &&
    typeof value.fetchedOn === "string" &&
    typeof value.stale === "boolean" &&
    isStringArray(value.notes)
  );
}

export function validSchemesGet(value: unknown): value is SchemesGet {
  if (!isRecord(value) || value.ok !== true) return false;
  return (
    Array.isArray(value.schemes) &&
    value.schemes.every(isScheme) &&
    Array.isArray(value.questions) &&
    value.questions.every(isQuestion) &&
    typeof value.snapshotDate === "string" &&
    typeof value.disclaimer === "string" &&
    isStringArray(value.gaps)
  );
}

export function validSchemesPost(value: unknown): value is SchemesPost {
  if (!isRecord(value) || value.ok !== true) return false;
  return (
    isRecord(value.profile) &&
    Array.isArray(value.matches) &&
    value.matches.every(isMatch)
  );
}

const CROP_YEARS = new Set(["2024-25", "2025-26", "2026-27"]);
const GRADES = new Set(["common", "gradeA"]);

function isMspRow(value: unknown): value is MspRow {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.crop === "string" &&
    typeof value.cropLabel === "string" &&
    (value.grade === null || (typeof value.grade === "string" && GRADES.has(value.grade))) &&
    typeof value.season === "string" &&
    typeof value.cropYear === "string" &&
    CROP_YEARS.has(value.cropYear) &&
    typeof value.mspPerQuintalInr === "number" &&
    Number.isFinite(value.mspPerQuintalInr) &&
    value.unit === "INR_PER_QUINTAL" &&
    typeof value.announcedOn === "string" &&
    typeof value.source === "string" &&
    typeof value.url === "string" &&
    typeof value.isCurrentForCropYear === "boolean"
  );
}

function isMandi(value: unknown): value is MandiStatus {
  if (!isRecord(value)) return false;
  return (
    value.status === "unavailable" &&
    value.source === "Agmarknet" &&
    typeof value.url === "string" &&
    typeof value.note === "string" &&
    Array.isArray(value.rows) &&
    value.rows.length === 0
  );
}

function isLedger(value: unknown): value is SeasonLedger {
  if (!isRecord(value)) return false;
  const numberOrNull = (entry: unknown) =>
    entry === null || (typeof entry === "number" && Number.isFinite(entry));
  return (
    typeof value.plotId === "string" &&
    typeof value.crop === "string" &&
    typeof value.areaHa === "number" &&
    Number.isFinite(value.areaHa) &&
    typeof value.irrigationEvents === "number" &&
    Number.isFinite(value.irrigationEvents) &&
    typeof value.waterLitres === "number" &&
    Number.isFinite(value.waterLitres) &&
    typeof value.waterWindow === "string" &&
    numberOrNull(value.rainfallMm) &&
    typeof value.rainfallWindow === "string" &&
    numberOrNull(value.yieldTHa) &&
    (value.yieldSeasonId === null || typeof value.yieldSeasonId === "string") &&
    (value.yieldCrop === null || typeof value.yieldCrop === "string") &&
    (value.yieldSeason === null ||
      (isRecord(value.yieldSeason) &&
        typeof value.yieldSeason.id === "string" &&
        typeof value.yieldSeason.sowingDate === "string" &&
        (value.yieldSeason.harvestDate === null ||
          typeof value.yieldSeason.harvestDate === "string"))) &&
    numberOrNull(value.mspPerQuintalInr) &&
    (value.mspSeason === null || typeof value.mspSeason === "string") &&
    (value.mspCropYear === null ||
      (typeof value.mspCropYear === "string" && CROP_YEARS.has(value.mspCropYear))) &&
    numberOrNull(value.estimatedRevenueAtMspInr) &&
    value.estimatedInputCostInr === null &&
    isRecord(value.carbon) &&
    value.carbon.status === "not-estimated" &&
    typeof value.carbon.note === "string" &&
    value.dataOrigin === "demo-synthetic" &&
    isStringArray(value.notes)
  );
}

export function validMarketGet(value: unknown): value is MarketGet {
  if (!isRecord(value) || value.ok !== true) return false;
  return (
    typeof value.snapshotDate === "string" &&
    Array.isArray(value.msp) &&
    value.msp.every(isMspRow) &&
    isMandi(value.mandi) &&
    isLedger(value.ledger) &&
    typeof value.disclaimer === "string"
  );
}

/* ------------------------------------------------------------------- dates */

function isoDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== value) return null;
  return date;
}

/** Same 180-day rule as the scheme engine; an invalid or future date is stale. */
export function snapshotIsStale(
  snapshotDate: string,
  todayIso: string,
  maxDays = 180,
): boolean {
  const from = isoDay(snapshotDate);
  const to = isoDay(todayIso);
  if (from === null || to === null || from > to) return true;
  return (to - from) / 86_400_000 > maxDays;
}

export function anyMatchStale(matches: readonly SchemeMatch[]): boolean {
  return matches.some((match) => match.stale);
}

/* ---------------------------------------------------------------- schemes */

export function localized(lang: Lang, text: LocalizedText): string {
  // Dogri falls back to the API's English value, never to Hindi silently.
  return text[lang] || text.en;
}

export function schemePrefix(schemeId: string): string {
  return schemeId.replace(/-b$/, "");
}

/** Answer rules are keyed `<scheme prefix>.<question key>` in the engine. */
export function questionForRule(
  schemeId: string,
  ruleKey: string,
  questions: readonly SchemeQuestion[],
): SchemeQuestion | null {
  const prefix = schemePrefix(schemeId);
  return (
    questions.find(
      (question) => question.schemeId === schemeId && `${prefix}.${question.key}` === ruleKey,
    ) ?? null
  );
}

/**
 * The reason reported for a question key, if the engine reports one directly.
 * Combined rules (for example the borrower-class union) have no single matching
 * question and stay in the derived list.
 */
export function ruleForQuestionKey(
  schemeId: string,
  questionKey: string,
  reasons: readonly SchemeRule[],
): SchemeRule | null {
  const target = `${schemePrefix(schemeId)}.${questionKey}`;
  return reasons.find((rule) => rule.key === target) ?? null;
}

const VERDICT_KEY: Record<SchemeVerdict, string> = {
  likely: "scheme.verdict.likely",
  check: "scheme.verdict.check",
  unlikely: "scheme.verdict.unlikely",
};

const VERDICT_BODY_KEY: Record<SchemeVerdict, string> = {
  likely: "scheme.verdict.likelyBody",
  check: "scheme.verdict.checkBody",
  unlikely: "scheme.verdict.unlikelyBody",
};

export function verdictLabel(lang: Lang, verdict: SchemeVerdict): string {
  return t(lang, VERDICT_KEY[verdict]);
}

export function verdictBody(lang: Lang, verdict: SchemeVerdict): string {
  return t(lang, VERDICT_BODY_KEY[verdict]);
}

export function reasonLabel(
  lang: Lang,
  schemeId: string,
  rule: SchemeRule,
  questions: readonly SchemeQuestion[],
): string {
  const question = questionForRule(schemeId, rule.key, questions);
  if (question) return localized(lang, question.label);
  const key = `scheme.gate.${rule.key}`;
  const label = t(lang, key);
  return label === key ? t(lang, "scheme.gate.unknown") : label;
}

export function reasonHint(
  lang: Lang,
  schemeId: string,
  rule: SchemeRule,
  questions: readonly SchemeQuestion[],
): string | null {
  const question = questionForRule(schemeId, rule.key, questions);
  if (!question?.hint) return null;
  return localized(lang, question.hint);
}

export function reasonStatusKey(rule: SchemeRule): string {
  if (rule.kind === "dataset") {
    if (rule.ok === null) return "scheme.reason.datasetUnknown";
    return rule.ok ? "scheme.reason.datasetMet" : "scheme.reason.datasetNotMet";
  }
  if (rule.ok === true) return "scheme.reason.met";
  if (rule.ok === false) return "scheme.reason.notMet";
  return "scheme.reason.unknown";
}

export function partitionReasons(match: SchemeMatch): {
  answers: SchemeRule[];
  facts: SchemeRule[];
  gates: SchemeRule[];
} {
  return {
    answers: match.reasons.filter((rule) => rule.kind === "answer"),
    facts: match.reasons.filter((rule) => rule.kind === "profile"),
    gates: match.reasons.filter((rule) => rule.kind === "dataset"),
  };
}

export function schemeWindowKey(window: Scheme["window"]): string {
  return `scheme.window.${window}`;
}

export function schemeGateKey(gate: Scheme["stateGate"]): string {
  return `scheme.stateGate.${gate}`;
}

export function schemeVerifiedKey(verified: Scheme["verified"]): string {
  return `scheme.verified.${verified}`;
}

/**
 * Documents as the API localised them. `null` means the source list was never
 * published (unknown), which is different from an empty, known list.
 */
export function schemeDocuments(scheme: Scheme, lang: Lang): string[] | null {
  if (scheme.documents.length === 0) return null;
  const localizedDocs = scheme.localizedDocuments;
  if (localizedDocs && localizedDocs.length === scheme.documents.length) {
    return localizedDocs.map((doc) => localized(lang, doc));
  }
  return scheme.documents;
}

export function schemeNotes(scheme: Scheme, lang: Lang): string[] {
  const localizedNotes = scheme.localizedNotes;
  if (localizedNotes && localizedNotes.length === scheme.notes.length) {
    return localizedNotes.map((note) => localized(lang, note));
  }
  return scheme.notes;
}

export function schemeBenefit(scheme: Scheme, lang: Lang): string {
  return scheme.localizedBenefit
    ? localized(lang, scheme.localizedBenefit)
    : scheme.benefit;
}

export function schemeWindowNote(scheme: Scheme, lang: Lang): string {
  return scheme.localizedWindowNote
    ? localized(lang, scheme.localizedWindowNote)
    : scheme.windowNote;
}

export function schemeGateNote(scheme: Scheme, lang: Lang): string {
  return scheme.localizedGateNote
    ? localized(lang, scheme.localizedGateNote)
    : scheme.stateGateNote;
}

/* ----------------------------------------------------------------- market */

export type SeasonPosition = "current" | "earlier" | "later";

/** The build is scoped to the 2025-26 agricultural year. */
export const DEMO_CROP_YEAR: MspCropYear = "2025-26";

export function seasonPosition(cropYear: MspCropYear): SeasonPosition {
  if (cropYear === DEMO_CROP_YEAR) return "current";
  return cropYear < DEMO_CROP_YEAR ? "earlier" : "later";
}

export function seasonPositionKey(position: SeasonPosition): string {
  return `market.season.${position}`;
}

export function gradeKey(grade: MspRow["grade"]): string {
  return grade === "common"
    ? "market.grade.common"
    : grade === "gradeA"
      ? "market.grade.gradeA"
      : "market.grade.none";
}

export function mspRowsForCrop(rows: readonly MspRow[], crop: Crop): MspRow[] {
  return rows.filter((row) => row.crop === crop);
}

export function currentMspRows(rows: readonly MspRow[]): MspRow[] {
  return rows.filter((row) => row.isCurrentForCropYear);
}

export function contextMspRows(rows: readonly MspRow[]): MspRow[] {
  return rows.filter((row) => !row.isCurrentForCropYear);
}

/** Indian-grouped rupees; the unit stays explicit at the call site. */
export function inr(lang: Lang, value: number, digits = 0): string {
  const locale = lang === "en" ? "en-IN" : "hi-IN";
  return `₹${new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)}`;
}

/** A nullable money field is "not recorded", never zero. */
export function moneyOrNotRecorded(lang: Lang, value: number | null): string {
  return value === null ? t(lang, "market.notRecorded") : inr(lang, value, 0);
}
