# 3D Field Hardware Simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/sim` into an ultra-realistic, physically grounded, cutaway-capable, gateway-synchronized 3D hardware and farmland twin powered by `bhumesh_cad.f3d`.

**Architecture:** Extract all 10 CAD bodies (`2,798` triangles) from `scripts/cad/bhumesh_cad.f3d` into a multi-part offline `.glb` asset under `public/cad/` (`21` articulated semantic sub-meshes). Drive PBR materials, an animated interior PCB cutaway (`ESP32-S3-CAM`, `SX1262`, `CN3791`, `INA219`, `ADS1115`, `LiFePO4`), forward-aligned optics/PIR/wildlife, plumbed drip irrigation (`YF-S201` + laterals + `15/45 cm` soil pit), and plot-specific crops (`wheat`, `mustard`, `paddy`) cleanly from gateway SSE state plus an interactive Demo Sandbox.

**Tech Stack:** Next.js `16.4.6`, React `19.3.1`, Three.js `^0.187.0`, `@react-three/fiber` `^9.8.2`, `@react-three/drei` `^10.7.9`, TypeScript `^5.7.2`, Vitest `^2.1.8`, Python `3.14.5`, Playwright.

**Spec:** [2026-11-28-3d-hardware-simulator-design.md](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/docs/superpowers/specs/2026-11-28-3d-hardware-simulator-design.md)

## Global Constraints

- **100% offline runtime:** Zero external CDN, HDRI, Draco WASM, or font network calls; all 3D assets live in `public/cad/`, textures via procedural `<canvas>`, siren audio via Web Audio API.
- **Asset path isolation:** Never write `.glb`/CAD assets into gitignored `public/models/` (reserved for ONNX ML weights); place CAD assets in `public/cad/`.
- **Strict `GET` purity:** `/api/state`, `/api/sim/pending`, `/api/command`, and `/api/deterrence` `GET` handlers remain strictly read-only (`water-read-side-effects.regression.test.ts` must pass untouched).
- **API & test compatibility:** Preserve existing accessible button labels on `/sim` (`Arm auto`, `Trigger animal`, `Siren + strobe`, `Stop outputs`, `Start irrigation`, `Stop irrigation`) and keep `tickMany(steps)` / `tickOnce()` call signatures untouched when `drySteps` is omitted (`api-contracts.test.ts`).
- **Farmer safety & transparent overrides:** Never weaken `canStartWater(decision)` on `/farmer` or relax `/api/diagnose` paddy-only validation; non-gateway visual tweaks or non-paddy leaf previews in `/sim` must carry an explicit `PREVIEW OVERRIDE` badge.
- **Workspace hygiene:** No `.git` repository exists in `c:\Users\sharm\Downloads\hydrogen\Bhumesh`, so skip `git commit` steps; run verification via `C:\Users\sharm\AppData\Local\Python\bin\python.exe` (not the WindowsApps alias).

## Review Focus

1. **CAD `.glb` extraction completeness:** Bounding-box splits across the 10 bodies must preserve all `2,798` triangles with finite normals, `base_plate` grounded at `Y = 0`, probes extending below `Y = 0`, and `valve_handwheel` centered on its rotary stem axis *(pinned in Task 1)*.
2. **Plot-B crop switch regressions:** Switching `plot-b` to `mustard` must update `season-b-2526` and `advice-3` without breaking `/farmer`, `/`, `market`, or any existing Vitest/Playwright suite *(pinned in Task 2)*.
3. **`POST /api/sim/tick` backward compatibility:** Omitting `drySteps` must invoke `tickMany(steps)` / `tickOnce()` identically for mocked tests, while `drySteps` must clamp `soil15`/`soil45` above wilting floor cleanly *(pinned in Task 3)*.
4. **Fault & `null`-telemetry resilience in 3D view model:** `sensor-fail`, `low-battery`, `gateway-offline`, `null` readings, and midnight/noon extremes (`0..24 h`) must never yield `NaN` in solar watts, bank SoC %, probe bars, or Three.js light/scale values *(pinned in Task 4)*.
5. **Wildlife & Plot-switch resource safety:** Disarmed animal arrival must linger inside `+Z` PIR corridor instead of teleporting away; rapid plot switches and component unmount must clear timers, cancel in-flight waits, and dispose Three.js textures/`AudioContext` without console errors *(pinned in Tasks 5, 7, 8)*.

---

### Task 1: Extract `bhumesh_cad.f3d` into Offline Multi-Part `.glb` Asset

**Files:**
- Input: `scripts/cad/bhumesh_cad.f3d` (already staged)
- Create: `scripts/export-cad-glb.py`
- Create: `public/cad/bhumesh-pole.glb`
- Create: `public/cad/bhumesh-pole.manifest.json`
- Test: `tests/cad_glb_test.py`

**Interfaces:**
- Produces:
  - `scripts/export-cad-glb.py` (`export_cad(f3d_path: Path, glb_out: Path, manifest_out: Path) -> dict`)
  - `public/cad/bhumesh-pole.glb`: glTF 2.0 binary (`scale = 0.1` m/CAD unit, `Y`-up) with exact 21 named nodes:
    `base_plate`, `mast`, `solar_cells`, `solar_frame`, `solar_collar`, `camera_body`, `camera_hood`, `camera_lens_glass`, `pir_module`, `beacon_bracket`, `beacon_collar`, `beacon_dome`, `enclosure_shell`, `enclosure_door`, `lora_antenna`, `valve_handwheel`, `valve_stem`, `valve_body`, `valve_pipe`, `probe_left`, `probe_right`
  - `public/cad/bhumesh-pole.manifest.json`: `{ version, totalVertices, totalTriangles, bodies, nodes: Record<string, { triangles, min, max, center }> }`

- [ ] **Step 1: Write the failing test `tests/cad_glb_test.py`**

```python
import json
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLB = ROOT / "public/cad/bhumesh-pole.glb"
MANIFEST = ROOT / "public/cad/bhumesh-pole.manifest.json"
EXPECTED_NODES = {
    "base_plate", "mast", "solar_cells", "solar_frame", "solar_collar",
    "camera_body", "camera_hood", "camera_lens_glass", "pir_module",
    "beacon_bracket", "beacon_collar", "beacon_dome", "enclosure_shell",
    "enclosure_door", "lora_antenna", "valve_handwheel", "valve_stem",
    "valve_body", "valve_pipe", "probe_left", "probe_right",
}


class CadGlbTests(unittest.TestCase):
    def test_glb_and_manifest_match_cad_geometry(self):
        self.assertTrue(GLB.exists(), "missing public/cad/bhumesh-pole.glb")
        self.assertTrue(MANIFEST.exists(), "missing public/cad/bhumesh-pole.manifest.json")
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        self.assertEqual(manifest["totalTriangles"], 2798)
        self.assertEqual(set(manifest["nodes"].keys()), EXPECTED_NODES)
        self.assertGreaterEqual(manifest["nodes"]["base_plate"]["min"][1], -1e-4)
        self.assertLess(manifest["nodes"]["probe_left"]["min"][1], -0.25)
        self.assertLess(manifest["nodes"]["probe_right"]["min"][1], -0.25)

        raw = GLB.read_bytes()
        magic, version, length = struct.unpack_from("<4sII", raw, 0)
        self.assertEqual(magic, b"glTF")
        self.assertEqual(version, 2)
        self.assertEqual(length, len(raw))
        jlen, jtype = struct.unpack_from("<I4s", raw, 12)
        self.assertEqual(jtype, b"JSON")
        gltf = json.loads(raw[20:20 + jlen].decode("utf-8"))
        names = {n["name"] for n in gltf["nodes"]}
        self.assertTrue(EXPECTED_NODES.issubset(names))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `C:\Users\sharm\AppData\Local\Python\bin\python.exe -m unittest tests/cad_glb_test.py -v`
Expected: FAIL with `"missing public/cad/bhumesh-pole.glb"`.

- [ ] **Step 3: Implement `scripts/export-cad-glb.py` and generate `.glb` + `.manifest.json`**

Write `scripts/export-cad-glb.py` to:
- Extract `OGS.BlobFolder/OGS/DefaultScene/world` & `stream_mesh_000` from `scripts/cad/bhumesh_cad.f3d`.
- Decode all 10 bodies (`56`-byte vertex stride: `3f pos`, `3f normal`, `2f uv`, `3f tangent`, `3f bitangent`; `uint32` triangle indices) and scale positions by `0.1`.
- Classify each face in Bodies `0..9` into one of the `21` semantic node buckets using deterministic face bounding predicates (`Body 2` solar cells on upper face plane/grooves vs frame/collar; `Body 3` lens `Z >= 3.4`, pir `Y >= 20.6`; `Body 4` bracket `Y <= 18.45`, collar `<= 19.65`, dome `> 19.65`; `Body 5` door+bolts `Z >= 2.68`; `Body 7` handwheel `Y >= 5.55` localized around its `(0.078, 0.57, 0.078)` m pivot node translation so rotating `valve_handwheel.rotation.y` spins cleanly in place; `enclosure_door` & `solar_panel` similarly retain clean transforms).
- Emit valid glTF 2.0 `.glb` (`JSON` + `BIN` chunks 4-byte padded) with `POSITION` (`VEC3`, `min`/`max`), `NORMAL` (`VEC3`), `TEXCOORD_0` (`VEC2`), `SCALAR` `UNSIGNED_SHORT` indices (using `UNSIGNED_INT` if needed), and write `public/cad/bhumesh-pole.manifest.json`.

- [ ] **Step 4: Run script + verify test passes**

Run: `C:\Users\sharm\AppData\Local\Python\bin\python.exe scripts/export-cad-glb.py; C:\Users\sharm\AppData\Local\Python\bin\python.exe -m unittest tests/cad_glb_test.py -v`
Expected: Script writes `public/cad/bhumesh-pole.glb` & `.manifest.json`; `CadGlbTests` exits `0` (`OK`).

---

### Task 2: Align Plot B (`Mustard`) Across Seed Data & Advisory Records

**Files:**
- Modify: `src/lib/seed.ts:216-243,387-396,455-464,491-511`
- Test: `src/lib/seed.test.ts` (Create focused seed-consistency test)

**Interfaces:**
- Produces updated `buildPlots()`, `buildSeasons()`, `buildAdvice()`, `buildAlerts()` in `src/lib/seed.ts`:
  - `plot-a`: `crop: "wheat"`, `variety: "HD-3086"`
  - `plot-b`: `crop: "mustard"`, `variety: "RH-749"`, `sowingDate: "2026-10-20"`, `growthStage: "development"` (keeper `"Mohan Singh"` unchanged)
  - `plot-c`: `crop: "paddy"`, `variety: "Pusa Basmati 1121"`
  - `season-b-2526`: `crop: "mustard"`, `variety: "RH-749"`, `sowingDate: "2025-10-18"`, `harvestDate: "2026-03-22"`, `yieldTHa: 1.7`
  - `advice-3` (`plot-b`): pre-flowering mustard top-dress advice (no `"crown-root initiation"` text)
  - `buildAlerts`: `affectedPlotIds: ["farm-3"]` (host paddy farm, consistent until rebuilt by `engine.ts`)

- [ ] **Step 1: Write failing test `src/lib/seed.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";

describe("seeded district demo coverage", () => {
  it("provides one poled field for each Jammu crop without cross-crop CRI leakage", () => {
    const seed = buildSeed(new Date("2026-11-28T10:00:00Z"));
    expect(seed.plots.map((p) => p.crop)).toEqual(["wheat", "mustard", "paddy"]);
    const plotB = seed.plots.find((p) => p.id === "plot-b");
    expect(plotB?.farmer).toBe("Mohan Singh");
    expect(plotB?.variety).toBe("RH-749");
    const seasonB = seed.seasons.find((s) => s.id === "season-b-2526");
    expect(seasonB?.crop).toBe("mustard");
    const adviceB = seed.advice.find((a) => a.plotId === "plot-b");
    expect(adviceB?.body.toLowerCase()).not.toContain("crown-root initiation");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/seed.test.ts`
Expected: FAIL (`expected ["wheat", "wheat", "paddy"] to deeply equal ["wheat", "mustard", "paddy"]`).

- [ ] **Step 3: Update `src/lib/seed.ts`**

Update `plot-b` (`crop: "mustard"`, `variety: "RH-749"`, `sowingDate: "2026-10-20"`), `season-b-2526`, `advice-3` (in EN/HI/DO), and placeholder `buildAlerts` `affectedPlotIds` in `src/lib/seed.ts`.

- [ ] **Step 4: Run Vitest suite (`seed.test.ts` + market/engine/farmer tests)**

Run: `npx vitest run src/lib/seed.test.ts src/lib/market/market.test.ts src/lib/engine.test.ts src/components/farmer/model.test.ts`
Expected: All tests PASS.

---

### Task 3: Accelerated Soil Dry-Down (`drySteps`) for Twin & `/api/sim/tick`

**Files:**
- Modify: `src/lib/validation.ts:46`
- Modify: `src/lib/twin.ts:317-323`
- Modify: `app/api/sim/tick/route.ts:1-39`
- Test: `src/lib/twin.test.ts` & `src/lib/api-contracts.test.ts`

**Interfaces:**
- Produces:
  - `tickSchema`: `z.object({ steps: finite(1, 40).int().default(1), drySteps: finite(1, 40).int().optional(), dryNodeId: nodeId.optional() }).strict()`
  - `dryMany(steps: number, nodeId?: number): TickResult` exported from `src/lib/twin.ts`: cancels pending wet `target15`/`target45` on target node(s), depletes `probe15` by `0.025` per step (clamped `>= 0.14`) and `probe45` by `0.015` per step (clamped `>= 0.16`), and calls `tickOnce()` per step so frames pass through `encodeFrame` -> `decodeFrame` -> `appendReading`.
  - `app/api/sim/tick/route.ts`: calls `dryMany(body.drySteps, body.dryNodeId)` ONLY when `body.drySteps !== undefined`; otherwise calls `tickMany(steps)` / `tickOnce()` identically to before.

- [ ] **Step 1: Add failing tests in `src/lib/twin.test.ts` and `src/lib/api-contracts.test.ts`**

In `src/lib/twin.test.ts`, add test verifying `dryMany(10, 1)` drops emitted `soil15` reading appreciably (`>= 10` percentage points lower on a wet seeded plot) and never drops below `14%`, plus emits real encoded/decoded readings via `appendReading`.
In `src/lib/api-contracts.test.ts`, mock optional `dryMany: vi.fn(...)` and test `POST /api/sim/tick` with `{ drySteps: 10, dryNodeId: 1 }` calls `dryMany(10, 1)` while `{ steps: 14 }` still calls `tickMany(14)` with `dryMany` uncalled.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/twin.test.ts src/lib/api-contracts.test.ts`
Expected: FAIL (`dryMany` not exported / `drySteps` rejected as unrecognized key).

- [ ] **Step 3: Implement `tickSchema`, `dryMany`, and `/api/sim/tick` dispatch**

Implement `dryMany(steps, nodeId)` in `src/lib/twin.ts`, extend `tickSchema` in `src/lib/validation.ts`, and branch cleanly in `app/api/sim/tick/route.ts` when `body.drySteps !== undefined`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/lib/twin.test.ts src/lib/api-contracts.test.ts src/lib/water-read-side-effects.regression.test.ts`
Expected: All PASS.

---

### Task 4: Pure Hardware View Model, PBR Materials & Web Audio Engine

**Files:**
- Create: `src/components/sim/simModel.ts`
- Create: `src/components/sim/simModel.test.ts`
- Create: `src/components/sim/materials.ts`
- Create: `src/components/sim/AudioEngine.ts`

**Interfaces:**
- Produces in `src/components/sim/simModel.ts`:
  - Types: `SimView` (`"overview" | "cutaway" | "pole" | "optics" | "soil" | "valve" | "solar"`), `AnimalPhase`, `FaultKind` (`"packet-loss" | "low-battery" | "sensor-fail" | "gateway-offline" | "none"`), `HotspotId`, `HotspotSpec`, `EnvPreview` (`{ overrideEnv, solarHour, windSpeedKmh, windDirDeg, raining, cropOverride, diseaseOverride, soilOverridePct }`), `SimDerivedTelemetry`
  - `CAD_HOTSPOTS: HotspotSpec[]` (`8` hardware pins with world `[x,y,z]`, PDF/spec details, pinout/bus info)
  - `solarMetrics(hour: number, raining: boolean): { sunElevationDeg: number; sunPosition: [number, number, number]; daylight: boolean; irradianceWm2: number; panelWatts: number; luxEstimate: number }` (using `10 W` PDF panel scaled at `1000 W/m²` ref, `0` at night, attenuated under `raining`)
  - `batterySocPct(voltage: number | null): number | null` (smooth curve mapping `3.1..4.2 V` to `0..100%`, returning `null` for null/non-finite input — zero `NaN`!)
  - `deriveSimTelemetry(input: { plot, pole, reading, decision, guard, fault, activeRun, env }): SimDerivedTelemetry` (derives effective `soil15Pct`, `soil45Pct` null if `sensor-fail`, `batteryV` & `batterySocPct`, `chargingW`, `flowLpm`, `deliveredLitres`, `offline`, `activeLeafAlert`, `hasPreviewOverride`)
  - `nextWildlifePhase(current: AnimalPhase, distToTarget: number, armed: boolean, active: boolean): { phase: AnimalPhase; triggerPir: boolean }` (cleanly enforces linger-in-PIR-zone when disarmed instead of vanishing!)
- Produces in `src/components/sim/materials.ts`:
  - `createPoleTextures(): PoleTextureSet` (`dispose()` method disposes every `CanvasTexture` cleanly)
- Produces in `src/components/sim/AudioEngine.ts`:
  - `class SirenAudio { update(active: boolean, pattern: string | null, enabled: boolean): void; dispose(): void }`

- [ ] **Step 1: Write failing test `src/components/sim/simModel.test.ts`**

Cover all Review Focus cases:
- `solarMetrics`: peak midday irradiance vs midnight (`0 W`), attenuation under rain, finite sun coordinates at `0`, `6`, `12`, `18`, `24`.
- `batterySocPct`: bounds `[0, 100]` across `3.0..4.3 V`, `null` -> `null` (never `NaN`).
- `deriveSimTelemetry`: handles `null` reading cleanly, masks `soil45Pct` to `null` under `"sensor-fail"`, reflects `low-battery` (`3.18 V`), marks `hasPreviewOverride` only when `overrideEnv` or visual disease/crop overrides are active.
- `nextWildlifePhase`: when `armed === false` and animal arrives at `distToTarget < 0.15`, phase becomes `"linger"` (not `"away"`); when `active === true`, transitions immediately to `"flee"`; when `armed === true` and crossing PIR plane, sets `triggerPir: true` and `"flee"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/sim/simModel.test.ts`
Expected: FAIL (`Cannot find module './simModel'`).

- [ ] **Step 3: Implement `simModel.ts`, `materials.ts`, and `AudioEngine.ts`**

Build pure TypeScript `simModel.ts` matching interfaces, offscreen canvas PBR textures with `dispose()` in `materials.ts`, and Web Audio oscillator sweep engine in `AudioEngine.ts` (safe in non-DOM/SSR environments with `typeof window === "undefined"` guard).

- [ ] **Step 4: Run tests to verify pass + typecheck**

Run: `npx vitest run src/components/sim/simModel.test.ts && npm run lint`
Expected: All PASS, `tsc --noEmit` exits `0`.

---

### Task 5: Upgrade `useTwin.ts` Sync, Fault Polling & Sandbox Actions

**Files:**
- Modify: `src/components/sim/simModel.ts` (add `selectActiveFault` & `resolveLeafScanMode`)
- Modify: `src/components/sim/simModel.test.ts`
- Modify: `src/components/sim/useTwin.ts`

**Interfaces:**
- Consumes: `useField()`, `simModel.ts`, `/api/command`, `/api/deterrence`, `/api/sim/pending`, `/api/sim/water`, `/api/sim/tick`, `/api/sim/fault`, `/api/reset`, `/api/diagnose`, `/api/shot`, `src/lib/ml/inference.ts` (`predict`, `toWireTop3`), `src/lib/diagnosis-save.ts` (`persistDiagnosis`, `thumbnailDataUrl`)
- Produces in `simModel.ts`:
  - `selectActiveFault(faults: Array<{ nodeId: number; kind: FaultKind; ts: number }>, nodeId: number, now: number): FaultKind`
  - `resolveLeafScanMode(crop: Crop): "onnx-paddy" | "preview-only"`
- Produces upgraded `useTwin(): Twin` in `src/components/sim/useTwin.ts`:
  - Preserves all existing `Twin` properties (`snapshot`, `connected`, `plot`, `pole`, `nodeId`, `decision`, `command`, `guard`, `valve`, `now`, `busy`, `message`, `view`, `setView`, `animal`, `triggerAnimal`, `animalArrived`, `animalGone`, `arm`, `fireManual`, `stopOutputs`, `startWater`, `stopWater`, `active`, `armed`, `remaining`, `storedMm`, `tawMm`, `thresholdMm`, `storedPct`, `plotCount`, `selectPlot`, `plotId`)
  - Adds: `fault`, `telemetry`, `cutaway`, `setCutaway`, `xray`, `setXray`, `inspectHotspots`, `setInspectHotspots`, `selectedHotspot`, `setSelectedHotspot`, `audioEnabled`, `setAudioEnabled`, `env`, `setEnv`, `clearEnvOverride`, `pourWater`, `drySoil`, `testValve`, `scanLeaf`, `injectFault`, `resetDemo`, `clearAnimal`, `readingSeq` (for RF wave pulse trigger)
  - SSE `lastEvent` triggers immediate `loadCommand()` / `loadGuard()` / `loadPendingFaults()`.
  - `animal` supports `"away" | "approach" | "linger" | "flee"`; when disarmed and reaching PIR edge, enters `"linger"` instead of resetting to `"away"`.

- [ ] **Step 1: Add failing tests for `selectActiveFault` and `resolveLeafScanMode` in `src/components/sim/simModel.test.ts`**

Test `selectActiveFault` picks the newest fault within `30_000` ms for the selected `nodeId`, returns `"none"` when expired or `"none"` is newest; test `resolveLeafScanMode` returns `"onnx-paddy"` for `"paddy"` and `"preview-only"` for `"wheat"` and `"mustard"`.

- [ ] **Step 2: Run test to verify fail**

Run: `npx vitest run src/components/sim/simModel.test.ts`
Expected: FAIL (`selectActiveFault` / `resolveLeafScanMode` not exported).

- [ ] **Step 3: Implement `selectActiveFault`, `resolveLeafScanMode`, and `useTwin.ts` upgrades**

Update `useTwin.ts` with SSE immediate refresh (`lastEvent`), pure `GET /api/sim/pending?since=...` fault lookup, `testValve` (`valve: "open", minutes: 2`), `pourWater` (`20 L` + `tick steps: 14`), `drySoil` (`drySteps: 10`), `injectFault`, `resetDemo`, `scanLeaf` (loads `/fixtures/paddy-blast-1.jpg` -> real ONNX `predict()` + `/api/shot` + `/api/diagnose` on `plot-c`; triggers visual FOV flash + `diseaseOverride` preview on wheat/mustard), `"linger"` animal handling, and cleanup on plot switch / unmount.

- [ ] **Step 4: Run typecheck & unit tests**

Run: `npm run lint && npx vitest run src/components/sim/simModel.test.ts`
Expected: PASS, zero TS errors.

---

### Task 6: Build CAD Pole Assembly, Cutaway Internals & Drip Irrigation Rig

**Files:**
- Create: `src/components/sim/PoleInternals.tsx`
- Create: `src/components/sim/PoleAssembly.tsx`
- Create: `src/components/sim/IrrigationRig.tsx`

**Interfaces:**
- Consumes: `/cad/bhumesh-pole.glb`, `simModel.ts`, `materials.ts`
- Produces:
  - `PoleInternals`: React Three Fiber group placed cleanly inside `enclosure_shell` (`ESP32-S3-CAM` PCB + ribbon, `SX1262` LoRa + U.FL coax, `12 V 6 Ah LiFePO4` battery bank, `CN3791` MPPT, `INA219`, `ADS1115`, latching solenoid driver, terminal block, live TX/charging/valve/fault LEDs).
  - `PoleAssembly`: loads `public/cad/bhumesh-pole.glb`, clones materials safely per-instance with cleanup, animates `enclosure_door` open/slide & optional X-ray shell opacity, rotates `valve_handwheel` (`0` ↔ `π/2`), drives beacon strobe (`PointLight` + volumetric cone beam + acoustic pulse rings), animates LoRa RF waves rising from `lora_antenna` toward gateway direction when `readingSeq` advances, aligns camera `38°` FOV pyramid & forward `+Z` `110°` PIR detection sector, renders `PoleInternals` inside box, renders clickable 3D hardware hotspot badges when `inspectHotspots` is enabled.
  - `IrrigationRig`: HDPE manifold elbow + `YF-S201` turbine housing (rotating propeller when `valveOpen`) connecting `valve_pipe` to twin inter-row drip laterals (`12` emitters), directional water flow chevrons, falling drip droplets, and dynamic radial wet soil darkening under emitters scaled by `deliveredLitres`.

- [ ] **Step 1: Implement `PoleInternals.tsx`, `PoleAssembly.tsx`, and `IrrigationRig.tsx`**

Implement modular Three.js components using verified glTF node names from Task 1 and `createPoleTextures()` from Task 4, disposing cloned materials/textures on unmount.

- [ ] **Step 2: Verify compilation (`tsc --noEmit`)**

Run: `npm run lint`
Expected: Exits `0` cleanly.

---

### Task 7: Build Plot Environment (Crops, Soil Cross-Section, Weather, Gateway) & Articulated Wildlife

**Files:**
- Create: `src/components/sim/PlotEnvironment.tsx`
- Create: `src/components/sim/WildlifeActor.tsx`
- Rewrite: `src/components/sim/FieldScene.tsx`

**Interfaces:**
- Consumes: `PoleAssembly`, `IrrigationRig`, `simModel.ts`, `AudioEngine.ts`
- Produces:
  - `PlotEnvironment`: time-of-day atmospheric sky + moving sun/moon orb + dynamic shadows, soil surface textured by wetness/paddy inundation, crop-specific instanced `wheat` (blades + stage ear-heads), `mustard` (tall branching stems + yellow flowers), or `paddy` (dense rice tillers + flooded bunds) + lesion spots inside camera inspection quadrat when diseased, `15 cm` / `45 cm` subsurface soil strata cutaway trench showing live wetness levels & `sensor-fail` probe indicator, distant windbreak trees + RPi 5 gateway hub mast, rain streaks, directional wind streamlines (`windDirDeg`, `windSpeedKmh`), downwind disease alert corridor (`alerts[0]`).
  - `WildlifeActor`: grounded 4-legged nilgai in `+Z` PIR approach corridor (`Z = +5.6 -> +2.1`), smooth sinusoidal 4-leg stride + head grazing bob while `"linger"`, instant sprint away when `"flee"`.
  - `FieldScene` (`default export`): sets up R3F `<Canvas shadows dpr={[1, 2]} ...>`, ACESFilmic tone mapping, smooth `CameraRig` for all 7 presets (`overview`, `cutaway`, `pole`, `optics`, `soil`, `valve`, `solar`), `OrbitControls` (`enablePan={true}`, `minDistance={0.35}`, `maxDistance={28}`), coordinates `SirenAudio`.

- [ ] **Step 1: Implement `PlotEnvironment.tsx`, `WildlifeActor.tsx`, and `FieldScene.tsx`**

Implement all three components cleanly, disposing geometries/materials/audio cleanly on unmount.

- [ ] **Step 2: Verify compilation (`tsc --noEmit`)**

Run: `npm run lint`
Expected: Exits `0` cleanly.

---

### Task 8: Rebuild `SimShell.tsx` HUD & Run Full Build + Automated + Browser E2E Verification

**Files:**
- Modify: `src/components/sim/SimShell.tsx`
- Modify: `app/globals.css` (only if minor `.sim-*` responsive styles needed)
- Create: `tests/sim_browser_test.py`

**Interfaces:**
- Consumes: `useTwin()`, `FieldScene` (`next/dynamic` `ssr: false`), `CAD_HOTSPOTS`
- Produces complete `/sim` UI:
  - Top bar: plot switcher (`Plot A wheat` / `Plot B mustard` / `Plot C paddy`), gateway connection status, camera preset bar (`Overview`, `Cutaway`, `Pole`, `Optics`, `Soil`, `Valve`, `Solar`), quick Cutaway / Hotspots / Siren Audio toggles, navigation links (`Dashboard`, `Presenter`, `Farmer app`).
  - Left HUD (`Controls` / `Sandbox` tabs): Deterrence controls (`Arm auto`, `Trigger animal`, `Siren + strobe`, `Stop outputs`, `Clear animal` when lingering), Irrigation controls (`Start irrigation`, `Bench-test valve (2 min)`, `Stop irrigation`), Sandbox field actions (`Pour +20 L`, `Dry -soil`, `Capture leaf scan`, Fault selector, `Reset demo`), Environment sliders (`Solar Hour`, `Wind`, `Rain`) with `PREVIEW OVERRIDE` pill & `Sync to gateway`.
  - Right HUD (`Telemetry` / `Inspector` tabs): Live `15 cm` & `45 cm` soil moisture bars against `madMm` threshold, Solar W & `LiFePO4` SoC/V + Deterrence `%`, `SHT31` Temp/RH & `BH1750` lux, LoRa `SF / RSSI / SNR` + `seq`, Flow `L/min` & run liters, active fault alert banner, and selected Hotspot hardware specification card.

- [ ] **Step 1: Implement `SimShell.tsx` UI**

Preserve all accessible role names (`Arm auto`, `Trigger animal`, `Siren + strobe`, `Stop outputs`, `Start irrigation`, `Stop irrigation`) while exposing Cutaway, Hotspots, Sandbox, and rich hardware telemetry without mobile/desktop panel clipping.

- [ ] **Step 2: Write browser verification script `tests/sim_browser_test.py`**

Launch or connect to built production server (isolated temporary DB via env or cleanup reset) using headless Chromium via Playwright (`playwright.sync_api`) and assert:
1. `/sim` renders `<canvas>` with zero `console.error`, zero `pageerror`, zero failed network (`4xx`/`5xx`) requests including `GET /cad/bhumesh-pole.glb` `200 OK`.
2. Switching `Overview` -> `Cutaway` -> `Optics` -> `Soil` -> `Valve` -> `Solar` works cleanly; clicking hotspot pin displays hardware details.
3. Plot switching loads Plot A (`wheat`), Plot B (`mustard`), Plot C (`paddy`).
4. `Bench-test valve (2 min)` opens valve (`Open`), updates flow / `useTwin` gateway command state, and `Stop irrigation` closes it.
5. `Trigger animal` while disarmed enters `linger` (`Arm` / `Siren + strobe` prompt) rather than resetting immediately to `away`; clicking `Siren + strobe` triggers active deterrence & flee, and `Stop outputs` stops it cleanly.
6. Sandbox `Pour +20 L`, `Dry -soil`, `Inject Fault` (`sensor-fail` shows `N/A` on `45 cm`), `Capture leaf scan` on `plot-c`, and `Reset demo` complete without errors.

- [ ] **Step 3: Run full verification suite (`lint`, Vitest, Python CAD/ML tests, production `next build`, Playwright `/sim` + regression suites)**

Run:
1. `C:\Users\sharm\AppData\Local\Python\bin\python.exe -m unittest tests/cad_glb_test.py -v`
2. `C:\Users\sharm\AppData\Local\Python\bin\python.exe -m unittest discover -s ml -p "*test.py" -v`
3. `npm run lint`
4. `npm test`
5. `npm run build`
6. Start isolated production server and run `C:\Users\sharm\AppData\Local\Python\bin\python.exe tests/sim_browser_test.py` (plus smoke check `tests/independent_server_test.py` against it).

Expected: Zero failures across TS, Vitest (`364+` tests), Python CAD/ML tests, `next build`, and headless Chromium `/sim` E2E verification.
