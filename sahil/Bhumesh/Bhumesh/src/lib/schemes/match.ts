/**
 * Scheme readiness — pure rule engine.
 *
 * The verdict is a readiness signal, not a determination:
 *
 *   likely   every required rule passed and none is unknown
 *   unlikely at least one required rule failed hard (definitively false)
 *   check    anything else, including any unknown required rule
 *
 * Two dataset gates can only lower a verdict. A scheme whose territorial
 * applicability was never verified (`stateGate: "unverified"`) is capped at
 * `check` and reports a required `stateGateUnverified` rule, so a national
 * scheme with an unread district notification can never come back `likely`.
 *
 * No clock, no I/O, no randomness: the same profile and answers always produce
 * the same matches.
 */

import { SCHEME_DEFINITIONS, SNAPSHOT_DATE } from "./data";
import type {
  SchemeAnswers,
  SchemeDefinition,
  SchemeMatch,
  SchemeProfile,
  SchemeRule,
  SchemeVerdict,
} from "./types";

/** A snapshot older than this many days is labelled stale (older than one season). */
const STALE_AFTER_DAYS = 180;

function isoDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== value) return null;
  return date;
}

/** Default is deterministic for offline consumers; HTTP callers inject today's UTC date. */
export function isStale(fetchedOn: string, evaluationDate = SNAPSHOT_DATE): boolean {
  const from = isoDay(fetchedOn);
  const to = isoDay(evaluationDate);
  if (from === null || to === null || from > to) return true;
  return (to - from) / 86_400_000 > STALE_AFTER_DAYS;
}

/** Match one scheme. Exported so tests and the UI can target a single scheme. */
export function matchScheme(
  definition: SchemeDefinition,
  profile: SchemeProfile,
  answers: SchemeAnswers,
  evaluationDate = SNAPSHOT_DATE,
): SchemeMatch {
  const evaluated = definition.rules.map((spec) => ({
    spec,
    ok: spec.evaluate(profile, answers),
  }));

  const reasons: SchemeRule[] = evaluated.map(({ spec, ok }) => ({
    key: spec.key,
    weight: spec.weight,
    kind: spec.kind,
    ok,
  }));

  const required = evaluated.filter(({ spec }) => spec.weight === "required");
  const hardFailure = required.some(({ spec, ok }) => ok === false && spec.failure === "hard");
  const allRequiredPass = required.length > 0 && required.every(({ ok }) => ok === true);

  let verdict: SchemeVerdict;
  if (hardFailure) verdict = "unlikely";
  else if (allRequiredPass) verdict = "likely";
  else verdict = "check";

  const notes = [...definition.notes];

  // Territorial gate: an unverified state gate can only lower a verdict.
  if (definition.stateGate === "unverified") {
    reasons.push({
      key: "stateGateUnverified",
      weight: "required",
      kind: "dataset",
      ok: null,
    });
    if (verdict === "likely") verdict = "check";
    notes.push(definition.stateGateNote);
  }

  return {
    schemeId: definition.id,
    verdict,
    reasons,
    documents: definition.documents,
    deadline: definition.deadline,
    url: definition.url,
    fetchedOn: definition.fetchedOn,
    stale: isStale(definition.fetchedOn, evaluationDate),
    notes,
  };
}

/** Match every curated scheme, in dataset order. */
export function matchSchemes(profile: SchemeProfile, answers: SchemeAnswers, evaluationDate = SNAPSHOT_DATE): SchemeMatch[] {
  return SCHEME_DEFINITIONS.map((definition) => matchScheme(definition, profile, answers, evaluationDate));
}
