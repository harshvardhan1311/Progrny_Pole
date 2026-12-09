/**
 * Soil water bookkeeping.
 *
 * The pole's probe reports a *relative* wetness fraction between air-dry and
 * saturated soil. That is not volumetric water content, and we do not pretend
 * it is. We map it through the soil's measured porosity to an estimated
 * volumetric content, then convert to millimetres of water in the root zone.
 *
 * The mapping is stated in the UI next to every probe-derived number.
 */

export interface SoilHydraulics {
  /** Residual water content, m3/m3. */
  thetaR: number;
  /** Saturated water content (porosity), m3/m3. */
  thetaS: number;
  /** Wilting point, m3/m3. */
  thetaWP: number;
  /** Field capacity, m3/m3. */
  thetaFC: number;
  /** Infiltration rate, mm/h — used to size irrigation sets. */
  infiltrationMmH: number;
}

export const SOILS: Record<string, SoilHydraulics> = {
  "sandy loam": {
    thetaR: 0.045,
    thetaS: 0.435,
    thetaWP: 0.1,
    thetaFC: 0.22,
    infiltrationMmH: 25,
  },
  loam: {
    thetaR: 0.05,
    thetaS: 0.45,
    thetaWP: 0.15,
    thetaFC: 0.3,
    infiltrationMmH: 15,
  },
  "silt loam": {
    thetaR: 0.05,
    thetaS: 0.47,
    thetaWP: 0.13,
    thetaFC: 0.31,
    infiltrationMmH: 12,
  },
  "clay loam": {
    thetaR: 0.06,
    thetaS: 0.48,
    thetaWP: 0.19,
    thetaFC: 0.34,
    infiltrationMmH: 6,
  },
};

export function soilByName(name: string): SoilHydraulics {
  return SOILS[name.toLowerCase()] ?? SOILS.loam;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Total available water in the root zone, mm. */
export function totalAvailableWater(soil: SoilHydraulics, rootZoneMm: number): number {
  return Math.max(0, (soil.thetaFC - soil.thetaWP) * rootZoneMm);
}

/** Readily available water before stress, mm (FAO-56 p ≈ 0.5 for most crops). */
export function readilyAvailableWater(tawMm: number, depletionFraction = 0.5): number {
  return tawMm * depletionFraction;
}

/** Management-allowed depletion, mm. */
export function managementAllowedDepletion(tawMm: number, p = 0.5): number {
  return tawMm * p;
}

/**
 * Probe relative wetness (0 = air dry, 1 = saturated) → mm of plant-available
 * water in the root zone.
 */
export function availableWaterFromProbe(
  probeFraction: number,
  soil: SoilHydraulics,
  rootZoneMm: number,
): number {
  const f = clamp(probeFraction, 0, 1);
  const thetaV = soil.thetaR + f * (soil.thetaS - soil.thetaR);
  const taw = totalAvailableWater(soil, rootZoneMm);
  return clamp((thetaV - soil.thetaWP) * rootZoneMm, 0, taw);
}

/** Inverse of `availableWaterFromProbe` — used to seed consistent demo states. */
export function probeFractionFromAvailableWater(
  availableMm: number,
  soil: SoilHydraulics,
  rootZoneMm: number,
): number {
  const thetaV = availableMm / rootZoneMm + soil.thetaWP;
  return clamp((thetaV - soil.thetaR) / (soil.thetaS - soil.thetaR), 0, 1);
}

/** Estimated volumetric water content from the probe, m3/m3. */
export function volumetricFromProbe(
  probeFraction: number,
  soil: SoilHydraulics,
): number {
  const f = clamp(probeFraction, 0, 1);
  return soil.thetaR + f * (soil.thetaS - soil.thetaR);
}

export interface BalanceInput {
  storedMm: number;
  etcMm: number;
  rainMm?: number;
  irrigationMm?: number;
  tawMm: number;
  /** Cap on infiltration per day, mm — prevents a downpour from filling a cracked soil instantly. */
  infiltrationCapMm?: number;
}

export interface BalanceResult {
  storedMm: number;
  depletionMm: number;
  deepPercolationMm: number;
  runoffMm: number;
}

/** Single-day soil water balance, mm. */
export function soilWaterBalance(input: BalanceInput): BalanceResult {
  const { storedMm, etcMm, tawMm } = input;
  const rain = Math.max(0, input.rainMm ?? 0);
  const irrigation = Math.max(0, input.irrigationMm ?? 0);
  const cap = input.infiltrationCapMm ?? 60;
  const infiltrated = Math.min(rain + irrigation, cap);
  const runoff = Math.max(0, rain + irrigation - infiltrated);

  const afterEt = storedMm - Math.max(0, etcMm);
  const afterWater = afterEt + infiltrated;
  const stored = clamp(afterWater, 0, tawMm);

  return {
    storedMm: stored,
    depletionMm: tawMm - stored,
    deepPercolationMm: Math.max(0, afterWater - tawMm),
    runoffMm: runoff,
  };
}

/** Days until the crop reaches the stress threshold at the current ETc. */
export function daysUntilStress(
  storedMm: number,
  madMm: number,
  etcMm: number,
): number | null {
  if (etcMm <= 0) return null;
  if (storedMm <= madMm) return 0;
  return Math.max(0, Math.floor((storedMm - madMm) / etcMm));
}

/** Irrigation depth required to refill to field capacity, mm. */
export function refillDepth(storedMm: number, tawMm: number): number {
  return Math.max(0, tawMm - storedMm);
}
