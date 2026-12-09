# Dashboard & Farmer Companion Redesign — Design Specification

**Date:** 2026-11-28  
**Scope:** Main Command Dashboard (`/`, [Console.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/Console.tsx) + all dashboard views), Farmer Companion App (`/farmer`, [FarmerApp.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/FarmerApp.tsx) + `src/components/farmer/*`), shared visual design system ([app/layout.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/app/layout.tsx), [app/globals.css](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/app/globals.css), [src/components/ui.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/ui.tsx)), and field map ([FieldMap.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/FieldMap.tsx)).  
**Out of Scope:** `/sim` 3D WebGL simulator internals, backend `/api/*` data models, agronomy/ML physics math, and frozen ONNX model files.

---

## 1. Intent, Goals, and Anti-Goals

### Why This Change
The existing dashboard (`/`) and farmer app (`/farmer`) exhibit clear AI-template clichés (warm beige grain, `Fraunces` serif display, tracked uppercase mono eyebrows above every heading, dense middle-dot/em-dash chrome, multi-paragraph disclaimer essays) alongside functional gaps and desktop/mobile chrome duplication. Crucially, the main `/` dashboard leaves major shipped capabilities stranded outside the operator workspace (Wildlife Guard `/api/deterrence`, Expert Review `/api/expert`, Government Schemes `/api/schemes`, and Mandi/MSP Season Ledger `/api/market`), has read-only or unresponsive simulation controls, and renders static CSS bars instead of charting capabilities (`recharts` is installed but unused).

### Goals
1. **Distinctive Daylight Agronomy Instrument Aesthetic:** Replace beige paper/Fraunces AI defaults with a crisp porcelain-mineral & emerald-teak workspace featuring interactive data visualization, clear visual hierarchy, and fast scanability.
2. **All Project Capabilities Unified on `/`:** Expose every system module cleanly inside the `/` workspace (Field Map & Live Cockpit, FAO-56 Water & Valve Control, Wildlife Guard & Deterrence, Poles & Twin Fault/Pour Controls, Radio 24B Packets, ONNX Leaf Scanner + inline Expert Queue, Plot Identity/Soil/STCR, Gov Schemes Readiness, Market/MSP & Season Ledger, and direct launch/sync to `/sim` 3D Twin).
3. **Fix Broken / Incomplete Dashboard Interactions:**
   - Enable manual 2-minute bench-test valve operation in [PoleView.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/views/PoleView.tsx) and [WaterView.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/views/WaterView.tsx) on simulated poles (`pole.mode === "simulated"`) even when above MAD, clearly labeled as a manual/bench test.
   - Route `/api/command` and `/api/deterrence` mutations across `/` (`Overview`, `WaterView`, `PoleView`, `GuardView`) through [safety.ts](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/farmer/safety.ts) (`nextEnvelope`, `RequestLane`, `sourceReady`, and explicit `409 stale-input` surface) and pass `onRefresh` into every interactive view so state refreshes immediately after mutations.
   - Chain `Pour +2 L` buttons on `/` (`POST /api/sim/water` -> `POST /api/sim/tick` `{ steps: 14 }` -> `onRefresh()`) so moisture meters and Recharts telemetry reflect virtual pours instantaneously, matching `/demo` and `/sim`.
   - Synchronize `selectedPlotId` bidirectionally across the `/` header Plot Switcher and Overview, Water, Poles (`poleId <-> selectedPlotId`), Guard, Identity, Diagnosis (`<select>` kept & synced, clearing transient save state on switch), Schemes, and Market views.
   - Highlight currently active simulated faults (`packet-loss`, `low-battery`, `sensor-fail`, `gateway-offline`) on pole controls and clear pending faults cleanly.
4. **Streamlined `/farmer` Experience & Bug Fixes:**
   - Collapse the four-layer header stack into a **single unified shell chrome** keeping `button[aria-haspopup="dialog"]` `.first` = Language switcher and `.nth(1)` / `.last` = Field selector right beside the brand in matching visual and DOM/Tab order.
   - Fix mobile `.farmer-bottom-nav` positioning (`sticky bottom-0`) so tall/full-page layouts and small phones never experience fixed chrome slicing mid-card.
   - Fix multi-line unit orphans (e.g. `mm` wrapping alone in `TodayView` Weather) and promote quick navigation to Schemes & Market/MSP cleanly inside the existing 5-tab contract (`Today`, `Water`, `Crop`, `Guard`, `More`) via optional `onOpenService` on `FarmerViewProps`.
5. **De-clutter Copy Without Weakening Honesty/Safety Guarantees:** Replace multi-sentence prose essays (`honesty ledger`, repetitive `"Prototype — no hardware connected"` banners, redundant card blurbs, verbose subtitles) with concise UI labels, collapsible `<details>` disclosure on `MoreView`, and compact status badges (`Simulated twin`, `Emulated output`, `On-device model`) while preserving every required safety warning, Dogri speech disclosure (`lang === "doi"`), simulation boundary, and test-asserted label.

### Anti-Goals
- Never fabricate hardware telemetry or present emulated solenoid/siren outputs as physical ESP32 hardware runs (`0 connected ESP32` fact stays explicit and truthful).
- Never mutate backend route shapes or break Playwright/Vitest contracts on `/`, `/farmer`, `/demo`, `/expert`, `/capture`, or `/sim`.

---

## 2. Visual System (Approach 1 — Clean Precision Agronomy Studio)

### Color Palette (Core Tokens)
| Token | Hex | Role |
|-------|-----|------|
| `--bg-canvas` | `#F4F7F5` | Cool mineral daylight backdrop (replaces warm `#F6F1E7` cream + SVG grain) |
| `--bg-surface` | `#FFFFFF` | Elevated modular cards (`1px solid #DCE4DF`, soft depth `0 4px 20px -10px rgba(14,31,24,0.08)`) |
| `--bg-subtle` | `#EBF0ED` | Recessed controls, secondary chips, plot selector pills, table headers |
| `--ink-primary` | `#0E1F18` | High-contrast botanical spruce charcoal (avoids flat `#000`/`#111`) |
| `--ink-secondary` | `#4E6158` | Muted metadata, captions, axis ticks |
| `--accent-emerald` | `#0B6E4F` | Primary CTA, optimal status, active rail item (`--accent-emerald-tint: #E3F3EC`) |
| `--accent-amber` | `#D97706` | Irrigation needed / caution (`--accent-amber-tint: #FEF3C7`) |
| `--accent-water` | `#0284C7` | Moisture probes, rainfall, ET₀ charts (`--accent-sky-tint: #E0F2FE`) |
| `--accent-crimson` | `#C83E2B` | Disease alert plume, Emergency Stop, fault active (`--accent-crimson-tint: #FDE8E5`) |

All legacy Tailwind color utilities (`bg-paper`, `bg-paper-2`, `text-ink`, `text-green-800`, `--color-farmer-*`) in [app/globals.css](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/app/globals.css) map smoothly to this daylight mineral palette so `/demo`, `/expert`, and `/capture` also render crisply with zero legacy class breakage.

### Typography
Loaded via `next/font/google` in [app/layout.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/app/layout.tsx) (self-hosted at build time, zero external Google runtime requests):
- **Primary Display & UI (`--font-plus-jakarta`):** `Plus_Jakarta_Sans` (`400, 500, 600, 700`), paired with `"Nirmala UI"`, `"Noto Sans Devanagari"`, `"Mangal"`, `system-ui, sans-serif` on `[lang="hi"]` and `[lang="doi"]` for sharp Hindi & Dogri legibility.
- **Technical Monospace (`--font-ibm-plex-mono`):** `IBM_Plex_Mono` (`400, 500`) used **strictly** for byte offsets, hex LoRa frames, numeric probe tables, and tabular KPI alignment (`.tabular`). Tracked `ALL-CAPS` eyebrows above headings are removed.

---

## 3. Architecture & Layout Design

### A. Unified Main Command Dashboard (`/`)
```
+-----------------------------------------------------------------------------+
| [Leaf Logo] Bhumesh · Bhalwal  | Live SSE ● | 0 connected ESP32 · 3 twins  |
| Plot Switcher: [Plot A | B | C]   [Twin 3D (/sim)] [Farmer] [Presenter] [Rst]|
+----------------+------------------------------------------------------------+
| Compact Rail   | Active Workspace (Asymmetric Bento Grid)                  |
| ────────────── | ┌──────────────────┬───────────────────┬─────────────────┐|
| • Overview     | │ Active Nodes 3/3 │ Moisture Deficit  │ Downwind Plume  │|
| • Water & ET0  | ├──────────────────┴───────────────────┴─────────────────┤|
| • Wildlife     | │ Village 1km Interactive Map  │ Plot Cockpit + Quick Act  │|
| • Leaf AI & Q  | │ (Plume/Circle toggle, Plot   │ • Recharts Probe Trend    │|
| • Poles & Sim  | │  click focus, Wind vector)   │ • Valve Start/Stop, Pour  │|
| • Alerts       | ├──────────────────────────────┴───────────────────────────┤|
| • Radio 24B    | │ Unified Gateway Stream & Cross-Module Activity           │|
| • Field & Soil | └──────────────────────────────────────────────────────────┘|
| • Schemes      |                                                            |
| • Market & MSP | (Plus dedicated views for every item in the rail!)         |
+----------------+------------------------------------------------------------+
```

#### Main Dashboard Views (`Console.tsx` + `src/components/views/*`)
All 10 views share `selectedPlotId`, `snapshot`, `onRefresh`, and URL hash navigation (`#overview`, `#water`, `#guard`, `#diagnosis`, `#poles`, `#alerts`, `#alerts-demo`, `#packets`, `#identity`, `#schemes`, `#market`):
1. **Overview (`#overview`)**:
   - Crisp 4-metric KPI strip (`Online Poles`, `Next Irrigation`, `Active Plume`, `Radio PDR`) without wordy paragraph subtitles.
   - Asymmetric bento (`1.45fr` / `1fr`): **Interactive Village FieldMap** (restyled for light `#EEF3F0` parcel tones, crisp emerald plots, crisp cobalt Bhalwal canal, crimson spore ellipse) beside a **Plot Cockpit** showing live Recharts (via client-safe `ChartBox.tsx`) 7-day `ET₀ / Rain` + `root-zone storage bar`, live pole telemetry (`15 cm / 45 cm` probes, battery V, RSSI), and **1-click quick controls** (`Start/Bench Valve` on simulated poles or `Stop Valve`, `Test Siren`, `Pour +2 L` chaining `tick`, `Dry soil`, `Open in 3D Twin -> /sim`) routed through `safety.ts`.
   - Compact **Live Activity Stream** (packet + command + alert timeline with filter chips: `All | Water | Guard | Radio | ML`).
2. **Water & ET₀ (`#water`)**:
   - Interactive Plot selector synced with parent `selectedPlotId`.
   - **Live Actuation & Simulation Controls** (`Schedule Recommended`, `Manual Bench Test 2 min` restricted to `pole.mode === "simulated"`, `Stop Valve`, `Pour +2 L`, `Dry Soil`) via `safety.ts` with running timer readout & server-confirmed applied-vs-scheduled progress (plus recent water run ledger table).
   - **Recharts 7-Day `ET₀` vs Rainfall Bar/Area Chart** (`ChartBox`) + volumetric soil moisture gauge + collapsible `FAO-56 Formula Tape` keeping semantic accessible intermediates rows.
3. **Wildlife Guard (`#guard`, New Component `GuardDashboardView.tsx` on `/`)**:
   - Full gateway `/api/deterrence` control desk across poles (`node 1..3`) synced with `selectedPlotId` via `safety.ts`: output toggles (`Both`, `Siren`, `Strobe`), duration presets (`10s / 20s / 30s / 60s`), `Start Outputs`, persistent `Stop Outputs`, `Auto-arm`, `Simulate PIR Motion`, battery consumption estimate meter, and live event history table.
4. **Poles & Hardware Twin (`#poles`)**:
   - Bidirectional sync (`poleId <-> selectedPlotId`). Node cards showing online status, battery voltage curve (`ChartBox` AreaChart across recent packets), shallow vs deep capacitive moisture trend chart, live 24-byte LoRa payload breakdown, **fixed actuator panel** (`Open Valve` allowing recommended schedule or 2-min manual bench test on simulated poles, `Close Valve`, `Sound Siren`, `Virtual Pour +2 L`, `Dry Soil`, `Run Sim Tick`, and highlighted active fault injection chips: `packet-loss`, `low-battery`, `sensor-fail`, `gateway-offline`, `none`) using `safety.ts` and calling `onRefresh()` after every mutation.
5. **Leaf AI & Expert Desk (`#diagnosis`)**:
   - Keeps exact `panel("Leaf capture")` (including bidirectional `<select>` wired to `selectedPlotId`/`onSelectPlot` and clearing transient save state on switch), `"Thumbnail and diagnosis saved to field identity"` subtitle, and `panel("Diagnosis")` structure required by E2E tests (MobileNetV2 ONNX camera/upload/fixtures, saliency overlay toggle, Model Card table).
   - **Embeds the Expert Review Queue inline cleanly below** (`ExpertQueueSection` wrapping `/api/expert` logic shared with [ExpertDesk.tsx](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/ExpertDesk.tsx)) so operators can classify abstained 320 px thumbnails without leaving `/`.
6. **Disease Watch (`#alerts` / `#alerts-demo`)**:
   - Segmented switch between `Operational Evidence` and `Synthetic Plume Comparison` (`#alerts-demo` link/panel labels preserved verbatim for E2E parity). Interactive `Plume vs radius` map, downwind candidate priority cards, and localized Farmer message preview.
7. **Radio Packets (`#packets`)**:
   - Interactive frame inspector + Byte Anatomy map + **Recharts Semtech ToA Chart (`SF7–SF12` at 24B vs 50B via `ChartBox`)** paired with the accessible ToA `<table>`.
8. **Field Identity & Soil (`#identity`)**:
   - Synced to `selectedPlotId`. Displays farmer/plot dossier, **Nutrient Soil Health Visual Bars** highlighting ONLY the 3 codified thresholds from `stcr.ts` (`OC < 0.5%`, `Zn < 0.6 ppm`, `pH > 8.2`), with neutral relative magnitude meters and exact units for the remaining 9 parameters, STCR NPK split schedule, two-season Recharts yield/water comparison, and persisted diagnosis ledger.
9. **Gov Schemes (`#schemes`, New Component `SchemesDashboardView.tsx`)**:
   - Consumes `GET/POST /api/schemes` reusing [services.ts](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/farmer/services.ts) validators and per-plot `answersByPlot[plotId]`: 6 scheme cards (`PMFBY`, `PM-KUSUM B`, `PM-KISAN`, `Soil Health Card`, `KCC`, `HADP`), **tri-state segmented controls (`Yes | No | Unknown` mapping `true | false | null`)**, strict `"Readiness, not entitlement"` framing (never displaying `"Eligible"` while state gates remain unverified), verified state-gate disclosures, required documents checklist, and dated verification badge.
10. **Mandi & Season Ledger (`#market`, New Component `MarketDashboardView.tsx`)**:
    - Consumes live `GET /api/market?plotId=...`: dated official `MSP` table across crops, explicit Agmarknet availability status + outbound portal link, **two separate Recharts charts** (`snapshot.seasons` `waterM3` & `yieldTHa` history, and `snapshot.weather.daily` 7-day `rainMm` — never plotting multi-season water litres alongside 7-day rain), harvest revenue breakdown at MSP, and unmeasured carbon disclosure.

### B. Streamlined Farmer Companion App (`/farmer`)
- **Single Clean Header Bar (Mobile & Desktop):**
  - Replaces the triple-stacked green bar + sidebar duplication + white strip with **one compact top bar** (`Bhumesh` emblem + status dot, followed left-to-right in matching visual and DOM/Tab order by **Language switcher `button[aria-haspopup="dialog"]` (`.first`)** and **Field Selector pill `button[aria-haspopup="dialog"]` (`.nth(1)` / `.last`)**).
  - Keeps `<aside className="farmer-side-nav">` cleanly on `>= 1024px` (concise light-tinted spruce rail matching `#0B6E4F` active pill without repeating top header text) and `.farmer-bottom-nav` (`< 1024px`) positioned `sticky bottom-0` inside `.farmer-shell` flex column so tall full-page screenshots never slice mid-card. Keeps `.farmer-view-grid` 2-column at `>= 1024px` (`1-col` below) and `.farmer-card span.rounded` >= `12px`.
  - Preserves exact accessible selectors across `Today, Water, Crop, Guard, More` (`nav:visible button` indices `0..4`).
- **View Enhancements & Strip-Down:**
  - **TodayView:** Focal emerald-slate hero card with vivid visual water meter + single-line action badge + large `Review irrigation` & `Listen` buttons; non-wrapping 3-pill Weather grid (`Temp`, `Wind`, `Rain` separated cleanly); clickable `Next jobs` cards; compact **Services shortcut card** wired to optional `onOpenService` on `FarmerViewProps` to jump into `SchemesView` / `MarketView` inside `More`. Keep `lang === "doi"` speech disclosure inline inside `#farmer-main`, concise `today.noDiagnosis` notice when `!diagnosis`, and 1-line `today.sourceLine` footer while removing redundant card blurbs.
  - **WaterView:** Pure inline SSR-safe SVG 7-day `ET₀` vs Rain chart + accessible `<table>` (`0` Recharts imports under `src/components/farmer/`), volumetric gauge, primary `.bg-farmer-action` confirmation start button (`Review and start`, dialog fields + `Confirm start`), always-enabled `Stop irrigation`, and vertical stacked metric rows inside `Application history` preserving exact `"Scheduled net (efficiency-adjusted)"` and `"Estimated applied net (twin)"` labels on their own lines immediately above `"<num> L"` values.
  - **CropView:** Clean Leaf Scan workflow (`Choose a photo` / `Open camera`, paddy-only safety notice on wheat/mustard, 320 px thumbnail + retry stability), spray window hourly timeline pills, clean STCR Nutrient cards (`withheld split` respected cleanly on paddy/mustard), and compact 8-class visual disease reference.
  - **GuardView:** Clean Output selector group (`role="group"`, `aria-label={tr("guard.outputs")}`) preserving exact `"Siren"`, `"Strobe"`, `"Both"` button names (any wattage info kept outside button labels), duration chips, live remaining badge, always-enabled `Stop outputs`, `Auto-arm intent` toggle, `Simulate motion`, and event history.
  - **MoreView:** Organized 2-column desktop / crisp mobile grid with Alerts Watch, exact `ul.divide-y > li > button` Services rows (`0` Schemes, `1` Market, `2` Season Ledger) + optional `initialService` prop from `FarmerApp` with standalone local fallback, Soil Health visual bars (`OC`, `Zn`, `pH` highlighted per `stcr.ts`), Field Record, Season Timeline, and collapsible `<details>` for System Scope / Capabilities instead of an exposed essay wall.

---

## 4. Protected Invariants & Regression Contracts
All UI redesign work explicitly preserves every automated unit and Playwright E2E gate:
1. **`production_browser_test.py` (`/`):**
   - Exact accessible text `"0 connected ESP32"` visible on `/`.
   - Button matching `/^Diagnosis.*on-device leaf model$/` selects the Leaf AI & Expert view (accessible sublabel preserved cleanly inside the Diagnosis rail item).
   - Headings `Leaf capture` and `Diagnosis` rendered inside `<section className="panel">`.
   - Alerts `#alerts` <-> `#alerts-demo` headings (`No active disease evidence`, `Synthetic map scenario`, `Plume vs radius`, `Compatible crop candidates`), links (`Open a labelled synthetic map scenario instead →`, `Return to operational evidence →`), SVG `#plumeFill` path and `circle[r="250"]`.
2. **`farmer_independent_browser_test.py`, `browser-check.py`, `services-check.run.mjs` (`/farmer`):**
   - Strict zero horizontal overflow (`scrollWidth <= innerWidth + 1`) across `360, 390, 640 (200% zoom), 768, 1024, 1280, 1440` in `en`, `hi`, `doi`.
   - Exact layout breakpoints (`>=1024` shows `<aside>` & 2-col `.farmer-view-grid`, hides `.farmer-bottom-nav`; `<1024` hides `<aside>`, shows `.farmer-bottom-nav` & 1-col grid) and header `button[aria-haspopup="dialog"]` order (`first` = Language, `last` = Field).
   - Exact accessible roles/labels on Guard (`Stop outputs`, group `Outputs` buttons `Siren`/`Strobe`/`Both`, `Start both/strobe/siren`, `Auto-arm intent: off/on`, `Simulate motion`), Water (`Review and start` `.bg-farmer-action`, dialog fields + `Confirm start`, `Stop irrigation`, `"Scheduled net (efficiency-adjusted)"` / `"Estimated applied net (twin)"` vertical `<dl>` rows), Crop (`Choose a photo`, `Retry saving`, `"Latest saved result"`, `"Thumbnail and diagnosis saved to the field record."`), and `More` (`ul.divide-y > li > button` rows `0` = Schemes, `2` = Ledger; `.farmer-card span.rounded` >= `12px`).
3. **Vitest Unit & Safety Suites:**
   - `src/components/farmer/render.test.ts` (enabled Stop when offline/before load, zero `RAW_` or uninterpolated `{token}`, paddy/mustard split withheld, `ValueRow` shrink/wrap, `Tag` >= `12px`).
   - `src/components/farmer/services.render.test.ts` (`SchemesView`, `MarketView`, `MoreView` server renders in EN/HI/DOI).
   - New pure helper/view-model/SSR unit tests added alongside implementation for `ChartBox`, dashboard `Guard`, `Schemes`, `Market`, `Pour +2 L` chaining, and `selectedPlotId` synchronization.

---

## 5. Builder Rulings Resolved
1. **Header & DOM Tab Order (`/farmer`):** Language switcher button precedes Field selector button in visual and DOM order inside the single compact header bar so Playwright selectors and keyboard `Tab` remain synchronized.
2. **Water Application History Markup (`/farmer`):** Maintain vertical `<dt>/<dd>` metric stacking inside `Application history` so `lines.index(label) + 1` parses `"<num> L"` cleanly while still presenting clean side-by-side metric cards (`0 L` never shown when empty).
3. **Required Inline Disclosures (`/farmer`):** Keep Dogri speech disclosure (`lang === "doi"` -> `"बक्खरा हिन्दी सार"`), concise `today.noDiagnosis` warning when absent, and single-line `today.sourceLine`; collapse prototype essay bullets into `<details>` on `MoreView`.
4. **Schemes State Model (`/`):** Use tri-state `Yes | No | Unknown` (`true | false | null`) and shared [services.ts](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/farmer/services.ts) readiness logic — never binary eligibility toggles or unverified `"Eligible"` claims.
5. **Valve & Twin Safety Wiring (`/`):** Manual bench-test valve (2 min) restricted to `pole.mode === "simulated"`; `Pour +2 L` chains `/api/sim/water` + `/api/sim/tick { steps: 14 }` + `onRefresh()`; `/api/command` and `/api/deterrence` route through [safety.ts](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/src/components/farmer/safety.ts).
6. **SSR-Safe Visualization Split:** `/` views use `ChartBox.tsx` (client-mount guard + fixed px height) with accessible tabular data preserved; `/farmer` uses pure inline SVG charts with zero `recharts` imports for lightweight `esbuild` & Node SSR renders.
7. **Soil Bands & Market Charts:** Flag only codified `stcr.ts` thresholds (`OC < 0.5%`, `Zn < 0.6 ppm`, `pH > 8.2`); keep multi-season `waterM3`/`yieldTHa` separate from 7-day `rainMm`.
