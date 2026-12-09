# Farmer Services Continuation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development to implement this plan task-by-task. Implementation is delegated; the lead does not edit application code. No git repository exists, so commit steps do not apply.

**Goal:** Make the already-delivered scheme and market services usable from the farmer app without turning unknown criteria, historical data or simulated commands into promises.

**Architecture:** Keep the five-tab shell and add service destinations inside More. Consume the existing HTTP endpoints and domain types; add a serializable question registry for the scheme form instead of bundling server/store code. Correct any independently reproduced safety defects before claiming completion.

**Tech Stack:** Installed Next.js App Router, React, strict TypeScript, Zod, SQLite, Vitest and browser/Playwright checks; no new paid services.

**Spec:** `docs/FARMER_APP_DESIGN.md`, `docs/FEATURE_CONTRACTS.md`, `docs/PROJECT_COVERAGE_AUDIT.md`, and `docs/SCHEME_FACTS.md`. Current implementation has deviated safely from the original contracts: tri-state answers, reduced profile, no fabricated mandi rows and nullable ledger estimates. Preserve those choices.

## Global Constraints

- Workdir: `C:\Users\sharm\Downloads\Bhumesh`; Windows PowerShell; no git repository.
- Read the relevant installed guides in `node_modules/next/dist/docs/` before changing Next.js APIs or conventions; use Context7 for current platform/library APIs.
- All three poles are software twins; zero ESP32s are connected; no hardware purchase or live-weather claim.
- Critical UI strings use matching English, Hindi and Dogri dictionary keys. Dogri remains a first-pass draft, not native-speaker-verified content.
- Schemes are a dated readiness checklist; only the administering authority decides. Unread UT notifications remain unknown even when farmer answers are favourable.
- The release model stays frozen unless independently evaluated artifacts are deliberately promoted. ML experiments live under `ml/candidate/`.
- Do not run the CLI simulator concurrently with the server twin. Stop test outputs after command tests.
- No external application submission, identity-number collection, payment, login or account creation.

## Review Focus

1. Change fields during an in-flight request: old field responses and answers must not appear under the new farmer profile.
2. Omit answers, including regional gates: unknown stays unknown; favourable answers cannot override dataset gates.
3. Render all content at 360 px in Hindi/Dogri and at 200% zoom: source and safety warnings must wrap, with reachable controls.
4. A previous crop has a recorded yield: the ledger must not price it as the currently planted crop or describe it as current output.
5. Expire the curated snapshot or lose network access: show dated/stale/error states; never reuse a green verdict without its provenance or replay output commands.

---

## Task 1: Scheme questions and detail flow

**Files:**
- Create: `src/lib/schemes/questions.ts` and `src/lib/schemes/questions.test.ts`.
- Create: `src/components/farmer/SchemesView.tsx`.
- Modify: `app/api/schemes/route.ts`, `src/components/farmer/MoreView.tsx`.
- Modify: `src/lib/i18n/en.ts`, `hi.ts`, `doi.ts`.
- Test: farmer-service production/browser tests in `tests/`.

**Interfaces:**
- Consume `GET /api/schemes`: `ok`, `schemes`, `snapshotDate`, `disclaimer`, `gaps`.
- Consume `POST /api/schemes`: body `{ plotId, answers }`, response `{ ok, profile, matches }`.
- Consume domain types from `src/lib/schemes/types.ts`; no imports from `store.ts` in client code.
- Produce a serializable question registry per scheme: `schemeId`, stable answer `key`, and dictionary `labelKey`/optional `hintKey`.
- Add registry data to the GET response, preserving existing fields. Do not serialize rule evaluator functions.
- `SchemesView` accepts the selected `plotId`, `lang`, and a translated Back action. Local answers are partitioned by `plotId`, not assumed to belong to every demo farmer.

- [ ] Add a failing registry test: every answer referenced by `SCHEME_DEFINITIONS.rules` has one registry entry per scheme; no duplicate question key; every label/hint exists in all three dictionaries.
- [ ] Verify the test fails before adding the registry. Run `npx vitest run src/lib/schemes/questions.test.ts`.
- [ ] Implement the registry and localized question text. Explain negative-answer semantics such as `noGovernmentEmployee` accurately, including documented MTS/Class IV/Group D exceptions. Do not make family land ownership synonymous with the area of the selected plot.
- [ ] Implement the detail screen with one clearly labelled question per yes/no/unknown control, initially unknown. Show source date, summary, documents, criteria status and official link. Dataset gates are read-only facts, not editable farmer answers.
- [ ] Use `AbortController` plus request/field identity checks. Do not display prior-field results during a pending response. Handle 400/404/non-JSON/network failures with a translated retry.
- [ ] Show verdicts as “Ready to check”, “Needs information”, “Not applicable on stated criteria”, never an eligibility or payment determination. Missing documents and unknown document lists are distinct.
- [ ] Localize substantive scheme detail/cautions, not only the navigation; official names/URLs remain canonical. Do not render unlabelled English API prose as the Hindi/Dogri experience.
- [ ] Test all favourable answers: PMFBY, PM-KUSUM and KCC remain `check`; all-unknown remains `check`; a hard failure remains `unlikely` even with a dataset gate.
- [ ] Browser-test an answer change, retry, field-switch race, language switch without answer reset, source disclosure and official-link handoff. No application is submitted.

## Task 2: Market and ledger screens

**Files:**
- Create: `src/components/farmer/MarketView.tsx` and optional focused presentation helper/test.
- Modify: `src/components/farmer/MoreView.tsx`, dictionaries.
- Modify only if independently confirmed necessary: `src/lib/market/ledger.ts`, its types/tests and route.

**Interfaces:**
- Consume `GET /api/market?plotId=<encoded id>`: `msp`, `mandi`, `ledger`, `snapshotDate`, `disclaimer`.
- Read types from `src/lib/market/types.ts`. `mandi.status` is `unavailable` and `rows` is empty.
- `MarketView` receives the selected field ID, language and Back action.
- Preserve `estimatedRevenueAtMspInr` and `estimatedInputCostInr` as nullable. Do not treat null as zero.

- [ ] Add tests for displayed season classification: KMS 2025-26 paddy, RMS 2026-27 wheat/mustard match the 2025-26 crop year; RMS 2025-26 is earlier context; RMS 2027-28 is later announced context.
- [ ] Add a regression test that a latest yield record from a different crop cannot silently determine current-crop revenue. Pin recorded-yield season/crop and the estimate's MSP season in the response or return no compatible estimate.
- [ ] Implement a crop-relevant MSP list with grade, crop year, marketing season, announcement date, units and official source. “For demo crop year 2025-26” is not “current market price”.
- [ ] Show “Live mandi feed unavailable” plus Agmarknet link; do not fabricate a price for visual completeness.
- [ ] Present stored-water totals, count, rainfall window, historical yield season, MSP arithmetic and data origin separately. Scheduled requests must not be labelled measured deliveries.
- [ ] Show input cost and carbon as not recorded/not estimated. Render translated limitations and the unit-explicit arithmetic illustration, not a forecast or promised sale.
- [ ] Browser-test missing yield, no water records, crop switching, network failure, translated dates and narrow-screen wrapping.

## Task 3: Reachability, quality gate and handoff

**Files:**
- Modify: `src/components/farmer/MoreView.tsx`, `src/components/FarmerApp.tsx` only if shell-level retained state is required.
- Test: existing production browser suite plus new farmer-service journey tests.
- Documentation after verification: `README.md`, `docs/DEMO_RUNBOOK.md`, `docs/JUDGE_QA.md`, source/audit documents as appropriate.

**Interfaces:**
- More exposes visible Government schemes, Market/MSP and Season ledger entries.
- Back remains within the five-tab product; no new sixth bottom tab.
- Existing field/language selection, Guard state and diagnosis workflows remain intact.

- [ ] Remove stale “not built” statements about delivered services; retain missing hardware/federation/trap/variety evidence disclosures.
- [ ] Independent tester runs `npx tsc --noEmit`, full `npx vitest run`, production build, production-browser suite and fixture/preprocessing checks. Capture real exit codes, not truncated-success inference.
- [ ] Capture screenshots at 360, 390, 768, 1280 and 1440 px in all three languages. Verify desktop navigation actually switches, charts/tables have readable text equivalents, sheets trap/restore focus and warnings remain visible at zoom.
- [ ] Independent reviewer checks the final implementation, especially scheme versions, requests crossing fields, historical yield/MSP mixing, command state and false hardware claims.
- [ ] Resolve concrete failures through implementer → tester → reviewer; root cause unclear or first fix fails → debugger. Maximum three full loop iterations.
- [ ] Only after evidence supports the behavior, docs-writer updates the capability list, demo steps, tested counts and limitations. Model candidate metrics are not release metrics.

## Scope remaining outside this continuation

This plan finishes farmer services over delivered APIs. It does not implement or validate sticky-trap detection, federated learning/privacy, seed-variety ranking, gateway re-scoring, hardware sensing/actuation, public deployment or independent field accuracy. The coverage audit must continue to distinguish those gaps from delivered screens.

## Self-review

The task boundaries correspond to independently testable services. Date/grade/unit strings use existing API fields; no merger into the central type file is necessary. All five review-focus conditions have a owning test step. Command safety corrections are governed by the ongoing independent findings rather than guessed changes in this plan.
