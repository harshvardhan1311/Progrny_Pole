import { describe, expect, it } from "vitest";
import type {
  CommandState,
  FieldSnapshot,
  Plot,
  Pole,
  SoilCard,
  WaterDecision,
  WaterEvent,
} from "@/lib/types";
import {
  commandForNode,
  fmtAgo,
  fmtDateShort,
  guardAutoBody,
  guardDetectBody,
  guardStartBody,
  guardStopBody,
  latestDecision,
  leafVerdict,
  nodeIdForPlot,
  outputsActive,
  poleForPlot,
  remainingSeconds,
  spanText,
  valveState,
  waterHistoryFor,
  waterStateKey,
  waterStartBody,
  waterStopBody,
} from "./model";

const NOW = 1_000_000_000_000;

const SOIL: SoilCard = {
  sampledOn: "2025-11-02",
  pH: 7.4,
  ec: 0.31,
  organicCarbon: 0.62,
  nitrogen: 240,
  phosphorus: 18,
  potassium: 130,
  sulphur: 9,
  zinc: 0.72,
  iron: 4.5,
  copper: 0.4,
  manganese: 2.2,
  boron: 0.3,
};

function plot(overrides: Partial<Plot> = {}): Plot {
  return {
    id: "plot-a",
    name: "Plot A · North",
    farmer: "Ramesh Kumar",
    farmerHi: "रमेश कुमार",
    village: "Jammu",
    crop: "paddy",
    variety: "Pusa 1121",
    areaHa: 0.4,
    sowingDate: "2025-06-20",
    growthStage: "mid",
    soilType: "Loam",
    irrigationSource: "Canal",
    polygon: [],
    centroid: { x: 0, y: 0 },
    soilCard: SOIL,
    ndvi: 0.64,
    rootZoneMm: 600,
    tawMm: 140,
    storedMm: 92,
    controlStoredMm: 120,
    probeFraction: 0.62,
    language: "hi",
    poleId: "pole-1",
    hostCrop: false,
    ...overrides,
  };
}

function pole(overrides: Partial<Pole> = {}): Pole {
  return {
    id: "pole-1",
    nodeId: 1,
    plotId: "plot-a",
    name: "Pole 1",
    mode: "simulated",
    status: "offline",
    lastSeen: NOW - 60_000,
    firmware: "0.0.0-sim",
    batteryV: 12.4,
    rssi: -90,
    snr: 6,
    seq: 10,
    valve: "closed",
    valveUntil: null,
    siren: false,
    camera: false,
    sensors: ["soil15", "soil45"],
    ...overrides,
  };
}

function snapshot(overrides: Partial<FieldSnapshot> = {}): FieldSnapshot {
  return {
    now: NOW,
    plots: [plot()],
    poles: [pole()],
    latest: {},
    decisions: [],
    alerts: [],
    diagnoses: [],
    packets: [],
    weather: { daily: [], hourly: [], source: "test" },
    spray: [],
    farms: [],
    seasons: [],
    advice: [],
    commands: [],
    events: [],
    stats: { frames: 0, crcErrors: 0, droppedFrames: 0, startedAt: 0, lastFrameAt: null },
    ...overrides,
  };
}

function decision(overrides: Partial<WaterDecision> = {}): WaterDecision {
  return {
    plotId: "plot-a",
    timestamp: NOW - 60_000,
    et0Mm: 4.2,
    kc: 1.1,
    etcMm: 4.62,
    tawMm: 140,
    storedMm: 92,
    madMm: 98,
    deficitMm: 6,
    shouldIrrigate: true,
    netMm: 6,
    grossMm: 8,
    litres: 3200,
    minutes: 40,
    flowLpm: 80,
    reason: "stored water below the action threshold",
    method: "fao56",
    warnings: [],
    weather: {
      date: "2025-11-02",
      tMax: 29,
      tMin: 14,
      rhMax: 88,
      rhMin: 42,
      windMs: 1.4,
      windDirDeg: 270,
      rainMm: 0,
      rsMj: 16,
    },
    netLitres: 2400,
    netMinutes: 30,
    efficiency: 0.75,
    probeFraction: 0.62,
    probeDerived: true,
    tawSource: "probe",
    daysUntilStress: 1,
    kcSource: "stage-table",
    kcRaw: 1.12,
    kcClamped: false,
    ...overrides,
  };
}

describe("plot → pole mapping", () => {
  it("matches the pole record named by the plot", () => {
    const poles = [pole({ id: "pole-2", nodeId: 2, plotId: "plot-b" }), pole()];
    expect(poleForPlot(plot(), poles)?.id).toBe("pole-1");
  });

  it("falls back to a pole that points at the plot", () => {
    const orphan = plot({ poleId: "pole-9" });
    expect(poleForPlot(orphan, [pole({ id: "pole-3", nodeId: 3, plotId: "plot-a" })])?.nodeId).toBe(3);
  });

  it("returns null rather than inventing a node", () => {
    expect(poleForPlot(plot(), [])).toBeNull();
    expect(nodeIdForPlot(null, [pole()])).toBeNull();
    expect(
      nodeIdForPlot(plot({ poleId: "missing" }), [pole({ id: "other", plotId: "plot-b" })]),
    ).toBeNull();
  });

  it("derives the node from the snapshot, not a constant", () => {
    const third = plot({ id: "plot-c", poleId: "pole-3" });
    expect(nodeIdForPlot(third, [pole({ id: "pole-3", nodeId: 3, plotId: "plot-c" })])).toBe(3);
  });
});

describe("water command bodies", () => {
  it("rounds the recommended duration to two decimals", () => {
    expect(waterStartBody(2, 30.333333)).toEqual({ nodeId: 2, valve: "open", minutes: 30.33 });
  });

  it("rejects durations outside the gateway contract", () => {
    expect(() => waterStartBody(1, 0.1)).toThrow();
    expect(() => waterStartBody(1, 1441)).toThrow();
    expect(() => waterStartBody(1, Number.NaN)).toThrow();
  });

  it("closes the valve with no duration", () => {
    expect(waterStopBody(3)).toEqual({ nodeId: 3, valve: "close" });
  });
});

describe("deterrence command bodies", () => {
  it("builds a start body with both outputs", () => {
    expect(guardStartBody(2, { siren: true, strobe: true }, 20)).toEqual({
      nodeId: 2,
      action: "start",
      siren: true,
      strobe: true,
      seconds: 20,
    });
  });

  it("refuses a start with no output or a bad duration", () => {
    expect(() => guardStartBody(1, { siren: false, strobe: false }, 10)).toThrow();
    expect(() => guardStartBody(1, { siren: true, strobe: false }, 0)).toThrow();
    expect(() => guardStartBody(1, { siren: true, strobe: false }, 301)).toThrow();
    expect(() => guardStartBody(1, { siren: true, strobe: false }, 10.5)).toThrow();
  });

  it("builds stop, auto and simulated-detection bodies", () => {
    expect(guardStopBody(1)).toEqual({ nodeId: 1, action: "stop" });
    expect(guardAutoBody(1, true)).toEqual({ nodeId: 1, action: "auto", autoArmed: true });
    expect(guardDetectBody(1)).toEqual({ nodeId: 1, action: "detect-sim" });
  });
});

describe("valve and guard state", () => {
  const command: CommandState = {
    nodeId: 2,
    siren: false,
    valve: "open",
    water: true,
    updatedAt: NOW - 10_000,
    sirenUntil: null,
    valveUntil: NOW + 50_000,
  };

  it("reads an open valve from the gateway record", () => {
    expect(valveState(command, NOW)).toEqual({
      open: true,
      until: NOW + 50_000,
      remainingMs: 50_000,
      elapsedMs: 10_000,
    });
  });

  it("does not claim gateway closure from a local elapsed timer", () => {
    expect(valveState(command, NOW + 60_000)?.open).toBe(true);
    expect(valveState(command, NOW + 60_000)?.remainingMs).toBe(0);
  });

  it("treats a close command as closed", () => {
    expect(valveState({ ...command, valve: "close", valveUntil: null }, NOW)?.open).toBe(false);
  });

  it("finds a command only for the requested node", () => {
    expect(commandForNode(snapshot({ commands: [command] }), 2)?.nodeId).toBe(2);
    expect(commandForNode(snapshot({ commands: [command] }), 3)).toBeNull();
  });

  it("keeps the newest decision for a plot", () => {
    const older = decision({ timestamp: NOW - 120_000, netMinutes: 10 });
    const newer = decision({ timestamp: NOW - 30_000, netMinutes: 30 });
    expect(latestDecision(snapshot({ decisions: [older, newer] }), "plot-a")?.netMinutes).toBe(30);
    expect(latestDecision(snapshot({ decisions: [older] }), "plot-b")).toBeNull();
  });

  it("counts down in whole seconds and stops at zero", () => {
    const state = { nodeId: 1, siren: true, strobe: false, until: NOW + 12_400, pattern: "P1", mode: "manual" as const, autoArmed: false, updatedAt: NOW };
    expect(remainingSeconds(state, NOW)).toBe(13);
    expect(remainingSeconds(state, NOW + 20_000)).toBe(0);
    expect(remainingSeconds(null, NOW)).toBe(0);
    expect(outputsActive(state, NOW)).toBe(true);
    expect(outputsActive(state, NOW + 20_000)).toBe(false);
  });
});

describe("water history", () => {
  const events: WaterEvent[] = [
    { id: 1, nodeId: 2, timestamp: NOW - 3_000, litres: 1200, source: "virtual" },
    { id: 2, nodeId: 3, timestamp: NOW - 2_000, litres: 800, source: "real" },
    { id: 3, nodeId: 2, timestamp: NOW - 1_000, litres: 300, source: "real" },
  ];

  it("keeps only the pole's events, newest first", () => {
    expect(waterHistoryFor(events, 2).map((event) => event.id)).toEqual([3, 1]);
  });

  it("returns nothing without a node", () => {
    expect(waterHistoryFor(events, null)).toEqual([]);
  });
});

describe("localised text helpers", () => {
  it("uses Latin digits with localised month names", () => {
    expect(fmtDateShort("en", "2026-01-05")).toBe("5 Jan");
    expect(fmtDateShort("hi", "2026-01-05")).toContain("जन॰");
    expect(fmtDateShort("en", null)).toBe("—");
  });

  it("reports freshness from the snapshot clock", () => {
    expect(fmtAgo("en", NOW, null)).toBe("never");
    expect(fmtAgo("en", NOW, NOW - 5_000)).toBe("just now");
    expect(fmtAgo("en", NOW, NOW - 30_000)).toBe("30 s ago");
    expect(fmtAgo("en", NOW, NOW - 90_000)).toBe("1 min ago");
    expect(fmtAgo("en", NOW, NOW - 2 * 3_600_000)).toBe("2 h ago");
    expect(fmtAgo("en", NOW, NOW - 2 * 86_400_000)).toBe("2 d ago");
  });

  it("formats durations with canonical units", () => {
    expect(spanText(42_000)).toBe("42 s");
    expect(spanText(65_000)).toBe("1 min 05 s");
    expect(spanText(3_600_000)).toBe("1 h 00 min");
    expect(spanText(-5)).toBe("0 s");
  });

  it("classifies a leaf result honestly", () => {
    expect(leafVerdict(false, 3)).toBe("accepted");
    expect(leafVerdict(true, 3)).toBe("uncertain");
    expect(leafVerdict(false, 6)).toBe("not-leaf");
  });
});

describe("water status line", () => {
  const command = (patch: Record<string, unknown>) =>
    ({ nodeId: 3, siren: false, valve: null, water: false, updatedAt: 0, ...patch }) as never;

  it("treats a never-commanded valve as known closed, not unknown", () => {
    const c = command({});
    expect(waterStateKey(c, valveState(c, NOW))).toBe("safety.valveNotCommanded");
  });

  it("reports a recorded close, an open run and its elapsed timer separately", () => {
    const closed = command({ valve: "close", updatedAt: NOW - 1000 });
    expect(waterStateKey(closed, valveState(closed, NOW))).toBe("safety.valveClosed");

    const open = command({ valve: "open", valveUntil: NOW + 60_000, updatedAt: NOW - 1000 });
    expect(waterStateKey(open, valveState(open, NOW))).toBe("water.scheduledNotDelivered");

    const elapsed = command({ valve: "open", valveUntil: NOW - 1, updatedAt: NOW - 60_000 });
    expect(waterStateKey(elapsed, valveState(elapsed, NOW))).toBe("safety.awaitingClosure");
  });

  it("only says unknown when there is no command record at all", () => {
    expect(waterStateKey(null, null)).toBe("state.unknown");
  });
});
