/**
 * Two-season yield twin — SIMULATION.
 *
 * This is deliberately a transparent, water-driven model, not a machine-learned
 * one. It exists to show the Digital Field Identity accumulating history across
 * seasons, and it is labelled SIMULATION everywhere it appears. Its inputs are
 * the season's actual irrigation and rainfall record; its output is a
 * water-limited yield estimate, with the FAO-33 yield-response factor.
 */

import type { Crop } from "../types";

/** FAO-33 yield response factor Ky. */
export const KY: Record<Crop, number> = {
  wheat: 1.15,
  paddy: 1.2,
  mustard: 0.8,
};

export const POTENTIAL_YIELD_THA: Record<Crop, number> = {
  wheat: 5.2,
  paddy: 6.0,
  mustard: 2.0,
};

export interface SeasonSimInput {
  crop: Crop;
  potentialYieldTHa?: number;
  /** Seasonal crop water requirement, mm. */
  etcSeasonMm: number;
  /** Water actually available (rain + irrigation), mm. */
  waterSupplyMm: number;
  /** Days above the crop's heat threshold during grain filling. */
  heatDays?: number;
  /** Disease severity 0–1 from the season's diagnosis record. */
  diseasePressure?: number;
}

export interface SeasonSimResult {
  simulated: true;
  crop: Crop;
  potentialYieldTHa: number;
  yieldTHa: number;
  waterRatio: number;
  waterLossPct: number;
  heatLossPct: number;
  diseaseLossPct: number;
  totalLossPct: number;
  components: { label: string; lossPct: number }[];
  note: string;
}

export function simulateSeason(input: SeasonSimInput): SeasonSimResult {
  const potential = input.potentialYieldTHa ?? POTENTIAL_YIELD_THA[input.crop];
  const ky = KY[input.crop];
  const waterRatio =
    input.etcSeasonMm <= 0
      ? 1
      : Math.min(1, Math.max(0, input.waterSupplyMm / input.etcSeasonMm));

  // FAO-33: 1 − Ya/Ym = Ky (1 − ETa/ETm)
  const waterLoss = Math.min(1, ky * (1 - waterRatio));

  // Heat during grain filling: 3.5% per day, capped at 30%.
  const heatLoss = Math.min(0.3, (input.heatDays ?? 0) * 0.035);

  // Disease: severity-weighted, capped at 35%.
  const diseaseLoss = Math.min(0.35, (input.diseasePressure ?? 0) * 0.35);

  const remaining = (1 - waterLoss) * (1 - heatLoss) * (1 - diseaseLoss);
  const yieldTHa = potential * remaining;

  return {
    simulated: true,
    crop: input.crop,
    potentialYieldTHa: round(potential, 2),
    yieldTHa: round(yieldTHa, 2),
    waterRatio: round(waterRatio, 3),
    waterLossPct: round(waterLoss * 100, 1),
    heatLossPct: round(heatLoss * 100, 1),
    diseaseLossPct: round(diseaseLoss * 100, 1),
    totalLossPct: round((1 - remaining) * 100, 1),
    components: [
      { label: "Water deficit", lossPct: round(waterLoss * 100, 1) },
      { label: "Heat stress", lossPct: round(heatLoss * 100, 1) },
      { label: "Disease", lossPct: round(diseaseLoss * 100, 1) },
    ],
    note: "Water-driven twin using the FAO-33 yield response factor. Not a trained yield model.",
  };
}

/** Seasonal crop water requirement, mm, from daily ETc values. */
export function seasonalEtc(dailyEtcMm: number[]): number {
  return round(dailyEtcMm.reduce((a, b) => a + b, 0), 1);
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
