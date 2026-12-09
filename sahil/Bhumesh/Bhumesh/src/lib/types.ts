/**
 * BHUMESH — shared domain types.
 *
 * These types are the contract between the pole firmware, the simulator,
 * the gateway API, the dashboard and the ML service. They are deliberately
 * plain data: no classes, no framework imports, so they can run in Node,
 * the browser and a test runner.
 */

export type Crop = "wheat" | "paddy" | "mustard";
export type GrowthStage =
  | "initial"
  | "development"
  | "mid"
  | "late"
  | "harvest";

export type Language = "hi" | "doi" | "en";

export interface DiseaseClass {
  code: number;
  id: string;
  label: string;
  labelHi: string;
  labelDo: string;
  crop: Crop | "any";
  color: string;
}

/** Class codes carried in the 1-byte disease field of the LoRa frame. */
export const DISEASE_CLASSES: DiseaseClass[] = [
  {
    code: 0,
    id: "healthy",
    label: "Healthy",
    labelHi: "स्वस्थ",
    labelDo: "तंदरुस्त",
    crop: "any",
    color: "#40916c",
  },
  {
    code: 1,
    id: "wheat_yellow_rust",
    label: "Wheat yellow rust",
    labelHi: "गेहूँ का पीला रतुआ",
    labelDo: "कणक दा पीला रतुआ",
    crop: "wheat",
    color: "#e9a23b",
  },
  {
    code: 2,
    id: "wheat_brown_rust",
    label: "Wheat brown rust",
    labelHi: "गेहूँ का भूरा रतुआ",
    labelDo: "कणक दा भूरा रतुआ",
    crop: "wheat",
    color: "#b5452f",
  },
  {
    code: 3,
    id: "paddy_blast",
    label: "Paddy leaf blast",
    labelHi: "धान का झुलसा",
    labelDo: "धान दा झुलसा",
    crop: "paddy",
    color: "#8a5a2b",
  },
  {
    code: 4,
    id: "paddy_bacterial_blight",
    label: "Paddy bacterial blight",
    labelHi: "धान का जीवाणु झुलसा",
    labelDo: "धान दा जीवाणु झुलसा",
    crop: "paddy",
    color: "#3a7ca5",
  },
  {
    code: 5,
    id: "mustard_white_rust",
    label: "Mustard white rust",
    labelHi: "सरसों का सफेद रतुआ",
    labelDo: "सरसों दा चिट्टा रतुआ",
    crop: "mustard",
    color: "#8a8a6a",
  },
  {
    code: 6,
    id: "not_a_leaf",
    label: "Not a leaf",
    labelHi: "पत्ती नहीं है",
    labelDo: "पत्ता नईं ऐ",
    crop: "any",
    color: "#55554b",
  },
  {
    code: 7,
    id: "paddy_brown_spot",
    label: "Paddy brown spot",
    labelHi: "धान का भूरा धब्बा",
    labelDo: "धान दा भूरा धब्बा",
    crop: "paddy",
    color: "#9a6b3f",
  },
];

export const DISEASE_BY_CODE = new Map(
  DISEASE_CLASSES.map((d) => [d.code, d]),
);
export const DISEASE_BY_ID = new Map(DISEASE_CLASSES.map((d) => [d.id, d]));
export const UNKNOWN_DISEASE_CODE = 255;

/** Flag bits in the frame's flags byte. */
export const FLAG_DISEASE = 1 << 0;
export const FLAG_VALVE_OPEN = 1 << 1;
export const FLAG_LOW_BATTERY = 1 << 2;
export const FLAG_ABSTAIN = 1 << 3;
export const FLAG_SIREN = 1 << 4;
export const FLAG_STROBE = 1 << 5;

export interface Reading {
  nodeId: number;
  seq: number;
  /** Epoch milliseconds at the gateway. The frame carries only a sequence. */
  timestamp: number;
  soil15: number | null;
  soil45: number | null;
  airTemp: number | null;
  rh: number | null;
  light: number | null;
  soilTemp: number | null;
  battery: number | null;
  rssi: number | null;
  snr: number | null;
  diseaseClass: number;
  confidence: number;
  flags: number;
  /** Radio metadata, not in the frame. */
  hopCount?: number;
  sf?: number;
  airtimeMs?: number;
  rssiDbm?: number;
  snrDb?: number;
}

export interface SoilCard {
  sampledOn: string;
  pH: number;
  ec: number;
  organicCarbon: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  sulphur: number;
  zinc: number;
  iron: number;
  copper: number;
  manganese: number;
  boron: number;
}

export interface PlotPoint {
  x: number;
  y: number;
}

export interface Plot {
  id: string;
  name: string;
  farmer: string;
  farmerHi: string;
  village: string;
  crop: Crop;
  variety: string;
  areaHa: number;
  sowingDate: string;
  growthStage: GrowthStage;
  soilType: string;
  irrigationSource: string;
  /** Local metres on the demo village map. */
  polygon: PlotPoint[];
  centroid: PlotPoint;
  soilCard: SoilCard;
  ndvi: number;
  rootZoneMm: number;
  tawMm: number;
  storedMm: number;
  controlStoredMm: number;
  /** Latest probe reading as a 0–1 relative wetness fraction. */
  probeFraction: number | null;
  language: Language;
  poleId: string;
  /** Whether this plot is the downwind host-crop recipient in the demo. */
  hostCrop: boolean;
}

export type PoleMode = "live" | "simulated";
export type PoleStatus = "online" | "offline" | "fault";

export interface Pole {
  id: string;
  nodeId: number;
  plotId: string;
  name: string;
  mode: PoleMode;
  status: PoleStatus;
  lastSeen: number | null;
  firmware: string;
  batteryV: number | null;
  rssi: number | null;
  snr: number | null;
  seq: number;
  valve: "closed" | "open";
  valveUntil: number | null;
  siren: boolean;
  camera: boolean;
  sensors: string[];
}

export interface DailyWeather {
  date: string;
  tMax: number;
  tMin: number;
  rhMax: number;
  rhMin: number;
  windMs: number;
  windDirDeg: number;
  rainMm: number;
  rsMj: number;
  et0Mm?: number;
}

export interface HourlyWeather {
  time: string;
  tempC: number;
  rh: number;
  windKmh: number;
  windDirDeg: number;
  rainMm: number;
  cloud: number;
}

export interface Diagnosis {
  id: string;
  plotId: string;
  poleId: string;
  timestamp: number;
  classCode: number;
  className: string;
  /** Calibrated probability, 0–1. */
  confidence: number;
  abstained: boolean;
  oodScore: number;
  imageRef?: string;
  top3: { classCode: number; label: string; p: number }[];
  expertVerdict?: string;
  expertNote?: string;
  saliency?: number[][];
  latencyMs?: number;
  source: "pole" | "gateway" | "demo";
}

export interface Alert {
  /** Demo evidence, not an operational infection or exposure measurement. */
  synthetic?: boolean;
  id: string;
  plotId: string;
  diseaseId: string;
  diseaseLabel: string;
  tier: "watch" | "alert";
  timestamp: number;
  windDirDeg: number;
  windSpeedKmh: number;
  ellipse: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    rotationDeg: number;
    sourceX: number;
    sourceY: number;
  };
  affectedPlotIds: string[];
  messageHi: string;
  messageDo: string;
  source: "wind-model" | "circle-baseline";
}

export type AdviceType = "water" | "fertiliser" | "spray" | "scheme" | "disease";

export interface Advice {
  id: string;
  plotId: string;
  type: AdviceType;
  timestamp: number;
  title: string;
  titleHi: string;
  titleDo: string;
  body: string;
  source: string;
  spoken?: boolean;
}

export interface WaterDecision {
  plotId: string;
  timestamp: number;
  et0Mm: number;
  kc: number;
  etcMm: number;
  tawMm: number;
  storedMm: number;
  madMm: number;
  deficitMm: number;
  shouldIrrigate: boolean;
  netMm: number;
  grossMm: number;
  litres: number;
  minutes: number;
  flowLpm: number;
  reason: string;
  method: "fao56" | "hargreaves";
  warnings: string[];
  weather: DailyWeather;
  /** Net application, litres — the water the crop actually receives. */
  netLitres: number;
  netMinutes: number;
  /** Application efficiency used to convert net to gross. */
  efficiency: number;
  probeFraction: number | null;
  probeDerived: boolean;
  tawSource: "soil-card" | "probe";
  daysUntilStress: number | null;
  kcSource: "ndvi" | "stage-table";
  kcRaw: number | null;
  kcClamped: boolean;
}

export interface SprayWindow {
  start: string;
  end: string;
  score: number;
  verdict: "best" | "possible" | "avoid";
  reasons: string[];
  windKmh: number;
  rainMm: number;
  tempC: number;
}

export interface Season {
  id: string;
  plotId: string;
  crop: Crop;
  variety: string;
  sowingDate: string;
  harvestDate?: string;
  yieldTHa?: number;
  waterM3?: number;
  diseaseEvents: number;
  notes?: string;
}

export interface CommandState {
  nodeId: number;
  siren: boolean;
  valve: "open" | "close" | null;
  water: boolean;
  updatedAt: number;
  /** Epoch ms until which the siren should sound. */
  sirenUntil?: number | null;
  /** Shared emulated guard output; not hardware acknowledgement. */
  strobe?: boolean;
  strobeUntil?: number | null;
  /** Epoch ms until which the valve should stay open. */
  valveUntil?: number | null;
}

/** Emulated animal-guard output. No PIR, siren or strobe hardware is connected. */
export interface DeterrenceState {
  nodeId: number;
  siren: boolean;
  strobe: boolean;
  until: number | null;        // epoch ms
  pattern: string | null;      // e.g. "P3 · 2.1 Hz flash · 3-tone sweep"
  mode: "manual" | "auto";
  autoArmed: boolean;          // stored intent only; no PIR is wired
  updatedAt: number;
}

/** One attempted (emulated) actuation. Outcomes are gateway records, not sensor truth. */
export interface DeterrenceEvent {
  id: string;
  nodeId: number;
  timestamp: number;
  seconds: number;
  siren: boolean;
  strobe: boolean;
  pattern: string;
  trigger: "manual" | "auto-sim";
  outcome: "pending" | "stopped" | "expired" | "animal-left-sim";
  note?: string;
}

export interface IngestResult {
  reading: Reading;
  frameHex: string;
  bytes: number;
  airtimeMs: number;
}

export interface PacketRecord {
  id: string;
  nodeId: number;
  seq: number;
  timestamp: number;
  bytes: number;
  frameHex: string;
  sf: number;
  airtimeMs: number;
  rssiDbm: number;
  snrDb: number;
  hopCount: number;
  crcOk: boolean;
  decoded: Reading;
}

export interface VillageFarm {
  id: string;
  name: string;
  farmer: string;
  crop: Crop;
  point: PlotPoint;
  areaHa: number;
  hasPole: boolean;
}

export interface WaterEvent {
  id: number;
  nodeId: number;
  timestamp: number;
  litres: number;
  source: "real" | "virtual";
  /** Missing metadata on older records must not be presented as measurement. */
  origin?: "manual-pour" | "emulated-run" | "legacy-record";
  runId?: string;
  basis?: "pour-volume" | "net-estimate" | "legacy-unknown";
  /** Final run estimate. `litres` remains the backward-compatible net quantity. */
  grossLitres?: number;
  netLitres?: number;
}

/** Persisted pump-time estimate. Scheduled quantity is never applied at START. */
export interface WaterRun {
  id: string;
  nodeId: number;
  startedAt: number;
  until: number;
  status: "scheduled" | "running" | "stopped" | "expired";
  flowLpm: number;
  efficiency: number;
  scheduledGrossLitres: number;
  scheduledNetLitres: number;
  appliedGrossLitres: number;
  appliedNetLitres: number;
  updatedAt: number;
  source: "emulated-estimate";
  /** Running values are derived on demand; final values are persisted once. */
  quantityBasis?: "derived-emulated" | "final-emulated";
}

/** All three optional fields travel together; scope is node + client across APIs. */
export interface MutationEnvelope {
  requestId?: string;
  clientId?: string;
  sequence?: number;
}

export interface WeatherBundle {
  daily: DailyWeather[];
  hourly: HourlyWeather[];
  /** Where the numbers came from. Never present a model as a measurement. */
  source: string;
}

export interface StoreEvent {
  id: number;
  timestamp: number;
  kind: string;
  message: string;
  nodeId?: number;
  plotId?: string;
}

export interface FieldSnapshot {
  now: number;
  plots: Plot[];
  poles: Pole[];
  latest: Record<string, Reading | null>;
  decisions: WaterDecision[];
  alerts: Alert[];
  diagnoses: Diagnosis[];
  packets: PacketRecord[];
  weather: WeatherBundle;
  spray: SprayWindow[];
  farms: VillageFarm[];
  seasons: Season[];
  advice: Advice[];
  commands: CommandState[];
  /** Active pump runs with derived elapsed delivery, never sensor measurement. */
  waterRuns?: WaterRun[];
  events: StoreEvent[];
  stats: {
    frames: number;
    crcErrors: number;
    droppedFrames: number;
    startedAt: number;
    lastFrameAt: number | null;
  };
}

export const CROPS: Record<Crop, { label: string; labelHi: string; kc: number[] }> = {
  wheat: { label: "Wheat", labelHi: "गेहूँ", kc: [0.3, 1.15, 1.15, 0.4] },
  paddy: { label: "Paddy", labelHi: "धान", kc: [1.05, 1.1, 1.2, 0.9] },
  mustard: { label: "Mustard", labelHi: "सरसों", kc: [0.35, 0.75, 1.1, 0.35] },
};
