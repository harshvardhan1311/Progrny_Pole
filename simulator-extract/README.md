# PROGENY folder — isolated simulator files (extract)

**Source:** `C:\Users\harsh\Downloads\PROGENY\sahil\Bhumesh\Bhumesh\` (the BHUMESH project).
Copied here on request (2026-12-05). Originals are untouched — this folder is a read-only reference copy.

**Boundary note:** `PROGENY_CONTEXT.md` excludes the `sahil/` tree from PROGENY tracking. That rule
is about PROGENY's status/claims/timeline; this extract exists only because the simulator you asked
about lives entirely inside that tree. The PROGENY platform itself (`progeny-platform/`) contains no
simulator — only a demo data generator (`backend/app/demo.py`).

The simulator is BHUMESH's **field digital twin**: a fake 3-pole ESP32 field whose sensor readings,
irrigation valve, siren and camera run as software so the whole platform (dashboard, farmer app,
decision engines) can be demonstrated with zero real hardware. It has three layers:

1. **CLI frame producer** (`simulator/index.ts`) — emits real 24-byte ESP32 frames over HTTP.
2. **Server-side twin APIs** (`app/api/sim/*`) — pour water, inject faults, fast-forward time.
3. **3D WebGL twin UI** (`/sim` route + `src/components/sim/*`) — CAD-accurate pole you can open,
   cut away, and drive, synced to the same gateway data as every other page.

---

## 1. CLI frame producer

| File | What it does |
|---|---|
| `simulator/index.ts` | "Three-pole field simulator" (`npm run sim`). Every 2 s (configurable via `SIM_TICK_MS`, target via `BHUMESH_URL`, one-shot via `SIM_ONCE=1`) it builds the **same 24-byte frame a real ESP32 would send**, hex-encodes it and POSTs it to the production `/api/ingest` endpoint with header `x-bhumesh-sim: 1`. Downstream (CRC check, decode, storage, irrigation decision, packet inspector) everything runs the real code path — the radio is emulated, the codec is not. It polls `/api/state` for weather/commands, polls `/api/sim/pending` as its inbox for water events and injected faults, then simulates per-pole physics: shallow (15 cm) and deep (45 cm) soil-moisture probes that rise toward a target after a pour and slowly dry out, daylight-curved light readings, air/soil temp + RH noise, slow battery drain, disease flag (class 3 = paddy leaf blast) on the camera pole, valve-open / siren / low-battery flag bits, and realistic RSSI/SNR by hop count. Faults change behaviour: `sensor-fail` nulls the 45 cm probe, `packet-loss` drops every other frame, `gateway-offline` stops the pole entirely, `low-battery` pins 3.18 V. A real live pole always wins over the simulation for its node ID. |

## 2. Server-side twin APIs (Next.js route handlers)

| File | What it does |
|---|---|
| `app/api/sim/pending/route.ts` | GET — the simulator's inbox: water events since a given ID plus any fault injected in the last 30 s. Read-only, `no-store`. |
| `app/api/sim/tick/route.ts` | POST — advance the **server-side twin** (`src/lib/twin.ts`) by N ticks, or dry it by N steps (`drySteps`/`dryNodeId`). Lets a presenter pour water and fast-forward the field until the irrigation decision flips, without running the CLI in a second terminal. Returns full decision list + twin status. |
| `app/api/sim/water/route.ts` | POST — record a water event (litres) on a node. Safety: a payload marked `source: "real"` is rejected unless the pole is actually `live` — a simulated pole can never record real water. |
| `app/api/sim/fault/route.ts` | POST — inject a fault (`packet-loss`, `low-battery`, `sensor-fail`, `gateway-offline`, `none`) on a node. |
| `app/sim/page.tsx` | The `/sim` page — mounts `SimShell`, titled "BHUMESH · Field twin". |

## 3. 3D hardware & farmland twin UI (`src/components/sim/`)

| File | What it does |
|---|---|
| `SimShell.tsx` | Client shell of `/sim`: 7 camera views (Overview, Cutaway, Pole, Optics, Soil, Valve, Solar), fault-injection dropdown, controls/sandbox tabs, valve + deterrence buttons, live telemetry readouts. Loads `FieldScene` (Three.js) only in the browser (`ssr:false`). |
| `useTwin.ts` | State & command bridge. Every control routes through the **same gateway endpoints as /farmer, / and /demo** so numbers can't drift; sandbox-only visual overrides stay in `env` and get badged `PREVIEW OVERRIDE`. |
| `simModel.ts` | Pure model: view/camera presets, CAD hotspot specs (solar, antenna, camera, PIR, beacon, enclosure, valve, probes), solar-position/irradiance math, PIR dispatch logic, battery SoC, wildlife phase machine, paddy water basins, wire routes. |
| `simModel.test.ts` | Vitest unit tests for all of the above (geometry constants, solar math, PIR dispatch, SSE sync, wind shader). |
| `FieldScene.tsx` | The react-three-fiber `<Canvas>` scene: sky, terrain, pole assembly, irrigation rig, crops, wildlife actor, camera framing per view. |
| `PoleAssembly.tsx` | Loads the CAD-exported `bhumesh-pole.glb` (from the user's Fusion assembly), wires hotspots/HTML pins, camera-FOV + PIR fan geometry, delegates internals. |
| `PoleInternals.tsx` | Enclosure interior: PCB, status LEDs (TX intensity from reading seq), solar charge, battery, valve state, fault-driven behaviour. |
| `PlotEnvironment.tsx` | Farmland: plot crops by growth stage, soil moisture strata, dynamic sun arc / sky, rain & wind, disease plume, paddy basins. |
| `IrrigationRig.tsx` | Drip irrigation rig: solenoid valve, header pipe, drip emitters, wetting plume — animates with valve state, flow (L/min) and delivered litres. |
| `WildlifeActor.tsx` | Animated nilgai (blue bull) GLB: approach → linger → flee phases for demonstrating PIR/siren deterrence. |
| `materials.ts` | Procedural PBR texture factory (solar panel, soil top/sub, galvanized metal, concrete, PCB, environment reflections) — fully offline. |
| `cropWindShader.ts` | GPU vertex-shader wind sway for instanced crop foliage (anchored roots, downwind sway), cached per material. |
| `AudioEngine.ts` | Web Audio piezo-siren synthesizer matching gateway deterrence patterns P1/P2/P3 (1.2/1.6/2.1 Hz); muted until the user opts in. |

## 4. Yield simulator (separate, agronomic)

| File | What it does |
|---|---|
| `src/components/views/YieldSimulatorPanel.tsx` | Interactive **FAO-33 yield-sensitivity simulator** embedded in the Identity view: sliders for water supply (100–800 mm), heat days (0–10), disease pressure (0–100%) feed `simulateSeason()` from `src/lib/agronomy/yield.ts`; crop-aware default seasonal ETc (wheat 430 / mustard 310 / paddy 620 mm). Also builds a JSON "Field Dossier" (simulator inputs/outputs + soil + STCR plan + seasons + advice) for export/print. Labelled "Simulated FAO-33 sensitivity — not a yield guarantee". |

## 5. Test + asset generator

| File | What it does |
|---|---|
| `tests/sim_browser_test.py` | End-to-end Playwright test for `/sim`: boots an isolated Next.js production server + isolated SQLite DB, renders the 3D scene with SwiftShader WebGL in headless Chromium, asserts zero console/page/HTTP errors, GLB load, all 7 camera presets, cutaway/X-ray, 8 hotspots, per-plot crops, bench-test valve, deterrence flee behaviour, drying ticks, fault injection, leaf scan; saves screenshots to `tests/artifacts/sim-browser/` (not copied here). |
| `scripts/generate-organic-glbs.py` | Offline sculptor that generates the organic GLB assets for the 3D twin (`neem-tree.glb`, `nilgai.glb` with articulated legs/neck) into `public/cad/`. |

## 6. Design docs (`docs/superpowers/`)

| File | What it covers |
|---|---|
| `specs/2026-11-28-3d-hardware-simulator-design.md` | Design for replacing the low-poly `/sim` with a CAD-faithful twin: extraction of 10 CAD bodies from `bhumesh_cad.f3d` into `bhumesh-pole.glb`, cutaway/X-ray of the electronics (ESP32-S3-CAM, SX1262 LoRa, LiFePO4 battery, MPPT, INA219, ADS1115), gateway sync, sandbox, non-goals (no firmware, no safety-rule relaxation, no CDN fetches, no silent fake telemetry). |
| `plans/2026-11-28-3d-hardware-simulator.md` | Step-by-step implementation plan for that design. |
| `specs/2026-11-28-photorealistic-sim-upgrade-design.md` | Photorealism pass: IBL/physical sky, PBR texture suite, sculpted organic GLBs (tree, nilgai), GPU wind shader, render-quality toggle — all offline, <1 MB assets. |
| `plans/2026-11-28-photorealistic-sim-upgrade.md` | Step-by-step implementation plan for that upgrade. |

---

## What the simulator does NOT do

- It is **not a safety controller and claims nothing physical**: no ESP32 firmware, no real LoRa radio,
  no real valve/buzzer/camera. Every simulated surface is labelled SIM/EMULATED in the UI.
- A real frame always wins: if a pole is live, simulated frames for that node are rejected/ignored.
- Simulated water records can never be tagged as real measurements (`source: "real"` is rejected
  for poles not in `live` mode).
- It never silently fakes telemetry: client-side-only visual overrides are badged
  `PREVIEW OVERRIDE` and are not committed to gateway state.
