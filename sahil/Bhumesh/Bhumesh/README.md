# BHUMESH — local software demonstration

**Current delivery: real browser ML, gateway, database, live dashboard and agronomy calculations; zero connected ESP32s and three software-twin poles. Hardware integration is later.** No hardware purchases are needed for this demonstration.

Start with the [demo runbook](docs/DEMO_RUNBOOK.md); use [judge Q&A](docs/JUDGE_QA.md) for evidence and limitations. The original planning documents are historical proposals, not completion checklists.

## Run the supplied build

Use Windows PowerShell in the project directory. The supplied folder contains dependencies, a production build and model assets:

```powershell
Set-Location "C:\Users\sharm\Downloads\Bhumesh"
npm run start
```

Open **<http://127.0.0.1:3000/demo>**. If a server is already running, use it rather than starting another. Stop a server you started with `Ctrl+C` before replacing it.

For an application rebuild, install dependencies before the venue and retain the supplied model assets:

```powershell
npm ci
# Continue only if installation succeeds.
npm run build
# Continue only if the build succeeds.
npm run start
```

`prebuild` and `predev` copy ONNX Runtime assets from `node_modules` to `public/ort`. They **do not download or train the leaf model**. `npm ci` does not recreate missing model/data artifacts.

Verified development environment: **Node 24.21.0, npm 11.19.0, Python 3.14.5, Windows PowerShell**. Use Node 24: persistence uses built-in `node:sqlite`, not an external database service. Python is unnecessary for presenting the supplied build.

| Page | Purpose |
|---|---|
| `/` | Dashboard: field overview, water, diagnoses, identities, alerts, packets and poles |
| `/demo` | Presenter: accepted leaf, virtual water pour, low-confidence leaf |
| `/capture` | Browser camera or gallery input; paddy only |
| `/expert` | Abstention queue, saved thumbnail, tentative ranking and recorded verdict |
| `/farmer` | Farmer app: Today, Water, Crop, Guard and More tabs in English, Hindi and Dogri, with device speech-synthesis fallback, scheme readiness, market snapshot and an emulated deterrence remote |
| `/#identity` | Labelled two-season yield scenario |
| `/#alerts-demo` | Explicitly selected, independent synthetic map comparison |
| `/#alerts` | Operational disease evidence, which may correctly be empty |

The server twin starts on the first `/api/state` read and advances at a **3-second cadence**. Do **not** also run `npm run sim` in the standard demo: two producers would interleave node sequences.

## What was created, and what was used

| Delivered software | Actual implementation/input | Boundary |
|---|---|---|
| Dashboard, presenter, capture, farmer and expert views | Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind 4 | Local web app, not a deployed cloud service |
| Browser leaf inference | Frozen MobileNetV2-7 ONNX feature extractor + NumPy-trained softmax head; ONNX Runtime Web/WASM | Viewing device, not ESP32; paddy only |
| Data/model pipeline | Public rice images and Wikimedia negatives; Python, NumPy, Pillow, ONNX and ONNX Runtime CPU | CPU training; no GPU or paid inference API |
| Gateway and history | HTTP ingestion, SQLite `.data/bhumesh.db`, server-sent events, diagnosis/thumbnail saves | Real software paths; sensor/radio inputs are synthetic |
| Frame inspector | 24-byte encoder/decoder, CRC-16/CCITT-FALSE, calculated time-on-air | No physical ESP32 Wi-Fi transport, LoRa radio or mesh verified |
| Agronomy engine | FAO-56 ET0/Kc/ETc, root-zone storage/MAD, irrigation arithmetic, spray/STCR helpers | Seeded weather/soil/NDVI; not field-calibrated advice |
| Water/yield twins | Three synthetic poles and FAO-33 yield-response scenario | No physical soil probe, meter, valve or measured harvest |
| Farmer app, five tabs | Today, Water, Crop, Guard and More in English, Hindi and Dogri; alerts, irrigation, diagnosis, deterrence remote, schemes and market | Dogri is a first-pass Hindi-based draft, not native-speaker-verified |
| Government scheme readiness | Six curated schemes, tri-state answers, dated snapshot, official links, read-only dataset gates | A readiness checklist only; the administering authority decides. Jammu crop notifications and UT cut-offs remain unknown |
| Market and season ledger | Eight dated MSP rows, stored-water totals, historical yield, explicitly nullable revenue | No live mandi feed and no invented price; not a sale forecast |
| Animal deterrence remote | Emulated siren/strobe with duration presets, patterns, live countdown and an event log | No PIR, no animal-outcome claim, no connected siren or flashlight |
| Village comparison | Host filtering; wind-oriented ellipse vs circle | Synthetic farms/wind/source evidence; unvalidated spore geometry |

The laptop, installed open-source packages, public datasets and generated local model/runtime assets are used. A laptop webcam and phone are optional. The existing **ESP32 dev kit, buzzer, flashlight and battery** are available for future integration, not connected/verified parts of today's decision loop.

**No firmware file exists in this delivery.** No physical siren, calibrated probe, solar system, valve, LoRa mesh, federated deployment, Bhashini service or Dogri speech recognition is delivered.

## Model evidence

Use the [model card](ml/MODEL_CARD.md), [independent evaluation](ml/evaluation.json) and [split manifest](ml/data/split-manifest.json), not the curated demonstration photographs, as evidence.

- **1,103 raw saved images → 1,057 eligible unique images:** 863 rice + 194 Wikimedia negatives.
- Excluded before splitting: **44 duplicate aliases and 2 cross-label-conflicting files**; source files retained.
- Stratified seed-7 split: **741 train / 158 validation / 158 test**, zero exact-byte SHA256 overlap.
- **Near-duplicate, parent-photo and field-group audits have not been done.**
- Trained codes: **0 healthy, 3 paddy blast, 4 bacterial blight, 7 brown spot, 6 not a leaf**. Wheat/mustard protocol codes do not mean those diseases are trained.
- Frozen 1,280-feature backbone; logistic-regression head, λ=0.01; temperature **1.061**, confidence floor **0.63**, cosine-centroid OOD threshold **0.384**.

| Metric | Frozen release result |
|---|---:|
| Test accuracy, all classes, 158 images | 92.41% |
| Test macro F1 | 0.9287 |
| Test calibrated ECE | 0.0582 |
| Test full browser-policy coverage | 77.85% |
| Accuracy among accepted test cases | 92.68% |
| Validation accuracy | 91.14% |
| Validation ECE before → after temperature scaling | 0.0342 → 0.0483 (**worse**) |

The 95% target is a **validation confidence-only** threshold-selection target, including negatives: coverage 91.8%, accepted accuracy 95.2%. It is neither a test guarantee nor the complete browser policy. The actual policy abstains for top-class not-leaf, confidence below 63%, or OOD above threshold. Unsupported crops and arbitrary out-of-domain inputs are not guaranteed to be rejected.

There are **13 curated demonstration fixtures**, with [credits](public/fixtures/credits.json) and per-image `.jpg.json` provenance sidecars. They include clear/hard examples and a dedicated low-confidence rice leaf; they are not a representative performance sample. Production RGB preprocessing was checked against Pillow on the frozen fixtures (13/13); arbitrary JPEG decoding/orientation, browsers and floating-point runtimes are not universally guaranteed identical.

**Recalibration candidate — evaluated, not promoted.** A separate temperature-scaling run lowered validation ECE (0.0483 → 0.0308) and test ECE (0.0582 → 0.0440) with accuracy and macro-F1 unchanged, but it accepted fewer test cases (123 → 118 of 158) and its calibration was worse under **all six** robustness perturbations. On that evidence the shipped head stays frozen at `8637ea1d…`; the candidate (`8bb4412a…`) exists only as private evidence under `ml/candidate/`. This is a deliberate honesty choice, not a missing feature: the app does not claim better accuracy than the frozen release.

## Offline, camera and privacy boundaries

- After dependency/asset preparation, the core laptop fixture/gallery demo needs **no venue internet**. External voices and phone live-camera access are not included in that guarantee.
- Inference runs **in-browser**. A **320×320 JPEG thumbnail is sent to the gateway and saved for expert review**; the original photograph is not uploaded. On a phone, that thumbnail crosses the LAN to the laptop.
- Database and images persist under `.data/`. **Reset demo resets/reseeds database state but does not delete `.data/shots/` images.** Do not redistribute personal databases, images or verification screenshots.
- `dev` and `start` bind **127.0.0.1** by default. The app is **unauthenticated**; loopback is a boundary, not authentication. Do not expose it to the internet or an untrusted LAN.
- Laptop localhost camera use requires permission. Phone HTTP live camera generally requires a trusted secure context; gallery input is the fallback. See [explicit LAN opt-in](docs/DEMO_RUNBOOK.md#optional-phone-on-a-trusted-isolated-lan).
- Public deployment requires authentication/authorisation, HTTPS, request-origin protection and photo-storage/access/retention controls.

## Portable handoff

Carry source/configuration files, `package.json`/`package-lock.json`, `app/`, `src/`, `simulator/`, `scripts/`, `tests/` and these assets:

| Assets | Why |
|---|---|
| `public/models/head.json`, `public/models/mobilenetv2-features.onnx` | Required inference assets; not fetched by npm build |
| Entire `public/fixtures/`, including credits/sidecars | Offline demo images and attribution |
| `public/ort/` | Offline runtime; regenerable by prebuild after npm installation |
| `ml/MODEL_CARD.md`, `ml/report.json`, `ml/evaluation.json`, `ml/fixtures/index.json` | Runtime model-card API and evidence |
| `ml/data/split-manifest.json` | Explicit split/dedup audit evidence |
| `ml/data/`, `ml/models/`, `ml/fixtures/` for training reproduction | Saved corpus/backbone/metadata; unnecessary for venue inference |

`.gitignore` names `ml/data`, `ml/models`, `public/models` and `public/ort`; a source-only archive may omit required assets. This supplied directory has no Git repository. A `.next` build alone is not a portable package: the server also reads working-directory files. Carry public model assets and rebuild on the destination. Do not carry private `.data` by default; a fresh database is seeded automatically.

## Development and verification

```powershell
npm run dev
```

Checks, not required during presentation:

```powershell
npm run lint
npm test
npm run build
```

`lint` means `tsc --noEmit`, not ESLint. The Python and browser suites **mutate/reset demo state**, so run them against an isolated server, never the server you are presenting from. `tests/independent_server_test.py` starts its own `next start` on port 3001 with a temporary database and runs all three suites:

```powershell
python -m pip install numpy Pillow onnx onnxruntime playwright
python -m playwright install chromium
python ml/candidate_test.py
python ml/review_fixes_test.py
python ml/candidate_summary_test.py
python tests/independent_server_test.py --only all
```

Use `--only production`, `--only farmer` or `--only parity` to run one suite. If you instead point the individual scripts at a server yourself, note that `tests/preprocessing_parity_test.py` uses a fixed `http://127.0.0.1:3000`. Evidence is written outside the project under `%LOCALAPPDATA%\Temp\opencode`.

**Final verification — 26 November 2026:** **364 unit tests across 30 files, 19 production browser checks, 20 farmer browser checks, 13 fixture parity checks and 22 Python ML tests passed**; type checking (`tsc --noEmit`) and the production build exited 0. Independent implementation review: **APPROVE_WITH_NITS — no P0/P1/P2; three P3 nits fixed and re-verified**. The complete Test 1 → water → Test 3 → synthetic-map sequence, operational no-evidence state, CLI frame ingestion, 240-minute recommendation, malformed-input rejection, upload/save retries, five-tab farmer flows in three languages, Guard expiry/disarm/field-race handling, scheme readiness and market honesty checks were verified. The three suites ran against an isolated `next start` on port 3001 with a temporary database, so the user-owned port-3000 server and its data were untouched. All 33 release-file hashes remained unchanged and served assets matched local bytes. The known Vite CJS deprecation warning remains; it is not an application test failure.

Final local measurements: accepted blast **99.8232%, 84 ms**; uncertain leaf **47.0416% below 63%, 62 ms**, abstained; virtual pour **41.0 → 68.9 mm**, IRRIGATE → HOLD, **167 ms** transition. These are laptop rehearsal results, not cold-start, phone, ESP32 or field guarantees. Logs, hashes and 11 screenshots: `C:\Users\sharm\AppData\Local\Temp\opencode\bhumesh-final-quality`.

## Optional ML regeneration — before the venue only

**No training is needed to present.** Regeneration overwrites the head, fixtures and generated card/report. Preserve the frozen release before experimenting. Network fetches can change the corpus; there is no pinned Python requirements file, so record dependency versions for exact reproduction.

With the supplied saved corpus and backbone, skip downloads. If the upstream backbone is missing, the exporter expects `ml/models/mobilenetv2-7.onnx`; npm scripts contain no automatic backbone downloader:

```powershell
python -m pip install numpy Pillow onnx onnxruntime
New-Item -ItemType Directory -Force "ml/models" | Out-Null
Invoke-WebRequest -Uri "https://media.githubusercontent.com/media/onnx/models/main/validated/vision/classification/mobilenet/model/mobilenetv2-7.onnx" -OutFile "ml/models/mobilenetv2-7.onnx"
python ml/export_backbone.py
```

Download images **only if the saved corpus is absent or intentionally being rebuilt**:

```powershell
npm run ml:fetch -- --per-class 400 --negatives 50
```

These are maximum fetch targets, not guaranteed usable counts. The fetcher is resumable. Then:

```powershell
npm run ml:train -- --lam 0.01 --iters 900
npm run ml:eval
npm run build
```

The trainer fixes split seed 7, deduplicates before splitting, caches features and trains the head. Re-check evaluation, split memberships and hashes after regeneration; do not quote frozen metrics for a changed artifact.

## Code inventory

| Location | Responsibility |
|---|---|
| `app/`, `app/api/` | Routes and validated HTTP handlers |
| `src/components/` | Operator, presenter, capture, expert and farmer views |
| `src/lib/gateway.ts`, `frame.ts`, `store.ts`, `events.ts` | Ingestion, codec, SQLite and SSE |
| `src/lib/engine.ts`, `src/lib/agronomy/` | Derived state and transparent calculations |
| `src/lib/ml/`, `src/lib/diagnosis-save.ts` | Browser inference/preprocessing and evidence saves |
| `src/components/farmer/` | Five-tab farmer app (Today, Water, Crop, Guard, More), safety/gating helpers and the trilingual dictionaries under `src/lib/i18n/` |
| `src/lib/schemes/`, `src/lib/market/` | Scheme readiness engine, dated MSP snapshot and the season ledger |
| `src/lib/water-run.ts` | Pure elapsed-time projection of an emulated irrigation run |
| `src/lib/freshness.ts` | Shared start-input freshness window used by server gate and UI |
| `src/lib/twin.ts`, `simulator/index.ts` | Server twin and optional external frame producer |
| `src/lib/demo-map.ts` | Presentation-only map context, not operational evidence |
| `ml/` | Fetch/export/train/evaluate, audits, candidate evidence and generated reports |
| `scripts/copy-ort.mjs`, `public/` | Runtime preparation and same-origin assets |
| `src/**/*.test.ts`, `tests/`, `ml/*_test.py` | Unit, browser, parity, ML and split-audit tests |

Firmware, calibration, physical transport and actuation remain later work. API names and historical plans are not evidence that those integrations exist.
