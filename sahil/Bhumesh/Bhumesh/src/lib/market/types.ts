/**
 * Market and season ledger — types.
 *
 * MSP rows are official and dated. The mandi feed was not fetched in this
 * build, so `MandiStatus` has no price rows at all rather than illustrative
 * ones. Money and quantities carry their unit in the field name.
 *
 * Types live in this module (rather than the shared `src/lib/types.ts`) so the
 * market work can land without touching files other agents are editing.
 */

import type { Crop } from "../types";

export type MspGrade = "common" | "gradeA" | null;

/** Crop year the price applies to. 2025-26 is the agricultural year in scope. */
export type MspCropYear = "2024-25" | "2025-26" | "2026-27";

/** Every monetary figure in this module is Indian rupees. */
export const MSP_UNIT = "INR_PER_QUINTAL";

export interface MspRow {
  id: string;
  crop: Crop;
  /** Display label as printed, e.g. "Paddy, Grade 'A'". */
  cropLabel: string;
  grade: MspGrade;
  /** Marketing season as printed, e.g. "KMS 2025-26" or "RMS 2026-27". */
  season: string;
  /** Crop year the price is for, e.g. "2025-26". */
  cropYear: MspCropYear;
  mspPerQuintalInr: number;
  unit: typeof MSP_UNIT;
  /** Cabinet / PIB announcement date, ISO. */
  announcedOn: string;
  source: string;
  url: string;
  /** True when the row covers the 2025-26 agricultural year. */
  isCurrentForCropYear: boolean;
}

/**
 * No mandi price was fetched. `rows` is an empty tuple type so a caller cannot
 * accidentally append an invented price row.
 */
export type NoMandiRows = readonly [];

export interface MandiStatus {
  status: "unavailable";
  source: "Agmarknet";
  url: string;
  note: string;
  rows: NoMandiRows;
}

export interface SeasonLedger {
  plotId: string;
  crop: Crop;
  areaHa: number;
  /** Count of recorded irrigation events for this plot. */
  irrigationEvents: number;
  /** Sum of recorded/proxy event quantities, litres; not a measured water total. */
  waterLitres: number;
  /** Store history is not constrained to the yield season. */
  waterWindow: string;
  /** Seeded demo rainfall total, mm, or null when no weather record exists. */
  rainfallMm: number | null;
  /** What the rainfall number actually covers. */
  rainfallWindow: string;
  /** Recorded yield, t/ha, only for this plot AND the selected crop. */
  yieldTHa: number | null;
  /** Which season record the yield came from. */
  yieldSeasonId: string | null;
  yieldCrop: Crop | null;
  yieldSeason: { id: string; sowingDate: string; harvestDate: string | null } | null;
  mspPerQuintalInr: number | null;
  mspSeason: string | null;
  mspCropYear: MspCropYear | null;
  /** yieldTHa × areaHa × 1000 ÷ 100 × MSP. Null when no yield is recorded. */
  estimatedRevenueAtMspInr: number | null;
  /** No input-cost record exists for a demo plot; never invented. */
  estimatedInputCostInr: null;
  carbon: { status: "not-estimated"; note: string };
  /** All ledger inputs are seeded or emulated, never a live field measurement. */
  dataOrigin: "demo-synthetic";
  notes: string[];
}
