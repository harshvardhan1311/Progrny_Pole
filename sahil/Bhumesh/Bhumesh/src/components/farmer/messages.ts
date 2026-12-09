import { t, type Lang } from "@/lib/i18n";
import { MAX_START_INPUT_AGE_MS } from "@/lib/freshness";
import { DISEASE_BY_CODE, type Alert, type WaterDecision } from "@/lib/types";
import { fmtNum } from "@/lib/format";
import { GatewayError } from "./safety";
import { alertText, classLabel, diseaseLabel } from "./model";

/** Interpolation for copy that states the START freshness limit in minutes.
 * The number comes from the shared gate constant, never from the sentence. */
export const START_LIMIT_VARS: Record<string, number> = { n: MAX_START_INPUT_AGE_MS / 60_000 };

/**
 * Copy for a failed command. Only a `stale-input` rejection is explained; every
 * other failure keeps the caller's generic "not confirmed" message.
 */
export function commandFailureCopy(error: unknown, genericKey: string): { key: string; vars?: Record<string, string | number> } {
  if (error instanceof GatewayError && error.code === "stale-input") {
    return { key: "safety.staleInput", vars: START_LIMIT_VARS };
  }
  return { key: genericKey };
}

/** UI caution categories, not invented upstream domain error codes. */
export function cautionText(lang: Lang, original: string, context?: "save"): string {
  let key = context === "save" ? "safety.saveFailed" : "safety.caution";
  if (/not a leaf/i.test(original)) key = "crop.notLeaf";
  else if (/confidence.*below/i.test(original)) key = "safety.confidenceLow";
  else if (/out.of.distribution|unlike the training/i.test(original)) key = "safety.unfamiliarImage";
  else if (/thumbnail|diagnosis.*save|storage/i.test(original)) key = "safety.saveFailed";
  else if (/probe.*not fitted/i.test(original)) key = "water.probeMissing";
  else if (/infiltration|runoff/i.test(original)) key = "safety.runoff";
  else if (/Kc|coefficient/i.test(original)) key = "safety.coefficient";
  else if (/radiation|ET0|Hargreaves/i.test(original)) key = "safety.weatherCaution";
  const copy = t(lang, key);
  return lang === "en" ? `${copy} (${original})` : copy;
}

export function knownClassLabel(lang: Lang, code: number): string {
  const known = DISEASE_BY_CODE.get(code);
  return known ? classLabel(lang, known) : t(lang, "safety.unknownClass");
}
export function splitStageKey(stage: string): string | null {
  return ({ "Basal (sowing)": "fert.stage.basal", "First irrigation (CRI)": "fert.stage.cri", "Second irrigation": "fert.stage.second" } as Record<string, string>)[stage] ?? null;
}
export function alertBelongsTo(alert: Alert, plotId: string): boolean {
  return alert.plotId === plotId || alert.affectedPlotIds.includes(plotId);
}
export function sourceAlertText(lang: Lang, label: string): string {
  return t(lang, "alert.sourceMessage", { label });
}
export function speechCopy(lang: Lang, visible: string, hindi: string): string {
  return lang === "doi" ? hindi : visible;
}

/** Build each spoken language independently from stable keys, never translate the visible string. */
export function todaySpeech(lang: Lang, decision: WaterDecision | null, alerts: Alert[], plotId?: string): string {
  const irrigate = Boolean(decision?.shouldIrrigate);
  return [
    t(lang, !decision ? "today.leadNone" : irrigate ? "today.leadWater" : "today.leadHold"),
    decision ? t(lang, irrigate ? "today.leadWaterBody" : "today.leadHoldBody", {
      stored: fmtNum(decision.storedMm, 1), threshold: fmtNum(decision.madMm, 1),
    }) : t(lang, "today.leadNoneBody"),
    irrigate && decision ? t(lang, "today.jobIrrigationValue", {
      minutes: fmtNum(decision.minutes, 0), litres: fmtNum(decision.litres, 0),
    }) : null,
    alerts[0] ? alerts[0].plotId === plotId ? sourceAlertText(lang, diseaseLabel(lang, alerts[0])) :
      alertText(lang, alerts[0], diseaseLabel(lang, alerts[0])) : null,
    t(lang, "today.sourceLine"),
  ].filter(Boolean).join(" ");
}

export function selectedPlotId(stored: string | null, plots: { id: string }[]): string | null {
  return plots.some(plot => plot.id === stored) ? stored : plots[0]?.id ?? null;
}

/** Localizes engine spray rule strings cleanly across en, hi, and doi without leaking English. */
export function sprayReasonText(lang: Lang, reason: string): string {
  let key: string = "spray.reason.generic";
  if (/Rain at the hour/i.test(reason)) key = "spray.reason.rainNow";
  else if (/within 6\s*h/i.test(reason)) key = "spray.reason.rainSoon";
  else if (/above 15\s*km\/h/i.test(reason)) key = "spray.reason.windHigh";
  else if (/below 3\s*km\/h/i.test(reason)) key = "spray.reason.windCalm";
  else if (/Above 32/i.test(reason)) key = "spray.reason.tempHigh";
  else if (/Below 8/i.test(reason)) key = "spray.reason.tempLow";
  else if (/below 45%/i.test(reason)) key = "spray.reason.rhLow";
  else if (/Full sun/i.test(reason)) key = "spray.reason.sunHigh";
  return lang === "en" && key === "spray.reason.generic" ? reason : t(lang, key);
}
