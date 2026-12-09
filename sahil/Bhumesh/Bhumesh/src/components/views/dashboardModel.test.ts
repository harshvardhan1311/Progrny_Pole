import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldSnapshot, PacketRecord, Season, WaterDecision } from "@/lib/types";
import type { MarketGet, SchemesGet } from "@/components/farmer/services";
import type { SchemeMatch } from "@/lib/schemes/types";
import { GatewayError } from "@/components/farmer/safety";
import { ChartBox } from "./ChartBox";
import { GuardDashboardView } from "./GuardDashboardView";
import { SchemesDashboardView } from "./SchemesDashboardView";
import { MarketDashboardView } from "./MarketDashboardView";
import { ExpertQueueSection } from "./ExpertQueueSection";
import { IdentityView } from "./IdentityView";
import { PoleView } from "./PoleView";
import { WaterView as DashboardWaterView } from "./WaterView";
import { Overview } from "./Overview";
import { SprayView } from "./SprayView";
import {
  YieldSimulatorPanel,
  buildFieldDossierPayload,
  defaultEtcForCrop,
} from "./YieldSimulatorPanel";
import { FrameIngestPanel, formatPacketsCsv } from "./FrameIngestPanel";
import {
  activeFaultForNode,
  formatGatewayActionError,
  resolveBenchValveMinutes,
  runSimulatedPourChain,
} from "./dashboardActions";
import {
  DASHBOARD_VIEWS,
  buildActivityFeed,
  buildPacketSeries,
  buildSeasonChartSeries,
  formatNodeInventorySummary,
  readDashboardHash,
  soilNutrientStatus,
  syncPlotAndPole,
} from "./dashboardModel";

function makePacket(nodeId: number, seq: number, timestamp: number, soil15 = 44, battery = 3.92): PacketRecord {
  return {
    id: `pkt-${nodeId}-${seq}`,
    nodeId,
    seq,
    timestamp,
    bytes: 24,
    frameHex: "00 ".repeat(23) + "00",
    sf: 7,
    airtimeMs: 61.7,
    rssiDbm: -88,
    snrDb: 7.5,
    hopCount: 1,
    crcOk: true,
    decoded: {
      nodeId,
      seq,
      timestamp,
      soil15,
      soil45: 50,
      airTemp: 24,
      rh: 55,
      light: 420,
      soilTemp: 21,
      battery,
      rssi: -88,
      snr: 7.5,
      diseaseClass: 255,
      confidence: 0,
      flags: 0,
    },
  };
}

describe("dashboardModel helpers & ChartBox SSR", () => {
  it("resolves all 11 dashboard view hashes including spray, alerts-demo, guard, schemes, market", () => {
    expect(DASHBOARD_VIEWS.map((v) => v.id)).toEqual([
      "overview",
      "water",
      "spray",
      "guard",
      "diagnosis",
      "poles",
      "alerts",
      "packets",
      "identity",
      "schemes",
      "market",
    ]);
    expect(readDashboardHash("#spray")).toEqual({ view: "spray", demoMap: false });
    expect(readDashboardHash("#alerts-demo")).toEqual({ view: "alerts", demoMap: true });
    expect(readDashboardHash("#schemes")).toEqual({ view: "schemes", demoMap: false });
    expect(readDashboardHash("#guard")).toEqual({ view: "guard", demoMap: false });
    expect(readDashboardHash("#market")).toEqual({ view: "market", demoMap: false });
    expect(readDashboardHash("#unknown")).toEqual({ view: "overview", demoMap: false });
    expect(readDashboardHash("")).toEqual({ view: "overview", demoMap: false });
  });

  it("flags only the three grounded STCR thresholds for soil health bars", () => {
    expect(soilNutrientStatus("organicCarbon", 0.38)).toBe("low");
    expect(soilNutrientStatus("organicCarbon", 0.65)).toBe("neutral");
    expect(soilNutrientStatus("zinc", 0.41)).toBe("low");
    expect(soilNutrientStatus("zinc", 0.85)).toBe("neutral");
    expect(soilNutrientStatus("pH", 8.5)).toBe("high");
    expect(soilNutrientStatus("pH", 7.4)).toBe("neutral");
    expect(soilNutrientStatus("nitrogen", 120)).toBe("neutral");
    expect(soilNutrientStatus("potassium", 95)).toBe("neutral");
    expect(soilNutrientStatus("ec", 0.3)).toBe("neutral");
    expect(soilNutrientStatus("boron", 0.25)).toBe("neutral");
  });

  it("merges and filters live gateway activity streams newest-first", () => {
    const snap = {
      events: [
        { id: 1, timestamp: 2000, kind: "water", message: "Valve opened", nodeId: 1 },
        { id: 2, timestamp: 4000, kind: "guard", message: "Siren triggered", nodeId: 1 },
      ],
      packets: [makePacket(1, 10, 3000)],
    } as unknown as FieldSnapshot;

    const all = buildActivityFeed(snap, "all");
    expect(all.map((e) => e.ts)).toEqual([4000, 3000, 2000]);
    expect(buildActivityFeed(snap, "water").map((e) => e.kind)).toEqual(["water"]);
    expect(buildActivityFeed(snap, "guard").map((e) => e.kind)).toEqual(["guard"]);
    expect(buildActivityFeed(snap, "radio").map((e) => e.kind)).toEqual(["frame"]);
  });

  it("builds chronological node telemetry and seasonal chart series cleanly", () => {
    const packets = [makePacket(2, 12, 3000, 48, 3.9), makePacket(2, 11, 2000, 45, 3.88), makePacket(1, 5, 2500)];
    const series = buildPacketSeries(packets, 2);
    expect(series.length).toBe(2);
    expect(series[0].soil15).toBe(45);
    expect(series[1].soil15).toBe(48);

    const seasons: Season[] = [
      { id: "s1", plotId: "plot-a", crop: "wheat", variety: "HD-3086", sowingDate: "2025-11-05", harvestDate: "2026-04-14", yieldTHa: 4.1, waterM3: 180, diseaseEvents: 1 },
    ];
    expect(buildSeasonChartSeries(seasons)).toEqual([{ span: "2025–26", yieldTHa: 4.1, waterM3: 180 }]);
  });

  it("renders ChartBox SSR fallback cleanly at fixed height without ResponsiveContainer warnings", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChartBox, {
        height: 180,
        label: "Weekly ET0 chart",
        children: React.createElement("div", null, "chart"),
      }),
    );
    expect(html).toContain("height:180px");
    expect(html).toContain('aria-label="Weekly ET0 chart"');
  });
});

describe("dashboardActions safety & simulation chaining", () => {
  it("allows recommended irrigation on any pole and gates 2-minute manual bench tests to simulated poles", () => {
    const irrigate = { shouldIrrigate: true, netMinutes: 18 } as WaterDecision;
    const hold = { shouldIrrigate: false, netMinutes: 0 } as WaterDecision;

    expect(resolveBenchValveMinutes(irrigate, "live")).toEqual({ ok: true, minutes: 18, isBench: false });
    expect(resolveBenchValveMinutes(hold, "simulated")).toEqual({ ok: true, minutes: 2, isBench: true });
    expect(resolveBenchValveMinutes(hold, "live")).toEqual({
      ok: false,
      reason: "Manual bench test is restricted to simulated poles.",
    });
  });

  it("chains Pour +2 L with /api/sim/tick { steps: 14 } so moisture propagates immediately", async () => {
    const calls: { path: string; body: unknown }[] = [];
    await runSimulatedPourChain(
      async (path, body) => {
        calls.push({ path, body });
        return { ok: true };
      },
      2,
      2,
    );
    expect(calls).toEqual([
      { path: "/api/sim/water", body: { nodeId: 2, litres: 2, source: "virtual" } },
      { path: "/api/sim/tick", body: { steps: 14 } },
    ]);
  });

  it("identifies active unexpired faults per node and formats 409 stale-input messages cleanly", () => {
    const faults = [
      { nodeId: 1, kind: "packet-loss" as const, ts: 1000 },
      { nodeId: 2, kind: "gateway-offline" as const, ts: 18_000 },
      { nodeId: 2, kind: "none" as const, ts: 22_000 },
      { nodeId: 3, kind: "sensor-fail" as const, ts: 25_000 },
    ];
    expect(activeFaultForNode(faults, 2, 30_000)).toBeNull();
    expect(activeFaultForNode(faults, 3, 30_000)).toBe("sensor-fail");
    expect(activeFaultForNode(faults, 1, 50_000)).toBeNull();

    const err = new GatewayError("rejected", 409, "stale-input");
    expect(formatGatewayActionError(err)).toContain("stale");
    expect(formatGatewayActionError(err)).toContain("gateway-offline");
  });

  it("synchronizes plot and pole selections and summarizes node provenance concisely", () => {
    const plots = [
      { id: "plot-a", poleId: "pole-1" },
      { id: "plot-b", poleId: "pole-2" },
    ] as FieldSnapshot["plots"];
    const poles = [
      { id: "pole-1", plotId: "plot-a", mode: "simulated", status: "online" },
      { id: "pole-2", plotId: "plot-b", mode: "simulated", status: "online" },
    ] as FieldSnapshot["poles"];

    expect(syncPlotAndPole(plots, poles, "plot-b")).toEqual({ plotId: "plot-b", poleId: "pole-2" });
    expect(syncPlotAndPole(plots, poles, "missing")).toEqual({ plotId: "plot-a", poleId: "pole-1" });
    expect(formatNodeInventorySummary(poles)).toBe("0 connected ESP32 · 2 simulated twins");
  });
});

function makeDashboardSnapshot(): FieldSnapshot {
  return {
    now: 1_760_000_000_000,
    plots: [
      {
        id: "plot-a",
        poleId: "pole-1",
        name: "North terrace · wheat",
        farmer: "Baldev Raj",
        farmerHi: "बलदेव राज",
        village: "Jammu",
        crop: "wheat",
        areaHa: 0.45,
        variety: "HD-3086",
        growthStage: "development",
        sowingDate: "2025-11-08",
        soilType: "loam",
        irrigationSource: "canal",
        rootZoneMm: 90,
        storedMm: 54,
        tawMm: 90,
        ndvi: 0.62,
        language: "hi",
        centroid: { x: 200, y: 200 },
        polygon: [
          { x: 150, y: 150 },
          { x: 250, y: 150 },
          { x: 250, y: 250 },
        ],
        soilCard: {
          sampledOn: "2026-01-01",
          nitrogen: 185,
          phosphorus: 14,
          potassium: 140,
          organicCarbon: 0.42,
          zinc: 0.55,
          boron: 0.5,
          iron: 4.5,
          copper: 0.8,
          manganese: 3.1,
          pH: 8.3,
          ec: 0.4,
          sulphur: 12,
        },
      },
    ],
    farms: [],
    spray: [],
    advice: [],
    stats: { frames: 12, crcErrors: 0, droppedFrames: 0, lastFrameAt: 1_760_000_000_000 },
    poles: [
      {
        id: "pole-1",
        plotId: "plot-a",
        nodeId: 1,
        name: "Pole A1",
        mode: "simulated",
        status: "online",
        firmware: "software twin",
        batteryV: 3.94,
        rssi: -92,
        snr: 8.4,
        seq: 12,
        valve: "closed",
        valveUntil: null,
        siren: false,
        camera: true,
        sensors: ["soil15", "soil45", "valve"],
        lastSeen: 1_760_000_000_000,
      },
    ],
    latest: {},
    packets: [],
    commands: [],
    decisions: [],
    alerts: [],
    events: [],
    seasons: [
      {
        id: "rabi-2025",
        plotId: "plot-a",
        crop: "wheat",
        variety: "HD-3086",
        sowingDate: "2025-11-08",
        harvestDate: "2026-04-12",
        yieldTHa: 4.2,
        waterM3: 180,
        diseaseEvents: 0,
      },
    ],
    diagnoses: [
      {
        id: "diag-wait",
        plotId: "plot-a",
        timestamp: 1_759_999_000_000,
        classCode: 255,
        className: "I do not know",
        confidence: 0.41,
        abstained: true,
        oodScore: 0.52,
        top3: [{ classCode: 1, label: "Leaf blast", p: 0.41 }],
        latencyMs: 120,
        source: "gateway",
        imageRef: null,
        expertVerdict: null,
        expertNote: null,
      },
      {
        id: "diag-done",
        plotId: "plot-a",
        timestamp: 1_759_990_000_000,
        classCode: 1,
        className: "Leaf blast",
        confidence: 0.55,
        abstained: true,
        oodScore: 0.25,
        top3: [{ classCode: 1, label: "Leaf blast", p: 0.55 }],
        latencyMs: 95,
        source: "gateway",
        imageRef: null,
        expertVerdict: "confirmed: Leaf blast",
        expertNote: "Verified",
      },
      {
        id: "diag-confident",
        plotId: "plot-a",
        timestamp: 1_759_980_000_000,
        classCode: 0,
        className: "Healthy leaf",
        confidence: 0.94,
        abstained: false,
        oodScore: 0.05,
        top3: [{ classCode: 0, label: "Healthy leaf", p: 0.94 }],
        latencyMs: 88,
        source: "gateway",
        imageRef: null,
        expertVerdict: null,
        expertNote: null,
      },
    ],
    weather: {
      daily: [
        { date: "2026-11-28", rainMm: 0, tMax: 24, tMin: 11, rhMax: 78, rhMin: 40, windMs: 2.0, windDirDeg: 315, rsMj: 15 },
        { date: "2026-11-29", rainMm: 4.5, tMax: 22, tMin: 10, rhMax: 82, rhMin: 46, windMs: 2.4, windDirDeg: 310, rsMj: 13.5 },
      ],
    },
  } as unknown as FieldSnapshot;
}

describe("Task 4 dashboard views SSR & safety contracts", () => {
  it("GuardDashboardView keeps Stop outputs enabled even before gateway read completes", () => {
    const html = renderToStaticMarkup(
      React.createElement(GuardDashboardView, {
        snapshot: makeDashboardSnapshot(),
        selectedPlotId: "plot-a",
      }),
    );
    expect(html).toContain("Stop outputs");
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*Stop outputs/);
    expect(html).toContain("Siren");
    expect(html).toContain("Strobe");
    expect(html).toContain("Simulate motion");
  });

  it("SchemesDashboardView uses tri-state readiness wording without claiming Eligible", () => {
    const initialData: SchemesGet = {
      ok: true,
      snapshotDate: "2026-11-28",
      disclaimer: "Readiness check only based on handbook criteria.",
      gaps: ["Jammu notified PMFBY list unverified in local snapshot"],
      schemes: [
        {
          id: "pmkisan",
          name: "PM-KISAN",
          authority: "DA&FW",
          url: "https://pmkisan.gov.in/",
          summary: { en: "Income support checklist", hi: "आय सहायता", doi: "आय सहायता" },
          benefit: "₹6,000/year in three instalments",
          documents: ["Land record"],
          window: "continuous",
          windowNote: "Open year-round",
          stateGate: "not-required",
          stateGateNote: "Central portal",
          verified: "official",
          fetchedOn: "2026-11-28",
          deadline: null,
          notes: [],
        },
      ],
      questions: [
        {
          schemeId: "pmkisan",
          key: "landInOwnName",
          label: { en: "Cultivable land recorded in own name", hi: "भूमि", doi: "भूमि" },
        },
      ],
    };
    const initialMatches: SchemeMatch[] = [
      {
        schemeId: "pmkisan",
        verdict: "check",
        reasons: [{ key: "pmkisan.landInOwnName", weight: "required", kind: "answer", ok: null }],
        documents: ["Land record"],
        deadline: null,
        url: "https://pmkisan.gov.in/",
        fetchedOn: "2026-11-28",
        stale: false,
        notes: [],
      },
    ];
    const html = renderToStaticMarkup(
      React.createElement(SchemesDashboardView, {
        snapshot: makeDashboardSnapshot(),
        selectedPlotId: "plot-a",
        initialData,
        initialMatches,
      }),
    );
    expect(html).toContain("Readiness, not entitlement");
    expect(html).toContain("Yes");
    expect(html).toContain("No");
    expect(html).toContain("Unknown");
    expect(html).not.toMatch(/\beligible\b/i);
  });

  it("MarketDashboardView separates seasonal ledger and MSP rates from 7-day forecast", () => {
    const initialData: MarketGet = {
      ok: true,
      snapshotDate: "2026-11-28",
      disclaimer: "Synthetic season demo combined with gazetted MSP rates.",
      msp: [
        {
          id: "wheat-2025-26",
          crop: "wheat",
          cropLabel: "Wheat",
          grade: null,
          season: "Rabi",
          cropYear: "2025-26",
          mspPerQuintalInr: 2425,
          unit: "INR_PER_QUINTAL",
          announcedOn: "2024-10-16",
          source: "CACP",
          url: "https://cacp.dacnet.nic.in/",
          isCurrentForCropYear: true,
        },
      ],
      mandi: {
        status: "unavailable",
        source: "Agmarknet",
        url: "https://agmarknet.gov.in/",
        note: "Live mandi arrivals feed requires connectivity.",
        rows: [],
      },
      ledger: {
        plotId: "plot-a",
        crop: "wheat",
        areaHa: 0.45,
        irrigationEvents: 3,
        waterLitres: 4800,
        waterWindow: "Last 30 days",
        rainfallMm: 12.5,
        rainfallWindow: "Open-Meteo 7d",
        yieldTHa: 4.2,
        yieldSeasonId: "rabi-2025",
        yieldCrop: "wheat",
        yieldSeason: {
          id: "rabi-2025",
          sowingDate: "2025-11-08",
          harvestDate: "2026-04-12",
        },
        mspPerQuintalInr: 2425,
        mspSeason: "Rabi",
        mspCropYear: "2025-26",
        estimatedRevenueAtMspInr: 45833,
        estimatedInputCostInr: null,
        carbon: { status: "not-estimated", note: "No soil organic sampling timeseries recorded." },
        dataOrigin: "demo-synthetic",
        notes: [],
      },
    };
    const html = renderToStaticMarkup(
      React.createElement(MarketDashboardView, {
        snapshot: makeDashboardSnapshot(),
        selectedPlotId: "plot-a",
        initialData,
      }),
    );
    expect(html).toContain("Agmarknet unavailable");
    expect(html).toContain("Season ledger");
    expect(html).toContain("7-day weather forecast");
    expect(html).toContain("Not estimated");
  });

  it("ExpertQueueSection displays abstained waiting cases and excludes answered items from waiting queue", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExpertQueueSection, {
        snapshot: makeDashboardSnapshot(),
      }),
    );
    expect(html).toContain("1 waiting");
    expect(html).toContain("Record verdict");
    expect(html).toContain("confirmed: Leaf blast");
    expect(html).toContain("Healthy leaf");
  });
});

describe("Senior review regressions (Critical & Important)", () => {
  it("IdentityView withholds wheat-only CRI split timing on paddy and keeps waterM3 nullable", () => {
    const snap = makeDashboardSnapshot();
    snap.plots.push({
      id: "plot-c",
      poleId: "pole-3",
      name: "Lower paddy · Ghulam Nabi",
      farmer: "Ghulam Nabi",
      farmerHi: "गुलाम नबी",
      village: "Jammu",
      crop: "paddy",
      variety: "Pusa Basmati 1121",
      areaHa: 0.5,
      growthStage: "mid",
      sowingDate: "2026-06-25",
      soilType: "clay loam",
      irrigationSource: "canal",
      rootZoneMm: 100,
      storedMm: 45,
      tawMm: 100,
      centroid: { x: 400, y: 400 },
      polygon: [
        { x: 350, y: 350 },
        { x: 450, y: 350 },
        { x: 450, y: 450 },
      ],
      soilCard: {
        sampledOn: "2026-01-01",
        nitrogen: 185,
        phosphorus: 14,
        potassium: 140,
        organicCarbon: 0.42,
        zinc: 0.55,
        boron: 0.5,
        iron: 4.5,
        copper: 0.8,
        manganese: 3.1,
        pH: 8.3,
        ec: 0.4,
        sulphur: 12,
      },
      ndvi: 0.65,
      language: "hi",
    } as unknown as FieldSnapshot["plots"][number]);

    const paddyHtml = renderToStaticMarkup(
      React.createElement(IdentityView, {
        snapshot: snap,
        selectedPlotId: "plot-c",
        onSelectPlot: () => {},
      }),
    );
    expect(paddyHtml).not.toContain("First irrigation (CRI)");
    expect(paddyHtml).toContain("JK-JMU-");
    expect(paddyHtml).not.toContain("JK-BHW-");
    expect(paddyHtml.toLowerCase()).not.toContain("bhalwal");

    const noWaterSeries = buildSeasonChartSeries([
      {
        id: "s-null",
        plotId: "plot-a",
        crop: "wheat",
        variety: "HD-3086",
        sowingDate: "2025-11-05",
        diseaseEvents: 0,
      },
    ]);
    expect(noWaterSeries[0].waterM3).toBeNull();
  });

  it("Dashboard WaterView renders enabled Stop irrigation when pole is present even if decision is absent", () => {
    const snap = makeDashboardSnapshot();
    snap.decisions = [];
    const html = renderToStaticMarkup(
      React.createElement(DashboardWaterView, {
        snapshot: snap,
        selectedPlotId: "plot-a",
        onSelectPlot: () => {},
      }),
    );
    expect(html).toContain("Stop irrigation");
    expect(html).not.toMatch(/<button\b[^>]*\sdisabled(?:=|\s|>)[^>]*>[^<]*Stop irrigation/);
  });

  it("Overview derives simulated twins badge dynamically from snapshot.poles", () => {
    const snap = {
      ...makeDashboardSnapshot(),
      farms: [],
      spray: [],
      stats: { frames: 10, crcErrors: 0, droppedFrames: 0, lastFrameAt: 1_760_000_000_000 },
      latest: {},
    } as unknown as FieldSnapshot;
    const html = renderToStaticMarkup(
      React.createElement(Overview, {
        snapshot: snap,
        mode: "both",
        setMode: () => {},
        selectedPlotId: "plot-a",
        onSelectPlot: () => {},
      }),
    );
    expect(html).toContain("1 twins");
    expect(html).not.toContain("3 twins");
  });

  it("SchemesDashboardView leaves unanswered Unknown button unpressed and renders profile facts", () => {
    const initialData: SchemesGet = {
      ok: true,
      snapshotDate: "2026-11-28",
      disclaimer: "Readiness check only.",
      gaps: [],
      schemes: [
        {
          id: "pmfby",
          name: "PMFBY",
          authority: "GoI",
          url: "https://pmfby.gov.in/",
          summary: { en: "Crop insurance", hi: "बीमा", doi: "बीमा" },
          benefit: "Cover",
          documents: [],
          window: "seasonal",
          windowNote: "Kharif",
          stateGate: "unverified",
          stateGateNote: "Gate",
          verified: "proxy",
          fetchedOn: "2026-11-28",
          deadline: null,
          notes: [],
        },
      ],
      questions: [
        {
          schemeId: "pmfby",
          key: "notifiedCropForArea",
          label: { en: "Notified crop in UT list", hi: "फ़सल", doi: "फ़सल" },
        },
      ],
    };
    const initialMatches: SchemeMatch[] = [
      {
        schemeId: "pmfby",
        verdict: "check",
        reasons: [
          { key: "pmfby.notifiedCropForArea", weight: "required", kind: "answer", ok: null },
          { key: "pmfby.cropInSnapshot", weight: "required", kind: "profile", ok: true },
        ],
        documents: [],
        deadline: null,
        url: "https://pmfby.gov.in/",
        fetchedOn: "2026-11-28",
        stale: false,
        notes: [],
      },
    ];
    const html = renderToStaticMarkup(
      React.createElement(SchemesDashboardView, {
        snapshot: makeDashboardSnapshot(),
        selectedPlotId: "plot-a",
        initialData,
        initialMatches,
      }),
    );
    const unknownBtn = html.match(/<button\b[^>]*>Unknown<\/button>/)?.[0] ?? "";
    expect(unknownBtn).toContain('aria-pressed="false"');
    expect(html).toContain("Field facts");
  });

  it("SprayView, YieldSimulatorPanel, FrameIngestPanel, and Overview telemetry matrix render cleanly", () => {
    const snap = makeDashboardSnapshot();
    snap.weather = {
      source: "Synthetic Jammu weather",
      daily: [
        { date: "2026-11-28", tMax: 24, tMin: 11, rhMax: 78, rhMin: 40, windMs: 2.2, windDirDeg: 300, rainMm: 0, rsMj: 15 },
      ],
      hourly: [
        { time: "2026-11-28T06:00:00", tempC: 12, rh: 82, windKmh: 6, windDirDeg: 300, rainMm: 0, cloud: 20 },
        { time: "2026-11-28T13:00:00", tempC: 24, rh: 52, windKmh: 18, windDirDeg: 300, rainMm: 0, cloud: 15 },
      ],
    };

    const sprayHtml = renderToStaticMarkup(React.createElement(SprayView, { snapshot: snap }));
    expect(sprayHtml).toContain("24-hour spray planner");
    expect(sprayHtml).toContain("Wind above 15 km/h");

    expect(defaultEtcForCrop("wheat")).toBe(430);
    expect(defaultEtcForCrop("mustard")).toBe(310);
    expect(defaultEtcForCrop("paddy")).toBe(620);

    const plot = snap.plots[0];
    const simHtml = renderToStaticMarkup(
      React.createElement(YieldSimulatorPanel, { plot, seasons: snap.seasons }),
    );
    expect(simHtml).toContain("Simulated FAO-33 sensitivity");
    expect(simHtml).toContain("Water deficit");

    const dossier = buildFieldDossierPayload({
      plot,
      seasons: snap.seasons,
      advice: snap.advice,
      diagnoses: snap.diagnoses,
      waterSupplyMm: 350,
      heatDays: 1,
      diseasePressurePct: 10,
    });
    expect(dossier.fieldId).toMatch(/^JK-JMU-/);
    expect(dossier.fao33Simulation.crop).toBe("wheat");

    const ingestHtml = renderToStaticMarkup(
      React.createElement(FrameIngestPanel, { snapshot: snap }),
    );
    expect(ingestHtml).toContain("Send test twin frame");
    expect(ingestHtml).toContain("Verify gateway CRC rejection (422)");
    expect(ingestHtml).toContain("Download CSV Log");

    const csv = formatPacketsCsv([makePacket(1, 42, 1_760_000_000_000)]);
    expect(csv).toContain("timestamp,nodeId,seq,sf,airtimeMs,rssiDbm,snrDb,crcOk,frameHex");
    expect(csv).toContain(",1,42,7,61.7,-88,7.5,true,");

    const overviewHtml = renderToStaticMarkup(
      React.createElement(Overview, {
        snapshot: snap,
        mode: "both",
        setMode: () => {},
        selectedPlotId: "plot-a",
        onSelectPlot: () => {},
      }),
    );
    expect(overviewHtml).toContain("3D Terrain");
    expect(overviewHtml).toContain("Step +1 tick");
    expect(overviewHtml).toContain("Cross-plot telemetry matrix");
    expect(overviewHtml).toContain('tabindex="0"');

    // Important #3: PoleView remains usable even without a linked plot or defined latest map
    const sparseSnap = { ...snap, plots: [], latest: undefined as unknown as FieldSnapshot["latest"] };
    const sparsePoleHtml = renderToStaticMarkup(
      React.createElement(PoleView, {
        snapshot: sparseSnap,
        poleId: "pole-1",
        onPoleChange: () => {},
      }),
    );
    expect(sparsePoleHtml).toContain("Unassigned plot");
    expect(sparsePoleHtml).toContain("Close valve");

    const poleHtml = renderToStaticMarkup(
      React.createElement(PoleView, {
        snapshot: snap,
        poleId: "pole-1",
        onPoleChange: () => {},
      }),
    );
    expect(poleHtml).toContain("<svg");
  });
});
