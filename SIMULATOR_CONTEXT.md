# Simulator Context & Isolated File Inventory

**Created:** 2026-12-05  
**Isolated folder:** [simulator-isolated/](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated) (53 files copied non-destructively from their original locations)

> **Scope note:** Per [PROGENY_CONTEXT.md](file:///C:/Users/harsh/Downloads/PROGENY/PROGENY_CONTEXT.md), the `sahil/` tree is separate from the main `progeny-platform/` codebase. The interactive **3D Hardware & Farmland Twin Simulator** lives inside `sahil/Bhumesh/Bhumesh/`, while `progeny-platform/` only contains a backend demo data seed/ticker (`backend/app/demo.py`) and hardware adapter contracts (`backend/app/hardware/`). Both have been isolated into separate subfolders inside `simulator-isolated/` so nothing is conflated.

---

## 1. Isolated Folder Structure

```text
simulator-isolated/
├── bhumesh-3d-simulator/              # From sahil/Bhumesh/Bhumesh/ (Next.js + Three.js / R3F)
│   ├── app/
│   │   ├── sim/page.tsx               # Next.js /sim route entry
│   │   └── api/sim/
│   │       ├── fault/route.ts         # POST fault injection (packet-loss, low-battery, sensor-fail, gateway-offline)
│   │       ├── pending/route.ts       # GET simulator inbox (unrendered water events + active faults)
│   │       ├── tick/route.ts          # POST/GET advance server-side twin ticks or accelerated drying
│   │       └── water/route.ts         # POST manual/demo water pour event
│   ├── simulator/
│   │   └── index.ts                   # Out-of-process CLI 3-pole frame-level simulator (`npm run sim`)
│   ├── src/
│   │   ├── components/sim/            # 13-file React Three Fiber 3D hardware & field twin
│   │   ├── components/three/
│   │   │   └── PoleModelScene.tsx     # Standalone 3D CAD pole preview widget
│   │   ├── components/views/
│   │   │   └── YieldSimulatorPanel.tsx# FAO-33 seasonal yield what-if simulator panel
│   │   └── lib/
│   │       ├── twin.ts                # Server-side in-process frame-level twin
│   │       └── twin.test.ts           # Unit tests for server-side twin
│   ├── public/
│   │   ├── cad/                       # bhumesh-pole.glb, bhumesh-pole.manifest.json, neem-tree.glb, nilgai.glb
│   │   └── textures/                  # 16 offline PBR & alpha botanical/soil/PCB textures
│   ├── scripts/
│   │   ├── cad/bhumesh_cad.f3d        # Source Autodesk Fusion 360 CAD assembly
│   │   ├── export-cad-glb.py          # Extracts 10 CAD bodies (2,798 tris) -> 21-node GLB + manifest
│   │   ├── generate-organic-glbs.py   # Procedural GLB sculptor for neem-tree.glb & nilgai.glb
│   │   └── generate-pbr-assets.py     # Offline PBR texture & PCB atlas generator
│   ├── tests/
│   │   └── sim_browser_test.py        # End-to-end Playwright + SwiftShader WebGL verification for /sim
│   └── docs/superpowers/              # Design specs & implementation plans for the 3D simulator
└── progeny-demo-ticker/               # From progeny-platform/
    └── backend/app/demo.py            # Deterministic demo seed & simulated telemetry/history generator
```

---

## 2. What Each Component Does

### A. BHUMESH 3D Hardware & Farmland Twin (`/sim`)

1. **Page & HUD Shell**
   - [app/sim/page.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/app/sim/page.tsx): Next.js route rendering `<SimShell />`.
   - [src/components/sim/SimShell.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/SimShell.tsx): Full-screen HUD overlay with 7 camera presets (`overview`, `cutaway`, `pole`, `optics`, `soil`, `valve`, `solar`), Controls vs. Sandbox tabs, Cutaway / X-ray / Inspect-Hotspots / Audio toggles, fault injection selector, and mobile pane switching.

2. **State & Gateway Bridge**
   - [src/components/sim/useTwin.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/useTwin.ts): Connects `/sim` to the same gateway endpoints as `/farmer`, `/`, and `/demo` (`/api/state`, `/api/sim/*`, `/api/command`, `/api/deterrence`, `/api/diagnose`). Keeps non-gateway visual overrides (solar hour, wind, rain, crop/disease/soil preview) isolated in `env` and flagged with `hasPreviewOverride` (`PREVIEW OVERRIDE` badge).
   - [src/components/sim/simModel.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/simModel.ts) & [simModel.test.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/simModel.test.ts): Pure state/math model defining `CAD_HOTSPOTS` (8 hardware pins), solar elevation/irradiance calculations, derived telemetry, PIR/wildlife phase transitions, and wire routes.

3. **3D Scene & Hardware Subsystems (React Three Fiber / Three.js)**
   - [src/components/sim/FieldScene.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/FieldScene.tsx): Main `<Canvas>` with ACES Filmic tone mapping, PCF soft shadows (auto-downshifts to `512` on SwiftShader/llvmpipe software renderers), `OrbitControls` (`0.35 m`–`28 m`), camera rig transitions, and `SirenAudio` lifecycle.
   - [src/components/sim/PoleAssembly.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/PoleAssembly.tsx): Loads `/cad/bhumesh-pole.glb`, assigns PBR materials to 21 semantic CAD parts, animates `enclosure_door` cutaway & X-ray transparency, rotates `valve_handwheel` (`90°` on `valveOpen`), drives strobe beacon + acoustic wave rings (`P1/P2/P3`), emits LoRa RF uplink pulses on `readingSeq` changes, and renders the `+Z` camera FOV pyramid and `110°` PIR detection fan.
   - [src/components/sim/PoleInternals.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/PoleInternals.tsx): Interior DIN-rail kit inside the IP65 enclosure (`ESP32-S3-CAM`, `SX1262` LoRa, `CN3791` MPPT, `INA219`, `ADS1115`, `12 V 6 Ah LiFePO4` battery) with UV-mapped PCB silkscreen atlas, `CatmullRomCurve3` wiring harnesses, and live TX / charging / relay LEDs.
   - [src/components/sim/IrrigationRig.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/IrrigationRig.tsx): HDPE drop pipe plumbed to `valve_pipe`, inline `YF-S201` Hall flow meter with spinning rotor, distribution header, three 16 mm drip laterals with 15 emitters, animated water droplets, and expanding feathered soil wetting decals.
   - [src/components/sim/PlotEnvironment.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/PlotEnvironment.tsx): Sky & sun/moon lighting synced to `solarHour`, furrow-displaced terrain, instanced crop stands (`wheat`, `paddy`, `mustard`) with growth stages, subsurface soil cross-section pit (`15 cm` & `45 cm` strata + `sensor-fail` state), rain particles, wind streamlines, downwind disease alert plume, neem trees, and distant RPi 5 gateway mast.
   - [src/components/sim/WildlifeActor.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/WildlifeActor.tsx): Loads `/cad/nilgai.glb` with articulated 4-leg gait and neck/tail rig; approaches along `+Z` into the PIR cone, triggers `POST /api/deterrence` when armed or lingers grazing when disarmed, and flees when deterrence fires.
   - [src/components/sim/cropWindShader.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/cropWindShader.ts): Custom `onBeforeCompile` GPU vertex wind-sway shader for instanced crop foliage.
   - [src/components/sim/materials.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/materials.ts): Procedural canvas solar-cell textures + offline loader for the 16 PBR textures in `public/textures/`.
   - [src/components/sim/AudioEngine.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/sim/AudioEngine.ts): Zero-dependency Web Audio API piezo siren synthesizer (`P1`, `P2`, `P3` tone sweeps), muted unless opted in.
   - [src/components/three/PoleModelScene.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/three/PoleModelScene.tsx): Lighter standalone 3D CAD pole viewer used outside `/sim` (reuses `materials.ts` and `bhumesh-pole.glb`).

### B. Frame-Level Twin & Simulator API

- [simulator/index.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/simulator/index.ts): Out-of-process CLI simulator (`npm run sim`) for 3 field poles. Builds the exact 24-byte binary ESP32 LoRa frame (`encodeFrame` -> hex), POSTs to `/api/ingest`, polls `/api/sim/pending` for water pours & faults, and models soil moisture decay/wetting, diurnal light/temp/RH, battery drain, and camera disease flags.
- [src/lib/twin.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/lib/twin.ts) & [twin.test.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/lib/twin.test.ts): In-process server-side equivalent of `simulator/index.ts` (disabled with `BHUMESH_TWIN=0`) so demos run in a single Next.js command without needing a separate CLI process.
- **Simulator API routes:**
  - [app/api/sim/tick/route.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/app/api/sim/tick/route.ts): Advances the server-side twin by `steps` or `drySteps` (accelerated drying) and returns updated `decisions`.
  - [app/api/sim/water/route.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/app/api/sim/water/route.ts): Queues a water pour event (`addWaterEvent`) for a simulated/live node.
  - [app/api/sim/fault/route.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/app/api/sim/fault/route.ts): Injects a fault (`setFault`) for a node.
  - [app/api/sim/pending/route.ts](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/app/api/sim/pending/route.ts): Read-only inbox returning unconsumed water events and faults from the last 30 s.

### C. Yield What-If Simulator, Asset Pipeline & Verification

- [src/components/views/YieldSimulatorPanel.tsx](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/src/components/views/YieldSimulatorPanel.tsx): Interactive FAO-33 seasonal crop-yield what-if simulator (sliders for water supply mm, heat days, disease pressure %) + JSON field dossier export.
- [scripts/export-cad-glb.py](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/scripts/export-cad-glb.py): Extracts 10 bodies (`2,798` triangles) from [scripts/cad/bhumesh_cad.f3d](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/scripts/cad/bhumesh_cad.f3d) into 21 articulated nodes in `public/cad/bhumesh-pole.glb` + manifest.
- [scripts/generate-organic-glbs.py](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/scripts/generate-organic-glbs.py): Procedural lofting sculptor generating `neem-tree.glb` and articulated `nilgai.glb`.
- [scripts/generate-pbr-assets.py](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/scripts/generate-pbr-assets.py): Generates the 16 offline PBR textures and `pcb-atlas.png` in `public/textures/`.
- [tests/sim_browser_test.py](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/bhumesh-3d-simulator/tests/sim_browser_test.py): Headless Chromium + SwiftShader WebGL Playwright suite verifying `/sim` GLB loading, 7 camera views, cutaway/X-ray, 8 hotspots, crops, bench-test valve, wildlife PIR/flee, drying, fault injection, and leaf scan.

### D. PROGENY Platform Demo Ticker (`progeny-platform`)

- [progeny-demo-ticker/backend/app/demo.py](file:///C:/Users/harsh/Downloads/PROGENY/simulator-isolated/progeny-demo-ticker/backend/app/demo.py): Deterministic demo seeder (`rng = Random(20261127)`) for the FastAPI `progeny-platform` backend. Seeds 3 demo users, 8 devices (`NODE-001`..`003`, `GW-001`, `PLC-001`, `METER-001`, `CAM-001`, `TESTER-001`), 3 irrigation zones, 7 days of sinusoidal telemetry/soil records, 14 days of weather, and irrigation events—all tagged `source='demo'`. It does **not** include a 3D hardware simulator.
