# Bhumesh 3D Elements, Jammu Localization, & Feature Expansion Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task natively. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove all user-facing and seeded occurrences of `"Bhalwal"` (`"JK-BHW-"`) in favor of `"Jammu"` (`"JK-JMU-"`), add safe interactive Three.js 3D visualizations with silent WebGL fallback + `/farmer` isometric SVG twins, and expose 4 missing backend capabilities (`Spray Plan`, `FAO-33 Yield Simulator + Dossier Export`, `24B Frame Encoder/Ingest + CSV`, and `Cross-Plot Matrix + Tick Stepper`).

**Architecture:** Browser-only Three.js / React Three Fiber components live under `src/components/three/` and load lazily via `next/dynamic(..., { ssr: false })` inside `Canvas3DBox.tsx`, which probes WebGL silently (`failIfMajorPerformanceCaveat: true`, immediate context lose) and renders zero-console-error Isometric SVG fallbacks in headless/no-WebGL environments. `/farmer` uses pure `<svg viewBox="...">` isometric field blocks (`FarmerField3D.tsx`) to respect 360px viewport bounding boxes and `browser-check.mjs` esbuild compilation, with an opt-in WebGL `"Inspect 3D Pole"` modal.

**Tech Stack:** Next.js 16 (App Router, `next/dynamic`), React 19, Three.js / React Three Fiber / `@react-three/drei`, Recharts, Lucide React, SQLite (`better-sqlite3`), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-3d-dashboard-features-design.md`

---

## Global Constraints

- Zero occurrences of `"Bhalwal"` (`case-insensitive`) or `"JK-BHW-"` anywhere in `app/`, `src/`, or `tests/`. Use `"Jammu"` (`"JK-JMU-"`).
- Never mutate or dispose shared `GLTFLoader` (`useLoader`) cached geometries from `/cad/*.glb` (`PoleModel3D` clones materials only and disposes ONLY cloned materials and its own `createPoleTextures()`). `/sim` must continue working identically.
- `FrameIngestPanel` always sends header `"x-bhumesh-sim": "1"` on simulated test posts to `/api/ingest` so twin telemetry never promotes poles to `"live"` (`"0 connected ESP32"` truthfulness preserved); corrupt-CRC live `422` post is manual-only and never triggered during automated error-free page sweeps.
- All new UI copy on `/farmer` (`field3d.*`, `spray.reason.*`) must be completely localized across `en`, `hi`, and `doi` with zero untranslated English fallback on Hindi/Dogri (`i18n.test.ts` & `render.test.ts`).
- Preserve all `/farmer` and `/` invariants: single header `<header>` bar, sticky `< 1024px` bottom nav, `main *` right edge `<= viewportWidth`, emergency `Stop` buttons always enabled, zero `console.error` / failed HTTP in Chromium tests (even without GPU/SwiftShader).

## Review Focus

1. **WebGL absence in headless Chromium (`production_browser_test.py`):** Chromium without GPU/SwiftShader rejects WebGL or emits console errors if R3F `<Canvas>` mounts directly -> pin `probeWebGL()` returning `false` cleanly when `getContext` fails and rendering fallback without importing R3F in headless runs.
2. **Legacy SQLite `.data/` database retaining `"Bhalwal"`:** An existing `.data/bhumesh.sqlite` row still contains `village: "Bhalwal"` -> pin `listPlots()` normalization test turning `village: "Bhalwal"` into `"Jammu"` without DB reset.
3. **GLTF resource lifecycle vs `/sim`:** Calling `.dispose()` on `useLoader(GLTFLoader, ...)` geometry breaks subsequent `/sim` renders -> pin isolated material cloning + texture disposal test without disposing cached geometries.
4. **Plot missing FAO-56 decision (`!decision`) & `plot.rootZoneMm` variance (`500` vs `600` mm):** `SoilColumn3D` & `FarmerField3D` must render valid heights/levels when `decision` is `undefined` and scale horizons accurately to `500` or `600` mm.
5. **Simulated ingest corrupt CRC safety + `farmer/browser-check.mjs` esbuild compatibility:** `FrameIngestPanel` local CRC check catches corruption cleanly before any manual network 422 test; `farmer/browser-check.mjs` bundles cleanly when `FarmerField3D` imports optional browser-only 3D preview via stubbed dynamic loader.

---

### Task 1: Replace `"Bhalwal"` -> `"Jammu"`, Add `scoreSprayHours`, & Add `"spray"` Dashboard View

**Files:**
- Modify: `src/lib/seed.ts:77-87` (`DEMO_VILLAGE`)
- Modify: `src/lib/store.ts:375-378` (`listPlots` normalization)
- Modify: `src/components/Console.tsx:1-60, 160-175, 315-392` (`Jammu`, `Spray` view)
- Modify: `src/components/views/Overview.tsx:128-135` (`Jammu · 1 km field map`)
- Modify: `src/components/FieldMap.tsx:18-25, 65-85` (`Jammu canal`)
- Modify: `src/components/views/IdentityView.tsx:78-82` (`JK-JMU-`)
- Modify: `src/lib/agronomy/spray.ts:65-144` (export `ScoredSprayHour` + `scoreSprayHours`)
- Modify: `src/components/views/dashboardModel.ts:4-48` (`"spray"` in `DashboardViewId` & `DASHBOARD_VIEWS`)
- Modify: `tests/server-initial-state.json`, `src/lib/seed.test.ts`, `src/lib/agronomy/agronomy.test.ts`, `src/components/farmer/model.test.ts`, `src/components/views/dashboardModel.test.ts`

**Interfaces:**
- Produces `scoreSprayHours(hours: HourlyWeather[]): ScoredSprayHour[]` in `src/lib/agronomy/spray.ts` returning `{ hour: HourlyWeather; rainNext6h: number; score: number; reasons: string[]; blocked: boolean; verdict: SprayVerdict }[]` (reused by `sprayWindows` internally).
- Produces updated `DashboardViewId` including `"spray"` right after `"water"` in `DASHBOARD_VIEWS` (`11` views total).

- [ ] **Step 1: Write failing tests (TDD RED)**
  - In `src/lib/seed.test.ts`: assert `DEMO_VILLAGE.name === "Jammu"`, `DEMO_VILLAGE.block === "Jammu"`, and `buildPlots()` never yields `"Bhalwal"`.
  - In `src/lib/agronomy/agronomy.test.ts`: update fixture `village: "Jammu"` and add test verifying `scoreSprayHours` returns per-hour `rainNext6h`, `reasons`, `score`, `blocked`, and `verdict`.
  - In `src/components/views/dashboardModel.test.ts`: update fixtures to `"Jammu"`, update `DASHBOARD_VIEWS` assertion to expect `11` IDs (`"spray"` right after `"water"`), assert `readDashboardHash("#spray")` returns `{ view: "spray", demoMap: false }`, and add `store` normalization unit test checking legacy `village: "Bhalwal"` rows become `"Jammu"` in `listPlots()`.
  - Run targeted Vitest -> verify FAIL.

- [ ] **Step 2: Implement core updates (TDD GREEN)**
  - Update `DEMO_VILLAGE` in `src/lib/seed.ts` to `"Jammu"`, normalize `village === "Bhalwal" ? "Jammu" : p.village` in `src/lib/store.ts:listPlots()`.
  - Replace `"Bhalwal"` / `"JK-BHW-"` in `Console.tsx`, `Overview.tsx`, `FieldMap.tsx`, `IdentityView.tsx`, `tests/server-initial-state.json`, `farmer/model.test.ts`.
  - Refactor `src/lib/agronomy/spray.ts` to extract `scoreSprayHours(hours: HourlyWeather[])` and reuse it inside `sprayWindows(hours)`.
  - Add `"spray"` (`{ id: "spray", label: "Spray Plan", hi: "छिड़काव", blurb: "24h wind, dew & rain rules" }`) in `dashboardModel.ts` right after `"water"`.

- [ ] **Step 3: Verify tests & zero `"Bhalwal"` matches**
  - Run targeted Vitest + case-insensitive regex search for `bhalwal` across `app/`, `src/`, `tests/` -> `0` matches.

---

### Task 2: Reusable `Canvas3DBox` & Three.js 3D Components (`src/components/three/`)

**Files:**
- Create: `src/components/three/webgl.ts` (`probeWebGL(search?: string): boolean` + `ThreeErrorBoundary`)
- Create: `src/components/three/Canvas3DBox.tsx` (SSR/no-WebGL-safe wrapper + `2D Isometric | 3D WebGL` switcher)
- Create: `src/components/three/FieldDiorama3D.tsx` (`FieldDiorama3DProps`, Jammu parcel extrusion, `Jammu canal`, wind plume cone synced to `MapMode`)
- Create: `src/components/three/PoleModel3D.tsx` (`PoleModel3DProps`, clones `/cad/bhumesh-pole.glb` mats safely, optional `/cad/nilgai.glb` animation on guard triggers, fault halo, proper texture + cloned-mat disposal ONLY)
- Create: `src/components/three/SoilColumn3D.tsx` (`SoilColumn3DProps`, dynamic `rootZoneMm` 500/600 mm horizon scaling, `soil-top-albedo.png` / `soil-sub-albedo.png`, `!decision` handling, wetting front, MAD plane, 15/45 cm probes, valve percolation)
- Create: `src/components/three/three.test.ts` (unit tests for `probeWebGL`, SVG fallbacks in Node SSR via `renderToStaticMarkup` for all 3D modules including `!decision` & `500`/`600` mm root zones)

**Interfaces:**
- Consumes `createPoleTextures` (`src/components/sim/materials.ts`), `buildPlume` (`src/lib/agronomy/plume.ts`), `Plot`, `Pole`, `Reading`, `CommandState`, `WaterDecision`, `Alert` (`src/lib/types.ts`).
- Produces `Canvas3DBox`, `FieldDiorama3D`, `PoleModel3D`, `SoilColumn3D` (each exporting a crisp client wrapper + deterministic Isometric SVG fallback so callers stay small).

- [ ] **Step 1: Write failing tests (TDD RED)**
  - In `src/components/three/three.test.ts`: test `probeWebGL()` returns `false` cleanly in Node SSR (and `true` when `?webgl=1` only if canvas exists or mocked), and test `renderToStaticMarkup` renders non-empty accessible SVG fallbacks cleanly with `0` throws for `Canvas3DBox`, `SoilColumn3D` (`decision` present AND `decision === undefined`, `rootZoneMm` `500` vs `600`), `PoleModel3D` (`guardActive: true` + `fault: "sensor-fail"`), and `FieldDiorama3D`.
  - Run `npx vitest run src/components/three/three.test.ts` -> verify FAIL.

- [ ] **Step 2: Implement `webgl.ts`, `Canvas3DBox.tsx`, `FieldDiorama3D.tsx`, `PoleModel3D.tsx`, `SoilColumn3D.tsx`**
  - Implement clean modular sub-scenes using `next/dynamic(..., { ssr: false })` inside each client wrapper so importing any `*3D.tsx` during Vitest/Next SSR never touches browser-only WebGL APIs until WebGL is confirmed supported.
  - Ensure `PoleModel3D` disposes ONLY `useEffect` owned `createPoleTextures()` and cloned materials (`mat.dispose()`), NEVER calling `geo.dispose()` on cached `useLoader` GLTF geometries.

- [ ] **Step 3: Run tests**
  - Run `npx vitest run src/components/three/three.test.ts` & `npx tsc --noEmit` -> PASS.

---

### Task 3: Surface Missing Dashboard Capabilities & 3D Views on `/`

**Files:**
- Create: `src/components/views/SprayView.tsx` (Recharts `ComposedChart` wind/temp/RH/rain + per-hour rule matrix from `scoreSprayHours`)
- Create: `src/components/views/YieldSimulatorPanel.tsx` (crop-aware default `etcSeasonMm`, sliders `waterSupplyMm` 100-800 / `heatDays` 0-10 / `diseasePressure` 0-100%, plot-switch state reset, `"Simulated FAO-33 sensitivity — not a yield guarantee"` badge)
- Create: `src/components/views/FrameIngestPanel.tsx` (`encodeFrame` + `frameToHex` + `crc16Ccitt` + `timeOnAir` + `"Corrupt CRC byte"` local preview + `POST /api/ingest` with `"x-bhumesh-sim": "1"` + explicit `"Verify gateway CRC rejection (422)"` button + `"Download CSV Log"`)
- Modify: `src/components/views/IdentityView.tsx` (embed `SoilColumn3D`, `YieldSimulatorPanel`, and `"Download Dossier JSON"` + `"Print Dossier"` actions)
- Modify: `src/components/views/PacketsView.tsx` (embed `FrameIngestPanel`)
- Modify: `src/components/views/Overview.tsx` (add `"2D Map | 3D Terrain"` toggle using `FieldDiorama3D`, compact **Cross-Plot Telemetry Matrix**, `+1 tick` / `+6 ticks` stepper buttons, and `"Spray Plan"` quick shortcut; keep `^Plot A` strip intact)
- Modify: `src/components/views/WaterView.tsx` (embed `SoilColumn3D` alongside storage panel & `#spray` link inside spray windows panel)
- Modify: `src/components/views/PoleView.tsx` & `src/components/views/GuardDashboardView.tsx` (embed `PoleModel3D` inspecting selected pole / guard active & `/cad/nilgai.glb` deterrence view)
- Modify: `src/components/Console.tsx` (wire `spray` icon + `SprayView` render)
- Modify: `app/globals.css` (add `@media print` utility rules hiding nav/header/controls for clean dossier printout)
- Modify: `src/components/views/dashboardModel.test.ts` (SSR tests for `SprayView`, `YieldSimulatorPanel`, `FrameIngestPanel`, `Overview`, `WaterView`, `PoleView`, `GuardDashboardView`, `IdentityView`)

**Interfaces:**
- Consumes `scoreSprayHours` (Task 1), `FieldDiorama3D`/`PoleModel3D`/`SoilColumn3D` (Task 2), `simulateSeason`, `encodeFrame`/`frameToHex`/`parseHexFrame`/`decodeFrame`, `timeOnAir`, `useGatewayActions`.

- [ ] **Step 1: Write failing tests (TDD RED)**
  - Add unit/SSR tests in `src/components/views/dashboardModel.test.ts` testing `SprayView`, `YieldSimulatorPanel` (crop `etcSeasonMm` defaults `wheat: 430, mustard: 310, paddy: 620`), `FrameIngestPanel` (valid & corrupt CRC preview HTML output), `Overview` (Cross-Plot Matrix & `+1 tick` / `+6 ticks`), and pure JSON dossier serialization helper.
  - Run `npx vitest run src/components/views/dashboardModel.test.ts` -> verify FAIL.

- [ ] **Step 2: Implement `SprayView`, `YieldSimulatorPanel`, `FrameIngestPanel`, Print CSS, & Integrate into Views**
  - Keep every view crisp and zero-fluff; verify no `"Bhalwal"` strings.
  - Ensure `FrameIngestPanel` ALWAYS attaches `"x-bhumesh-sim": "1"` on simulated ingest `fetch("/api/ingest", ...)` calls.

- [ ] **Step 3: Run dashboard Vitest & typecheck**
  - Run `npx vitest run src/components/views/ src/lib/ && npx tsc --noEmit` -> PASS.

---

### Task 4: `/farmer` Isometric SVG `FarmerField3D`, Opt-In 3D Modal, & Localized Spray Reasons

**Files:**
- Modify: `src/lib/i18n/en.ts`, `src/lib/i18n/hi.ts`, `src/lib/i18n/doi.ts` (add `field3d.*` & `spray.reason.*` keys in all 3 languages)
- Modify: `src/components/farmer/messages.ts` (export `sprayReasonText(lang: Lang, reason: string): string` mapping all 8 `SPRAY_RULES` reasons)
- Create: `src/components/farmer/FarmerField3D.tsx` (pure `<svg viewBox="...">` isometric field + soil cutaway block with crop canopy, moisture level, MAD marker, 15/45 cm sensor indicators, valve droplets + optional `"Inspect 3D Pole"` button using dynamic browser-only modal loading `@/components/three/PoleModel3D`)
- Modify: `src/components/farmer/TodayView.tsx` (render `FarmerField3D` right after `.farmer-hero`)
- Modify: `src/components/farmer/WaterView.tsx` (render `FarmerField3D` in root-zone section without disturbing `<dt>/<dd>` stacked rows or emergency Stop button)
- Modify: `src/components/farmer/CropView.tsx` (display localized `sprayReasonText(lang, r)` chips/notes inside spray windows)
- Modify: `src/components/farmer/browser-check.mjs` (add esbuild `onResolve`/`onLoad` stub for `@/components/three/PoleModel3D` so standalone farmer fixture builds cleanly)
- Modify: `src/lib/i18n.test.ts`, `src/components/farmer/render.test.ts`

**Interfaces:**
- Consumes `Lang`, `t`, `Plot`, `Pole`, `Reading`, `WaterDecision`, `CommandState` and `PoleModel3D` (lazy dynamic import on user modal open).

- [ ] **Step 1: Write failing tests (TDD RED)**
  - In `src/lib/i18n.test.ts`: assert all 3 locales share identical keysets including `field3d.*` and `spray.reason.*` with non-empty localized copy (and `hi`/`doi` free of untranslated English fallback).
  - In `src/components/farmer/render.test.ts`: assert `FarmerField3D` renders an SVG block (`data-testid="farmer-field-3d"`) cleanly on `TodayView` and `WaterView`, handles `decision === undefined`, and `CropView` displays localized `sprayReasonText` across `en`, `hi`, `doi`.
  - Run `npx vitest run src/lib/i18n.test.ts src/components/farmer/render.test.ts` -> verify FAIL.

- [ ] **Step 2: Implement i18n keys, `sprayReasonText`, `FarmerField3D.tsx`, view integrations, & `browser-check.mjs` stub**
  - Keep `<svg>` geometry strictly inside `viewBox="0 0 360 190"` (`w-full max-w-full`) so `main *` bounding-box mobile checks stay `<= 360px`.
  - Keep all `farmer/messages.ts` `sprayReasonText` entries exact for all 8 strings produced in `src/lib/agronomy/spray.ts`: `"Rain at the hour"`, `"Rain within 6 h"`, `"Wind above 15 km/h"`, `"Wind below 3 km/h"`, `"Above 32 °C"`, `"RH < 45%"`, `"RH > 90%"`, `"Bright mid-day sun"`.

- [ ] **Step 3: Run tests & `farmer` browser check**
  - Run `npx vitest run src/lib/i18n.test.ts src/components/farmer/ && npx tsc --noEmit` -> PASS.

---

### Task 5: Expand E2E Suite, SwiftShader 3D Check, Final Pro Review, Build & Screenshot Audit

**Files:**
- Modify: `tests/production_browser_test.py` (assert `"Bhalwal"` absent on `/` & `/farmer`, test `/#spray` navigation + 24h drift chart, test `Identity` FAO-33 simulator sliders, test `Packets` simulated test ingest via `"x-bhumesh-sim": "1"`, test `Overview` Cross-Plot Matrix & `+1 tick` stepper; check 0 console/page/HTTP errors)

- [ ] **Step 1: Update `tests/production_browser_test.py`** and validate against new UI.
- [ ] **Step 2: Dispatch ONE fresh `research` (`Model: "pro"`) Senior Code Reviewer** reviewing all changes across Tasks 1-4; fix any Critical/Important items cleanly in one TDD pass.
- [ ] **Step 3: Run Full Verification Gate & Inspect Visuals**
  - `npx tsc --noEmit`
  - `npm run lint` (if configured)
  - `npm test` (full Vitest suite)
  - Python checks (`tests/cad_glb_test.py`, `tests/pbr_assets_test.py`, `ml/` tests)
  - `npx next build --webpack` (sandbox first; if `EPERM`/sandbox blocks native Next/Turbopack binary/build cache per execution rules, retry with `BypassSandbox: true`)
  - `python tests/independent_server_test.py --only all` + `python tests/sim_browser_test.py` + SwiftShader headless Playwright capture proving Three.js WebGL scenes (`3D Terrain`, `3D Pole`, `3D Soil Column`) render cleanly with `0` console/HTTP errors.
  - Inspect rendered desktop & mobile screenshots via `read_file`.
