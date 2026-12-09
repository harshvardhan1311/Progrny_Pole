/**
 * Irrigation decision.
 *
 * Chain: weather → ET0 → Kc → ETc → root-zone storage → depletion →
 * management-allowed depletion → millimetres → litres → minutes.
 *
 * The demo's headline arithmetic is the document's own worked example:
 * a 4 mm deficit on 0.02 ha is 800 L, which is 40 minutes at 20 L/min.
 */

import type { DailyWeather, Plot, WaterDecision } from "../types";
import { JAMMU, penmanMonteith, round, type Et0Input } from "./et0";
import { kcForStage, resolveKc } from "./kc";
import {
  availableWaterFromProbe,
  clamp,
  daysUntilStress,
  managementAllowedDepletion,
  probeFractionFromAvailableWater,
  soilByName,
  totalAvailableWater,
} from "./soil";

export interface IrrigationInput {
  plot: Plot;
  weather: DailyWeather;
  /** Latest probe relative wetness, 0–1. Null when the probe is not fitted. */
  probeFraction: number | null;
  ndvi?: number | null;
  flowLpm?: number;
  /** Application efficiency, 0–1. Drip 0.9, sprinkler 0.75, flood 0.5. */
  efficiency?: number;
  /** Fraction of TAW that may be depleted before stress. */
  depletionFraction?: number;
}

export interface IrrigationDecision extends WaterDecision {}

export function irrigationDecision(input: IrrigationInput): IrrigationDecision {
  const { plot, weather } = input;
  const soil = soilByName(plot.soilType);
  const flowLpm = input.flowLpm ?? 20;
  const efficiency = clamp(input.efficiency ?? 0.9, 0.3, 1);
  const p = clamp(input.depletionFraction ?? 0.5, 0.1, 0.9);

  const et0Input: Et0Input = {
    date: weather.date,
    tMax: weather.tMax,
    tMin: weather.tMin,
    rhMax: weather.rhMax,
    rhMin: weather.rhMin,
    windMs: weather.windMs,
    rsMj: weather.rsMj,
    rainMm: weather.rainMm,
  };
  const et0 = penmanMonteith(et0Input, JAMMU);
  const kc = resolveKc(plot.crop, plot.growthStage, input.ndvi ?? plot.ndvi);
  const etcMm = round(et0.et0Mm * kc.kc, 2);

  const tawMm = round(totalAvailableWater(soil, plot.rootZoneMm), 1);
  const madMm = round(managementAllowedDepletion(tawMm, p), 1);

  const probe = input.probeFraction;
  const probeDerived = probe !== null && Number.isFinite(probe);
  const storedMm = probeDerived
    ? round(availableWaterFromProbe(probe as number, soil, plot.rootZoneMm), 1)
    : round(plot.storedMm, 1);

  const deficitMm = round(Math.max(0, madMm - storedMm), 2);
  const shouldIrrigate = deficitMm > 0.05;
  const netMm = deficitMm;
  const grossMm = round(netMm / efficiency, 2);

  const netLitres = round(netMm * plot.areaHa * 10_000, 0);
  const netMinutes = round(netLitres / flowLpm, 1);
  const litres = round(grossMm * plot.areaHa * 10_000, 0);
  const minutes = round(litres / flowLpm, 1);

  const warnings: string[] = [...et0.warnings];
  if (kc.warning) warnings.push(kc.warning);
  if (!probeDerived) {
    warnings.push("Probe not fitted — storage comes from the water-balance model, not a measurement.");
  }
  if (soil.infiltrationMmH < grossMm) {
    warnings.push(
      `A single ${grossMm.toFixed(1)} mm application exceeds the ${soil.infiltrationMmH} mm/h infiltration rate; split into sets to avoid runoff.`,
    );
  }

  const reason = shouldIrrigate
    ? `Stored water ${storedMm.toFixed(1)} mm is below the ${madMm.toFixed(1)} mm stress threshold by ${deficitMm.toFixed(1)} mm. Irrigate ${netLitres.toFixed(0)} L over ${netMinutes.toFixed(0)} min.`
    : `Stored water ${storedMm.toFixed(1)} mm is above the ${madMm.toFixed(1)} mm stress threshold. Hold irrigation.`;

  return {
    plotId: plot.id,
    timestamp: Date.now(),
    et0Mm: et0.et0Mm,
    kc: kc.kc,
    etcMm,
    tawMm,
    storedMm,
    madMm,
    deficitMm,
    shouldIrrigate,
    netMm,
    grossMm,
    litres,
    minutes,
    flowLpm,
    reason,
    method: et0.method,
    warnings,
    weather,
    netLitres,
    netMinutes,
    efficiency,
    probeFraction: probeDerived ? round(probe as number, 4) : null,
    probeDerived,
    tawSource: "soil-card",
    daysUntilStress: daysUntilStress(storedMm, madMm, etcMm),
    kcSource: kc.source,
    kcRaw: kc.source === "ndvi" ? round(kc.kc, 3) : null,
    kcClamped: Boolean(kc.warning),
  };
}

/**
 * Build a consistent demo starting state: pick the probe fraction that yields
 * exactly the target storage, so the dashboard's probe % and its millimetres
 * agree with each other and with the document's worked example.
 */
export function seedProbeForStorage(
  plot: Pick<Plot, "soilType" | "rootZoneMm">,
  targetStorageMm: number,
): number {
  return round(
    probeFractionFromAvailableWater(targetStorageMm, soilByName(plot.soilType), plot.rootZoneMm),
    4,
  );
}

/** Storage that the probe reading implies, mm. */
export function storageFromProbe(
  probeFraction: number,
  soilType: string,
  rootZoneMm: number,
): number {
  return round(
    availableWaterFromProbe(probeFraction, soilByName(soilType), rootZoneMm),
    1,
  );
}

/**
 * Water depth added by a measured pour. Used by the live demo: 2 L onto a
 * 0.02 ha plot is 0.1 mm — invisible. The demo cup is a *lysimeter proxy*,
 * so the dashboard instead converts the operator's pour into a probe delta
 * and reports the delta, not a fake field-scale depth.
 */
export function pourDeltaFraction(litres: number, cupAreaCm2 = 180): number {
  // 1 L over 180 cm² = 55.6 mm of depth in the cup.
  const depthMm = (litres * 1000) / cupAreaCm2 / 10;
  return round(depthMm / 300, 4); // 300 mm of cup depth = full probe span
}

export function kcTableFor(crop: Plot["crop"]): number {
  return kcForStage(crop, "mid", 0.5);
}
