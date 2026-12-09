import { describe, expect, it } from "vitest";
import type { DailyWeather, HourlyWeather, Plot, SoilCard } from "../types";
import {
  availableWaterFromProbe,
  circleBaseline,
  downwindBearing,
  ellipseRadius,
  fertiliserRecommendation,
  hargreavesEt0,
  irrigationDecision,
  kcFromNdvi,
  managementAllowedDepletion,
  maxFramesPerHour,
  penmanMonteith,
  probeFractionFromAvailableWater,
  resolveKc,
  scoreSprayHours,
  simulateSeason,
  soilByName,
  sprayWindows,
  tierForExposure,
  timeOnAir,
  toaTable,
  totalAvailableWater,
  windEllipse,
} from "./index";

const soilCard: SoilCard = {
  sampledOn: "2026-10-12",
  pH: 7.8,
  ec: 0.24,
  organicCarbon: 0.46,
  nitrogen: 168,
  phosphorus: 14,
  potassium: 132,
  sulphur: 9.4,
  zinc: 0.52,
  iron: 4.6,
  copper: 1.1,
  manganese: 6.2,
  boron: 0.4,
};

function makePlot(overrides: Partial<Plot> = {}): Plot {
  return {
    id: "plot-a",
    name: "Plot A",
    farmer: "Rekha Devi",
    farmerHi: "रेखा देवी",
    village: "Jammu",
    crop: "wheat",
    variety: "HD-3086",
    areaHa: 0.02,
    sowingDate: "2026-11-05",
    growthStage: "development",
    soilType: "loam",
    irrigationSource: "borewell",
    polygon: [
      { x: 260, y: 280 },
      { x: 350, y: 280 },
      { x: 350, y: 370 },
      { x: 260, y: 370 },
    ],
    centroid: { x: 305, y: 325 },
    soilCard,
    ndvi: 0.28,
    rootZoneMm: 600,
    tawMm: 90,
    storedMm: 41,
    controlStoredMm: 62,
    probeFraction: null,
    language: "hi",
    poleId: "pole-1",
    hostCrop: true,
    ...overrides,
  };
}

const mayDay: DailyWeather = {
  date: "2026-05-15",
  tMax: 38,
  tMin: 22,
  rhMax: 60,
  rhMin: 25,
  windMs: 3,
  windDirDeg: 315,
  rainMm: 0,
  rsMj: 24,
};

describe("FAO-56 reference evapotranspiration", () => {
  it("returns a plausible summer ET0 for Jammu", () => {
    const result = penmanMonteith(mayDay);
    expect(result.method).toBe("fao56");
    expect(result.et0Mm).toBeGreaterThan(4);
    expect(result.et0Mm).toBeLessThan(11);
    expect(result.parts.vpd).toBeGreaterThan(1);
    expect(result.parts.rn).toBeGreaterThan(0);
  });

  it("falls back to Hargreaves when radiation is missing", () => {
    const result = penmanMonteith({ ...mayDay, rsMj: undefined });
    expect(result.method).toBe("hargreaves");
    expect(result.et0Mm).toBeGreaterThan(2);
    expect(result.warnings.join(" ")).toMatch(/Hargreaves/);
  });

  it("Hargreaves agrees with Penman–Monteith within a sane band", () => {
    const pm = penmanMonteith(mayDay).et0Mm;
    const hg = hargreavesEt0(mayDay);
    expect(Math.abs(pm - hg)).toBeLessThan(3.5);
  });

  it("never returns a negative ET0", () => {
    const result = penmanMonteith({ ...mayDay, tMax: 2, tMin: -6, rsMj: 4 });
    expect(result.et0Mm).toBeGreaterThanOrEqual(0);
  });
});

describe("soil water", () => {
  it("derives 90 mm of available water for loam at 600 mm root depth", () => {
    expect(totalAvailableWater(soilByName("loam"), 600)).toBeCloseTo(90, 5);
    expect(managementAllowedDepletion(90, 0.5)).toBeCloseTo(45, 5);
  });

  it("round-trips probe fraction and available water", () => {
    const soil = soilByName("loam");
    const fraction = probeFractionFromAvailableWater(41, soil, 600);
    expect(availableWaterFromProbe(fraction, soil, 600)).toBeCloseTo(41, 1);
  });

  it("clamps storage to the root zone capacity", () => {
    const soil = soilByName("loam");
    expect(availableWaterFromProbe(1, soil, 600)).toBeCloseTo(90, 5);
    expect(availableWaterFromProbe(0, soil, 600)).toBeCloseTo(0, 5);
  });
});

describe("Kc from NDVI", () => {
  it("keeps a mid-range NDVI inside the FAO-56 envelope", () => {
    const kc = kcFromNdvi(0.28);
    expect(kc.clamped).toBe(false);
    expect(kc.kc).toBeCloseTo(1.107, 2);
    expect(kc.warning).toBeNull();
  });

  it("reports and clamps the published equation's out-of-range output", () => {
    const kc = kcFromNdvi(0.62);
    expect(kc.raw).toBeCloseTo(2.877, 2);
    expect(kc.kc).toBe(1.3);
    expect(kc.clamped).toBe(true);
    expect(kc.warning).toMatch(/outside the FAO-56 envelope/);
  });

  it("falls back to the stage table instead of a clamped extrapolation", () => {
    const resolved = resolveKc("wheat", "mid", 0.62);
    expect(resolved.source).toBe("stage-table");
    expect(resolved.kc).toBe(1.15);
    expect(resolved.warning).toBeTruthy();
  });
});

describe("irrigation decision", () => {
  it("reproduces the document's worked example: 4 mm, 800 L, 40 min", () => {
    const plot = makePlot();
    const probe = probeFractionFromAvailableWater(41, soilByName("loam"), 600);
    const d = irrigationDecision({ plot, weather: mayDay, probeFraction: probe });

    expect(d.storedMm).toBeCloseTo(41, 1);
    expect(d.madMm).toBe(45);
    expect(d.deficitMm).toBeCloseTo(4, 1);
    expect(d.shouldIrrigate).toBe(true);
    expect(d.netLitres).toBe(800);
    expect(d.netMinutes).toBe(40);
    expect(d.litres).toBe(888);
    expect(d.minutes).toBe(44.4);
    expect(d.etcMm).toBeGreaterThan(0);
  });

  it("flips to hold after the soil is wetted above the threshold", () => {
    const plot = makePlot();
    const probe = probeFractionFromAvailableWater(68, soilByName("loam"), 600);
    const d = irrigationDecision({ plot, weather: mayDay, probeFraction: probe });
    expect(d.storedMm).toBeGreaterThan(d.madMm);
    expect(d.shouldIrrigate).toBe(false);
    expect(d.netLitres).toBe(0);
    expect(d.reason).toMatch(/Hold irrigation/);
  });

  it("warns when no probe is fitted rather than inventing a measurement", () => {
    const d = irrigationDecision({ plot: makePlot(), weather: mayDay, probeFraction: null });
    expect(d.probeDerived).toBe(false);
    expect(d.warnings.join(" ")).toMatch(/Probe not fitted/);
  });

  it("scales litres with plot area", () => {
    const small = irrigationDecision({
      plot: makePlot({ areaHa: 0.02 }),
      weather: mayDay,
      probeFraction: probeFractionFromAvailableWater(41, soilByName("loam"), 600),
    });
    const large = irrigationDecision({
      plot: makePlot({ areaHa: 0.2 }),
      weather: mayDay,
      probeFraction: probeFractionFromAvailableWater(41, soilByName("loam"), 600),
    });
    expect(large.netLitres / small.netLitres).toBeCloseTo(10, 5);
  });
});

describe("wind plume geometry", () => {
  it("turns a north-westerly wind into a south-easterly plume", () => {
    expect(downwindBearing(315)).toBe(135);
    expect(downwindBearing(90)).toBe(270);
    expect(downwindBearing(0)).toBe(180);
  });

  it("reaches downwind and not upwind", () => {
    const origin = { x: 300, y: 320 };
    const ellipse = windEllipse(origin, 315, 12);
    const downwindPoint = { x: 300 + 150 * Math.SQRT1_2, y: 320 + 150 * Math.SQRT1_2 };
    const upwindPoint = { x: 300 - 150 * Math.SQRT1_2, y: 320 - 150 * Math.SQRT1_2 };
    expect(ellipseRadius(downwindPoint, ellipse)).toBeLessThan(1);
    expect(ellipseRadius(upwindPoint, ellipse)).toBeGreaterThan(1);
  });

  it("stretches the plume as the wind strengthens", () => {
    const calm = windEllipse({ x: 300, y: 320 }, 315, 2);
    const strong = windEllipse({ x: 300, y: 320 }, 315, 16);
    expect(strong.rx).toBeGreaterThan(calm.rx);
  });

  it("is narrower than the circular baseline across the wind", () => {
    const ellipse = windEllipse({ x: 300, y: 320 }, 315, 12);
    const circle = circleBaseline({ x: 300, y: 320 });
    expect(ellipse.ry).toBeLessThan(circle.rx);
  });

  it("escalates to alert only inside the inner plume with moving air", () => {
    expect(tierForExposure(0.3, 10)).toBe("alert");
    expect(tierForExposure(0.3, 2)).toBe("watch");
    expect(tierForExposure(0.9, 10)).toBe("watch");
  });
});

describe("LoRa time on air", () => {
  it("reproduces the document's Table 8.1 at 50 bytes, 125 kHz", () => {
    const sf7 = timeOnAir({ sf: 7, bandwidthKhz: 125, payloadBytes: 50 }).totalMs;
    const sf12 = timeOnAir({ sf: 12, bandwidthKhz: 125, payloadBytes: 50 }).totalMs;
    expect(sf7).toBeCloseTo(97.5, 0);
    expect(sf12).toBeCloseTo(2302, 0);
  });

  it("increases monotonically with spreading factor", () => {
    const table = toaTable(50);
    for (let i = 1; i < table.length; i++) {
      expect(table[i].ms).toBeGreaterThan(table[i - 1].ms);
    }
  });

  it("computes the 1% duty-cycle frame budget", () => {
    expect(maxFramesPerHour(2302, 0.01)).toBe(15);
    expect(maxFramesPerHour(97.5, 0.01)).toBe(369);
  });
});

describe("spray windows", () => {
  const base: HourlyWeather = {
    time: "2026-12-02T07:00:00.000Z",
    tempC: 18,
    rh: 72,
    windKmh: 6,
    windDirDeg: 300,
    rainMm: 0,
    cloud: 40,
  };

  it("rejects an hour with rain", () => {
    const windows = sprayWindows([{ ...base, rainMm: 2.4 }]);
    expect(windows[0].verdict).toBe("avoid");
    expect(windows[0].reasons.join(" ")).toMatch(/Rain/);
  });

  it("rejects drift-risk wind", () => {
    const windows = sprayWindows([{ ...base, windKmh: 22 }]);
    expect(windows[0].verdict).toBe("avoid");
    expect(windows[0].reasons.join(" ")).toMatch(/drift/);
  });

  it("accepts a calm, humid morning", () => {
    const windows = sprayWindows([{ ...base }]);
    expect(windows[0].verdict).toBe("best");
    expect(windows[0].score).toBeGreaterThanOrEqual(75);
  });

  it("collapses identical consecutive hours into one window", () => {
    const windows = sprayWindows([
      { ...base, time: "2026-12-02T06:00:00.000Z" },
      { ...base, time: "2026-12-02T07:00:00.000Z" },
      { ...base, time: "2026-12-02T08:00:00.000Z" },
    ]);
    expect(windows).toHaveLength(1);
    expect(windows[0].start).toBe("2026-12-02T06:00:00.000Z");
    expect(windows[0].end).toBe("2026-12-02T08:00:00.000Z");
  });

  it("scores per-hour spray rules including 6-hour rain lookahead cleanly", () => {
    const hours: HourlyWeather[] = [
      { ...base, time: "2026-12-02T06:00:00.000Z", windKmh: 7 },
      { ...base, time: "2026-12-02T07:00:00.000Z", windKmh: 2 },
      { ...base, time: "2026-12-02T08:00:00.000Z", rainMm: 1.5 },
    ];
    const scored = scoreSprayHours(hours);
    expect(scored).toHaveLength(3);
    expect(scored[0].blocked).toBe(true);
    expect(scored[0].rainNext6h).toBeCloseTo(1.5, 2);
    expect(scored[0].reasons.join(" ")).toMatch(/Rain forecast within 6 h/);
    expect(scored[1].verdict).toBe("avoid");
    expect(scored[1].reasons.join(" ")).toMatch(/Wind below 3 km\/h/);
    expect(scored[2].verdict).toBe("avoid");
    expect(scored[2].reasons.join(" ")).toMatch(/Rain at the hour/);
  });
});

describe("STCR fertiliser", () => {
  it("returns positive, split-applied urea for a low-nitrogen soil", () => {
    const rec = fertiliserRecommendation(soilCard, "wheat", 45, 0.02);
    expect(rec.nKgHa).toBeGreaterThan(0);
    expect(rec.ureaKgPlot).toBeGreaterThan(0);
    expect(rec.splitPlan.reduce((s, p) => s + p.ureaKgPlot, 0)).toBeCloseTo(
      rec.ureaKgPlot,
      1,
    );
    expect(rec.notes.join(" ")).toMatch(/Indicative/);
  });
});

describe("season twin", () => {
  it("loses no water yield when supply meets demand", () => {
    const r = simulateSeason({ crop: "wheat", etcSeasonMm: 420, waterSupplyMm: 420 });
    expect(r.waterLossPct).toBe(0);
    expect(r.yieldTHa).toBeCloseTo(5.2, 1);
    expect(r.simulated).toBe(true);
  });

  it("penalises a deficit season", () => {
    const r = simulateSeason({ crop: "wheat", etcSeasonMm: 420, waterSupplyMm: 260 });
    expect(r.waterLossPct).toBeGreaterThan(10);
    expect(r.yieldTHa).toBeLessThan(5.2);
  });
});
