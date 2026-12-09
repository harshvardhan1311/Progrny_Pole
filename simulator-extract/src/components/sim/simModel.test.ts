import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { Plot, Pole, Reading, WaterDecision, WaterRun } from "@/lib/types";
import { createPoleTextures, buildPoleMaterials } from "./materials";
import { applyCropWindShader, CROP_WIND_CACHE_KEY } from "./cropWindShader";
import {
  ANIMAL_NEAR,
  ANIMAL_START,
  CAD_HOTSPOTS,
  CAMERA_FOV_HEIGHT,
  CAMERA_FOV_ROTATION_X,
  CAMERA_LENS_ORIGIN,
  CAMERA_QUADRAT_CENTER,
  ENCLOSURE_WIRE_ROUTES,
  PADDY_WATER_BASINS,
  PIR_ARC_RAD,
  PIR_FAN_ROTATION_Z,
  PIR_ORIGIN,
  PIR_RADIUS,
  SOIL_VIEW_CAMERA,
  attemptPirDispatch,
  batterySocPct,
  classifySseSyncActions,
  computeTxLedIntensity,
  createLatestRequestGuard,
  defaultEnvPreview,
  deriveSimTelemetry,
  furrowTerrainHeight,
  isTargetContextValid,
  isTuftObstructingPitOrSoilCam,
  nextWildlifePhase,
  resolveLeafScanMode,
  selectActiveFault,
  shouldResetAnimalOnPhase,
  skyStateForSolarHour,
  solarMetrics,
  wildlifeApproachYaw,
} from "./simModel";

const PLOT: Plot = {
  id: "plot-b",
  name: "Plot B · Pole 2",
  farmer: "Mohan Singh",
  farmerHi: "मोहन सिंह",
  village: "Marh",
  crop: "mustard",
  variety: "RH-749",
  areaHa: 0.06,
  sowingDate: "2026-10-20",
  growthStage: "development",
  soilType: "sandy loam",
  irrigationSource: "canal",
  polygon: [],
  centroid: { x: 430, y: 470 },
  soilCard: {
    sampledOn: "2026-10-09",
    pH: 7.4,
    ec: 0.3,
    organicCarbon: 0.5,
    nitrogen: 180,
    phosphorus: 14,
    potassium: 165,
    sulphur: 12,
    zinc: 0.6,
    iron: 4.5,
    copper: 0.4,
    manganese: 3.1,
    boron: 0.5,
  },
  ndvi: 0.26,
  rootZoneMm: 500,
  tawMm: 60,
  storedMm: 52,
  controlStoredMm: 55,
  probeFraction: 0.72,
  language: "doi",
  poleId: "pole-2",
  hostCrop: false,
};

const POLE: Pole = {
  id: "pole-2",
  nodeId: 2,
  plotId: "plot-b",
  name: "Pole B1",
  mode: "simulated",
  status: "online",
  lastSeen: 1_800_000_000_000,
  firmware: "twin",
  batteryV: 3.85,
  rssi: -94,
  snr: 7.2,
  seq: 42,
  valve: "closed",
  valveUntil: null,
  siren: false,
  camera: false,
  sensors: ["soil15", "soil45", "valve", "flow"],
};

const READING: Reading = {
  nodeId: 2,
  seq: 42,
  timestamp: 1_800_000_000_000,
  soil15: 68.4,
  soil45: 73.1,
  airTemp: 22.5,
  rh: 58,
  light: 24500,
  soilTemp: 20.1,
  battery: 3.85,
  rssi: -94,
  snr: 7.2,
  diseaseClass: 255,
  confidence: 0,
  flags: 0,
  hopCount: 2,
  sf: 9,
  airtimeMs: 185,
  rssiDbm: -94,
  snrDb: 7.2,
};

describe("solarMetrics", () => {
  it("computes midday irradiance vs zero at midnight and attenuates in rain", () => {
    const noon = solarMetrics(12, false);
    const rainNoon = solarMetrics(12, true);
    const midnight = solarMetrics(0, false);

    expect(noon.daylight).toBe(true);
    expect(noon.irradianceWm2).toBeGreaterThan(800);
    expect(noon.panelWatts).toBeGreaterThan(6);
    expect(rainNoon.irradianceWm2).toBeLessThan(noon.irradianceWm2 * 0.4);
    expect(midnight.daylight).toBe(false);
    expect(midnight.irradianceWm2).toBe(0);
    expect(midnight.panelWatts).toBe(0);

    for (const h of [0, 6, 12, 18, 24]) {
      const m = solarMetrics(h, false);
      expect(m.sunPosition.every(Number.isFinite)).toBe(true);
      expect(Number.isFinite(m.luxEstimate)).toBe(true);
    }
  });
});

describe("batterySocPct", () => {
  it("maps cell voltage safely without NaN across extremes and null", () => {
    expect(batterySocPct(null)).toBeNull();
    expect(batterySocPct(Number.NaN)).toBeNull();
    expect(batterySocPct(3.0)).toBe(0);
    expect(batterySocPct(4.3)).toBe(100);
    expect(batterySocPct(3.7)).toBe(50);
  });
});

describe("deriveSimTelemetry", () => {
  it("exposes all 8 CAD hardware hotspots", () => {
    expect(CAD_HOTSPOTS).toHaveLength(8);
    expect(CAD_HOTSPOTS.every((h) => h.pin.length === 3 && h.pin.every(Number.isFinite))).toBe(true);
  });

  it("handles null readings cleanly and applies sensor-fail and low-battery fault semantics", () => {
    const baseEnv = defaultEnvPreview();
    const empty = deriveSimTelemetry({
      plot: PLOT,
      pole: POLE,
      reading: null,
      decision: null,
      guardCostPct: 0,
      fault: "none",
      activeRun: null,
      env: baseEnv,
    });
    expect(empty.soil15Pct).toBeCloseTo(72, 1);
    expect(empty.soil45Pct).toBeNull();
    expect(empty.hasPreviewOverride).toBe(false);

    const sensorFail = deriveSimTelemetry({
      plot: PLOT,
      pole: POLE,
      reading: READING,
      decision: null,
      guardCostPct: 0.4,
      fault: "sensor-fail",
      activeRun: null,
      env: baseEnv,
    });
    expect(sensorFail.sensor45Failed).toBe(true);
    expect(sensorFail.soil45Pct).toBeNull();
    expect(sensorFail.soil15Pct).toBeCloseTo(68.4, 1);

    const lowBatt = deriveSimTelemetry({
      plot: PLOT,
      pole: POLE,
      reading: READING,
      decision: null,
      guardCostPct: 0.4,
      fault: "low-battery",
      activeRun: null,
      env: baseEnv,
    });
    expect(lowBatt.lowBattery).toBe(true);
    expect(lowBatt.batteryV).toBeLessThan(3.3);
    expect(lowBatt.batterySocPct).not.toBeNull();
  });

  it("tracks preview overrides explicitly and computes active irrigation flow", () => {
    const decision = { shouldIrrigate: false, storedMm: 52, madMm: 30, tawMm: 60 } as WaterDecision;
    const run = {
      id: "water-1",
      nodeId: 2,
      startedAt: 1000,
      until: 61000,
      status: "running",
      flowLpm: 25,
      efficiency: 0.7,
      scheduledGrossLitres: 25,
      scheduledNetLitres: 17.5,
      appliedGrossLitres: 12.5,
      appliedNetLitres: 8.75,
      updatedAt: 31000,
      source: "emulated-estimate",
    } as WaterRun;
    const preview = { ...defaultEnvPreview(), overrideEnv: true, cropOverride: "wheat" as const };
    const tel = deriveSimTelemetry({
      plot: PLOT,
      pole: POLE,
      reading: READING,
      decision,
      guardCostPct: 0.2,
      fault: "none",
      activeRun: run,
      env: preview,
    });
    expect(tel.crop).toBe("wheat");
    expect(tel.flowLpm).toBe(25);
    expect(tel.deliveredLitres).toBe(8.75);
    expect(tel.hasPreviewOverride).toBe(true);
  });
});

describe("nextWildlifePhase", () => {
  it("lingers inside PIR zone when disarmed, triggers on armed intrusion, and flees when active", () => {
    expect(nextWildlifePhase("approach", 0.1, false, false)).toEqual({ phase: "linger", triggerPir: false });
    expect(nextWildlifePhase("approach", 1.1, true, false)).toEqual({ phase: "flee", triggerPir: true });
    expect(nextWildlifePhase("linger", 0.05, true, false)).toEqual({ phase: "flee", triggerPir: true });
    expect(nextWildlifePhase("linger", 0.05, false, true)).toEqual({ phase: "flee", triggerPir: false });
    expect(nextWildlifePhase("away", 5.0, true, true)).toEqual({ phase: "away", triggerPir: false });
  });
});

describe("selectActiveFault and resolveLeafScanMode", () => {
  it("picks the newest non-expired fault for a node and clears when none is latest", () => {
    const now = 1_800_000_050_000;
    expect(
      selectActiveFault(
        [
          { nodeId: 1, kind: "low-battery", ts: now - 40_000 },
          { nodeId: 1, kind: "sensor-fail", ts: now - 5_000 },
          { nodeId: 2, kind: "packet-loss", ts: now - 1_000 },
        ],
        1,
        now,
      ),
    ).toBe("sensor-fail");

    expect(
      selectActiveFault(
        [
          { nodeId: 1, kind: "sensor-fail", ts: now - 10_000 },
          { nodeId: 1, kind: "none", ts: now - 2_000 },
        ],
        1,
        now,
      ),
    ).toBe("none");

    expect(selectActiveFault([], null, now)).toBe("none");
  });

  it("keeps backend ONNX diagnosis strictly paddy-only while marking non-paddy as preview", () => {
    expect(resolveLeafScanMode("paddy")).toBe("onnx-paddy");
    expect(resolveLeafScanMode("wheat")).toBe("preview-only");
    expect(resolveLeafScanMode("mustard")).toBe("preview-only");
  });
});

describe("forward +Z optical cone & PIR fan geometry", () => {
  it("aims the camera FOV cone forward onto the +Z ground canopy quadrat rather than behind the pole", () => {
    const base = new THREE.Vector3(0, -CAMERA_FOV_HEIGHT, 0)
      .applyEuler(new THREE.Euler(CAMERA_FOV_ROTATION_X, 0, 0, "XYZ"))
      .add(new THREE.Vector3(...CAMERA_LENS_ORIGIN));
    expect(base.x).toBeCloseTo(CAMERA_QUADRAT_CENTER[0], 3);
    expect(base.y).toBeCloseTo(CAMERA_QUADRAT_CENTER[1], 3);
    expect(base.z).toBeCloseTo(CAMERA_QUADRAT_CENTER[2], 3);
    expect(base.z).toBeGreaterThan(1.8);
  });

  it("aims the PIR detection sector strictly forward (+Z) covering approaching wildlife", () => {
    const centerRay = new THREE.Vector3(
      PIR_RADIUS * Math.cos(PIR_ARC_RAD / 2),
      PIR_RADIUS * Math.sin(PIR_ARC_RAD / 2),
      0,
    )
      .applyEuler(new THREE.Euler(-Math.PI / 2, 0, PIR_FAN_ROTATION_Z, "XYZ"))
      .add(new THREE.Vector3(...PIR_ORIGIN));
    expect(centerRay.x).toBeCloseTo(0, 3);
    expect(centerRay.y).toBeCloseTo(PIR_ORIGIN[1], 3);
    expect(centerRay.z).toBeGreaterThan(3.5);
  });
});

describe("cutaway cabinet materials, wildlife PIR dispatch, TX pulse, and twin async guards", () => {
  it("keeps cutaway cabinet shell and hinged door double-sided so interior faces stay visible", () => {
    const tex = createPoleTextures();
    const mats = buildPoleMaterials(tex);
    try {
      expect(mats.shellMat.side).toBe(THREE.DoubleSide);
      expect(mats.doorMat.side).toBe(THREE.DoubleSide);
      expect(mats.shellMat).not.toBe(mats.polyMat);
      expect(mats.doorMat).not.toBe(mats.polyMat);
    } finally {
      for (const m of mats.all) m.dispose();
      tex.dispose();
    }
  });

  it("defers latching PIR trigger when gateway request is busy so the next frame retries cleanly", () => {
    let calls = 0;
    const busyAttempt = attemptPirDispatch(true, () => {
      calls += 1;
    });
    expect(busyAttempt).toBe(false);
    expect(calls).toBe(0);

    const freeAttempt = attemptPirDispatch(false, () => {
      calls += 1;
    });
    expect(freeAttempt).toBe(true);
    expect(calls).toBe(1);

    expect(shouldResetAnimalOnPhase("away")).toBe(true);
    expect(shouldResetAnimalOnPhase("approach")).toBe(true);
    expect(shouldResetAnimalOnPhase("linger")).toBe(false);
    expect(shouldResetAnimalOnPhase("flee")).toBe(false);
    expect(wildlifeApproachYaw(ANIMAL_START, ANIMAL_NEAR)).toBeCloseTo(
      Math.atan2(ANIMAL_NEAR[0] - ANIMAL_START[0], ANIMAL_NEAR[2] - ANIMAL_START[2]) - Math.PI / 2,
      6,
    );
  });

  it("drives LoRa TX LED intensity cleanly from seq timestamp and drops glow when gateway-offline", () => {
    expect(computeTxLedIntensity(400, "none", 0)).toBeCloseTo(3.8, 3);
    expect(computeTxLedIntensity(400, "gateway-offline", 0)).toBeLessThan(1);
    expect(computeTxLedIntensity(2500, "none", 0)).toBeLessThan(1);
  });

  it("refreshes pending faults on SSE reset and discards stale out-of-order responses and node switches", async () => {
    expect(classifySseSyncActions("reset")).toEqual({ command: true, guard: true, faults: true });
    expect(classifySseSyncActions("fault")).toEqual({ command: false, guard: false, faults: true });
    expect(classifySseSyncActions("command")).toEqual({ command: true, guard: true, faults: false });

    const guard = createLatestRequestGuard();
    const s1 = guard.next();
    const s2 = guard.next();

    let applied = "initial";
    const slowPoll = new Promise<void>((resolve) =>
      setTimeout(() => {
        if (guard.isCurrent(s1)) applied = "stale-fault";
        resolve();
      }, 25),
    );
    const fastPoll = Promise.resolve().then(() => {
      if (guard.isCurrent(s2)) applied = "fresh-none";
    });

    await Promise.all([slowPoll, fastPoll]);
    expect(applied).toBe("fresh-none");
    expect(isTargetContextValid(true, 1, 1)).toBe(true);
    expect(isTargetContextValid(true, 1, 2)).toBe(false);
    expect(isTargetContextValid(false, 1, 1)).toBe(false);
  });
});

describe("photoreal terrain ridges, physical sky, wind shader, and enclosure wiring", () => {
  it("shapes raised plowed crop furrows while keeping the soil cutaway pit completely flat", () => {
    const ridgeY = furrowTerrainHeight(0.95, 2.0);
    const furrowY = furrowTerrainHeight(0.48, 2.0);
    expect(ridgeY - furrowY).toBeGreaterThan(0.015);
    expect(furrowTerrainHeight(0, 0)).toBe(0);
    expect(furrowTerrainHeight(0.35, 0.2)).toBe(0);
  });

  it("computes realistic Preetham sky turbidity and exposure across solar hours and rain", () => {
    const midday = skyStateForSolarHour(12.5, false);
    const rainy = skyStateForSolarHour(12.5, true);
    const sunset = skyStateForSolarHour(17.6, false);
    const night = skyStateForSolarHour(23, false);
    expect(midday.sunPosition[1]).toBeGreaterThan(15);
    expect(midday.turbidity).toBeLessThan(6);
    expect(midday.exposure).toBeGreaterThan(0.7);
    expect(midday.exposure).toBeLessThanOrEqual(0.9);
    expect(night.exposure).toBeLessThan(midday.exposure);
    expect(rainy.turbidity).toBeGreaterThanOrEqual(7);
    expect(sunset.rayleigh).toBeGreaterThan(2.0);
  });

  it("attaches GPU wind shader hook with world-to-instance wind transform", () => {
    const mat = new THREE.MeshStandardMaterial();
    const uniforms = {
      uTime: { value: 1.5 },
      uWindStrength: { value: 0.25 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
    };
    applyCropWindShader(mat, uniforms);
    expect(mat.customProgramCacheKey()).toBe(CROP_WIND_CACHE_KEY);

    const mockShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: "#include <common>\nvoid main() {\n#include <begin_vertex>\n}",
    };
    mat.onBeforeCompile(mockShader as never, {} as never);
    expect(mockShader.uniforms.uWindDir).toBe(uniforms.uWindDir);
    expect(mockShader.vertexShader).toContain("uniform vec2 uWindDir;");
    expect(mockShader.vertexShader).toContain("instanceMatrix[0].xz");
    expect(mockShader.vertexShader).toContain("localWind");
    mat.dispose();
  });

  it("keeps Soil view rays unobstructed above pit lip and excludes conflicting crop tufts", () => {
    const [cx, cy, cz] = SOIL_VIEW_CAMERA.pos;
    // Both 15 cm (y=-0.15) and 45 cm (y=-0.32) probes at z=0.01 must stay visible above plotFront lip (z=0.62, y=0)
    for (const targetY of [-0.15, -0.32]) {
      const tAtLip = (cz - 0.62) / (cz - 0.01);
      const yAtLip = cy + tAtLip * (targetY - cy);
      expect(yAtLip).toBeGreaterThan(0.08);
    }
    expect(isTuftObstructingPitOrSoilCam(0.0, 0.2)).toBe(true);
    expect(isTuftObstructingPitOrSoilCam(0.95, 0.9)).toBe(true);
    expect(isTuftObstructingPitOrSoilCam(-2.7, 2.3)).toBe(false);
  });

  it("covers full bunded paddy field without intersecting central soil pit", () => {
    expect(PADDY_WATER_BASINS.length).toBe(4);
    for (const b of PADDY_WATER_BASINS) {
      const x0 = b.x - b.w / 2;
      const x1 = b.x + b.w / 2;
      const z0 = b.z - b.d / 2;
      const z1 = b.z + b.d / 2;
      const overlapsPit = x1 > -0.56 + 1e-4 && x0 < 0.56 - 1e-4 && z1 > -0.46 + 1e-4 && z0 < 0.62 - 1e-4;
      expect(overlapsPit).toBe(false);
    }
  });

  it("builds physical clearcoat solar/glass/gasket materials and bounded DIN wire routes", () => {
    const tex = createPoleTextures();
    const mats = buildPoleMaterials(tex);
    try {
      expect(mats.solarCellMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(mats.solarCellMat.clearcoat).toBeGreaterThan(0.7);
      expect(mats.glassMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(mats.glassMat.clearcoat).toBeGreaterThan(0.8);
      expect(mats.gasketMat).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(mats.shellMat.side).toBe(THREE.DoubleSide);
      expect(mats.doorMat.side).toBe(THREE.DoubleSide);
    } finally {
      for (const m of mats.all) m.dispose();
      tex.dispose();
    }

    expect(ENCLOSURE_WIRE_ROUTES.length).toBeGreaterThanOrEqual(5);
    for (const route of ENCLOSURE_WIRE_ROUTES) {
      expect(route.points.length).toBeGreaterThanOrEqual(3);
      for (const [x, y, z] of route.points) {
        expect(x).toBeGreaterThanOrEqual(-0.26);
        expect(x).toBeLessThanOrEqual(0.26);
        expect(y).toBeGreaterThanOrEqual(1.1);
        expect(y).toBeLessThanOrEqual(1.52);
        expect(z).toBeGreaterThanOrEqual(0.06);
        expect(z).toBeLessThanOrEqual(0.25);
      }
    }
  });
});
