/**
 * Season ledger — arithmetic over recorded demo data only.
 *
 * Nothing here is a forecast or a measurement. Water comes from the store's
 * recorded irrigation events, rainfall from the seeded weather profile, and
 * yield from a season record that genuinely exists. Where a figure does not
 * exist, the field is null and a note says so; no figure is inferred.
 */

import type { Plot, Season } from "../types";
import { currentMspForCrop } from "./data";
import type { SeasonLedger } from "./types";

export interface LedgerWaterEvent {
  litres: number;
}

export interface LedgerWaterTotals {
  count: number;
  litres: number;
}

export interface LedgerInput {
  plot: Pick<Plot, "id" | "crop" | "areaHa">;
  seasons: readonly Season[];
  /** Recorded irrigation events for this plot only. */
  waterEvents?: readonly LedgerWaterEvent[];
  /** Uncapped node-filtered aggregate. Takes precedence over fallback event rows. */
  waterTotals?: LedgerWaterTotals;
  /** Seeded rainfall total, mm, or null when no weather record exists. */
  rainfallMm: number | null;
  /** What the rainfall figure covers, e.g. "7-day seeded demo window". */
  rainfallWindow: string;
}

/** Latest same-crop season record for this plot that carries a finite yield. */
function latestYieldSeason(plot: LedgerInput["plot"], seasons: readonly Season[]): Season | null {
  const withYield = seasons.filter(
    (season) =>
      season.plotId === plot.id &&
      season.crop === plot.crop &&
      typeof season.yieldTHa === "number" &&
      Number.isFinite(season.yieldTHa),
  );
  if (withYield.length === 0) return null;
  return withYield.reduce((best, current) => {
    const bestDate = best.harvestDate ?? best.sowingDate;
    const currentDate = current.harvestDate ?? current.sowingDate;
    return currentDate > bestDate ? current : best;
  });
}

export function buildSeasonLedger(input: LedgerInput): SeasonLedger {
  const { plot } = input;
  const events = input.waterEvents ?? [];
  const waterLitres = round(
    input.waterTotals?.litres ?? events.reduce((sum, event) => sum + (Number.isFinite(event.litres) ? event.litres : 0), 0),
    1,
  );
  const irrigationEvents = input.waterTotals?.count ?? events.length;

  const yieldSeason = latestYieldSeason(plot, input.seasons);
  const yieldTHa = yieldSeason?.yieldTHa ?? null;
  const mspRow = currentMspForCrop(plot.crop);
  const mspPerQuintalInr = mspRow?.mspPerQuintalInr ?? null;

  let estimatedRevenueAtMspInr: number | null = null;
  if (yieldTHa !== null && mspPerQuintalInr !== null) {
    // t/ha × ha = tonnes; × 1000 = kg; ÷ 100 = quintals; × ₹/quintal = ₹.
    estimatedRevenueAtMspInr = round((yieldTHa * plot.areaHa * 1000 * mspPerQuintalInr) / 100, 2);
  }

  const notes: string[] = [];

  if (mspRow) {
    notes.push(
      `MSP used: ${mspRow.cropLabel}, ${mspRow.season}, ₹${mspRow.mspPerQuintalInr} per quintal ` +
        `(announced ${mspRow.announcedOn}, ${mspRow.source}). ` +
        `This is the ${mspRow.cropYear} demo crop year price, not live or today's mandi price.`,
    );
  } else {
    notes.push(`No MSP row in this snapshot covers ${plot.crop}.`);
  }

  notes.push(
    "Revenue estimate formula: yieldTHa × areaHa × 1000 kg/t ÷ 100 kg/quintal × MSP ₹/quintal. " +
       "It is an arithmetic illustration at the MSP, not a price forecast or a payment. " +
       "It combines the latest same-crop recorded yield with the selected plot area and the demo crop-year MSP, not a current-season forecast.",
  );

  if (yieldTHa !== null && yieldSeason) {
    notes.push(
      `Yield ${yieldTHa} t/ha is the recorded ${yieldSeason.crop} yield for season ${yieldSeason.id} ` +
        `(${yieldSeason.variety}, sown ${yieldSeason.sowingDate}, harvested ${yieldSeason.harvestDate ?? "date not recorded"}). ` +
        "It is last season's record, not an estimate for the current crop.",
    );
  } else {
    notes.push("no yield recorded for this plot — no revenue estimate");
    notes.push(`No compatible ${plot.crop} yield is recorded; another crop's yield is never substituted.`);
  }

  if (irrigationEvents === 0) {
    notes.push(
      "No irrigation event is recorded for this plot in the demo store, so water applied is 0 L. " +
        "This is an empty record, not a measured zero.",
    );
  } else {
    notes.push(
      `${irrigationEvents} recorded irrigation event(s), ${waterLitres} L total, from the demo store. ` +
        "These are recorded/proxy estimated or virtual event quantities, not measured water application. " +
        "The total covers all recorded store history for this plot, not necessarily the yield season.",
    );
  }

  if (input.rainfallMm !== null) {
    notes.push(
      `Rainfall ${round(input.rainfallMm, 1)} mm is the seeded demo total for the ${input.rainfallWindow}; ` +
        "it is a synthetic scenario, not an IMD seasonal record.",
    );
  } else {
    notes.push("No weather record is available, so rainfall is not shown.");
  }

  notes.push("No input-cost record exists for this plot, so no input-cost figure is shown.");

  return {
    plotId: plot.id,
    crop: plot.crop,
    areaHa: plot.areaHa,
    irrigationEvents,
    waterLitres,
    waterWindow: "All recorded demo-store history for this plot; not a seasonal measurement",
    rainfallMm: input.rainfallMm === null ? null : round(input.rainfallMm, 1),
    rainfallWindow: input.rainfallWindow,
    yieldTHa,
    yieldSeasonId: yieldSeason?.id ?? null,
    yieldCrop: yieldSeason?.crop ?? null,
    yieldSeason: yieldSeason ? {
      id: yieldSeason.id,
      sowingDate: yieldSeason.sowingDate,
      harvestDate: yieldSeason.harvestDate ?? null,
    } : null,
    mspPerQuintalInr,
    mspSeason: mspRow?.season ?? null,
    mspCropYear: mspRow?.cropYear ?? null,
    estimatedRevenueAtMspInr,
    estimatedInputCostInr: null,
    carbon: {
      status: "not-estimated",
      note:
        "Not estimated. This prototype has no measured emission factor or activity data for the plot, " +
        "and no IPCC default is substituted for one.",
    },
    dataOrigin: "demo-synthetic",
    notes,
  };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
