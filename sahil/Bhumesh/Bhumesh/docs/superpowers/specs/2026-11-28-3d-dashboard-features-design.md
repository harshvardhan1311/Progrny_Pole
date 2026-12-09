# Bhumesh 3D Elements, Jammu Localization, & Feature Expansion Spec

- **Date:** 2026-11-28
- **Status:** Approved (Builder Review rulings incorporated -> Execution Plan)
- **Goal:** Upgrade both the Operations Dashboard (`/`) and Farmer Companion App (`/farmer`) to feel visually distinct, highly interactive, and feature-complete by introducing real Three.js / Isometric SVG visualizations, surfacing missing agronomic and LoRa/telemetry workflows already supported by the backend, and removing every occurrence of `"Bhalwal"` (`"JK-BHW-"`) in favor of `"Jammu"` (`"JK-JMU-"`).

---

## 1. Approaches Considered & Selected

1. **Approach 1 (Selected): Hybrid Lazy-WebGL Three.js + Interactive CSS-3D Twin Fallbacks**
   - Uses `three`, `@react-three/fiber`, and existing assets (`/cad/bhumesh-pole.glb`, `/cad/nilgai.glb`, `/textures/*.png`) inside dynamically loaded browser-only components wrapped by `Canvas3DBox.tsx`.
   - Before importing or mounting R3F `<Canvas>`, `Canvas3DBox` performs a silent zero-log `canCreateWebGLContext()` probe and renders a rich **Interactive Isometric CSS-3D / SVG Twin Fallback** if WebGL is unavailable (e.g., GPU-disabled headless CI or constrained embedded webviews) or while loading.
   - Keeps `/farmer` fast on low-end mobile devices by making `FarmerField3D.tsx` a silky 60 FPS CSS-3D/SVG layered field & root-zone block by default, with an explicit opt-in `"3D Orbit"` trigger to launch lazy WebGL inspection (`PoleModel3D` / `SoilColumn3D`) without risking SSR failures or 75-viewport E2E instability.
2. **Approach 2 (Rejected): Eager WebGL `<Canvas>` mounted directly in `/` and `/farmer` views**
   - Crashes or leaks console `Error creating WebGL context` on GPU-less Playwright runners (`production_browser_test.py` launches Chromium without SwiftShader flags), breaks Vitest Node `renderToStaticMarkup` (`farmer/render.test.ts`), and adds heavy mobile GPU overhead on 360px phones.
3. **Approach 3 (Rejected): Pure static SVG illusions without real Three.js**
   - Misses the user's explicit goal of interactive 3D elements showcasing the CAD pole (`/cad/bhumesh-pole.glb`) and terrain/soil geometry.

---

## 2. Core Changes by Area

### 2.1 `"Bhalwal"` -> `"Jammu"` Naming Cleanup
- **`src/lib/seed.ts`**: Update `DEMO_VILLAGE` to `{ name: "Jammu", block: "Jammu", district: "Jammu", state: "Jammu & Kashmir" }`.
- **`src/lib/store.ts`**: In `listPlots()`, normalize legacy seeded `p.village === "Bhalwal"` rows to `"Jammu"` on read so un-reset `.data/` SQLite files immediately reflect `"Jammu"`.
- **`src/components/Console.tsx`**: Replace `"Bhalwal"` header subtitle with `"Jammu"`.
- **`src/components/views/Overview.tsx`**: Replace `"Bhalwal · 1 km village field map"` with `"Jammu · 1 km field map"`.
- **`src/components/FieldMap.tsx`**: Rename `"Bhalwal canal"` label to `"Jammu canal"` and aria/comment references cleanly (`Radius alert (baseline)`, `#plumeFill`, `circle[r="250"]`, plot buttons unchanged for E2E contracts).
- **`src/components/FieldMap.tsx`**: Rename `"Bhalwal canal"` label to `"Jammu canal"` and aria/comment references cleanly (`Radius alert (baseline)`, `#plumeFill`, `circle[r="250"]`, plot buttons unchanged for E2E contracts).
- **`src/components/views/IdentityView.tsx`**: Replace `"JK-BHW-..."` field identifier prefix with `"JK-JMU-..."`.
- **`tests/server-initial-state.json` + test fixtures (`src/components/views/dashboardModel.test.ts`, `src/components/farmer/model.test.ts`, `src/lib/agronomy/agronomy.test.ts`)**: Update `"Bhalwal"` -> `"Jammu"` everywhere so zero `"bhalwal"` matches remain across `app/`, `src/`, and `tests/`.

### 2.2 Reusable WebGL + Isometric Twin Wrapper (`src/components/three/`)
- **`Canvas3DBox.tsx`** (`"use client"`):
  - Silent `probeWebGL()`: attempts `canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true })` or `canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true })` cleanly in `try/catch` (with optional `?webgl=1` URL override for SwiftShader Playwright verification) and immediately calls `WEBGL_lose_context?.loseContext()` before React Three Fiber ever mounts — emitting zero `console.error` messages if hardware WebGL is unavailable.
  - Dynamically loads R3F child components via `next/dynamic(..., { ssr: false })`, wraps with a React `ErrorBoundary`, and falls back silently to interactive SVG isometric twins (`2D Isometric | 3D WebGL` toggle when WebGL is supported; clean static-style Isometric 2D view when WebGL is unavailable).
- **`FieldDiorama3D.tsx`** (lazy loaded inside `Overview.tsx` via `next/dynamic({ ssr: false })`):
  - Toggleable `2D Map | 3D Terrain` mode inside `Overview`'s map panel (defaults to `2D Map` so existing E2E SVG locators never disappear; switching to `3D Terrain` mounts an interactive OrbitControls R3F terrain scene of flat `1000x1000` Jammu parcels, surrounding `farms`, extruded `Jammu canal` ribbon, extruded wind-spore `WindEllipse` cone synced to `Overview`'s `plume | circle | both` mode, glowing plot-status poles, click-to-select plot handler). Note: `AlertsView` remains 2D.
- **`PoleModel3D.tsx`** (lazy loaded inside `PoleView.tsx` & `GuardDashboardView.tsx`, and opt-in browser modal on `/farmer`):
  - Reuses `/cad/bhumesh-pole.glb` + `createPoleTextures()` from `src/components/sim/materials.ts`. Disposes ONLY cloned materials and owned `createPoleTextures()` on unmount — NEVER disposes shared `useLoader` cached `gltf.scene` geometries (which would break `/sim`).
  - Displays live glowing LED beacons, animated valve ring when `valveOpen`, strobe/siren pulse beam & animated `/cad/nilgai.glb` intruder in `GuardDashboardView` when `outputsActive` (`siren || strobe`) or motion detection runs, fault halo for active 30s faults, and pointer orbit drag.
- **`SoilColumn3D.tsx`** (lazy loaded inside `WaterView.tsx` & `IdentityView.tsx`):
  - Translucent 3D soil cutaway column textured with `/textures/soil-top-albedo.png` & `/textures/soil-sub-albedo.png`, dynamically scaled to `plot.rootZoneMm` (`500` or `600` mm), handles `!decision` states cleanly, live wetting-front fill level (`storedMm / tawMm`), red/emerald MAD threshold plane, `15 cm` & `45 cm` probe sensors, and animated water percolation droplets while `command?.valve === "open"`.

### 2.3 Missing Dashboard Capabilities on `/` (11 Unified Modules)
All new tools reuse existing `src/lib/` engines and state endpoints strictly honestly:
1. **24-Hour Spray Planner & Drift Matrix (`src/components/views/SprayView.tsx` + `"spray"` 11th nav view after `"water"` in `dashboardModel.ts` & `Console.tsx`):**
   - Refactors `src/lib/agronomy/spray.ts` to export shared `scoreSprayHours(hours: HourlyWeather[])` so neither `SprayView` nor `sprayWindows()` duplicates the 6-hour rain lookahead or rule scoring loop.
   - Visualizes `snapshot.weather.hourly` via Recharts (`ComposedChart`: wind speed `km/h` with dashed `3 km/h` inversion & `15 km/h` drift limits, `tempC`, `rh`, `rainMm`), inspectable hourly cards with exact `SPRAY_RULES` triggers and `0–100` score, plus `"Spray Plan"` quick shortcut in `Overview` and `#spray` deep-link inside `WaterView`.
2. **Interactive FAO-33 Yield Sensitivity Simulator (`src/components/views/YieldSimulatorPanel.tsx` embedded in `IdentityView.tsx`):**
   - Derives default crop-aware `etcSeasonMm` (`wheat: 430, mustard: 310, paddy: 620`), `waterSupplyMm` slider (`100–800 mm`), `heatDays` (`0–10`), `diseasePressure` (`0–100%`), resetting cleanly on plot change and feeding `simulateSeason()` (`src/lib/agronomy/yield.ts`) live.
   - Adds **Export Field Dossier (JSON / Print)** buttons in `IdentityView` header (JSON includes active simulator inputs/outputs + soil card + STCR plan + seasons + advice; Print uses `@media print` in `app/globals.css` hiding nav/sidebar).
3. **Interactive 24B LoRa Frame Builder & Test Ingest (`src/components/views/FrameIngestPanel.tsx` embedded in `PacketsView.tsx`):**
   - Builds a 24-byte telemetry frame client-side with `encodeFrame()`, `frameToHex()`, `crc16Ccitt()`, displays computed hex + CRC-16 + IN865 airtime ms (`timeOnAir` from `src/lib/agronomy/lora.ts`), previews local CRC corruption mismatches via `parseHexFrame`/`decodeFrame`, sends valid frames to `POST /api/ingest` WITH header `"x-bhumesh-sim": "1"` (preserving `"0 connected ESP32"` & twin telemetry truthfulness), exposes an explicit manual button `"Verify gateway CRC rejection (422)"` (not auto-run during E2E error-free sweeps), and provides **Download CSV Log** for all packets in `snapshot.packets`.
4. **Cross-Plot Telemetry Matrix & Simulation Stepper (`Overview.tsx`):**
   - Preserves existing 3-card strip (`^Plot A` heading) and adds a compact comparative Cross-Plot Telemetry Matrix across all plots (storage %, ETc, flagged `OC`/`Zn`/`pH` STCR nutrients, battery V) plus quick `+1 tick` / `+6 ticks` stepper buttons reusing `useGatewayActions.runTick`.

### 2.4 `/farmer` Visual Upgrade & Feature Parity
- **`FarmerField3D.tsx`** (`src/components/farmer/FarmerField3D.tsx`):
  - Pure isometric **SVG** multi-layer soil block & crop canopy card (`<svg viewBox="...">`) mounted in `TodayView` (right after `.farmer-hero`) and `WaterView` — zero HTML CSS-3D bounding overflow at `360px`, zero Three.js statically imported inside `farmer/` (`esbuild` / `browser-check.mjs` & Node SSR clean). Displays crop stalks (`wheat`, `mustard`, `paddy`), topsoil/subsoil bands, live water-table fill (`storedMm / tawMm`), MAD threshold line, `15 cm` & `45 cm` sensor nodes, and valve droplets.
  - Includes an opt-in **"Inspect 3D Pole"** button (rendered when browser WebGL is detected) opening a `Sheet` dialog that lazy-loads `PoleModel3D` (`/cad/bhumesh-pole.glb`), with `browser-check.mjs` cleanly stubbing `next/dynamic` or dynamically imported 3D module.
- **Full `en` / `hi` / `doi` Localization (`src/lib/i18n/{en,hi,doi}.ts` + `src/components/farmer/messages.ts` + `CropView.tsx`):**
  - Adds all `field3d.*` and `spray.reason.*` translation keys to `en`, `hi`, and `doi` + `sprayReasonText(lang, reason)` helper covering all 8 `SPRAY_RULES` triggers so `CropView.tsx` renders zero raw English strings in Hindi or Dogri.
- **No-Regression Invariants Preserved:**
  - `header button[aria-haspopup="dialog"]` retains Language `.first` and Field `.nth(1)` containing farmer name;
  - `.farmer-view-grid` 2-col desktop & `sticky` bottom nav on `< 1024px` with `<= 1px` horizontal overflow across `360..1440px` EN/HI/DOI;
  - `WaterView` retains `.bg-farmer-action`, vertical stacked `<dt>/<dd>` rows (`Scheduled net (efficiency-adjusted)` / `Estimated applied net (twin)`), always-enabled `Stop irrigation`, and pure-SVG 7-day chart (`render.test.ts` + `services.render.test.ts` clean);
  - `GuardView` retains `Outputs` exact buttons `Siren | Strobe | Both` and always-enabled `Stop outputs`.
