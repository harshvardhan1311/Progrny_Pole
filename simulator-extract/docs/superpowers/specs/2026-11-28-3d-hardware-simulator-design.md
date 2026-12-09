# 3D Field Hardware Simulator Design (`BHUMESH`)

**Date:** 2026-11-28
**Status:** Ready for Approval (Builder Check Completed)
**Route:** `/sim` (`src/components/sim/*`, `scripts/export-cad-glb.py`, `scripts/cad/bhumesh_cad.f3d`, `public/cad/bhumesh-pole.glb`)

---

## 1. Intent & Why

Replace the rough, visually broken low-poly `/sim` 3D viewer with an ultra-realistic, physically accurate, gateway-synchronized 3D hardware and farmland twin built directly from the user's Autodesk Fusion assembly ([bhumesh_cad.f3d](file:///C:/Users/sharm/.gemini/antigravity/brain/55645316-0f2e-41c4-ab65-552a89a17d84/.user_uploaded/media_1795852488179_d094e37a.f3d)). The simulator must both showcase **every physical hardware feature** (exterior actuators, CAD assembly, subsurface probes, flow plumbing, optics, RF link, solar charging, and an interior enclosure cutaway showing PCB electronics) and operate reliably during live demonstrations in sync with `/farmer`, `/`, and `/demo`.

---

## 2. Goals, Non-Goals, & Anti-Goals

### Goals
1. **Exact CAD Hardware Geometry (`bhumesh_cad.f3d`):** Extract all 10 CAD bodies (`2,798` triangles) from the `.f3d` OGS scene/mesh stream into a self-hosted uncompressed glTF binary (`public/cad/bhumesh-pole.glb`), cleanly segmented into articulated PBR sub-meshes.
2. **Interactive Cutaway / Enclosure Inspection:** Slide/hinge open the bolted enclosure cover and provide an optional shell X-ray mode revealing the internal electronics assembly (`ESP32-S3-CAM`, `SX1262` LoRa module + RF coax, `12 V 6 Ah LiFePO4` battery, `CN3791` MPPT, `INA219`, `ADS1115`, relay driver) with live status LEDs and clickable hardware callouts.
3. **Working End-to-End Hardware & Farmland Simulation:**
   - Sync scene visuals in real time with gateway state (`plots`, `poles`, `latest`, `decisions`, `waterRuns`, `alerts`, `diagnoses`, `faults`, `weather`, `guard`).
   - Fix all current scene bugs: align the camera FOV + PIR detection fan forward along `+Z`, place the animal approach/flee path inside the PIR cone and linger when disarmed instead of vanishing, connect the solenoid valve manifold via an inline Hall flow meter + HDPE header to inter-row drip laterals + wetting plume, display `15 cm` & `45 cm` subsurface soil moisture strata, and allow manual valve bench-testing even when a plot is above threshold.
4. **Realistic Jammu Farmland Environment & Sandbox Controls:** Support plot-specific crops (`wheat`, `paddy`, `mustard`), growth stages, dynamic daylight/twilight/night sun arc (`0–24 h`), rain/wind weather effects, downwind disease plume corridor, LoRa RF uplink waves, and a clean Demo Sandbox panel (`Pour water`, `Fast-forward dry ticks`, `Valve test override`, `Camera leaf scan`, `Fault injection`, `Audio siren toggle`, `Inspect parts`, `Reset demo`).

### Non-Goals
- Writing physical ESP32-S3 C++ firmware or real LoRa RF hardware drivers.
- Retraining or modifying the leaf-disease ML model weights (`public/models/`).
- Relaxing irrigation safety locks in the Farmer App (`/farmer`) — strict `canStartWater(decision)` safety rules remain untouched on `/farmer`.
- Downloading external textures, HDRI maps, or `.glb` models from CDNs (must stay 100% offline).

### Anti-Goals
- **No `GET` side effects:** `/api/state`, `/api/sim/pending`, `/api/command`, and `/api/deterrence` `GET` endpoints must remain strictly read-only and never violate existing `water-read-side-effects.regression.test.ts` invariants.
- **No silent fake telemetry:** Client-side visual controls (like scrubbing preview time-of-day, wind, or cutaway opacity) must be cleanly badged `PREVIEW OVERRIDE` unless committed through gateway APIs (`water`, `tick`, `fault`, `command`, `deterrence`, `diagnose`), so `/sim` never silently contradicts `/farmer` or `/`.
- **No WebGL resource leaks or macro-zoom lockouts:** Dynamically generated textures/geometries must be disposed cleanly, and `OrbitControls` must allow panning and zooming from `0.35 m` close-up hardware inspection to `28 m` farm overview.

---

## 3. Architectural Approach (Approved)

**Multi-Part CAD `.glb` + Procedural PBR Internals + Gateway-Synchronized Sandbox:**
- Generate `public/cad/bhumesh-pole.glb` at build/author time from `bhumesh_cad.f3d` via `scripts/export-cad-glb.py`.
- Keep the asset under `public/cad/` (NOT `public/models/`, which `.gitignore` ignores for heavy ML/ONNX artifacts) so `bhumesh-pole.glb` and its manifest are versioned and immediately available offline.
- Use `GLTFLoader` / `@react-three/drei` `useGLTF` with standard uncompressed glTF 2.0 buffers (no Draco WASM decoder needed).
- Drive every moving sub-mesh (`enclosure_door`, `valve_handwheel`, `beacon_dome`, `camera_lens_glass`, `lora_antenna` wave, `probe_left`/`probe_right` strata) and internal PCB indicator inside Three.js `useFrame` directly from `useTwin()` gateway state + sandbox state.

---

## 4. Detailed Subsystem Design

### 4.1 CAD Extraction Pipeline (`scripts/export-cad-glb.py`)
1. Copy `bhumesh_cad.f3d` into the workspace at `scripts/cad/bhumesh_cad.f3d` so the extraction script runs standalone in clean checkouts with zero external path dependencies (`python -c` / `scripts/export-cad-glb.py`).
2. Opens `scripts/cad/bhumesh_cad.f3d` ZIP archive and reads `FusionAssetName[Active]/OGS.BlobFolder/OGS/DefaultScene/world` + `stream_mesh_000`.
2. Parses all 10 valid geometry bodies (`Body 0, 2, 4, 6, 8, 10, 12, 14, 16, 18` at `56`-byte vertex stride: `vec3 pos, vec3 normal, vec2 uv, vec3 tangent, vec3 bitangent` and `uint32` triangle indices).
3. Applies uniform physical scale (`0.1 m / CAD unit`) so base plate rests cleanly at `Y = 0` (`70 cm × 70 cm`), mast reaches `2.37 m`, solar array spans `0.95 m × 0.59 m` up to `Y = 2.55 m`, and twin soil probes extend down to `Y = -0.35 m` underground.
4. Splits multi-face bodies into semantic glTF nodes using deterministic face bounding-box predicates verified against `bhumesh_cad.f3d`:
   - `Body 0` -> `base_plate`
   - `Body 1` -> `mast`
   - `Body 2` -> `solar_cells` (top dark cell grid faces), `solar_frame` (frame rails & backing mount), `solar_collar`
   - `Body 3` -> `camera_body`, `camera_hood` & `camera_lens_glass` (`Z >= 3.4` in CAD units), `pir_module` (`Y >= 20.6`)
   - `Body 4` -> `beacon_bracket` (`Y <= 18.45`), `beacon_collar` (`18.45 < Y <= 19.65`), `beacon_dome` (`Y > 19.65`)
   - `Body 5` -> `enclosure_shell` (box body), `enclosure_door` (`Z >= 2.68` front panel + bolts)
   - `Body 6` -> `lora_antenna`
   - `Body 7` -> `valve_handwheel` (`Y >= 5.55`, pivot-centered at its CAD centroid `(0.78, 5.7, 0.78) * 0.1` for true axial rotation), `valve_stem`, `valve_body`, `valve_pipe`
   - `Body 8`, `Body 9` -> `probe_left` (`15 cm` sensor marking), `probe_right` (`45 cm` deep sensor marking)
5. Exports valid glTF 2.0 `.glb` + `public/cad/bhumesh-pole.manifest.json` (tri/vert/bound checksums so automated tests can verify geometry integrity).

### 4.2 Hardware Materials, Internals Cutaway, & Interactive Hotspots
- **PBR Procedural Maps (`src/components/sim/materials.ts`):** Pure TypeScript offscreen `<canvas>` generator producing tileable diffuse/bump/roughness maps for:
  - Crystalline silicon solar grid (deep blue-indigo sheen, silver busbars, metallic aluminum rails).
  - Powder-coated IP65 beige/slate polycarbonate enclosure + brushed galvanized steel mast + brass/matte-PVC valve manifold + dark anti-reflective lens glass + Fresnel translucent PIR dome + faceted amber/crimson strobe beacon lens.
  - Soil horizons (`0–15 cm` granular loam/clay-loam + `15–45 cm` deeper subsoil) whose color darkness and specularity shift continuously with `soil15`/`soil45` percentage.
- **Enclosure Interior Assembly (`src/components/sim/PoleInternals.tsx`):** Fitted accurately inside `enclosure_shell` (`X: -0.25..0.25 m`, `Y: 1.13..1.49 m`, `Z: 0.06..0.26 m`) and revealed when **Cutaway** is toggled (or `Enclosure` view is selected):
  - DIN mounting backplate + sealed cable glands at top/bottom.
  - `ESP32-S3-CAM` PCB + ribbon cable routed toward upper mast conduit.
  - `SX1262` IN865 LoRa board + U.FL/SMA coax routed to `lora_antenna`, pulsing TX LED on frame transmission.
  - `12 V 6 Ah LiFePO4` battery block (`58 Wh` design label per PDF §7.5–7.6) with low-battery warning LED (`battery < 3.3 V` or `low-battery` fault). `src/lib/deterrence.ts` (`67.2 Wh` bank cost math used by `/farmer`) and its tests remain untouched; `/sim` computes bank SoC `%` cleanly from `Reading.battery` (`3.1–4.2 V` frame telemetry range) and displays gateway deterrence event cost `%` separately.
  - Render the full 21-part reference CAD pole hardware uniformly across all three plots (`plot-a`, `plot-b`, `plot-c`) so all actuators, cutaway internals, optics, and probes work everywhere in `/sim`, while displaying any plot's metadata flags (`pole.camera`, `pole.sensors`) transparently in the HUD telemetry strip.
  - `CN3791` Solar MPPT charger + `INA219` current monitor with live solar charging current readout (`W = irradiance × area × efficiency` when sunlit).
  - `ADS1115` 16-bit ADC terminal block (soil probe leads) + Latching MOSFET/Relay solenoid driver.
- **Interactive Hotspots (`Inspect parts` toggle):** Hover/click 8 hardware pins directly on the 3D pole (`Solar Array`, `SX1262 Antenna`, `ESP32-S3-CAM`, `PIR Sensor`, `Siren + Strobe`, `Control Box Internals`, `Solenoid + YF-S201`, `Dual Soil Probes`) to open a compact non-overlapping spec & live-reading card.

### 4.3 Realistic Field Environment, Sensors, & Actuators (`src/components/sim/FieldScene.tsx` + Modular Subcomponents)
Split cleanly into focused modules instead of one 733-line file:
- `PoleAssembly.tsx`: Loads `bhumesh-pole.glb`, applies PBR materials, animates `enclosure_door` slide/swing, rotates `valve_handwheel` by `90°` on `valveOpen`, drives strobe beacon (`PointLight` + volumetric beam cone + expanding acoustic wave rings per `P1/P2/P3` frequency), emits RF ring pulses on reading `seq` changes, shows camera `FOV` inspection pyramid + ground quadrat, aligns PIR `110°` forward detection fan + ground sector along `+Z`, and connects a real HDPE elbow + `YF-S201` turbine flow meter housing from `valve_pipe` to the drip manifold.
- `PlotEnvironment.tsx`:
  - **Sky & Solar Illumination:** Atmospheric sky shader / vertical horizon gradient, moving sun/moon orb & directional key shadow light synced to effective solar hour (`0..24 h`), subtle field terrain contour + distant treeline silhouette (`Windbreak`) + distant **RPi 5 Gateway Hub mast** (~`22 m` away) where LoRa packet pulses travel.
  - **Crop-Specific Instanced Stands (`plot.crop`, `plot.growthStage`, `diagnosis`):**
    - `wheat`: dense narrow blades + golden awns/heads scaled by stage.
    - `paddy`: inundated/saturated clay-loam bunds when moist + denser green rice tillers.
    - `mustard`: taller stems with yellow flower clusters in `mid`/`late`.
    - Shows localized leaf lesion spots inside the camera inspection quadrat when an active non-healthy diagnosis exists on the plot.
  - **Subsurface Soil Cross-Section Pit:** A clean chamfered architectural cutaway trench around the baseplate probes showing `0–15 cm` & `15–45 cm` layers, live hydration fill bars/wetness shading, `madMm` action threshold marker, and root-depth indicator (`rootZoneMm`). Fails gracefully (`sensor-fail` fault visually dims/flags the `45 cm` probe channel as `N/A`).
  - **Weather & Wind Plume:** Rain streaks & damp foliage/soil specular boost during rain; drifting dust/pollen wind streamlines aligned to `windDirDeg` / `windMs`; glowing downwind ellipse wedge on ground when `snapshot.alerts[0]` affects the plot.
- `IrrigationRig.tsx`: Plumbed manifold pipe -> spinning Hall flow rotor -> twin inter-row drip laterals (`8–12` emitter nozzles) -> gravity-driven micro-droplets + expanding subsurface moisture halos along rows when `valveOpen` (showing live `L/min`, net applied `L`, and elapsed timer).
- `WildlifeActor.tsx`: Grounded 4-legged nilgai with articulated shoulder/hip + neck/head walk/gallop cycle spawning along the **forward `+Z` crop boundary** directly inside the PIR cone (`Z = +5.6 -> Z = +2.1`). Behavior:
  - When `armed === true`: crossing the PIR plane (`Z <= +3.4`) immediately triggers `POST /api/deterrence { action: "detect-sim" }`, fires strobe + siren (and optional Web Audio sweep), and turns the animal into a fast flee sprint out of the plot.
  - When `armed === false`: the animal reaches the crop edge (`Z = +2.1`), lingers grazing realistically instead of teleporting away, and prompts the demonstrator (`"Inside PIR zone — arm auto-deterrence or fire manual Siren + Strobe"`), fleeing cleanly the instant deterrence fires (or via a `Clear animal` / timeout fallback).
- `AudioEngine.ts`: Zero-dependency Web Audio API dual/tri-tone piezo siren synthesizer matching `DETERRENCE_PATTERNS` (`P1/P2/P3`), strictly muted by default or opt-in via a HUD speaker toggle with clean `AudioContext` teardown.

### 4.4 Gateway Sync, Sandbox Controls, & Backend Continuity (`useTwin.ts`, `SimShell.tsx`, `twin.ts`, `store.ts`)
1. **Immediate Sync (`useTwin.ts`):**
   - Subscribe to `useField().lastEvent` so any `/api/command`, `/api/deterrence`, `/api/water`, `/api/fault`, or `/api/reading` SSE event immediately refreshes `loadCommand()`, `loadGuard()`, and active fault state alongside the fallback poll.
   - Surface active node faults (`getFaults()` non-expired `< 30 s` or polled from `/api/sim/pending`) and latest reading (`snapshot.latest[String(nodeId)]`) into `FieldScene` and HUD telemetry (`soil15`, `soil45`, `airTemp`, `rh`, `light`, `battery`, `rssiDbm`, `snrDb`, `sf`, `diseaseClass`, computed solar watts).
2. **Seed Alignment for All 3 Jammu Crops (`src/lib/seed.ts`):**
   - Keep `plot-a` (`Pole 1`, wheat `HD-3086`) and `plot-c` (`Pole 3`, paddy `Pusa Basmati 1121`), and update `plot-b` (`Pole 2`, Mohan Singh) from wheat to **mustard** (`variety: "RH-749"`, `sowingDate: "2026-10-20"`, `growthStage: "development"`, matching `season-b-2526` `crop: "mustard"`, `variety: "RH-749"`, `yieldTHa: 1.7`), and rewrite `advice-3` to pre-flowering mustard top-dress nitrogen (eliminating wheat CRI advice on `plot-b`).
   - Preserves farmer name `"Mohan Singh"` and all `plot-c` assertions while ensuring all 3 poles in `/sim`, `/`, and `/farmer` represent distinct crops (`wheat`, `mustard`, `paddy`).

3. **Fixes to Existing Lockouts, Leaf Scan Policy, & Accelerated Dry-Down (`SimShell.tsx`, `useTwin.ts`, `twin.ts`, `validation.ts`, `app/api/sim/tick/route.ts`):**
   - **Manual Valve Test Override:** Keep `Start irrigation` gated cleanly by `canStartWater(decision)` when irrigation is recommended, AND provide a secondary `Bench-test valve (2 min)` button (calls `/api/command` `{ nodeId, valve: "open", minutes: 2 }` on simulated poles) so demonstrators can actuate and inspect the motorized valve + drip plumbing on **any** plot at **any** time without editing `canStartWater` for `/farmer`.
   - **Dry-Down Demo Ticks (`POST /api/sim/tick` + `twin.ts`):** Extend `tickSchema` with optional `drySteps` (`1..40`) and optional `dryNodeId`. When `drySteps` is omitted, `app/api/sim/tick` calls `tickMany(steps)` / `tickOnce()` with **exact existing signatures** (preserving `api-contracts.test.ts`). When `drySteps` is supplied, `dryMany(drySteps, dryNodeId)` applies accelerated evaporative root-zone depletion (e.g., `-0.025` probe fraction per step down toward `0.15` wilting threshold) and emits updated 24-byte frames so a watered plot visibly dries back to `IRRIGATE` across `/sim`, `/farmer`, and `/` live.
   - **Camera Leaf Scan Policy:** On `plot-c` (`paddy`), `Capture leaf scan` runs the real browser ONNX classifier + `/api/diagnose` (`source: "demo"`) with a sample paddy leaf fixture and triggers downwind alert visualization cleanly. On non-paddy plots (`plot-a` wheat, `plot-b` mustard), `/api/diagnose` stays strictly paddy-only (`400` preserved for existing tests), while `/sim` triggers the CAD camera inspection strobe/FOV scan and displays the lesion/crop disease inspection state under an explicit `PREVIEW OVERRIDE` badge.
   - **Collapsible Simulation Sandbox (`Sandbox` drawer/tab):**
     - *Field Actions:* `Pour +20 L` (`/api/sim/water` + `/api/sim/tick`), `Dry -soil` (`drySteps: 10` on active node), `Capture leaf scan`, `Inject Fault` selector (`none`, `low-battery`, `sensor-fail`, `packet-loss`, `gateway-offline` -> `/api/sim/fault`), `Reset demo` (`/api/reset`).
     - *Environment Preview Sliders (non-destructive visual overrides + Live gateway toggle):* `Sync with gateway / Manual preview`, `Solar Hour (0–24 h)`, `Wind speed & dir`, `Rain toggle`, `Cutaway door / X-ray`, `Audio siren`, `Inspect hotspots`.
4. **Preserve All Existing API/Test Contracts:**
   - Keep `Overview`, `Pole`, `Soil`, `Valve` camera buttons plus add `Cutaway`, `Optics`, `Solar / RF` presets.
   - Keep exact accessible button names `Arm auto`, `Trigger animal`, `Siren + strobe`, `Stop outputs`, `Start irrigation`, `Stop irrigation` so all existing browser scripts and conventions stay compatible.

---

## 5. Planned File Architecture

| File | Responsibility |
|---|---|
| `scripts/cad/bhumesh_cad.f3d` & `scripts/export-cad-glb.py` | Tracked workspace copy of `.f3d` CAD + Python extractor producing `public/cad/bhumesh-pole.glb` & `.manifest.json`. |
| `public/cad/bhumesh-pole.glb` & `.manifest.json` | Offline CAD geometry asset + verified bounds/triangle manifest. |
| `src/lib/seed.ts` | Switches `plot-b` + `season-b-2526` + `advice-3` to mustard (`RH-749`), giving all 3 poled plots distinct Jammu crops (`wheat`, `mustard`, `paddy`). |
| `src/lib/twin.ts`, `src/lib/validation.ts`, `app/api/sim/tick/route.ts` | Optional `drySteps` + `dryNodeId` on `POST /api/sim/tick` (preserving `tickMany(steps)` / `tickOnce()` contracts when omitted). |
| `src/components/sim/simModel.ts` | Pure deterministic view-model helpers (solar irradiance/charging W, bank SoC %, effective sensor display values under fault/sandbox, hotspot metadata, crop/soil visual profile, `GET`-pure). |
| `src/components/sim/materials.ts` | Procedural offscreen canvas PBR textures/bump/roughness maps + safe cleanup. |
| `src/components/sim/AudioEngine.ts` | Web Audio API multi-pattern siren synthesizer (`P1/P2/P3`) with mute/dispose. |
| `src/components/sim/PoleAssembly.tsx` | GLB loader, CAD PBR material assignment, animated door/handwheel/strobe/siren/PIR/camera FOV/RF ring/plumbing. |
| `src/components/sim/PoleInternals.tsx` | Cutaway interior electronics (`ESP32-S3-CAM`, `SX1262`, `LiFePO4`, `CN3791`, `INA219`, `ADS1115`, relay, harnesses, LEDs). |
| `src/components/sim/PlotEnvironment.tsx` | Dynamic time-of-day sky & sun, wheat/paddy/mustard crops, soil strata pit (`15/45 cm`), gateway tower, wind plume & rain. |
| `src/components/sim/IrrigationRig.tsx` | Plumbed solenoid discharge, `YF-S201` turbine, drip laterals, emitters, wetting soil zones. |
| `src/components/sim/WildlifeActor.tsx` | Forward `+Z` nilgai path, grazing linger when disarmed, immediate PIR trigger & fleeing gallop when armed. |
| `src/components/sim/FieldScene.tsx` | Canvas setup, camera rig presets (`Overview`, `Cutaway`, `Pole`, `Optics`, `Soil`, `Valve`, `Solar`), OrbitControls (`0.35–28 m`), scene composition, hotspot labels. |
| `src/components/sim/useTwin.ts` | Gateway SSE + poll sync, active faults polling (`/api/sim/pending`), sandbox actions (`pourWater`, `tickDry`, `injectFault`, `testValve`, `scanLeaf`, `resetDemo`), environment preview overrides. |
| `src/components/sim/SimShell.tsx` | Clean translucent HUD: top plot/gateway bar + camera pills, bottom left Controls/Sandbox/Cutaway tabs, bottom right live hardware telemetry & hotspot inspector. |
| `src/components/sim/simModel.test.ts` & `tests/...` | Unit tests for solar/fault/plumbing view model, CAD GLB integrity verification script, and Playwright browser smoke verification on `/sim`. |

---

## 6. Verification Strategy

1. **Asset Verification:** Run `export-cad-glb.py` and verify output JSON manifest + glTF structure (`10` bodies -> `21` expected sub-nodes, `2,798` triangles, valid finite bounds, zero NaNs).
2. **TypeScript & Vitest:** Run `npm run lint` (`tsc --noEmit`) and `npm test` (`vitest run` — all `364+` tests + new `simModel.test.ts`).
3. **Production Build & Live Browser Verification:** Run `npm run build`, start isolated test server (`next start` on dedicated test DB/port), and verify `/sim` in headless Chromium via Playwright across: zero console/page/404 errors, `bhumesh-pole.glb` loaded, all 7 camera presets, Cutaway + interior PCB visibility, Plot A/B/C crop switching (`wheat`/`mustard`/`paddy`), manual valve test open/close + flow sync with `/api/state`, animal trigger while disarmed (lingers) vs armed (fires `detect-sim` + flees), fault injection (`sensor-fail` & `low-battery`), and `/farmer` / `/` continuity.
