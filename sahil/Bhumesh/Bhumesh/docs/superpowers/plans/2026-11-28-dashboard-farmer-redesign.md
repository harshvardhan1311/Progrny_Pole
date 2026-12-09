# Dashboard & Farmer Companion Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign `/` and `/farmer` into a crisp, fast, interactive daylight agronomy workspace that removes AI-template clutter, fixes broken actuation/plot-sync bugs, and exposes every shipped project subsystem cleanly.

**Architecture:** Establish a shared mineral-porcelain and deep-spruce daylight visual system (`#F4F7F5` canvas, `#FFFFFF` cards, `#0E1F18` ink, `#0B6E4F` emerald, **Plus Jakarta Sans** + **IBM Plex Mono**) in root layout/CSS primitives, wrap Recharts visualizations in a client-mount fixed-height container (`ChartBox.tsx`) on `/` while keeping `/farmer` purely inline-SVG and SSR-safe, unify all `/` dashboard mutations through a gateway safety hook (`useGatewayActions.ts`) chained cleanly with simulation ticks and refreshes, and integrate `Guard`, `ExpertQueue`, `Schemes`, and `Market/Ledger` directly into the main console alongside a streamlined single-header `/farmer` app.

**Tech Stack:** Next.js 16.4.6 (`next/font/google`), React 19.3, Tailwind CSS 4 (`@theme`), Recharts 3.2, Lucide icons, TypeScript 5.7, Vitest, Playwright.

**Spec:** [2026-11-28-dashboard-farmer-redesign-design.md](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/docs/superpowers/specs/2026-11-28-dashboard-farmer-redesign-design.md)

## Global Constraints
- Preserve all visual palette values: `--bg-canvas: #F4F7F5`, `--bg-surface: #FFFFFF`, `--bg-subtle: #EBF0ED`, `--ink-primary: #0E1F18`, `--ink-secondary: #4E6158`, `--accent-emerald: #0B6E4F`, `--accent-amber: #D97706`, `--accent-water: #0284C7`, `--accent-crimson: #C83E2B`.
- Load `Plus_Jakarta_Sans` (`--font-plus-jakarta`) and `IBM_Plex_Mono` (`--font-ibm-plex-mono`) via `next/font/google` in `app/layout.tsx` (zero external font CDN network calls); apply Devanagari fallback fonts on `.farmer-shell[lang="hi" | "doi"]`.
- Never fabricate hardware telemetry: maintain `"0 connected ESP32"` truthful status on `/` and honest `Simulated twin` / `Emulated output` / `On-device model` badges without multi-paragraph disclaimer essays.
- Preserve every automated test contract: `production_browser_test.py` (`/` button `/^Diagnosis.*on-device leaf model$/`, headings `Leaf capture` & `Diagnosis`, `#alerts` / `#alerts-demo` headings/links/SVGs), `farmer_independent_browser_test.py` & `browser-check.py` (`.farmer-shell[lang]`, header dialog button order `.first`=Language `.last`=Field, `<=1px` horizontal overflow `360..1440px`, `.bg-farmer-action`, exact Guard `Outputs` button names, vertical `<dl>` rows in `WaterView` `"Scheduled net (efficiency-adjusted)"` / `"Estimated applied net (twin)"`, inline Dogri `"बक्खरा हिन्दी सार"`), `services-check.run.mjs` (`ul.divide-y > li > button` indices `0..2`), `render.test.ts`, and `services.render.test.ts`.
- Keep all Recharts imports strictly outside `src/components/farmer/*`.

## Review Focus
1. Header `button[aria-haspopup="dialog"]` ordering on `/farmer` switching visual/DOM Tab order away from `.first`=Language / `.last`=Field (`farmer_independent_browser_test.py`, `browser-check.py`).
2. `Pour +2 L` on `/` calling `/api/sim/water` without chaining `/api/sim/tick { steps: 14 }`, leaving moisture gauges unchanged until a background tick runs.
3. Manual bench-test valve running on a `mode === "live"` pole or returning stale `409 stale-input` without surfacing the `gateway-offline` recovery message.
4. Plotting `Market` all-history `waterLitres` on the same axis as 7-day seeded `rainfallMm`, or inventing ungrounded soil nutrient targets beyond the 3 rules in `src/lib/agronomy/stcr.ts` (`OC < 0.5%`, `Zn < 0.6 ppm`, `pH > 8.2`).
5. Rendering `<ResponsiveContainer>` directly during Node `renderToStaticMarkup` or zero-width flex transitions, triggering console/page errors or SSR hook warnings.

---

### Task 1: Design System Tokens, Self-Hosted Typography, & SSR-Safe Chart/Model Helpers

**Files:**
- Modify: `app/layout.tsx`, `app/globals.css`, `src/components/ui.tsx`, `src/components/FieldMap.tsx`
- Create: `src/components/views/ChartBox.tsx`, `src/components/views/dashboardModel.ts`
- Test: `src/components/views/dashboardModel.test.ts`

**Interfaces:**
- Produces `dashboardModel.ts`:
  - `DASHBOARD_VIEWS` (`overview | water | guard | diagnosis | poles | alerts | packets | identity | schemes | market`) and `readDashboardHash(hash: string): { view: DashboardViewId; demoMap: boolean }`
  - `soilNutrientStatus(key: keyof Plot["soilCard"], value: number): "low" | "high" | "neutral"` (enforcing strictly `stcr.ts` 3 rules: `organicCarbon < 0.5 -> low`, `zinc < 0.6 -> low`, `pH > 8.2 -> high`, else `"neutral"`)
  - `buildActivityFeed(snapshot: FieldSnapshot, kindFilter: ActivityFilter): ActivityEntry[]`
  - `buildPacketSeries(packets: Packet[], nodeId: number): { label: string; soil15: number; battery: number }[]`
  - `buildSeasonChartSeries(seasons: SeasonRecord[]): { span: string; yieldTHa: number | null; waterM3: number }[]`
- Produces `ChartBox.tsx`:
  - `export function ChartBox({ height, label, children }: { height: number; label: string; children: ReactNode }): JSX.Element` (defers `<ResponsiveContainer>` render until `mounted === true` so SSR stays zero-warning and container always has explicit pixel height).

- [ ] **Step 1: Write the failing test in `src/components/views/dashboardModel.test.ts`**
  - Test `readDashboardHash("#alerts-demo")` -> `{ view: "alerts", demoMap: true }`, `readDashboardHash("#schemes")` -> `{ view: "schemes", demoMap: false }`, unknown -> `overview`.
  - Test `soilNutrientStatus` flags ONLY `organicCarbon < 0.5`, `zinc < 0.6`, and `pH > 8.2` while returning `"neutral"` for `nitrogen`, `potassium`, `phosphorus`, `ec`, `boron`.
  - Test `buildActivityFeed` merges events and packets newest-first and filters cleanly by `"all" | "water" | "guard" | "radio"`.
  - Test `ChartBox` via `renderToStaticMarkup` renders fixed height placeholder without triggering `ResponsiveContainer` SSR errors.
- [ ] **Step 2: Run Vitest to verify RED**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts` -> Expected: FAIL (missing `dashboardModel.ts` / `ChartBox.tsx`).
- [ ] **Step 3: Implement tokens, fonts, `ui.tsx`, `FieldMap.tsx`, `ChartBox.tsx`, and `dashboardModel.ts`**
  - Update `app/layout.tsx` (`Plus_Jakarta_Sans` + `IBM_Plex_Mono` variables + clean metadata without filler em-dashes).
  - Rewrite `app/globals.css` theme tokens to the daylight mineral `#F4F7F5` / `#FFFFFF` / `#0E1F18` / `#0B6E4F` palette, drop beige grain CSS, keep `.farmer-shell` `.farmer-side-nav` `.farmer-bottom-nav` (changed to `sticky bottom-0`) `.farmer-view-grid` breakpoints intact (`>=1024px`).
  - Refine `src/components/ui.tsx` (`Panel`, `Stat`, `Badge`, `Meter`, `Button`, `Chip`, `KeyValue`) removing mandatory uppercase mono labels on headers and adding crisp subtle mineral hover/focus states.
  - Refresh `src/components/FieldMap.tsx` SVG palette to light mineral terrain (`#EDF2EE`), crisp emerald healthy plots, amber irrigation parcels, crimson downwind spore plume ellipse, and cobalt Bhalwal canal.
  - Implement `src/components/views/ChartBox.tsx` and `src/components/views/dashboardModel.ts`.
- [ ] **Step 4: Run Vitest + TypeScript check**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts ; npx tsc --noEmit` -> Expected: PASS / exit 0.

---

### Task 2: Safe Gateway Actuation Hook (`useGatewayActions`) & Interactive `PoleView` / `WaterView`

**Files:**
- Create: `src/components/views/useGatewayActions.ts`, `src/components/views/dashboardActions.ts` (pure request/validation/chaining helpers)
- Modify: `src/components/views/PoleView.tsx`, `src/components/views/WaterView.tsx`
- Test: `src/components/views/dashboardModel.test.ts`

**Interfaces:**
- Consumes: `src/components/farmer/safety.ts` (`nextEnvelope`, `boundedJson`, `postOptions`, `RequestLane`, `sourceReady`), `src/components/farmer/model.ts` (`waterStartBody`, `waterStopBody`, `guardStartBody`, `guardStopBody`, `guardAutoBody`, `guardDetectBody`).
- Produces `dashboardActions.ts` + `useGatewayActions.ts`:
  - `resolveBenchValveMinutes(decision: WaterDecision | undefined, mode: Pole["mode"]): { ok: true; minutes: number; isBench: boolean } | { ok: false; reason: string }` (restricts manual bench test above MAD to `mode === "simulated"` with `2` min, never sending `0.3` min; allows scheduled `decision.netMinutes` when `decision.shouldIrrigate` on any online pole).
  - `runSimulatedPourChain(postFn, nodeId: number, litres?: number): Promise<void>` (posts `/api/sim/water { nodeId, litres }` then `/api/sim/tick { steps: 14 }`).
  - `activeFaultForNode(snapshot: FieldSnapshot, nodeId: number): FaultKind | null`
  - `useGatewayActions({ snapshot, onRefresh })` returning `{ busy, status, openValve, closeValve, pourWater, drySoil, triggerTick, injectFault, sendGuard }`, handling `409 stale-input` explicitly cleanly!

- [ ] **Step 1: Add failing tests in `src/components/views/dashboardModel.test.ts`**
  - Test `resolveBenchValveMinutes` returns `{ ok: true, minutes: 2, isBench: true }` on simulated pole above MAD, returns `{ ok: false }` on `"live"` pole when `!decision.shouldIrrigate`, and returns `{ ok: true, minutes: decision.netMinutes, isBench: false }` when `shouldIrrigate`.
  - Test `runSimulatedPourChain` invokes `/api/sim/water` followed immediately by `/api/sim/tick` `{ steps: 14 }` in order.
  - Test `activeFaultForNode` extracts active fault for matching `nodeId` cleanly.
- [ ] **Step 2: Run Vitest to verify RED**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts` -> Expected: FAIL (missing `dashboardActions.ts`).
- [ ] **Step 3: Implement `dashboardActions.ts`, `useGatewayActions.ts`, and upgrade `PoleView.tsx` & `WaterView.tsx`**
  - Wire `PoleView.tsx` to `onRefresh`, `selectedPlotId` / bidirectional `onPoleChange`, Recharts moisture/battery trends inside `ChartBox`, fixed manual bench valve + `Pour +2 L` (chaining tick) + `Dry soil` + `Run tick`, and active fault badge highlighting.
  - Upgrade `WaterView.tsx` to sync `selectedPlotId` cleanly via `useEffect` / controlled props, add interactive valve scheduler + 2-min bench test + `Stop` + `Pour +2 L` + `Dry` cockpit cards, live run progress meter (`scheduled` vs `applied`), Recharts 7-day `ET₀` vs Rain bar chart inside `ChartBox`, and collapsible FAO-56 tape keeping semantic formula rows accessible.
- [ ] **Step 4: Run Vitest + TypeScript check**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts ; npx tsc --noEmit` -> Expected: PASS / exit 0.

---

### Task 3: Unified `/` Command Shell (`Console.tsx`), Plot Cockpit `Overview`, & Enhanced `Alerts` / `Packets` / `Identity`

**Files:**
- Modify: `src/components/Console.tsx`, `src/components/views/Overview.tsx`, `src/components/views/AlertsView.tsx`, `src/components/views/PacketsView.tsx`, `src/components/views/IdentityView.tsx`
- Test: `src/components/views/dashboardModel.test.ts`

**Interfaces:**
- Consumes: `ChartBox.tsx`, `dashboardModel.ts` (`readDashboardHash`, `DASHBOARD_VIEWS`, `soilNutrientStatus`, `buildActivityFeed`, `buildSeasonChartSeries`), `useGatewayActions.ts`.
- Produces: Unified `Console` workspace state (`view`, `selectedPlotId`, `poleId` synced bidirectionally when switching Header Plot Switcher or clicking FieldMap / Plot Cockpit).

- [ ] **Step 1: Add failing test in `src/components/views/dashboardModel.test.ts`**
  - Test `syncPlotAndPole(plots, poles, plotId)` always keeps `selectedPlotId` and `poleId` pointing to matching node/plot across all 3 seeded plots.
  - Test `formatNodeInventorySummary(snapshot)` preserves the exact `"0 connected ESP32"` truthful prefix without rendering multi-line prototype ledger bloat.
- [ ] **Step 2: Run Vitest to verify RED**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Redesign `Console.tsx`, `Overview.tsx`, `AlertsView.tsx`, `PacketsView.tsx`, and `IdentityView.tsx`**
  - **`Console.tsx`:** Replace left sidebar's `"honesty ledger"` essay and tiny blurb stacks with crisp compact navigation items (`Field`, `Water`, `Guard`, `Diagnosis`, `Poles`, `Alerts`, `Packets`, `Identity`, `Schemes`, `Market` — keeping Diagnosis button's accessible label matching `/^Diagnosis.*on-device leaf model$/`), global top Plot Switcher (`Plot A | Plot B | Plot C`), concise gateway counter `"0 connected ESP32 · 3 simulated"`, and `/sim`, `/farmer`, `/demo`, `/expert` links.
  - **`Overview.tsx`:** 4-metric KPI bento strip (`Online Poles`, `Next Irrigation`, `Downwind Plume`, `Radio PDR`), `FieldMap` beside live **Plot Cockpit** (Recharts 7-day trend + root-zone gauge + instant `Valve`, `Siren`, `Pour +2 L`, `Dry`, `Open 3D Twin` quick actions via `useGatewayActions`), and filterable `Activity Stream`.
  - **`AlertsView.tsx`:** Keep exact E2E headings/links/SVGs (`Synthetic map scenario`, `Plume vs radius`, `Compatible crop candidates`, `No active disease evidence`, `#alerts` <-> `#alerts-demo`), refine card spacing and remove repetitive essay bullets.
  - **`PacketsView.tsx`:** Add Recharts Semtech Time-on-Air chart (`SF7–SF12` 24B vs 50B in `ChartBox`) alongside the semantic ToA `<table>` and clean interactive 24-byte anatomy tiles.
  - **`IdentityView.tsx`:** Sync cleanly to `selectedPlotId`, show 10-row Soil Card visual meters marking strictly the 3 `stcr.ts` thresholds (`OC`, `Zn`, `pH`), STCR NPK split schedule, and Recharts two-season `yieldTHa` / `waterM3` bar chart (`buildSeasonChartSeries`).
- [ ] **Step 4: Run Vitest + TypeScript check**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts ; npx tsc --noEmit` -> Expected: PASS / exit 0.

---

### Task 4: Integrated `/` Guard Desk, Schemes Readiness, Mandi/Ledger, & Diagnosis + Inline Expert Queue

**Files:**
- Create: `src/components/views/GuardDashboardView.tsx`, `src/components/views/SchemesDashboardView.tsx`, `src/components/views/MarketDashboardView.tsx`, `src/components/views/ExpertQueueSection.tsx`
- Modify: `src/components/views/DiagnosisView.tsx`, `src/components/ExpertDesk.tsx`, `src/components/Console.tsx`
- Test: `src/components/views/dashboardModel.test.ts`

**Interfaces:**
- Consumes: `src/components/farmer/services.ts` (`validSchemesGet`, `validSchemesPost`, `partitionReasons`, `validMarketGet`, `snapshotIsStale`, `inr`), `useGatewayActions.ts`, `ChartBox.tsx`, `src/lib/types.ts` (`DISEASE_CLASSES`).
- Produces:
  - `GuardDashboardView({ snapshot, selectedPlotId, onSelectPlot, onRefresh })`
  - `SchemesDashboardView({ snapshot, selectedPlotId, onSelectPlot })` (maintains per-plot `answersByPlot` with tri-state `Yes | No | Unknown`, strictly showing readiness verdicts `"Readiness, not entitlement"` — never `"Eligible"` on unverified gates)
  - `MarketDashboardView({ snapshot, selectedPlotId, onSelectPlot })` (dated MSP table + Agmarknet unavailable status + separate Recharts `weather.daily` vs `seasons` visualizations + carbon unmeasured card)
  - `ExpertQueueSection({ snapshot, onRefresh })` (shared by both inline `DiagnosisView` on `/` and standalone `ExpertDesk.tsx` on `/expert`, preserving `section.panel` headings/selectors).

- [ ] **Step 1: Write failing server-render & logic tests in `src/components/views/dashboardModel.test.ts`**
  - Verify `SchemesDashboardView` renders tri-state controls, never emits `"Eligible"` on state-gated schemes, and preserves per-plot answers structure.
  - Verify `MarketDashboardView` renders official MSP header, explicit Agmarknet unavailable disclosure, and never combines all-history litres with 7-day rain mm.
  - Verify `GuardDashboardView` keeps enabled `Stop outputs` button even offline/before load.
  - Verify `ExpertQueueSection` renders abstained queue items cleanly via `renderToStaticMarkup`.
- [ ] **Step 2: Run Vitest to verify RED**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts` -> Expected: FAIL (missing view modules).
- [ ] **Step 3: Implement `GuardDashboardView`, `SchemesDashboardView`, `MarketDashboardView`, `ExpertQueueSection`, update `DiagnosisView` & `ExpertDesk`, and wire into `Console.tsx`**
  - Update `DiagnosisView.tsx`: sync `<select>` inside `panel("Leaf capture")` bidirectionally with `selectedPlotId` / `onSelectPlot`, clear transient `prediction`/`persistence` state when plot changes, keep `"Thumbnail and diagnosis saved to field identity"` subtitle cleanly, polish layout + Model Card, and render `<ExpertQueueSection snapshot={snapshot} onRefresh={onRefresh} />` below.
- [ ] **Step 4: Run Vitest + TypeScript check**
  - Run: `npx vitest run src/components/views/dashboardModel.test.ts ; npx tsc --noEmit` -> Expected: PASS / exit 0.

---

### Task 5: Streamlined `/farmer` Shell, Sticky Nav, SVG Charts, & Clean EN/HI/DOI Views

**Files:**
- Modify: `src/components/farmer/model.ts`, `src/components/FarmerApp.tsx`, `src/components/farmer/ui.tsx`, `src/components/farmer/TodayView.tsx`, `src/components/farmer/WaterView.tsx`, `src/components/farmer/CropView.tsx`, `src/components/farmer/GuardView.tsx`, `src/components/farmer/MoreView.tsx`
- Test: `src/components/farmer/render.test.ts`, `src/components/farmer/services.render.test.ts`

**Interfaces:**
- Modifies `FarmerViewProps` in `model.ts`: adds optional `onOpenService?: (service: "schemes" | "market" | "ledger") => void` (all existing call sites/test mocks omitting it continue compiling & running cleanly).
- Modifies `MoreView`: adds optional `initialService?: "schemes" | "market" | "ledger" | null` synced cleanly when navigating from `TodayView` service shortcuts while retaining local fallback state.

- [ ] **Step 1: Add failing tests in `src/components/farmer/render.test.ts`**
  - Assert `WaterView` renders an inline `<svg>` chart (`aria-label`) with zero `recharts` imports under `src/components/farmer/`.
  - Assert `TodayView` includes interactive quick-links into `More` services and retains inline Dogri disclosure `"बक्खरा हिन्दी सार"` when `lang === "doi"`.
  - Assert `MoreView` uses collapsible `<details>` for prototype notes while preserving `ul.divide-y > li > button` service rows and `Tag` >= `12px`.
- [ ] **Step 2: Run Vitest to verify RED**
  - Run: `npx vitest run src/components/farmer/render.test.ts src/components/farmer/services.render.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `/farmer` UI/UX overhaul cleanly**
  - **`FarmerApp.tsx` + `globals.css`:** Collapse 4-tier chrome into single clean header bar (brand + online dot + Language `button[aria-haspopup="dialog"]` `.first` + Field `button[aria-haspopup="dialog"]` `.last`), clean desktop light/mineral `<aside className="farmer-side-nav">`, sticky `.farmer-bottom-nav` (`sticky bottom-0`) on mobile, `.farmer-view-grid` 2-col at `>= 1024px`.
  - **`farmer/ui.tsx`:** Modernize `Section`, `Tag`, `Note`, `ValueRow`, `ActionButton` (keep `.bg-farmer-action` class on primary CTA, min `48px` tap targets, min `12px` tag font, `min-w-0` wrapping).
  - **`TodayView.tsx`:** Clean dark-emerald focal storage card + clear 3-pill Weather grid (no orphaned `"mm"` wrap!) + clickable `Next jobs` + compact Schemes & Market quick-launch card + single-line source attribution + conditional Dogri disclosure & no-diagnosis badge.
  - **`WaterView.tsx`:** Volumetric gauge, always-visible `.bg-farmer-action` `Review and start` CTA + dialog (`Confirm start`), always-enabled `Stop irrigation`, pure inline SSR SVG 7-day `ET₀` vs Rain bar chart beside semantic `<table>`, and vertical stacked metric columns in `Application history` (`Scheduled net (efficiency-adjusted)` / `Estimated applied net (twin)` immediately above `"<num> L"`).
  - **`CropView.tsx` & `GuardView.tsx`:** Crisp spacing/icons/meters matching daylight emerald system while preserving exact Guard `Outputs` button names (`Siren`, `Strobe`, `Both`) & Crop photo retry flow.
  - **`MoreView.tsx`:** Clean 2-col card layout with Alerts, `ul.divide-y > li > button` Services list (`0..2`), visual Soil Health bars (`stcr.ts` 3 flags), Season timeline, and collapsible `<details>` prototype disclosure (`services-check.run.mjs` compatible).
- [ ] **Step 4: Run Vitest farmer tests + TypeScript check**
  - Run: `npx vitest run src/components/farmer/ ; npx tsc --noEmit` -> Expected: PASS / exit 0.

---

### Task 6: E2E Coverage Expansion, Full Build, Browser Verification, & Visual Audit

**Files:**
- Modify: `tests/production_browser_test.py` (append checks covering `/` Guard, Schemes, Market tabs, interactive Plot cockpit switching, and `Pour +2 L` moisture propagation + save screenshots of redesigned `/` overview & `/farmer` desktop/mobile).
- Verify: `tests/independent_server_test.py --only all`, `npx next build --webpack`, `npm test`, `npm run lint`, `tests/cad_glb_test.py`, `tests/pbr_assets_test.py`, `ml/*test.py`, `tests/sim_browser_test.py` (smoke check `/sim` zero regressions from shared `globals.css`/`layout.tsx`).

- [ ] **Step 1: Extend `tests/production_browser_test.py` cleanly**
  - Add checks navigating `/` tabs (`Water`, `Guard`, `Schemes`, `Market`, `Poles`) verifying live API hydration, `Pour +2 L` moisture delta propagation via `/api/sim/tick`, zero console/HTTP errors, and capturing full-page screenshots (`dashboard-overview.png`, `dashboard-schemes.png`, `farmer-today.png`).
- [ ] **Step 2: Run static checks, unit tests, and production webpack build**
  - Run: `npx tsc --noEmit ; npm test ; npx next build --webpack`
  - Expected: `tsc` exit `0`, all Vitest suites pass, Next production build exit `0`.
- [ ] **Step 3: Run full independent server suites & `/sim` regression check (`BypassSandbox: true`)**
  - Run: `C:\Users\sharm\AppData\Local\Python\bin\python.exe tests/independent_server_test.py --only all`
  - Run: `C:\Users\sharm\AppData\Local\Python\bin\python.exe tests/sim_browser_test.py` (ensures shared font/CSS updates caused zero `/sim` breakage).
  - Run farmer standalone harness `src/components/farmer/browser-check.py` / `services-check.run.mjs` if local build script present.
- [ ] **Step 4: Visually inspect all redesigned `/` and `/farmer` desktop/mobile screenshots via `read_file`**
  - Verify layout density, typography, chart clarity, Hindi/Dogri script balance, zero mobile overlap, zero AI clichés.

---

## Self-Review Check
- **Spec Coverage:** Every section of [2026-11-28-dashboard-farmer-redesign-design.md](file:///c:/Users/sharm/Downloads/hydrogen/Bhumesh/docs/superpowers/specs/2026-11-28-dashboard-farmer-redesign-design.md) (`#F4F7F5` tokens, `Plus Jakarta Sans` + `IBM Plex Mono`, 10 `/` views including `Guard`, `ExpertQueue`, `Schemes`, `Market`, bug fixes on `Pour +2 L` / manual valve / plot sync / fault highlight, single-bar `/farmer` shell, sticky mobile nav, pure SVG chart, protected Playwright/Vitest invariants) maps 1:1 to Tasks 1–6.
- **Type Consistency:** `DashboardViewId`, `ChartBox`, `useGatewayActions`, `resolveBenchValveMinutes`, `runSimulatedPourChain`, `ExpertQueueSection`, `onOpenService`, and `initialService` names match identically across task Interfaces and Steps.
- **No Placeholders:** Every test assertion, API chain, signature, and verification command is concrete and self-contained.
