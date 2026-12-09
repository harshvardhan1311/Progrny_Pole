import { describe, expect, it, vi } from "vitest";
import {
  CURRENT_CROP_YEAR,
  MANDI_STATUS,
  MARKET_DISCLAIMER,
  MSP_ROWS,
  currentMspForCrop,
  mspRowsCurrentFirst,
} from "./data";
import { buildSeasonLedger } from "./ledger";
import type { Season } from "../types";

// Isolate persistence for route aggregation; pure ledger tests use real arithmetic.
vi.mock("@/lib/store", () => ({
  getCommands: () => [],
  listPlots: () => [{ id: "plot-a", crop: "wheat", areaHa: 0.02 }],
  listPoles: () => [
    { plotId: "plot-a", nodeId: 1 }, { plotId: "plot-a", nodeId: 2 },
    { plotId: "plot-a", nodeId: 1 }, { plotId: "other-plot", nodeId: 3 },
  ],
  listSeasons: () => [],
  getWeather: () => ({ daily: [{ rainMm: 3.5 }] }),
  waterEventsSince: () => Array.from({ length: 1000 }, () => ({ nodeId: 3, litres: 100 })),
  waterTotalsForNode: (nodeId: number) => nodeId === 1
    ? { count: 1201, litres: 12000 }
    : nodeId === 2 ? { count: 1, litres: 100 } : { count: 1000, litres: 100000 },
}));
import { GET } from "../../../app/api/market/route";

/** The eight rows of docs/SCHEME_FACTS.md, hard-coded independently. */
const EXPECTED: Record<string, { crop: string; grade: string | null; season: string; msp: number; announcedOn: string; source: string }> = {
  "paddy-common-kms-2025-26": { crop: "paddy", grade: "common", season: "KMS 2025-26", msp: 2369, announcedOn: "2025-05-28", source: "PIB release 2131983" },
  "paddy-gradea-kms-2025-26": { crop: "paddy", grade: "gradeA", season: "KMS 2025-26", msp: 2389, announcedOn: "2025-05-28", source: "PIB release 2131983" },
  "wheat-rms-2026-27": { crop: "wheat", grade: null, season: "RMS 2026-27", msp: 2585, announcedOn: "2025-10-01", source: "PIB release 2173567" },
  "mustard-rms-2026-27": { crop: "mustard", grade: null, season: "RMS 2026-27", msp: 6200, announcedOn: "2025-10-01", source: "PIB release 2173567" },
  "wheat-rms-2025-26": { crop: "wheat", grade: null, season: "RMS 2025-26", msp: 2425, announcedOn: "2024-10-16", source: "PIB release 2065309" },
  "mustard-rms-2025-26": { crop: "mustard", grade: null, season: "RMS 2025-26", msp: 5950, announcedOn: "2024-10-16", source: "PIB release 2065309" },
  "wheat-rms-2027-28": { crop: "wheat", grade: null, season: "RMS 2027-28", msp: 2610, announcedOn: "2026-09-30", source: "PIB release 2316941" },
  "mustard-rms-2027-28": { crop: "mustard", grade: null, season: "RMS 2027-28", msp: 6613, announcedOn: "2026-09-30", source: "PIB release 2316941" },
};

const SEASONS: Season[] = [
  {
    id: "season-a-2526",
    plotId: "plot-a",
    crop: "wheat",
    variety: "HD-3086",
    sowingDate: "2025-11-08",
    harvestDate: "2026-04-22",
    yieldTHa: 3.8,
    waterM3: 78,
    diseaseEvents: 1,
  },
  {
    id: "season-a-2627",
    plotId: "plot-a",
    crop: "wheat",
    variety: "HD-3086",
    sowingDate: "2026-11-05",
    diseaseEvents: 0,
  },
];

describe("msp table", () => {
  it("ships exactly the eight facts-doc rows with their exact values", () => {
    expect(MSP_ROWS).toHaveLength(8);
    for (const row of MSP_ROWS) {
      const expected = EXPECTED[row.id];
      expect(expected, `unexpected row ${row.id}`).toBeDefined();
      expect(row.mspPerQuintalInr).toBe(expected.msp);
      expect(row.crop).toBe(expected.crop);
      expect(row.grade).toBe(expected.grade);
      expect(row.season).toBe(expected.season);
      expect(row.announcedOn).toBe(expected.announcedOn);
      expect(row.source).toBe(expected.source);
    }
    expect(MSP_ROWS.map((row) => row.id).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it("carries paddy in both common and Grade 'A'", () => {
    const paddy = MSP_ROWS.filter((row) => row.crop === "paddy");
    expect(paddy.map((row) => row.grade).sort()).toEqual(["common", "gradeA"]);
    expect(paddy.find((row) => row.grade === "common")?.mspPerQuintalInr).toBe(2369);
    expect(paddy.find((row) => row.grade === "gradeA")?.mspPerQuintalInr).toBe(2389);
  });

  it("flags exactly the 2025-26 crop-year rows as current", () => {
    expect(CURRENT_CROP_YEAR).toBe("2025-26");
    const current = MSP_ROWS.filter((row) => row.isCurrentForCropYear).map((row) => row.id).sort();
    expect(current).toEqual([
      "mustard-rms-2026-27",
      "paddy-common-kms-2025-26",
      "paddy-gradea-kms-2025-26",
      "wheat-rms-2026-27",
    ]);
    // RMS 2027-28 is already announced, so the app must not call it current.
    expect(MSP_ROWS.find((row) => row.id === "wheat-rms-2027-28")?.isCurrentForCropYear).toBe(false);
  });

  it("puts current rows first, in facts-table order", () => {
    const sorted = mspRowsCurrentFirst();
    const firstNonCurrent = sorted.findIndex((row) => !row.isCurrentForCropYear);
    expect(firstNonCurrent).toBe(4);
    expect(sorted.slice(0, 4).every((row) => row.isCurrentForCropYear)).toBe(true);
    expect(sorted[0].id).toBe("paddy-common-kms-2025-26");
    expect(sorted.map((row) => row.id)).toEqual([
      "paddy-common-kms-2025-26",
      "paddy-gradea-kms-2025-26",
      "wheat-rms-2026-27",
      "mustard-rms-2026-27",
      "wheat-rms-2025-26",
      "mustard-rms-2025-26",
      "wheat-rms-2027-28",
      "mustard-rms-2027-28",
    ]);
  });

  it("picks the common grade for a paddy revenue estimate", () => {
    expect(currentMspForCrop("paddy")?.mspPerQuintalInr).toBe(2369);
    expect(currentMspForCrop("wheat")?.mspPerQuintalInr).toBe(2585);
    expect(currentMspForCrop("mustard")?.mspPerQuintalInr).toBe(6200);
  });

  it("gives every row a source and an official URL", () => {
    for (const row of MSP_ROWS) {
      expect(row.source.length).toBeGreaterThan(0);
      expect(row.url.startsWith("https://")).toBe(true);
      expect(row.unit).toBe("INR_PER_QUINTAL");
      expect(row.mspPerQuintalInr).toBeGreaterThan(0);
    }
  });
});

describe("mandi status", () => {
  it("is unavailable and contains zero price rows", () => {
    expect(MANDI_STATUS.status).toBe("unavailable");
    expect(MANDI_STATUS.source).toBe("Agmarknet");
    expect(MANDI_STATUS.url).toBe("https://agmarknet.gov.in");
    expect(MANDI_STATUS.rows).toHaveLength(0);
    expect(MANDI_STATUS.note.toLowerCase()).toContain("no mandi price was fetched");
  });

  it("has no price field to misread", () => {
    expect("modalPerQuintal" in MANDI_STATUS).toBe(false);
    expect(JSON.parse(JSON.stringify(MANDI_STATUS))).toEqual({
      status: "unavailable",
      source: "Agmarknet",
      url: "https://agmarknet.gov.in",
      note: MANDI_STATUS.note,
      rows: [],
    });
  });
});

describe("season ledger", () => {
  const plot = { id: "plot-a", crop: "wheat" as const, areaHa: 0.02 };

  it("returns null revenue with a note when no yield is recorded", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS.filter((season) => season.yieldTHa === undefined),
      waterEvents: [],
      rainfallMm: 7.6,
      rainfallWindow: "7-day seeded demo window (synthetic, not IMD)",
    });
    expect(ledger.yieldTHa).toBeNull();
    expect(ledger.yieldSeasonId).toBeNull();
    expect(ledger.estimatedRevenueAtMspInr).toBeNull();
    expect(ledger.notes).toContain("no yield recorded for this plot — no revenue estimate");
  });

  it("computes revenue from the recorded yield at the current MSP", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS,
      waterEvents: [{ litres: 800 }, { litres: 400 }],
      rainfallMm: 7.6,
      rainfallWindow: "7-day seeded demo window (synthetic, not IMD)",
    });
    // 3.8 t/ha × 0.02 ha × 1000 ÷ 100 × 2585 = 1964.6
    expect(ledger.yieldTHa).toBe(3.8);
    expect(ledger.yieldSeasonId).toBe("season-a-2526");
    expect(ledger.mspPerQuintalInr).toBe(2585);
    expect(ledger.mspSeason).toBe("RMS 2026-27");
    expect(ledger.estimatedRevenueAtMspInr).toBe(1964.6);
  });

  it("sums recorded events and reports their count once", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS,
      waterEvents: [{ litres: 800 }, { litres: 400 }, { litres: 12.5 }],
      rainfallMm: 7.6,
      rainfallWindow: "7-day seeded demo window (synthetic, not IMD)",
    });
    expect(ledger.irrigationEvents).toBe(3);
    expect(ledger.waterLitres).toBe(1212.5);
    expect(ledger.dataOrigin).toBe("demo-synthetic");
    // No net/gross split: one water figure only.
    expect(Object.keys(ledger).filter((key) => /net|gross/i.test(key))).toEqual([]);
  });

  it("does not value a previous wheat yield at the rotated mustard crop price", () => {
    const ledger = buildSeasonLedger({
      plot: { ...plot, crop: "mustard" }, seasons: SEASONS, waterEvents: [], rainfallMm: null, rainfallWindow: "none",
    });
    expect(ledger.yieldTHa).toBeNull();
    expect(ledger.yieldSeasonId).toBeNull();
    expect(ledger.yieldCrop).toBeNull();
    expect(ledger.yieldSeason).toBeNull();
    expect(ledger.estimatedRevenueAtMspInr).toBeNull();
  });

  it("selects the newest compatible crop yield, not a newer different crop", () => {
    const ledger = buildSeasonLedger({
      plot, seasons: [...SEASONS, { ...SEASONS[0], id: "mustard-newer", crop: "mustard", harvestDate: "2026-10-01", yieldTHa: 1.2 }],
      waterEvents: [], rainfallMm: null, rainfallWindow: "none",
    });
    expect(ledger.yieldTHa).toBe(3.8);
    expect(ledger.yieldCrop).toBe("wheat");
    expect(ledger.yieldSeason).toEqual({ id: "season-a-2526", sowingDate: "2025-11-08", harvestDate: "2026-04-22" });
    expect(ledger.notes.join(" ")).toContain("2025-26 demo crop year");
    expect(ledger.notes.join(" ")).toContain("not live");
  });

  it("uses uncapped filtered aggregate totals without adding fallback events twice", () => {
    const ledger = buildSeasonLedger({
      plot, seasons: SEASONS, waterEvents: [{ litres: 9 }],
      waterTotals: { count: 1201, litres: 12012.5 }, rainfallMm: null, rainfallWindow: "none",
    });
    expect(ledger.irrigationEvents).toBe(1201);
    expect(ledger.waterLitres).toBe(12012.5);
    expect(ledger.notes.join(" ")).toContain("estimated");
  });

  it("does not invent a carbon figure or an input cost", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS,
      waterEvents: [],
      rainfallMm: null,
      rainfallWindow: "none",
    });
    expect(ledger.carbon.status).toBe("not-estimated");
    expect(ledger.carbon.note.length).toBeGreaterThan(0);
    expect(ledger.estimatedInputCostInr).toBeNull();
    expect(ledger.rainfallMm).toBeNull();
  });

  it("states the revenue formula and units", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS,
      waterEvents: [],
      rainfallMm: 7.6,
      rainfallWindow: "7-day seeded demo window (synthetic, not IMD)",
    });
    const formula = ledger.notes.join(" ");
    expect(formula).toContain("yieldTHa × areaHa × 1000 kg/t ÷ 100 kg/quintal × MSP ₹/quintal");
    expect(formula).toContain("not a price forecast or a payment");
  });

  it("labels a zero-event record as empty, not measured", () => {
    const ledger = buildSeasonLedger({
      plot,
      seasons: SEASONS,
      waterEvents: [],
      rainfallMm: 7.6,
      rainfallWindow: "7-day seeded demo window (synthetic, not IMD)",
    });
    expect(ledger.waterLitres).toBe(0);
    expect(ledger.notes.join(" ")).toContain("empty record, not a measured zero");
  });

  it("keeps the disclaimer about MSP as a procurement price", () => {
    expect(MARKET_DISCLAIMER).toContain("not an entitlement");
    expect(MARKET_DISCLAIMER).toContain("purchase obligation");
  });
});

describe("market route water aggregation", () => {
  it("aggregates all records for distinct plot nodes, not the first global 1000 events", async () => {
    const response = await GET(new Request("http://localhost/api/market?plotId=plot-a"));
    const { ledger } = await response.json();
    expect(ledger.irrigationEvents).toBe(1202);
    expect(ledger.waterLitres).toBe(12100);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
