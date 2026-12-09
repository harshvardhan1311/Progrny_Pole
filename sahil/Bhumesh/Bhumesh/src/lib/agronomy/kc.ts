/**
 * Crop coefficients.
 *
 * The project document specifies Kc derived from NDVI:
 *     Kc = 5.204 × NDVI − 0.3499
 * That linear fit leaves the physically defensible FAO-56 range for realistic
 * NDVI values (at NDVI 0.62 it returns 2.88, roughly twice the maximum Kc of a
 * wheat canopy). We therefore compute it, show it, clamp it, and say so.
 */

import { CROPS, type Crop, type GrowthStage } from "../types";

export const KC_NDVI_SLOPE = 5.204;
export const KC_NDVI_INTERCEPT = -0.3499;

/** Defensible envelope for an agricultural crop coefficient. */
export const KC_MIN = 0.1;
export const KC_MAX = 1.3;

export interface KcFromNdvi {
  /** Clamped coefficient actually used by the engine. */
  kc: number;
  /** Raw value from the published equation, before clamping. */
  raw: number;
  clamped: boolean;
  warning: string | null;
}

export function kcFromNdvi(ndvi: number): KcFromNdvi {
  const n = Math.min(1, Math.max(0, ndvi));
  const raw = KC_NDVI_SLOPE * n + KC_NDVI_INTERCEPT;
  const kc = Math.min(KC_MAX, Math.max(KC_MIN, raw));
  const clamped = Math.abs(raw - kc) > 1e-9;
  return {
    kc: round(kc, 3),
    raw: round(raw, 3),
    clamped,
    warning: clamped
      ? `Kc = 5.204 × ${n.toFixed(2)} − 0.3499 = ${raw.toFixed(2)} is outside the FAO-56 envelope (${KC_MIN}–${KC_MAX}); clamped to ${kc.toFixed(2)}.`
      : null,
  };
}

/**
 * Stage-based Kc from the FAO-56 table values carried in `CROPS`.
 * `progress` is 0–1 through the development stage.
 */
export function kcForStage(
  crop: Crop,
  stage: GrowthStage,
  progress = 0.5,
): number {
  const [ini, mid, late, harvest] = CROPS[crop].kc;
  switch (stage) {
    case "initial":
      return ini;
    case "development":
      return round(ini + (mid - ini) * clamp01(progress), 3);
    case "mid":
      return mid;
    case "late":
      return round(mid + (late - mid) * clamp01(progress), 3);
    case "harvest":
      return harvest;
    default:
      return mid;
  }
}

/** Blend the NDVI estimate with the stage table when NDVI is missing. */
export function resolveKc(
  crop: Crop,
  stage: GrowthStage,
  ndvi: number | null,
  progress = 0.5,
): { kc: number; source: "ndvi" | "stage-table"; warning: string | null } {
  if (ndvi === null || !Number.isFinite(ndvi)) {
    return { kc: kcForStage(crop, stage, progress), source: "stage-table", warning: null };
  }
  const estimate = kcFromNdvi(ndvi);
  if (estimate.clamped) {
    // Outside the envelope: the table value is more defensible than a clamped
    // extrapolation, so use it and keep the warning visible.
    return {
      kc: kcForStage(crop, stage, progress),
      source: "stage-table",
      warning: estimate.warning,
    };
  }
  return { kc: estimate.kc, source: "ndvi", warning: null };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
