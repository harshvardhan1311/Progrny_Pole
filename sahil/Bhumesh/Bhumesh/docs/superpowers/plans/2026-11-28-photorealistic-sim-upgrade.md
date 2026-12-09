# Photorealistic 3D Simulation Upgrade Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task cleanly in-session using strict TDD (`RED -> watch FAIL -> minimal GREEN -> verify`).

**Goal:** Upgrade `/sim` from geometric primitives to a self-contained photorealistic digital twin (baked normal/roughness/alpha PBR textures, sculpted anatomical nilgai & tree GLBs, physical sky & offline IBL reflections, GPU wind-swaying crops, displaced farmland furrows, and detailed EPDM-gasket + wired enclosure cutaway) while preserving 100% offline reliability and passing all regression tests.

**Architecture:** Deterministic Python generators (`scripts/generate-pbr-assets.py`, `scripts/generate-organic-glbs.py`) bake lightweight local textures (`public/textures/`) and multi-part rigged GLBs (`public/cad/neem-tree.glb`, `public/cad/nilgai.glb`). Modular TypeScript scene files load those textures with physical PBR materials (`MeshPhysicalMaterial`), offline `<Environment>` IBL + `THREE.Sky`, displaced terrain heightmaps, and an `onBeforeCompile` wind vertex shader.

**Tech Stack:** React Three Fiber `^9.8.2`, `@react-three/drei` `^10.7.9`, `three` `^0.187.0` (`Sky`, `MeshPhysicalMaterial`), Python 3.14 (`PIL`, `NumPy`, `scipy`), Vitest, Playwright.

**Spec:** `c:\Users\sharm\Downloads\hydrogen\Bhumesh\docs\superpowers\specs\2026-11-28-photorealistic-sim-upgrade-design.md`

## Global Constraints
- Zero external CDN/network fetches from 3D runtime (`<Environment>` uses local `<Lightformer>` children; all textures/GLBs live in `public/textures/` and `public/cad/`).
- Keep all 21 node names and bounds of `public/cad/bhumesh-pole.glb` untouched (`2808` triangles) and never modify backend telemetry/ML/API semantics.
- Maintain double-sided enclosure walls (`shellMat`, `doorMat`), forward `+Z` optics/PIR geometry, and Node headless compatibility (`typeof document === "undefined"` safe).
- Zero console errors, HTTP >= 400 responses, or GLSL compile warnings in Chromium (`tests/sim_browser_test.py`).

## Review Focus
- Texture loading / `.glb` parsing under Node Vitest (headless environment without DOM/WebGL) must return valid fallback materials without crashing.
- Soil pit collar opening `[-0.56..0.56, -0.46..0.62]` on displaced terrain must remain strictly unobstructed at `y <= -0.02` so probes (`y = -0.15, -0.32`) stay clearly visible in `Soil` view.
- Custom `onBeforeCompile` wind shader on crop `InstancedMesh` must assign `customProgramCacheKey` cleanly and handle `windSpeed = 0` without NaN normals.
- Nilgai `.glb` gait/neck animation must align its forward axis cleanly with `wildlifeApproachYaw` and never lose its PIR trigger or linger state when switching plots.
- Offline HDRI `<Environment frames={1}>` + `2048×2048` shadow map must not regress headless Chromium SwiftShader runtime past Playwright test timeouts.

---

### Task 1: Offline PBR Texture Suite Generator (`public/textures/`)
**Files:**
- Create: `scripts/generate-pbr-assets.py`
- Modify: `tests/cad_glb_test.py` (or create `tests/pbr_assets_test.py` & invoke both)
- Generated outputs (`public/textures/*.png`): soil albedo/normals, concrete albedo/normal, galvanized normal/roughness, PCB atlas, tree bark albedo/normal, nilgai coat, and 4 alpha-cutout foliage sprites (`wheat-blade-ear.png`, `mustard-canopy.png`, `paddy-tiller.png`, `neem-foliage.png`).

**Interfaces:**
- Produces exact deterministic asset filenames in `public/textures/`:
  - `soil-top-albedo.png`, `soil-top-normal.png`, `soil-sub-albedo.png`, `soil-sub-normal.png`
  - `concrete-albedo.png`, `concrete-normal.png`
  - `galvanized-normal.png`, `galvanized-roughness.png`, `pcb-atlas.png`
  - `wheat-blade-ear.png`, `mustard-canopy.png`, `paddy-tiller.png`, `neem-foliage.png`
  - `tree-bark-albedo.png`, `tree-bark-normal.png`, `nilgai-coat.png`

- [ ] **Step 1 (RED):** Add `tests/pbr_assets_test.py` checking existence, minimum resolution (`>= 512`), alpha transparency on botanical sprites, valid normal-map Z-channel (`mean B > 180`), and compact byte budget (`< 2.5 MB` total across `public/textures/`). Run and watch FAIL.
- [ ] **Step 2 (GREEN):** Implement `scripts/generate-pbr-assets.py` using seeded NumPy/scipy tileable FBM noise + Sobel normal baking + high-contrast botanical/PCB drawing, execute it, and verify `tests/pbr_assets_test.py` passes.

---

### Task 2: Sculpted Tree & Articulated Nilgai GLBs (`public/cad/`)
**Files:**
- Create: `scripts/generate-organic-glbs.py`
- Modify: `tests/cad_glb_test.py`
- Generated outputs: `public/cad/neem-tree.glb`, `public/cad/nilgai.glb`

**Interfaces:**
- Produces `public/cad/neem-tree.glb` (nodes `tree_trunk`, `tree_canopy`) and `public/cad/nilgai.glb` (hierarchy nodes `body_torso`, `neck_head`, `leg_fl`, `leg_fr`, `leg_bl`, `leg_br`, `tail`, facing `+X` local space to match `wildlifeApproachYaw = atan2(dx, dz) - PI/2`, standing on `min_y = 0`).

- [ ] **Step 1 (RED):** Extend `tests/cad_glb_test.py` with `test_organic_glbs_valid_nodes_and_bounds` verifying valid glTF 2.0 binary magic/version/length, required node names (`body_torso`, `neck_head`, `leg_fl`, `leg_fr`, `leg_bl`, `leg_br`, `tail` on `nilgai.glb`; `tree_trunk`, `tree_canopy` on `neem-tree.glb`), non-empty UVs/normals, and `min_y >= -0.01` grounded bounds. Watch FAIL.
- [ ] **Step 2 (GREEN):** Implement `scripts/generate-organic-glbs.py` lofting smooth anatomical cross-sections and tapered branching limbs + foliage cards into clean binary GLBs (`< 400 KB` each), execute it, and watch `tests/cad_glb_test.py` pass.

---

### Task 3: Physical Terrain Heightmap, Crop Wind Shader & PBR Materials
**Files:**
- Create: `src/components/sim/cropWindShader.ts`
- Modify: `src/components/sim/simModel.ts`, `src/components/sim/simModel.test.ts`
- Modify: `src/components/sim/materials.ts`

**Interfaces:**
- `src/components/sim/simModel.ts` exports:
  - `furrowTerrainHeight(x: number, z: number): number` (returns displaced soil ridge height in meters inside plot bounds and `0` cleanly suppressed inside pit apron `|x| <= 0.72 && |z - 0.08| <= 0.72`)
  - `skyStateForSolarHour(solarHour: number, raining: boolean): { sunPos: [number, number, number]; turbidity: number; rayleigh: number; mieCoefficient: number; mieDirectionalG: number; exposure: number }`
- `src/components/sim/cropWindShader.ts` exports:
  - `applyCropWindShader(material: THREE.MeshStandardMaterial, uniforms: { uTime: { value: number }; uWindStrength: { value: number }; uWindDir: { value: THREE.Vector2 } }): void` (sets `customProgramCacheKey = () => "bhumesh-crop-wind-v1"` and injects clean vertex displacement scaled by smooth `clamp(position.y, 0.0, 1.5)`).
- `src/components/sim/materials.ts` loads local textures (`THREE.TextureLoader`, skipped cleanly when `typeof document === "undefined"`), creates `MeshPhysicalMaterial` instances for solar clearcoat glass, galvanized mast, EPDM gaskets, concrete normal/roughness, soil strata normals, and PCB silkscreen maps, while keeping `shellMat.side === THREE.DoubleSide` and `doorMat.side === THREE.DoubleSide`.

- [ ] **Step 1 (RED):** Add unit tests in `src/components/sim/simModel.test.ts` verifying `furrowTerrainHeight` ridge modulation (`> 0.015 m` variance across crop rows, strictly `<= 0` inside soil pit collar), `skyStateForSolarHour` daylight/twilight/night parameters, `applyCropWindShader` `customProgramCacheKey`, and `buildPoleMaterials` `MeshPhysicalMaterial` / `DoubleSide` preservation under Node Vitest. Watch FAIL.
- [ ] **Step 2 (GREEN):** Implement helpers in `simModel.ts`, `cropWindShader.ts`, and `materials.ts`. Verify `npx vitest run src/components/sim/simModel.test.ts` and `npm run lint` PASS.

---

### Task 4: Realistic Hardware Weathering, EPDM Gaskets & Wired Cutaway Interior
**Files:**
- Modify: `src/components/sim/PoleAssembly.tsx`
- Modify: `src/components/sim/PoleInternals.tsx`
- Modify: `src/components/sim/IrrigationRig.tsx`

**Interfaces:**
- `PoleAssembly.tsx`: Preserves all `PoleAssemblyProps` & CAD GLB bindings while adding hardware realism: physical EPDM cabinet perimeter door seal gasket & stainless flange bolts/cam latches around the base/cabinet, PV junction box underneath solar frame, anodized steel collar clamps, matte brass solenoid bonnet & strainer sleeve, and moving wheel color mutation out of per-frame traverse.
- `PoleInternals.tsx`: Preserves `PoleInternalsProps` (`readingSeq`) while upgrading DIN hardware with silkscreened UV PCB cards (`pcb-atlas.png`), curved `CatmullRomCurve3` `TubeGeometry` color-coded wire looms (PV+ red, PV- black, bus blue, PWM amber, RF coax gold), aluminum terminal lugs, embossed 12V 6Ah LiFePO4 casing, and vented relay housing.

- [ ] **Step 1 (RED):** Verify TypeScript material/curve helpers in `simModel.test.ts` (`createHarnessCurves` curve count >= 4, bounded cleanly inside DIN cabinet volume `[-0.25..0.25, 1.13..1.49, 0.07..0.24]`). Watch FAIL.
- [ ] **Step 2 (GREEN):** Add `ENCLOSURE_WIRE_ROUTES` / helper to `simModel.ts` + upgrade `PoleAssembly.tsx`, `PoleInternals.tsx`, and `IrrigationRig.tsx` (adding textured drip emitters + collar grommets). Verify `simModel.test.ts` and `npm run lint` PASS.

---

### Task 5: Physical Sky, Offline IBL, Botanical Crops, Real Trees & Articulated Nilgai
**Files:**
- Modify: `src/components/sim/FieldScene.tsx`
- Modify: `src/components/sim/PlotEnvironment.tsx`
- Modify: `src/components/sim/WildlifeActor.tsx`
- Modify: `src/components/sim/SimShell.tsx` (only add subtle `Photoreal` / `Balanced` render toggle if helpful, keeping all telemetry/control selectors unchanged)

**Interfaces:**
- `FieldScene.tsx`: Adds local `<Environment resolution={128} frames={1}>` Lightformer dome (`0` external fetches), `<Sky>` Preetham shader, upgraded `2048×2048` shadows + soft ambient ground contact planes, preserving all `FieldSceneProps` & `CameraRig` presets.
- `PlotEnvironment.tsx`: Builds displaced crop-row ground mesh using `furrowTerrainHeight`, authentic stratified soil pit liner + wet moisture sheen + clear label spacing (`-0.28, -0.14, 0.18`), textured earthen bunds & rural horizon terrain + perimeter farm posts, dense crossed alpha-card `InstancedMesh` crops driven by `applyCropWindShader`, `neem-tree.glb` treeline instances, and fixes `GatewayTower` LED color during `gateway-offline` fault.
- `WildlifeActor.tsx`: Renders articulated `public/cad/nilgai.glb` with synchronized 4-leg stride + tail flick + neck grazing while preserving `WildlifeActorProps`, `onEnteredPir() -> boolean`, and `shouldResetAnimalOnPhase`.

- [ ] **Step 1 (RED):** Update `tests/sim_browser_test.py` to also assert `neem-tree.glb`, `nilgai.glb`, and PBR texture HTTP `200` status on `/sim`, keeping all existing UI/deterrence/irrigation/ONNX checks intact. Run `npm run lint` cleanly.
- [ ] **Step 2 (GREEN):** Implement updates in `FieldScene.tsx`, `PlotEnvironment.tsx`, and `WildlifeActor.tsx`.
- [ ] **Step 3 (Verify Full Suite & Visual Screenshots):**
  - Run `npm run lint`, `npm test`, `tests/cad_glb_test.py`, `tests/pbr_assets_test.py`, `ml/*test.py`.
  - Rebuild `npx next build --webpack`.
  - Run `tests/sim_browser_test.py` (`GLB/texture 200`, `0` console/WebGL errors) and visually inspect `sim-overview.png`, `sim-cutaway.png`, `sim-mustard.png`, `sim-soil.png` via `read_file` to confirm dramatic photographic realism!
  - Run `tests/independent_server_test.py --only all` to confirm zero regression across `/farmer`, `/demo`, `/expert`, `/capture`.
