/**
 * Demo seed data.
 *
 * Everything here is either (a) measured-looking but synthetic, or (b) a
 * realistic agronomic input. The UI labels each panel REAL, SIM or EMULATED,
 * so nothing in this file is presented as a live field measurement.
 *
 * Currently zero ESP32 nodes are connected; all three poles are software twins.
 * A future non-simulated gateway input can replace a twin, but is unauthenticated
 * in this trusted local prototype. No hardware firmware has been delivered.
 */

import type {
  Advice,
  Alert,
  CommandState,
  DailyWeather,
  Diagnosis,
  HourlyWeather,
  Plot,
  Pole,
  Season,
  SoilCard,
  VillageFarm,
  WeatherBundle,
} from "./types";
import { probeFractionFromAvailableWater, soilByName, totalAvailableWater } from "./agronomy/soil";

const SOIL_A: SoilCard = {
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

const SOIL_B: SoilCard = {
  sampledOn: "2026-10-09",
  pH: 7.2,
  ec: 0.18,
  organicCarbon: 0.62,
  nitrogen: 212,
  phosphorus: 19,
  potassium: 168,
  sulphur: 11.2,
  zinc: 0.71,
  iron: 5.4,
  copper: 1.4,
  manganese: 7.1,
  boron: 0.52,
};

const SOIL_C: SoilCard = {
  sampledOn: "2026-10-15",
  pH: 8.1,
  ec: 0.31,
  organicCarbon: 0.38,
  nitrogen: 142,
  phosphorus: 11,
  potassium: 118,
  sulphur: 7.8,
  zinc: 0.41,
  iron: 3.9,
  copper: 0.9,
  manganese: 5.6,
  boron: 0.31,
};

export const DEMO_VILLAGE = {
  name: "Jammu",
  block: "Jammu",
  district: "Jammu",
  state: "Jammu & Kashmir",
  latitude: 32.7266,
  longitude: 74.8558,
  elevationM: 327,
  /** The map is a 1 km × 1 km window, drawn in local metres. */
  mapSizeM: 1000,
};

/** Normalize legacy seeded Bhalwal village strings to Jammu on read. */
export function normalizePlotVillage<T extends { village: string }>(plot: T): T {
  return plot.village.trim().toLowerCase() === "bhalwal"
    ? { ...plot, village: DEMO_VILLAGE.name }
    : plot;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function localIso(d: Date, hour: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${isoDate(d)}T${pad(hour)}:00:00`;
}

/**
 * Seven days of plausible Jammu winter weather. The last entry is today, so the
 * dashboard always shows a current date without pretending to be a live feed.
 */
export function buildWeather(now = new Date()): WeatherBundle {
  const profiles: Omit<DailyWeather, "date">[] = [
    { tMax: 25.4, tMin: 10.1, rhMax: 71, rhMin: 31, windMs: 1.8, windDirDeg: 300, rainMm: 0, rsMj: 15.1 },
    { tMax: 24.8, tMin: 9.6, rhMax: 68, rhMin: 33, windMs: 2.1, windDirDeg: 310, rainMm: 0, rsMj: 14.8 },
    { tMax: 23.1, tMin: 9.2, rhMax: 74, rhMin: 38, windMs: 1.6, windDirDeg: 295, rainMm: 0, rsMj: 13.9 },
    { tMax: 21.7, tMin: 11.4, rhMax: 88, rhMin: 52, windMs: 2.6, windDirDeg: 320, rainMm: 6.4, rsMj: 9.2 },
    { tMax: 22.9, tMin: 10.8, rhMax: 82, rhMin: 46, windMs: 1.9, windDirDeg: 305, rainMm: 1.2, rsMj: 12.1 },
    { tMax: 24.2, tMin: 9.4, rhMax: 76, rhMin: 35, windMs: 2.4, windDirDeg: 312, rainMm: 0, rsMj: 14.2 },
    { tMax: 25.0, tMin: 9.8, rhMax: 72, rhMin: 30, windMs: 3.3, windDirDeg: 315, rainMm: 0, rsMj: 14.9 },
  ];

  const daily: DailyWeather[] = profiles.map((p, i) => ({
    ...p,
    date: isoDate(addDays(now, i - (profiles.length - 1))),
  }));

  const today = daily[daily.length - 1];
  const hourly: HourlyWeather[] = [];
  for (let h = 0; h < 24; h++) {
    // Diurnal temperature: minimum at 06:00, maximum at 15:00.
    const tempC = h >= 6 && h <= 15 ? today.tMin + (today.tMax - today.tMin) * Math.sin(((h - 6) / 9) * Math.PI) : today.tMin + 0.6;
    const rh = Math.max(28, Math.min(94, today.rhMax - (today.rhMin - today.rhMax) * 0.5 + (today.rhMax - today.rhMin) * 0.5 * Math.cos(((h - 6) / 18) * Math.PI * 2)));
    // Wind rises through the morning, peaks early afternoon, drops at dusk.
    const windKmh = h < 6 ? 4.5 : h < 10 ? 6.2 + (h - 6) * 1.4 : h < 15 ? 11.8 + (h - 10) * 1.1 : h < 19 ? 16.5 - (h - 15) * 2.4 : 6.4;
    const cloud = h < 8 ? 18 : h < 12 ? 12 : h < 16 ? 22 : 35;
    hourly.push({
      time: localIso(now, h),
      tempC: round(tempC, 1),
      rh: Math.round(rh),
      windKmh: round(windKmh, 1),
      windDirDeg: today.windDirDeg,
      rainMm: 0,
      cloud,
    });
  }

  return {
    daily,
    hourly,
    source: "Synthetic plausible Jammu weather scenario — not measured IMD data or a live forecast",
  };
}

function makePlot(input: {
  id: string;
  name: string;
  farmer: string;
  farmerHi: string;
  crop: Plot["crop"];
  variety: string;
  areaHa: number;
  soilType: string;
  rootZoneMm: number;
  storedMm: number;
  controlStoredMm: number;
  ndvi: number;
  growthStage: Plot["growthStage"];
  soilCard: SoilCard;
  polygon: { x: number; y: number }[];
  centroid: { x: number; y: number };
  poleId: string;
  hostCrop: boolean;
  irrigationSource: string;
  language: Plot["language"];
  sowingDate: string;
}): Plot {
  const taw = totalAvailableWater(soilByName(input.soilType), input.rootZoneMm);
  return {
    ...input,
    village: DEMO_VILLAGE.name,
    tawMm: round(taw, 1),
    probeFraction: round(
      probeFractionFromAvailableWater(input.storedMm, soilByName(input.soilType), input.rootZoneMm),
      4,
    ),
  };
}

export function buildPlots(): Plot[] {
  return [
    makePlot({
      id: "plot-a",
      name: "Plot A · Pole 1",
      farmer: "Rekha Devi",
      farmerHi: "रेखा देवी",
      crop: "wheat",
      variety: "HD-3086",
      areaHa: 0.02,
      soilType: "loam",
      rootZoneMm: 600,
      storedMm: 41,
      controlStoredMm: 78,
      ndvi: 0.28,
      growthStage: "development",
      soilCard: SOIL_A,
      polygon: [
        { x: 262, y: 282 },
        { x: 348, y: 282 },
        { x: 348, y: 368 },
        { x: 262, y: 368 },
      ],
      centroid: { x: 305, y: 325 },
      poleId: "pole-1",
      hostCrop: true,
      irrigationSource: "borewell",
      language: "hi",
      sowingDate: "2026-11-05",
    }),
    makePlot({
      id: "plot-b",
      name: "Plot B · Pole 2",
      farmer: "Mohan Singh",
      farmerHi: "मोहन सिंह",
      crop: "mustard",
      variety: "RH-749",
      areaHa: 0.06,
      soilType: "sandy loam",
      rootZoneMm: 500,
      storedMm: 52,
      controlStoredMm: 55,
      ndvi: 0.26,
      growthStage: "development",
      soilCard: SOIL_B,
      polygon: [
        { x: 382, y: 422 },
        { x: 478, y: 422 },
        { x: 478, y: 518 },
        { x: 382, y: 518 },
      ],
      centroid: { x: 430, y: 470 },
      poleId: "pole-2",
      hostCrop: false,
      irrigationSource: "canal",
      language: "doi",
      sowingDate: "2026-10-20",
    }),
    makePlot({
      id: "plot-c",
      name: "Plot C · Pole 3",
      farmer: "Ghulam Nabi",
      farmerHi: "गुलाम नबी",
      crop: "paddy",
      variety: "Pusa Basmati 1121",
      areaHa: 0.05,
      soilType: "clay loam",
      rootZoneMm: 600,
      storedMm: 33,
      controlStoredMm: 61,
      ndvi: 0.62,
      growthStage: "late",
      soilCard: SOIL_C,
      polygon: [
        { x: 512, y: 572 },
        { x: 608, y: 572 },
        { x: 608, y: 668 },
        { x: 512, y: 668 },
      ],
      centroid: { x: 560, y: 620 },
      poleId: "pole-3",
      hostCrop: false,
      irrigationSource: "borewell",
      language: "hi",
      sowingDate: "2026-07-08",
    }),
  ];
}

export function buildFarms(): VillageFarm[] {
  return [
    { id: "farm-1", name: "Khasra 41", farmer: "Bashir Ahmed", crop: "wheat", point: { x: 470, y: 380 }, areaHa: 0.14, hasPole: false },
    { id: "farm-2", name: "Khasra 44", farmer: "Sunita Kumari", crop: "wheat", point: { x: 520, y: 500 }, areaHa: 0.09, hasPole: false },
    { id: "farm-3", name: "Khasra 52", farmer: "Tara Chand", crop: "paddy", point: { x: 700, y: 760 }, areaHa: 0.21, hasPole: false },
    { id: "farm-4", name: "Khasra 18", farmer: "Prem Nath", crop: "wheat", point: { x: 150, y: 250 }, areaHa: 0.11, hasPole: false },
    { id: "farm-5", name: "Khasra 23", farmer: "Shamim Akhtar", crop: "mustard", point: { x: 200, y: 600 }, areaHa: 0.07, hasPole: false },
    { id: "farm-6", name: "Khasra 61", farmer: "Rakesh Sharma", crop: "wheat", point: { x: 760, y: 300 }, areaHa: 0.18, hasPole: false },
    { id: "farm-7", name: "Khasra 73", farmer: "Kuldeep Raj", crop: "wheat", point: { x: 400, y: 750 }, areaHa: 0.12, hasPole: false },
    { id: "farm-8", name: "Khasra 88", farmer: "Neelam Rani", crop: "paddy", point: { x: 800, y: 780 }, areaHa: 0.15, hasPole: false },
  ];
}

export function buildPoles(now = Date.now()): Pole[] {
  return [
    {
      id: "pole-1",
      nodeId: 1,
      plotId: "plot-a",
      name: "Pole A1",
      mode: "simulated",
      status: "offline",
      lastSeen: null,
      firmware: "software twin; hardware firmware pending",
      batteryV: 3.86,
      rssi: -91,
      snr: 8.4,
      seq: 0,
      valve: "closed",
      valveUntil: null,
      siren: false,
      camera: false,
      sensors: ["soil15", "soil45", "buzzer"],
    },
    {
      id: "pole-2",
      nodeId: 2,
      plotId: "plot-b",
      name: "Pole B1",
      mode: "simulated",
      status: "offline",
      lastSeen: null,
      firmware: "software twin; hardware firmware pending",
      batteryV: 3.71,
      rssi: -103,
      snr: 5.2,
      seq: 0,
      valve: "closed",
      valveUntil: null,
      siren: false,
      camera: false,
      sensors: ["soil15", "soil45", "valve", "flow"],
    },
    {
      id: "pole-3",
      nodeId: 3,
      plotId: "plot-c",
      name: "Pole C1",
      mode: "simulated",
      status: "offline",
      lastSeen: null,
      firmware: "software twin; hardware firmware pending",
      batteryV: 3.94,
      rssi: -88,
      snr: 9.1,
      seq: 0,
      valve: "closed",
      valveUntil: null,
      siren: false,
      camera: true,
      sensors: ["soil15", "soil45", "camera"],
    },
  ];
}

/** Probe fraction consistent with each plot's seeded storage. */
export function buildProbeFractions(plots: Plot[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of plots) {
    out[p.poleId] = round(
      probeFractionFromAvailableWater(p.storedMm, soilByName(p.soilType), p.rootZoneMm),
      4,
    );
  }
  return out;
}

export function buildSeasons(): Season[] {
  return [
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
      notes: "One yellow-rust alert in February, controlled within 6 days.",
    },
    {
      id: "season-a-2627",
      plotId: "plot-a",
      crop: "wheat",
      variety: "HD-3086",
      sowingDate: "2026-11-05",
      waterM3: 12,
      diseaseEvents: 0,
      notes: "Current season.",
    },
    {
      id: "season-b-2526",
      plotId: "plot-b",
      crop: "mustard",
      variety: "RH-749",
      sowingDate: "2025-10-18",
      harvestDate: "2026-03-22",
      yieldTHa: 1.7,
      waterM3: 165,
      diseaseEvents: 0,
    },
    {
      id: "season-c-2526",
      plotId: "plot-c",
      crop: "paddy",
      variety: "Pusa Basmati 1121",
      sowingDate: "2025-07-05",
      harvestDate: "2025-11-12",
      yieldTHa: 3.4,
      waterM3: 210,
      diseaseEvents: 3,
      notes: "Repeated blast pressure; late detection cost an estimated 0.6 t/ha.",
    },
    {
      id: "season-c-2627",
      plotId: "plot-c",
      crop: "paddy",
      variety: "Pusa Basmati 1121",
      sowingDate: "2026-07-08",
      waterM3: 14,
      diseaseEvents: 1,
      notes: "Current season.",
    },
  ];
}

export function buildCommands(): CommandState[] {
  return [
    { nodeId: 1, siren: false, valve: null, water: false, updatedAt: 0 },
    { nodeId: 2, siren: false, valve: null, water: false, updatedAt: 0 },
    { nodeId: 3, siren: false, valve: null, water: false, updatedAt: 0 },
  ];
}

export function buildAdvice(now = Date.now()): Advice[] {
  return [
    {
      id: "advice-1",
      plotId: "plot-a",
      type: "water",
      timestamp: now - 1000 * 60 * 42,
      title: "Irrigate 800 L over 40 minutes",
      titleHi: "800 लीटर पानी 40 मिनट में दें",
      titleDo: "800 लीटर पाणी 40 मिनट च पाओ",
      body: "Root-zone storage is 4 mm below the stress threshold. Irrigate today; do not wait for the next canal turn.",
      source: "BHUMESH agronomy engine · FAO-56 · soil card 2026-10-12",
    },
    {
      id: "advice-2",
      plotId: "plot-c",
      type: "spray",
      timestamp: now - 1000 * 60 * 60 * 5,
      title: "Spray window opens at 06:00",
      titleHi: "छिड़काव का समय सुबह 6 बजे",
      titleDo: "छिड़काव दा समां सवेर 6 बजे",
      body: "Wind 6 km/h, humidity 78%, no rain for 18 hours. Tricyclazole 75 WP at 300 g/ha for blast.",
      source: "ICAR package of practices · paddy · 2026",
    },
    {
      id: "advice-3",
      plotId: "plot-b",
      type: "fertiliser",
      timestamp: now - 1000 * 60 * 60 * 26,
      title: "Top-dress 1.4 kg urea before pre-flowering irrigation",
      titleHi: "फूल आने से पहले सिंचाई के साथ 1.4 किलो यूरिया दें",
      titleDo: "फुल्ल औने थमां पैह्लें सिंचाई कन्नै 1.4 किलो यूरिया दियो",
      body: "Apply the nitrogen top-dressing before pre-flowering canal irrigation. Confirm final dose with the KVK / soil-test card.",
      source: "STCR · soil card 2026-10-09 · indicative",
    },
  ];
}

export function buildDiagnoses(now = Date.now()): Diagnosis[] {
  return [
    {
      id: "diag-seed-1",
      plotId: "plot-c",
      poleId: "pole-3",
      timestamp: now - 1000 * 60 * 60 * 5,
      classCode: 3,
      className: "Paddy leaf blast",
      confidence: 0.91,
      abstained: false,
      oodScore: 0.18,
      top3: [
        { classCode: 3, label: "Paddy leaf blast", p: 0.91 },
        { classCode: 4, label: "Paddy bacterial blight", p: 0.06 },
        { classCode: 0, label: "Healthy", p: 0.02 },
      ],
      source: "demo",
      expertNote: "Synthetic seed evidence for geometry demonstration; no human verdict or measured inference benchmark.",
    },
  ];
}

export function buildAlerts(now = Date.now()): Alert[] {
  // Placeholder shape; the real alert is rebuilt from live weather and geometry
  // by the engine so the ellipse always matches the wind on screen.
  return [
    {
      id: "alert-seed-1",
      plotId: "plot-c",
      diseaseId: "paddy_blast",
      diseaseLabel: "Paddy leaf blast",
      tier: "watch",
      timestamp: now - 1000 * 60 * 60 * 5,
      windDirDeg: 315,
      windSpeedKmh: 12,
      ellipse: { cx: 429, cy: 449, rx: 304, ry: 103, rotationDeg: 45, sourceX: 305, sourceY: 325 },
      affectedPlotIds: ["farm-3"],
      messageHi: "हवा के रुख से धान का झुलसा आपके खेत की ओर आ सकता है।",
      messageDo: "हवा दे रुख कन्नै धान दा झुलसा तुंदे खेत कन्नै आ सकदा ऐ।",
      source: "wind-model",
    },
  ];
}

export interface SeedBundle {
  plots: Plot[];
  poles: Pole[];
  farms: VillageFarm[];
  weather: WeatherBundle;
  seasons: Season[];
  advice: Advice[];
  diagnoses: Diagnosis[];
  alerts: Alert[];
  commands: CommandState[];
  probeFractions: Record<string, number>;
}

export function buildSeed(now = new Date()): SeedBundle {
  const plots = buildPlots();
  return {
    plots,
    poles: buildPoles(now.getTime()),
    farms: buildFarms(),
    weather: buildWeather(now),
    seasons: buildSeasons(),
    advice: buildAdvice(now.getTime()),
    diagnoses: buildDiagnoses(now.getTime()),
    alerts: buildAlerts(now.getTime()),
    commands: buildCommands(),
    probeFractions: buildProbeFractions(plots),
  };
}

function round(v: number, d: number): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
