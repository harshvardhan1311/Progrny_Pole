/**
 * Scheme readiness — types.
 *
 * This is a readiness checklist over a dated snapshot of published government
 * text, not an eligibility engine and not live scheme text. Nothing here
 * decides anything: only the administering authority does.
 *
 * Types live in this module (rather than the shared `src/lib/types.ts`) so the
 * scheme work can land without touching files other agents are editing.
 */

import type { Crop } from "../types";

export type SchemeVerdict = "likely" | "check" | "unlikely";
export type RuleWeight = "required" | "supporting";

/**
 * `profile` reads the plot-derived profile, `answer` reads a farmer answer, and
 * `dataset` is a fact about the curated snapshot itself (for example "the J&K
 * cut-off dates were never read"). A `dataset` rule always reports `ok: null`.
 */
export type RuleKind = "profile" | "answer" | "dataset";

/** How a scheme's territorial applicability was established. */
export type StateGate = "verified" | "unverified" | "not-required";

/** How the snapshot text was retrieved. Mirrors the labelling in SCHEME_FACTS.md. */
export type SchemeVerified = "official" | "proxy" | "official-linked" | "secondary";

export type SchemeWindow = "continuous" | "seasonal" | "closedCheck" | "unknown";

export interface LocalizedText {
  en: string;
  hi: string;
  doi: string;
}

/**
 * What the matcher is allowed to know about a farm. Deliberately minimal: no
 * Aadhaar number, land-record ID or bank detail is collected or transmitted.
 */
export interface SchemeProfile {
  state: "J&K";
  district: string;
  landHa: number;
  crops: Crop[];
  irrigated: boolean;
  hasSoilCard: boolean;
}

/** Farmer answers. `null` and a missing key both mean "not known yet". */
export type SchemeAnswers = Record<string, boolean | null>;

/** One evaluated rule, as reported to the client. */
export interface SchemeRule {
  /** Stable i18n key suffix, e.g. "pmkisan.landInOwnName". */
  key: string;
  weight: RuleWeight;
  kind: RuleKind;
  /** `null` means unknown — the farmer has not answered, or the fact was never read. */
  ok: boolean | null;
}

/** The curated dataset entry for one scheme. Safe to serialise. */
export interface Scheme {
  id: string;
  name: string;
  authority: string;
  url: string;
  summary: LocalizedText;
  /** English sentence; carries the source date wherever a figure is quoted. */
  benefit: string;
  localizedBenefit?: LocalizedText;
  documents: string[];
  localizedDocuments?: LocalizedText[];
  window: SchemeWindow;
  windowNote: string;
  localizedWindowNote?: LocalizedText;
  stateGate: StateGate;
  stateGateNote: string;
  localizedGateNote?: LocalizedText;
  verified: SchemeVerified;
  /** ISO date of the curated snapshot this entry was read from. */
  fetchedOn: string;
  deadline: string | null;
  notes: string[];
  localizedNotes?: LocalizedText[];
}

/** A declared rule. `evaluate` is pure: same inputs, same output, no clock, no I/O. */
export interface SchemeRuleSpec {
  key: string;
  weight: RuleWeight;
  kind: RuleKind;
  /** Answer fields this rule reads, if any. Used by tests and by the UI form. */
  answers?: string[];
  /**
   * `hard` — a `false` excludes the farmer outright (ownership condition,
   * grid-connected site, income-tax payer). `soft` — a `false` is a readiness
   * gap the farmer can still close (portal registration, land records).
   */
  failure: "hard" | "soft";
  evaluate: (profile: SchemeProfile, answers: SchemeAnswers) => boolean | null;
}

/** A scheme plus the rules that produce its verdict. Not serialised to clients. */
export interface SchemeDefinition extends Scheme {
  rules: SchemeRuleSpec[];
}

export interface SchemeMatch {
  schemeId: string;
  verdict: SchemeVerdict;
  /** Every declared rule, plus any injected dataset gate rule. */
  reasons: SchemeRule[];
  documents: string[];
  deadline: string | null;
  url: string;
  /** ISO date of the curated snapshot. */
  fetchedOn: string;
  /** Older than 180 days relative to the injected evaluation date, or invalid. */
  stale: boolean;
  notes: string[];
}
