import type { Crop, Plot, Pole, Reading, WaterDecision, WaterRun } from "@/lib/types";

export type SimView = "overview" | "cutaway" | "pole" | "optics" | "soil" | "valve" | "solar";
export type AnimalPhase = "away" | "approach" | "linger" | "flee";
export type FaultKind = "packet-loss" | "low-battery" | "sensor-fail" | "gateway-offline" | "none";
export type HotspotId =
  | "solar"
  | "antenna"
  | "camera"
  | "pir"
  | "beacon"
  | "enclosure"
  | "valve"
  | "probes";

export interface HotspotSpec {
  id: HotspotId;
  title: string;
  subtitle: string;
  summary: string;
  spec: string;
  pin: [number, number, number];
  cameraView: SimView;
}

export interface EnvPreview {
  overrideEnv: boolean;
  solarHour: number;
  windSpeedKmh: number;
  windDirDeg: number;
  raining: boolean;
  cropOverride: Crop | null;
  diseaseOverride: number | null;
  soilOverridePct: number | null;
}

export interface SolarMetrics {
  sunElevationDeg: number;
  sunPosition: [number, number, number];
  daylight: boolean;
  irradianceWm2: number;
  panelWatts: number;
  luxEstimate: number;
}

export interface SimDerivedTelemetry {
  crop: Crop;
  soil15Pct: number | null;
  soil45Pct: number | null;
  soilTempC: number | null;
  airTempC: number | null;
  rhPct: number | null;
  lux: number;
  solarWatts: number;
  batteryV: number | null;
  batterySocPct: number | null;
  deterrenceCostPct: number;
  rssiDbm: number | null;
  snrDb: number | null;
  sf: number;
  flowLpm: number;
  deliveredLitres: number;
  offline: boolean;
  sensor45Failed: boolean;
  lowBattery: boolean;
  activeDiseaseCode: number;
  hasPreviewOverride: boolean;
}

export const CAD_HOTSPOTS: HotspotSpec[] = [
  {
    id: "solar",
    title: "Solar PV Array",
    subtitle: "10 W monocrystalline + CN3791 MPPT",
    summary: "Charges the pole battery bank continuously across daylight hours with rain/cloud attenuation.",
    spec: "0.95 x 0.59 m array silhouette · 10 W peak · MPPT float/bulk tracking",
    pin: [0.0, 2.50, 0.05],
    cameraView: "solar",
  },
  {
    id: "antenna",
    title: "SX1262 LoRa Antenna",
    subtitle: "IN865 865–867 MHz omnidirectional whip",
    summary: "Streams compact 24-byte encrypted/CRC-16 telemetry frames and receives valve/deterrence downlinks.",
    spec: "SF7–SF12 · 125 kHz BW · 24-byte binary frame · +14 to +22 dBm TX",
    pin: [0.08, 2.48, -0.08],
    cameraView: "solar",
  },
  {
    id: "camera",
    title: "ESP32-S3-CAM Optical Head",
    subtitle: "38° canopy FOV · edge inference / thumbnail",
    summary: "Captures down-angled leaf quadrat snapshots, checks greenness/confidence, and queues abstentions to Expert Desk.",
    spec: "Edge MobileNetV2 class code + 320x320 thumbnail upload over gateway",
    pin: [0.0, 1.94, 0.43],
    cameraView: "optics",
  },
  {
    id: "pir",
    title: "PIR Motion Dome",
    subtitle: "110° forward intrusion sector (+Z corridor)",
    summary: "Watches the crop edge beneath the camera lens and arms autonomous wildlife deterrence.",
    spec: "Passive IR Fresnel sector · 4–6 m ground throw · IRQ wake from deep sleep",
    pin: [0.0, 2.13, 0.25],
    cameraView: "optics",
  },
  {
    id: "beacon",
    title: "Acoustic Siren + Strobe",
    subtitle: "Multi-pattern wildlife deterrence beacon",
    summary: "Fires 1.2–2.1 Hz optical flashes plus dual/tri-tone piezo siren sweeps to repel nilgai or boars.",
    spec: "Patterns P1/P2/P3 · 20 s auto run · 15 W siren + 5 W strobe budget",
    pin: [0.23, 2.06, 0.09],
    cameraView: "pole",
  },
  {
    id: "enclosure",
    title: "Control Box Electronics",
    subtitle: "IP65 enclosure · Cutaway view",
    summary: "Houses ESP32-S3 controller, SX1262 LoRa board, CN3791 MPPT, INA219 monitor, ADS1115 ADC, and LiFePO4 pack.",
    spec: "12 V 6 Ah LiFePO4 (58 Wh design) · 3.1–4.2 V frame telemetry encoding",
    pin: [0.0, 1.32, 0.29],
    cameraView: "cutaway",
  },
  {
    id: "valve",
    title: "Solenoid Valve + YF-S201",
    subtitle: "Latching brass actuator & Hall flow turbine",
    summary: "Plumbed to inter-row drip laterals; tracks elapsed net delivery against FAO-56 deficit recommendations.",
    spec: "0.2–1440 min gateway schedule · 20–25 L/min nominal flow · auto expiry",
    pin: [0.16, 0.50, 0.16],
    cameraView: "valve",
  },
  {
    id: "probes",
    title: "Dual Subsurface Soil Probes",
    subtitle: "15 cm topsoil & 45 cm root-zone + DS18B20",
    summary: "Samples volumetric moisture across soil horizons via ADS1115 ADC plus soil temperature.",
    spec: "15 cm active wet front + 45 cm deep drainage · DS18B20 thermal probe",
    pin: [0.09, -0.18, 0.02],
    cameraView: "soil",
  },
];

export function defaultEnvPreview(): EnvPreview {
  return {
    overrideEnv: false,
    // Fixed mid-morning sunlit hour (10:30) ensures photoreal hardware & crop visibility regardless of evening demo clock;
    // users can scrub Sun Hour (0–24) in Sandbox & Faults at any time.
    solarHour: 10.5,
    windSpeedKmh: 9,
    windDirDeg: 315,
    raining: false,
    cropOverride: null,
    diseaseOverride: null,
    soilOverridePct: null,
  };
}

export function solarMetrics(hour: number, raining: boolean): SolarMetrics {
  const normalizedHour = ((hour % 24) + 24) % 24;
  const daylight = normalizedHour >= 6 && normalizedHour <= 18;
  if (!daylight) {
    return {
      sunElevationDeg: -12,
      sunPosition: [-8, 11, -10],
      daylight: false,
      irradianceWm2: 0,
      panelWatts: 0,
      luxEstimate: 12,
    };
  }
  const progress = (normalizedHour - 6) / 12;
  const sinArc = Math.sin(progress * Math.PI);
  const cosArc = Math.cos(progress * Math.PI);
  const radius = 26;
  // South-leaning (+Z) midday elevation matches the +Z tilt normal of the CAD solar panel.
  const sunX = -cosArc * radius * 0.92;
  const sunY = Math.max(2.2, sinArc * radius * 0.88);
  const sunZ = 8 + sinArc * 9;
  const attenuation = raining ? 0.24 : 1;
  const irradianceWm2 = Math.round(920 * Math.pow(Math.max(0, sinArc), 0.85) * attenuation);
  const panelWatts = Math.round((irradianceWm2 / 1000) * 10 * 0.88 * 100) / 100;
  return {
    sunElevationDeg: Math.round(Math.asin(Math.min(1, sunY / radius)) * (180 / Math.PI) * 10) / 10,
    sunPosition: [
      Math.round(sunX * 100) / 100,
      Math.round(sunY * 100) / 100,
      Math.round(sunZ * 100) / 100,
    ],
    daylight: true,
    irradianceWm2,
    panelWatts,
    luxEstimate: Math.max(120, Math.round(irradianceWm2 * 85)),
  };
}

export function batterySocPct(voltage: number | null): number | null {
  if (voltage === null || !Number.isFinite(voltage)) return null;
  if (voltage <= 3.1) return 0;
  if (voltage >= 4.2) return 100;
  const pct =
    voltage <= 3.7
      ? ((voltage - 3.1) / 0.6) * 50
      : 50 + ((voltage - 3.7) / 0.5) * 50;
  return Math.round(pct * 10) / 10;
}

export function deriveSimTelemetry(input: {
  plot: Plot | null;
  pole: Pole | null;
  reading: Reading | null;
  decision: WaterDecision | null;
  guardCostPct: number;
  fault: FaultKind;
  activeRun: WaterRun | null;
  env: EnvPreview;
}): SimDerivedTelemetry {
  const { plot, pole, reading, decision, guardCostPct, fault, activeRun, env } = input;
  const crop: Crop = env.cropOverride ?? plot?.crop ?? "wheat";
  const base15 =
    env.soilOverridePct !== null
      ? env.soilOverridePct
      : reading?.soil15 ?? (plot?.probeFraction !== null && plot?.probeFraction !== undefined ? Math.round(plot.probeFraction * 1000) / 10 : null);
  const sensor45Failed = fault === "sensor-fail" || (reading !== null && reading.soil45 === null);
  const soil45Pct = sensor45Failed
    ? null
    : env.soilOverridePct !== null
      ? Math.min(98, Math.round((env.soilOverridePct + 6) * 10) / 10)
      : reading?.soil45 ?? null;

  const rawBattery = reading?.battery ?? pole?.batteryV ?? null;
  const batteryV = fault === "low-battery" ? 3.18 : rawBattery;
  const lowBattery = fault === "low-battery" || (batteryV !== null && batteryV < 3.3);
  const offline = fault === "gateway-offline" || pole?.status === "offline";

  const solar = solarMetrics(env.solarHour, env.raining);
  const lux = env.overrideEnv
    ? solar.luxEstimate
    : reading?.light ?? solar.luxEstimate;
  const solarWatts = Math.round(((lux / 85000) * 8.8) * 100) / 100;

  const flowLpm = activeRun?.status === "running" ? activeRun.flowLpm : 0;
  const deliveredLitres = activeRun?.appliedNetLitres ?? 0;

  const hasPreviewOverride = Boolean(
    env.overrideEnv ||
      env.cropOverride !== null ||
      env.diseaseOverride !== null ||
      env.soilOverridePct !== null,
  );

  return {
    crop,
    soil15Pct: base15,
    soil45Pct,
    soilTempC: reading?.soilTemp ?? null,
    airTempC: reading?.airTemp ?? decision?.weather.tMax ?? null,
    rhPct: reading?.rh ?? decision?.weather.rhMax ?? null,
    lux,
    solarWatts: Math.max(0, Math.min(10, solarWatts)),
    batteryV,
    batterySocPct: batterySocPct(batteryV),
    deterrenceCostPct: Number.isFinite(guardCostPct) ? guardCostPct : 0,
    rssiDbm: reading?.rssiDbm ?? pole?.rssi ?? null,
    snrDb: reading?.snrDb ?? pole?.snr ?? null,
    sf: reading?.sf ?? 9,
    flowLpm,
    deliveredLitres,
    offline,
    sensor45Failed,
    lowBattery,
    activeDiseaseCode: env.diseaseOverride ?? reading?.diseaseClass ?? 255,
    hasPreviewOverride,
  };
}

/** Forward +Z corridor wildlife state machine: lingers in PIR zone when disarmed rather than vanishing. */
export function nextWildlifePhase(
  current: AnimalPhase,
  distToTarget: number,
  armed: boolean,
  active: boolean,
): { phase: AnimalPhase; triggerPir: boolean } {
  if (active) {
    return {
      phase: current === "away" ? "away" : "flee",
      triggerPir: false,
    };
  }
  if (current === "approach") {
    if (armed && distToTarget <= 1.3) {
      return { phase: "flee", triggerPir: true };
    }
    if (!armed && distToTarget <= 0.15) {
      return { phase: "linger", triggerPir: false };
    }
  } else if (current === "linger" && armed) {
    return { phase: "flee", triggerPir: true };
  }
  return { phase: current, triggerPir: false };
}

export function selectActiveFault(
  faults: Array<{ nodeId: number; kind: FaultKind; ts: number }>,
  nodeId: number | null,
  now: number,
): FaultKind {
  if (nodeId === null) return "none";
  const latest = faults
    .filter((f) => f.nodeId === nodeId && now - f.ts < 30_000)
    .sort((a, b) => b.ts - a.ts)[0];
  return latest?.kind ?? "none";
}

export function resolveLeafScanMode(crop: Crop): "onnx-paddy" | "preview-only" {
  return crop === "paddy" ? "onnx-paddy" : "preview-only";
}

export const CAMERA_LENS_ORIGIN: [number, number, number] = [0, 1.92, 0.41];
export const CAMERA_QUADRAT_CENTER: [number, number, number] = [0, 0.015, 2.1];
export const CAMERA_FOV_HEIGHT = Math.hypot(
  CAMERA_LENS_ORIGIN[1] - CAMERA_QUADRAT_CENTER[1],
  CAMERA_QUADRAT_CENTER[2] - CAMERA_LENS_ORIGIN[2],
);
/** Negative X rotation aims the Three.js cone base forward (+Z) from camera lens to canopy quadrat. */
export const CAMERA_FOV_ROTATION_X = -Math.atan2(
  CAMERA_QUADRAT_CENTER[2] - CAMERA_LENS_ORIGIN[2],
  CAMERA_LENS_ORIGIN[1] - CAMERA_QUADRAT_CENTER[1],
);

export const PIR_ORIGIN: [number, number, number] = [0, 0.012, 0.35];
export const PIR_RADIUS = 3.9;
export const PIR_ARC_RAD = 1.92;
/** After Rx(-PI/2), rotating local Z by (-PI/2 - arc/2) centers the wedge bisector along +Z. */
export const PIR_FAN_ROTATION_Z = -Math.PI / 2 - PIR_ARC_RAD / 2;

export const ANIMAL_START: [number, number, number] = [2.4, 0, 5.1];
export const ANIMAL_NEAR: [number, number, number] = [0.15, 0, 2.15];
export const ANIMAL_FAR: [number, number, number] = [9.8, 0, 13.5];

export function wildlifeApproachYaw(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]) - Math.PI / 2;
}

export function shouldResetAnimalOnPhase(phase: AnimalPhase): boolean {
  return phase === "away" || phase === "approach";
}

export function attemptPirDispatch(busy: boolean, onDispatch: () => void): boolean {
  if (busy) return false;
  onDispatch();
  return true;
}

export function computeTxLedIntensity(txAgeMs: number, fault: FaultKind, elapsedSec: number): number {
  const txActive = txAgeMs < 1100 && fault !== "gateway-offline";
  return txActive ? 3.8 : 0.4 + 0.35 * Math.sin(elapsedSec * 2.2);
}

const SSE_SYNC_TABLE: Record<string, { command: boolean; guard: boolean; faults: boolean }> = {
  command: { command: true, guard: true, faults: false },
  water: { command: true, guard: true, faults: false },
  reset: { command: true, guard: true, faults: true },
  fault: { command: false, guard: false, faults: true },
  reading: { command: false, guard: false, faults: true },
};

export function classifySseSyncActions(eventType: string): {
  command: boolean;
  guard: boolean;
  faults: boolean;
} {
  return SSE_SYNC_TABLE[eventType] ?? { command: false, guard: false, faults: false };
}

export function createLatestRequestGuard(): {
  next: () => number;
  isCurrent: (seq: number) => boolean;
} {
  let latest = 0;
  return {
    next: () => ++latest,
    isCurrent: (seq: number) => seq === latest,
  };
}

export function isTargetContextValid(
  mounted: boolean,
  capturedNode: number,
  currentNode: number | null,
): boolean {
  return mounted && currentNode === capturedNode;
}

const CROP_ROW_XS = [-3.6, -2.7, -1.8, -0.9, 0.0, 0.95, 1.85, 2.75, 3.65] as const;

/**
 * Deterministic furrow & raised-bed micro-relief for cultivated crop rows.
 * Suppressed smoothly to `0` across the central soil cutaway pit & plinth collar
 * (`[-0.72..0.72, -0.62..0.78]`) so dual probes remain completely unobstructed.
 */
export function furrowTerrainHeight(x: number, z: number): number {
  if (Math.abs(x) <= 0.72 && z >= -0.62 && z <= 0.78) return 0;
  if (Math.abs(x) > 6.8 || z < -5.8 || z > 6.4) return 0;

  let minRowDist = 99;
  for (let i = 0; i < CROP_ROW_XS.length; i++) {
    const d = Math.abs(x - CROP_ROW_XS[i]);
    if (d < minRowDist) minRowDist = d;
  }
  const ridge = Math.max(0, 1 - minRowDist / 0.36);
  const smoothRidge = ridge * ridge * (3 - 2 * ridge) * 0.028;
  const micro = Math.sin(x * 3.1 + z * 2.4) * 0.004 + Math.cos(x * 5.7 - z * 4.3) * 0.003;

  // Smooth feather near the soil pit margin so vertices don't tear into the liner walls
  const dxPit = Math.max(0, Math.abs(x) - 0.72);
  const dzPit = z < -0.62 ? -0.62 - z : z > 0.78 ? z - 0.78 : 0;
  const pitDist = Math.hypot(dxPit, dzPit);
  const pitBlend = Math.abs(x) < 1.05 && z > -0.95 && z < 1.1 ? Math.min(1, pitDist / 0.32) : 1;

  return Math.round((smoothRidge + micro) * pitBlend * 10000) / 10000;
}

export const SOIL_VIEW_CAMERA = {
  pos: [0.38, 0.34, 0.96] as [number, number, number],
  target: [0, -0.16, 0.0] as [number, number, number],
};

/**
 * Excludes crop tufts inside the central soil pit / plinth corridor, irrigation manifold,
 * and the `Soil` view camera sightline pocket so probes and horizons are never photobombed.
 */
export function isTuftObstructingPitOrSoilCam(bx: number, bz: number): boolean {
  if (Math.abs(bx) < 0.72 && bz > -0.74 && bz < 1.55) return true;
  if (Math.hypot(bx - 0.22, bz - 0.55) < 0.36) return true;
  if (Math.hypot(bx - SOIL_VIEW_CAMERA.pos[0], bz - SOIL_VIEW_CAMERA.pos[2]) < 1.02) return true;
  return false;
}

export const PADDY_WATER_BASINS: readonly { x: number; y: number; z: number; w: number; d: number }[] = [
  // Flooded basin segmented around central pit [-0.56..0.56, -0.46..0.62] inside [-6.78..6.78, -5.74..6.34]
  { x: 0, y: 0.008, z: -3.1, w: 13.56, d: 5.28 },
  { x: 0, y: 0.008, z: 3.48, w: 13.56, d: 5.72 },
  { x: -3.67, y: 0.008, z: 0.08, w: 6.22, d: 1.08 },
  { x: 3.67, y: 0.008, z: 0.08, w: 6.22, d: 1.08 },
];

export function skyStateForSolarHour(
  solarHour: number,
  raining: boolean,
): {
  sunPosition: [number, number, number];
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  exposure: number;
} {
  const m = solarMetrics(solarHour, raining);
  const elev = m.sunElevationDeg;
  if (!m.daylight) {
    return {
      sunPosition: [m.sunPosition[0], -2.5, m.sunPosition[2]],
      turbidity: 2.5,
      rayleigh: 0.45,
      mieCoefficient: 0.003,
      mieDirectionalG: 0.72,
      exposure: 0.58,
    };
  }
  if (raining) {
    return {
      sunPosition: m.sunPosition,
      turbidity: 8.4,
      rayleigh: 1.35,
      mieCoefficient: 0.015,
      mieDirectionalG: 0.85,
      exposure: 0.74,
    };
  }
  const lowSun = elev < 22;
  return {
    sunPosition: m.sunPosition,
    turbidity: lowSun ? 4.2 : 1.6,
    rayleigh: lowSun ? 2.45 : 1.15,
    mieCoefficient: lowSun ? 0.0045 : 0.0015,
    mieDirectionalG: lowSun ? 0.8 : 0.76,
    exposure: lowSun ? 0.8 : 0.82,
  };
}

export interface EnclosureWireRoute {
  id: string;
  color: string;
  radius: number;
  points: [number, number, number][];
}

export const ENCLOSURE_WIRE_ROUTES: EnclosureWireRoute[] = [
  {
    id: "pv-pos",
    color: "#c93529",
    radius: 0.0036,
    points: [
      [0.072, 1.505, 0.12],
      [0.015, 1.47, 0.125],
      [-0.085, 1.45, 0.135],
      [-0.145, 1.415, 0.142],
    ],
  },
  {
    id: "pv-neg",
    color: "#1b2025",
    radius: 0.0036,
    points: [
      [0.084, 1.505, 0.126],
      [0.025, 1.462, 0.13],
      [-0.078, 1.44, 0.142],
      [-0.125, 1.41, 0.148],
    ],
  },
  {
    id: "mppt-batt-ina",
    color: "#d98829",
    radius: 0.004,
    points: [
      [-0.145, 1.352, 0.142],
      [-0.14, 1.295, 0.155],
      [-0.095, 1.275, 0.158],
      [-0.032, 1.375, 0.142],
    ],
  },
  {
    id: "i2c-mcu-lora",
    color: "#2b7dc9",
    radius: 0.0032,
    points: [
      [-0.015, 1.385, 0.142],
      [0.03, 1.345, 0.148],
      [0.075, 1.375, 0.148],
      [0.14, 1.33, 0.146],
      [0.175, 1.295, 0.146],
    ],
  },
  {
    id: "adc-relay-gland",
    color: "#279964",
    radius: 0.0036,
    points: [
      [0.035, 1.21, 0.145],
      [0.095, 1.215, 0.15],
      [0.155, 1.19, 0.152],
      [0.14, 1.115, 0.152],
    ],
  },
  {
    id: "rf-coax-sma",
    color: "#cba348",
    radius: 0.003,
    points: [
      [0.175, 1.32, 0.142],
      [0.185, 1.41, 0.132],
      [0.13, 1.475, 0.125],
      [0.078, 1.505, 0.12],
    ],
  },
];
