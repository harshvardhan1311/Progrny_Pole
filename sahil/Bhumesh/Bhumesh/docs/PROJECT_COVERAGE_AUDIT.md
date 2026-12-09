# BHUMESH coverage audit — updated 26 November 2026

Status: the requested product expansion **has now been implemented and independently
verified**. This file began as a 24-November source-inspection audit, written before
any of that work existed; the per-module table below is retained as the original gap
map, and the **“Update — 26 November 2026”** section records what actually shipped,
what remains a gap, and the current status of each listed risk. Where the two
disagree, the update section wins.

Verified this round: 364 unit tests (30 files), 19 production browser checks, 20
farmer browser checks, 13 fixture parity checks and 22 Python ML tests passed; type
checking and the production build exited 0; independent review returned
**APPROVE_WITH_NITS with no P0/P1/P2**, and the three P3 nits were fixed and
re-verified. The ML recalibration candidate was evaluated and **deliberately not
promoted**; the shipped head stays frozen.

## What “include everything” means

Every farmer-relevant module in the project document must have a reachable,
understandable place in the product. Its label must distinguish working software,
an experiment, a simulation and a dependency that is not integrated. A navigation
item or attractive card does not establish that its model or field device works.

| Project module | Current evidence | Required farmer-facing addition | Evidence still required |
|---|---|---|---|
| Field identity and season history | Plot/soil/season records and operator Identity view | Own-field selector, identity, soil card, growth timeline and season records | Real farmer identity/ownership integration; seed records remain synthetic |
| Irrigation and closed-loop actuation, §8.12 | FAO-56/storage calculations, virtual water event, validated valve command | Water screen, gross/net explanation, confirmation, Stop, scheduled/applied distinction, history | Physical flow, acknowledgement and local hardware fail-safe |
| N1 federated learning | No delivered federated training pipeline | Experiment/evidence entry only when an actual reproducible experiment exists | Non-IID clients, local/central/FedAvg/FedProx baselines, held-out village, communication and privacy evaluation |
| N2 diagnosis and abstention | Paddy-only browser MobileNet feature extractor/head, confidence/OOD policy, thumbnail queue | In-app capture, photo-quality guidance, clear uncertain/not-leaf states, explainability and expert tracking | Weather/NDVI fusion calibration, gateway re-scorer, independent field images; occlusion is not Grad-CAM |
| N3 field twin | Three frame-level twins, FAO-56 decisions and labelled FAO-33 yield scenario | Storage trend, weather inputs, season comparison, limitations and provenance | AquaCrop/DSSAT/residual model and independent two-season calibration |
| N4 directional alerts | Host-compatible geometry and operational evidence rules; independent synthetic map | Source versus recipient alerts, action checklist, source/time, geometry caveat | Validated disease-specific dispersal and outbreak lead time; generic ellipse is not a spore-transport model |
| N5 fertiliser integration | Indicative STCR arithmetic and soil values | Crop-specific split timing, nutrient/product quantities and laboratory caveat | Verified Jammu prescription coefficients and KVK approval |
| N6 language, voice, expert | Farmer page has partial Hindi/Dogri text and speech fallback; no English UI | Complete English/Hindi/Dogri UI, accessible read-aloud, deterministic sourced answers, tracked help | Native-speaker Dogri review, dependable Dogri TTS/ASR, Bhashini/IVR integration and response service |
| N7 water–carbon–market ledger | Synthetic seasons and operator yield records; no delivered market/carbon service | Auditable season ledger, dated MSP sources, explicit missing/live price status and cost inputs | Flow-meter data, current mandi feed and versioned carbon methodology; never promise carbon credits |
| N8 sticky-trap pest counting | No delivered trained pest detector | Manual trap observation and photo/help workflow; experimental detector entry only after real validation | Box-labelled trap data, species model, counts, de-duplication, verified crop/stage ETL and expert-count benchmark |
| N9 variety recommender | No validated Jammu recommendation model | Record current variety and farmer choice; source-verified comparison only, not confident rankings | SKUAST/KVK shortlist, genotype parameters, availability and field ranking validation |
| N10 spray windows | Transparent weather-window rule engine | Weather window plus “whether to spray” distinction, disease pressure, source and label warning | Pesticide-label/KVK review and actual spray-outcome validation |
| Scheme readiness, §8.9 | No delivered scheme API/checklist | Date-stamped official-source checklist, unknown answers, required documents, authority disclaimer | Current UT notifications, exclusions, crop windows and official source retrieval |
| Wildlife deterrence, §8.13 | Siren command exists; no separate strobe/PIR workflow | Siren/strobe/both remote, timer, immediate Stop, simulated detection, outcome log | PIR/camera confirmation, siren/strobe hardware, measured false triggers and repeat visits |
| Gateway, telemetry and offline behaviour | SQLite, SSE, validated 24-byte codec, server/CLI twins | Fresh/stale/offline status without misleading “live hardware”; cached read-only field data | Full offline capability across routes and restart lifecycle; disconnected controls must not replay automatically |
| Privacy/security, §11.4 | Local unauthenticated prototype, original images retained on device, gateway thumbnails stored | Plain privacy controls/status, documented retention and export boundaries | Authentication/authorisation, encryption/retention enforcement and safe network deployment |

## Correctness risks exposed by inspection

Status per item as of 26 November 2026.

1. **Fixed.** `src/lib/agronomy/stcr.ts` remains crop-aware and indicative; the
   paddy fertiliser plan no longer shows the wheat-only CRI split stage, and the
   laboratory caveat is displayed. Covered by a farmer browser test.
2. **Fixed.** The command path now honours the submitted duration: a one-minute
   manual run cannot receive the 240-minute recommended quantity, applied /
   scheduled / estimated amounts are separate labelled rows, and the lifecycle
   (start, stop, expiry, repeated stop) is covered by unit and browser tests.
3. **Fixed.** `alertBelongsTo` matches both the source `plotId` and
   `affectedPlotIds`, and `todaySpeech` distinguishes a source infection from a
   geometric neighbour watch.
4. **Fixed.** The farmer app is fully English/Hindi/Dogri with per-language voice
   selection. Dogri remains a disclosed first-pass draft, not native-verified.
5. **Open (not blocking).** `src/lib/ml/inference.ts` still caches a rejected
   `ortPromise` / `headPromise` / `sessionPromise`, so a failed model load is not
   re-attempted without a page reload. This is a genuine remaining gap; it does
   not affect the verified happy path, and a reload recovers.
6. **By design, documented.** Plot switching still selects different named demo
   farmers; there is no authentication. This is switching demo profiles, not
   authenticated ownership, and is stated as such.
7. **Held.** The 24-byte frame is unchanged; strobe is a gateway-side command
   extension. No reserved protocol bits were repurposed.

## Expansion priorities

- First: complete farmer product, design system, localization, safe command
  lifecycle, scheme readiness and transparent ledger.
- Next: robust diagnosis UX, reliability/risk–coverage/perturbation evidence,
  model-load retry and expert-context packet completeness.
- Then: separately labelled federation/trap/variety experiments where data and
  verified sources permit. Show missing evidence rather than inventing outputs.
- Later: actual ESP32 sensing/actuation and field validation, with the same
  no-purchase constraint. The unconnected flashlight cannot be controlled by a
  browser simply because a strobe button exists.

## Update — 26 November 2026: what shipped

The expansion is implemented and verified. Per module:

- **Irrigation §8.12 — shipped.** Water tab: FAO-56 balance, gross/net with an
  explicit emulated label, a confirmation step, a priority Stop, and **scheduled
  vs applied kept as separate rows that are never added**. A running run is a pure
  elapsed-time projection; Stop/expiry writes exactly one final row (unique index
  prevents duplicates); reads never accrue litres. *Remains:* physical flow and a
  hardware fail-safe.
- **N2 diagnosis — shipped (UX).** Crop tab capture, quality guidance, clear
  uncertain/not-leaf states, stable IDs and reload persistence. *Remains:*
  weather/NDVI fusion, gateway re-scorer, independent field images; occlusion is
  not Grad-CAM.
- **N3 field twin — shipped (presentation).** Storage trend, weather inputs and
  season comparison in Water/More with provenance. *Remains:* AquaCrop/DSSAT/
  residual model and two-season calibration.
- **N4 directional alerts — shipped (logic + caveat).** Today tab separates a
  **source** infection from a **recipient/geometric** watch and states the
  geometry caveat; the demo map stays explicitly synthetic. *Remains:* validated
  disease-specific dispersal and outbreak lead time.
- **N5 fertiliser — shipped (crop-aware).** Split timing is crop-specific (paddy
  no longer shows the wheat CRI stage), with quantities and a laboratory caveat.
  *Remains:* verified Jammu coefficients and KVK approval.
- **N6 language/voice/expert — shipped.** Full English/Hindi/Dogri UI with
  per-language voice selection and tracked help. *Remains:* native-speaker Dogri
  review and dependable Dogri TTS/ASR (Bhashini/IVR not integrated).
- **N7 water–carbon–market ledger — shipped (market/ledger).** Market tab with
  **eight dated MSP procurement rows (not live mandi rates)**, stored-water
  totals, historical yield, explicitly nullable revenue and `mandi` reported
  unavailable. *Remains:* flow-meter data, live mandi feed, carbon methodology.
- **N8 sticky-trap pest counting — gap.** No trained pest detector; not built.
- **N9 variety recommender — partial.** Current variety is recorded; no validated
  ranking. *Remains:* SKUAST/KVK shortlist and field ranking.
- **N10 spray windows — partial.** Weather-window logic exists operator-side; the
  farmer-facing "whether to spray" framing and label warning are not a validated
  recommendation. *Remains:* pesticide-label/KVK review and outcome data.
- **Scheme readiness §8.9 — shipped.** More > Schemes: **six curated schemes**,
  tri-state answers, a dated snapshot, official links and read-only dataset gates.
  It is a **readiness checklist, never an eligibility/payment promise**; PMFBY,
  PM-KUSUM and KCC stay "check" even when favourable. *Remains:* current UT
  notifications, exclusions and cut-offs (unverified — see `SCHEME_FACTS.md`).
- **Wildlife deterrence §8.13 — shipped (emulated).** Guard tab: siren/strobe/both,
  duration presets, pattern, live countdown, immediate Stop, server-authoritative
  expiry and an event log. **No PIR, no connected siren/flashlight, no
  animal-outcome claim.** *Remains:* PIR confirmation, hardware, measured false
  triggers.
- **Gateway/offline — shipped.** Fresh/stale/offline status without a misleading
  "live hardware" claim; read paths are side-effect-free (a P1 poll-loop regression
  was found and fixed); the twin no longer replays pre-restart water on boot.
  *Remains:* full offline behaviour across all routes.
- **Privacy/security §11.4 — documented, not solved.** Unauthenticated,
  loopback-bound; retention and export boundaries stated. *Remains:* auth,
  encryption/retention enforcement, safe network deployment.
- **ML recalibration — evaluated, not promoted.** Candidate lowered validation ECE
  (0.0483 → 0.0308) and test ECE (0.0582 → 0.0440) with accuracy/F1 unchanged, but
  cut test coverage (123 → 118 of 158) and worsened under all six perturbations.
  Shipped head stays frozen at `8637ea1d…`; candidate is private evidence only.

## Remaining gaps and blockers

No blocker remains for the local software demonstration. The honest, still-open
items are: model-load promise retry (risk 5 above), full offline route coverage,
native Dogri review, official UT scheme/MSP verification, and all hardware and
field validation. The earlier agent access block ("Free usage limit reached") has
been cleared; the remaining work was completed and independently reviewed.
