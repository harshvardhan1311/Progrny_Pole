/**
 * Soil-test crop response (STCR) fertiliser arithmetic.
 *
 * Target-yield equations of the form  FN = a·Y − b·SN  are the basis of the
 * STCR approach used by Indian soil-testing laboratories. The coefficients
 * below are indicative values for the Jammu sub-tropics; they are labelled as
 * indicative in the UI and are not a substitute for a laboratory prescription.
 */

import type { Crop, SoilCard } from "../types";

export interface StcrCoefficients {
  /** quintal/ha yield target unit. */
  aN: number;
  bN: number;
  aP: number;
  bP: number;
  aK: number;
  bK: number;
}

export const STCR: Record<Crop, StcrCoefficients> = {
  wheat: { aN: 5.83, bN: 0.29, aP: 2.15, bP: 0.55, aK: 1.5, bK: 0.12 },
  paddy: { aN: 5.0, bN: 0.26, aP: 2.4, bP: 0.6, aK: 1.7, bK: 0.14 },
  mustard: { aN: 6.2, bN: 0.3, aP: 2.0, bP: 0.5, aK: 1.3, bK: 0.1 },
};

export interface FertiliserRecommendation {
  crop: Crop;
  targetYieldQHa: number;
  nKgHa: number;
  p2o5KgHa: number;
  k2oKgHa: number;
  nKgPlot: number;
  p2o5KgPlot: number;
  k2oKgPlot: number;
  ureaKgPlot: number;
  dapKgPlot: number;
  mopKgPlot: number;
  splitPlan: { stage: string; share: number; ureaKgPlot: number }[];
  notes: string[];
}

/**
 * @param targetYieldQHa Desired grain yield, quintals per hectare.
 * @param areaHa Plot area, hectares.
 */
export function fertiliserRecommendation(
  soil: SoilCard,
  crop: Crop,
  targetYieldQHa: number,
  areaHa: number,
): FertiliserRecommendation {
  const c = STCR[crop];
  const nKgHa = Math.max(0, c.aN * targetYieldQHa - c.bN * soil.nitrogen);
  const pKgHa = Math.max(0, c.aP * targetYieldQHa - c.bP * soil.phosphorus);
  const kKgHa = Math.max(0, c.aK * targetYieldQHa - c.bK * soil.potassium);

  const nKgPlot = nKgHa * areaHa;
  const pKgPlot = pKgHa * areaHa;
  const kKgPlot = kKgHa * areaHa;

  // Urea 46% N, DAP 46% P2O5 + 18% N, MOP 60% K2O.
  const ureaKgPlot = nKgPlot / 0.46;
  const dapKgPlot = pKgPlot / 0.46;
  const mopKgPlot = kKgPlot / 0.6;
  const dapN = dapKgPlot * 0.18;
  const ureaAfterDap = Math.max(0, (nKgPlot - dapN) / 0.46);

  const notes: string[] = [
    "Indicative STCR coefficients for the Jammu sub-tropics — confirm with a soil-test laboratory prescription.",
  ];
  if (soil.organicCarbon < 0.5) {
    notes.push(`Organic carbon ${soil.organicCarbon}% is low; add 5 t/ha FYM to protect the response.`);
  }
  if (soil.zinc < 0.6) {
    notes.push(`Zinc ${soil.zinc} ppm is deficient; apply 25 kg/ha zinc sulphate at sowing.`);
  }
  if (soil.pH > 8.2) {
    notes.push(`pH ${soil.pH} is alkaline; use gypsum and prefer DAP over single superphosphate.`);
  }

  return {
    crop,
    targetYieldQHa,
    nKgHa: round(nKgHa, 1),
    p2o5KgHa: round(pKgHa, 1),
    k2oKgHa: round(kKgHa, 1),
    nKgPlot: round(nKgPlot, 2),
    p2o5KgPlot: round(pKgPlot, 2),
    k2oKgPlot: round(kKgPlot, 2),
    ureaKgPlot: round(ureaAfterDap, 2),
    dapKgPlot: round(dapKgPlot, 2),
    mopKgPlot: round(mopKgPlot, 2),
    splitPlan: [
      { stage: "Basal (sowing)", share: 0.5, ureaKgPlot: round(ureaAfterDap * 0.5, 2) },
      { stage: "First irrigation (CRI)", share: 0.25, ureaKgPlot: round(ureaAfterDap * 0.25, 2) },
      { stage: "Second irrigation", share: 0.25, ureaKgPlot: round(ureaAfterDap * 0.25, 2) },
    ],
    notes,
  };
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
