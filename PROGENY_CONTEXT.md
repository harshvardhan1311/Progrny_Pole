# PROGENY — Single Source of Context (READ THIS FIRST)

**Last verified:** 2026-12-03. **Owner note:** this file is the merged record for one project, PROGENY. Read it before touching any file in this folder.

**Scope:** root documents + `progeny-platform/` + `assest/`. **Excluded by instruction:** the entire `sahil/` tree — it is not part of PROGENY tracking and must not be folded into its claims, status, or timeline.

**Authority order when documents disagree:** code > `PRODUCT.md` / `DESIGN.md` / `hardware/*` > `README.md` / `DEPLOY.md` > slide deck > technical report. The 13-page pitch PDF is the authoritative *positioning* document; the slide deck and technical report are an older, more ambitious vision that the pitch document deliberately walks back.

---

## 0. How to read this as highest priority

1. **Every future session:** read sections 1–3 of this file before opening source code. It gives you the whole project, the work lines and the dated timeline in one pass.
2. **Before claiming anything is done:** check section 5 (gaps/contradictions) and re-run the commands in section 6. Do not repeat the README's "all checks passed" without fresh output.
3. **To refresh the timeline:** the git history in `progeny-platform/` is the ground truth (14 commits). Run:
   `git -C progeny-platform log --reverse --date=iso-strict --pretty=format:'%ad | %h | %s'`
   Then append new commits to section 3 with their date, work line and evidence path.
4. **This file overrides the parent `C:\Users\harsh\AGENTS.md` "Overview"** for this folder. That Overview describes an unrelated static αLPHA dashboard (`index.html`, `css/`, `js/`) which does not exist here. `AGENTS.md` now contains a pointer to this file.
5. **Never merge in the excluded `sahil/` tree.** If someone asks about "all files", this file defines the PROGENY subset.

---

## 1. Whole-project inventory (one project, two layers)

### 1.1 Concept and evidence layer — root files

| File | Role | State |
|---|---|---|
| `P.txt` | One-page problem statement + solution summary | Written; seed of the pitch. J&K 249 clusters, moisture-driven loop, PLC protection, Stage 2 CO₂ tester. |
| `b4cf8e97-2dd8-4b5c-9d32-a6dfa54845e5.pdf` | **Pitch Document**, 13 pages | Authoritative positioning. 24 sourced references (R1–R24), targets, stage gates, safety section, explicit "what we do not claim". PDF metadata creation: 2026-10-13 18:35 UTC. |
| `Project Progeny.pdf` | Slide deck, 13 slides | Older vision: "AI-Powered Smart Agro Mesh Network", self-healing LoRa mesh, CNN disease detection, Digital Field Identity. No sources; AI-generated/stock image credits. Superseded by pitch doc. |
| `Project_Progeny_Technical_Report_v3.pdf` | Technical report, 10 pages | Same AI-mesh vision as the deck, academic format. No citations in "literature review"; no measurements. Superseded by pitch doc. |
| `progeny-platform.zip` | Snapshot of the platform | 124 entries, 4.9 MB uncompressed; created 2026-11-28 08:49, matching the initial commit. Useful as a checkpoint, not a separate project. |

### 1.2 Implementation layer — `progeny-platform/`

Clean git repo, branch `main`, 14 commits, HEAD `8d44956`. ~14,836 files on disk, the vast majority `node_modules`, `.venv`, build output and caches.

| Area | What exists | Scale |
|---|---|---|
| Backend | FastAPI app, SQLAlchemy models, routers, engines, hardware adapters, demo seed, backup script | 31 Python files (excl. venv/cache), **22 concrete tables + abstract `Entity`**, **59 API routes**, 19 behavioural tests |
| Frontend | React 19 + Vite 5 SPA, Tailwind 4, role-based nav, Recharts, Leaflet, ONNX-ready image flow | **19 lazy page modules / 18 authenticated routes**, 22 regression assertions, real production `dist/` build |
| Docs | `README.md`, `PRODUCT.md`, `DESIGN.md`, `DEPLOY.md`, `docs/API.md`, `docs/openapi.json`, 4 plans, 1 spec, 6 hardware docs | Plans and spec are shipped; OpenAPI snapshot is stale |
| Deployment | Docker Compose, Firebase hosting config, Uppcoder ASGI shim, frontend Docker/nginx | Three competing deployment stories (section 5) |
| Assets | `assest/` 10 images (56.3 MB), copied into `frontend/public/images/` | Used by Login and several pages; `DESIGN.md` labels them "place only" |

---

## 2. Work lines completed to date

| ID | Work line | Status | Evidence |
|---|---|---|---|
| **WL-1** | Concept, problem evidence and positioning docs | **Done (written), not field-validated** | `P.txt`; pitch PDF pp. 2–3, 9–12 (R1–R24, targets, stage gates, non-claims) |
| **WL-2** | Discovery plans and design spec | **Done / shipped** | `progeny-platform/docs/plans/2026-11-27-progeny-platform.md` and the three `2026-11-28-*` plans; `docs/specs/2026-11-28-farmer-first-workspace-design.md` |
| **WL-3** | Backend foundation: FastAPI app, 22-table schema, PBKDF2 (200k) + HMAC token auth, three roles, rate limit, WebSocket event bus, demo seed, health/docs | **Complete for declared scope** | `backend/app/main.py`, `models.py`, `security.py`, `middleware.py`, `events.py`, `demo.py` |
| **WL-4** | Rule engines: irrigation evaluation with 8 checks + PLC interlocks, weather disease risk, crop recommendation, telemetry normalisation/alerts | **Complete, tested** | `backend/app/engine/{irrigation,disease,recommend,telemetry}.py`; 19 backend tests |
| **WL-5** | Hardware integration contracts: MQTT transport, Modbus TCP PLC adapter, register map, topics, payload examples, registry with honest failure states | **Interface-complete, deployment-incomplete** | `backend/app/hardware/*`, `hardware/*`. No LoRa/mesh implementation; no real panel validation. |
| **WL-6** | Frontend SPA: 19 pages, role-based navigation, design system, deterministic advisory assistant, loading/error/404 states, bounded WS reconnect, `CONFIRM` gate for manual irrigation, CSV/XLSX/PDF exports | **Complete** | `frontend/src/App.tsx`, `src/lib/{role,nav,advice}.ts`, `src/components/*`, `src/pages/*` |
| **WL-7** | Deployment: Render blueprint (added then superseded), free Firebase + Neon stack, Firebase hosting, Uppcoder Spark API + ASGI shim, Docker Compose with Postgres 16 + nginx | **Partial / inconsistent** | `firebase.json`, `docker-compose.yml`, `startup-app.sh`, `main.py`, `DEPLOY.md`, `frontend/.env.production` |
| **WL-8** | Quality: 19 backend behavioural tests (lastfailed `{}`), 22 frontend regression assertions, production build | **Green at last run; needs re-run** | `backend/tests/test_platform.py`, `backend/.pytest_cache/v/cache/nodeids`, `frontend/tests/ui-regressions.test.mjs`, `frontend/dist/` |
| **WL-9** | Honest-boundary work: no yield forecast, rule-based risk not image diagnosis, indicative pH, experimental Jeevamrit, recipients ≠ delivered messages, PLC final authority, project targets ≠ results | **Implemented in code and copy** | `PRODUCT.md`, `DESIGN.md`, `engine/*`, `Soil.tsx`, `Notifications.tsx`, `Overview.tsx`, `Irrigation.tsx` |
| **WL-10** | UI/UX remediation from audit: ErrorBoundary, NotFound, focus states, accessible selects, no splash delay, no demo strip, brand gradient, asset routing and cache headers | **Done across three commits** | `7741872`, `ca6754a`, `31e4aa7`, `8d44956`; `frontend/tests/ui-regressions.test.mjs` |
| **WL-11** | Documentation reconciliation | **Incomplete / drifting** | `docs/openapi.json` stale, `README.md` counts wrong, `DEPLOY.md` API status contradicts baked production API URL |

**Completion estimate:** backend ~90%, frontend ~90%, hardware interfaces complete but unvalidated, deployment ~60%, documentation high-quality but drifting.

---

## 3. Detailed timeline of work done

Times are IST unless marked UTC. Sources: PDF metadata, filesystem mtimes, and git history of `progeny-platform/`.

| When | Work line | What happened | Evidence |
|---|---|---|---|
| **2026-10-13 18:35 UTC** | WL-1 | Pitch document created; source excerpts taken 13 Oct 2026 | PDF `/CreationDate`; pitch p.12 |
| **Pre-27 Nov (undated)** | WL-1 | Slide deck and Technical Report v3 authored — AI-mesh/CNN/Digital Field Identity vision, later narrowed by the pitch doc | No PDF creation metadata; both staged 27 Nov |
| **2026-11-27 23:22–23:24** | WL-1 | Four root documents staged in this folder | File mtimes |
| **2026-11-27 23:46** | WL-2 | Platform plan written | `docs/plans/2026-11-27-progeny-platform.md` mtime |
| **2026-11-28 00:15–00:17** | WL-2/5 | OpenAPI snapshot generated, API doc and hardware README written | `docs/openapi.json`, `docs/API.md`, `hardware/README.md` mtimes |
| **2026-11-28 01:37** | WL-9 | `PRODUCT.md` written — authoritative scope and safety boundaries | File mtime |
| **2026-11-28 03:30** | WL-9 | `DESIGN.md` written — Material-3 design system, safety copy, image provenance | File mtime |
| **2026-11-28 04:12** | WL-2 | Farmer-first workspace design spec written | `docs/specs/2026-11-28-farmer-first-workspace-design.md` mtime |
| **2026-11-28 08:38:25** | WL-2–6 | **Initial commit `ab3fe2a` "EYANTRA_INNOVATION_CHALLENGE_2026"** — entire backend, frontend, docs and hardware contracts land together | git commit; 120+ files |
| **2026-11-28 08:49** | — | `progeny-platform.zip` snapshot taken | Zip mtime, 124 entries |
| **2026-11-28 12:37** | WL-7 | `6e662d6` — Render full-stack deployment blueprint added | git commit |
| **2026-11-28 12:49** | WL-7 | `a109e93` — switched to free Firebase + Neon stack | git commit |
| **2026-11-28 12:52** | WL-7 | `bb6276c` — Firebase hosting deployment recorded | git commit |
| **2026-11-28 13:34** | WL-7 | `5d0cb62` — Uppcoder Spark API host configured | git commit |
| **2026-11-28 13:38** | WL-7 | `5dee290` — root ASGI entry point added (`main.py`) | git commit |
| **2026-11-28 13:55** | WL-7 | `dda0b49` — Uppcoder entry point uses workspace packages | git commit |
| **2026-11-28 14:18** | WL-7/11 | `98d8bd3` — documented live Firebase and Uppcoder deployment | git commit; `README.md` |
| **2026-11-29 17:34** | WL-10 | `7741872` — audited frontend UX defects fixed across ~19 files (ErrorBoundary, NotFound, role guard, focus/accessibility, FieldIdentity, Login, Weather, Soil, Irrigation) | git commit |
| **2026-11-29 17:47** | WL-10 | `ca6754a` — demo labels/badges hidden in the UI | git commit |
| **2026-11-29 18:29** | WL-10 | `31e4aa7` — brand background gradient applied | git commit; `src/index.css` |
| **2026-11-29 (build)** | WL-8 | Production frontend bundle built (`dist/`, hashed chunks, vendor split) | `frontend/dist/` timestamps |
| **2026-12-03 15:49** | WL-10 | `8d44956` — fixed asset routing and cache headers in Firebase config; regression test updated | git commit; `firebase.json`, `frontend/tests/ui-regressions.test.mjs` |
| **2026-12-03 (today)** | WL-11 | Full recursive read of the PROGENY subset; this context file created | `PROGENY_CONTEXT.md` |

---

## 4. Current state in one paragraph

PROGENY is a working FastAPI + React agricultural command centre with 59 real API routes, 22 data tables, three roles, rule-based irrigation/disease/recommendation engines, honest MQTT/Modbus adapters, 19 SPA screens, and passing local test suites. It is a **decision and record surface**, not a safety controller: the PLC remains the final authority, manual commands require typing `CONFIRM`, pH is indicative, disease output is weather risk rather than image-confirmed detection, Jeevamrit testing is experimental, and the 20% water target is explicitly a project target rather than a result. No real hardware, LoRa mesh, SMS delivery, field trial, yield model or CI exists. The pitch document is the honest public position; the deck and technical report still contain older, stronger claims that should not be repeated.

---

## 5. Known gaps and contradictions — do not re-claim without checking

1. **`docs/openapi.json` is stale** — 50 paths vs 59 routes; missing `/api/analytics/activity` and `/api/analytics/activity.xlsx`. `docs/API.md` also omits them. Regenerate and update.
2. **`README.md` numbers are wrong** — line 168 says 19 backend (correct) and 15 frontend regression tests (actually **22**); says "all 14 routes" but there are 19 page modules / 18 authenticated routes.
3. **`DEPLOY.md:8` says "The API URL is not live yet"**, while `README.md:170` claims a smoke-tested live deployment and `frontend/.env.production` bakes a concrete FastAPI URL. Reconcile before any deployment claim.
4. **Demo provenance was removed, contrary to `README.md:11`** — the UI intentionally shows no demo banner, and `SourceTag` returns `null` for demo sources (`frontend/src/components/ui.tsx:45-46`). Demo data is visually indistinguishable from real data; this is a safety-relevant regression, not merely stale prose.
5. **"LoRa" is label-only** — transports are MQTT and Modbus TCP. No mesh routing, gateway topology or radio stack exists. `demo.py:38`, `engine/telemetry.py:59`, `FieldMonitoring.tsx:94` and `DESIGN.md:233` create a misleading impression.
6. **Single-worker assumptions** — rate limiter, WebSocket event bus and demo ticker are in-process; `--workers 1` is pinned everywhere. Scale-out breaks them.
7. **Default secrets** — `config.py` ships `jwt_secret="change-me-in-production"`; `demo.py` hardcodes `DemoPass123!` and bootstrap creates `admin@progeny.local`.
8. **Docker port mismatch** — README says frontend at `:8080`; frontend container listens on `10000`; compose publishes backend `8000:8000` and does not map `8080`.
9. **Mojibake** in several TSX string literals and `dist/index.html` (e.g. `Soil.tsx:37,47,57-59`, `Irrigation.tsx:199`).
10. **Absent by design or by gap:** no Alembic migrations (`create_all` only), no object storage, no E2E suite in the repo, no CI, no SMS/email delivery worker, no ML model endpoint wired by default (`MODEL_UNAVAILABLE`), no yield forecasting, no field validation.
11. **Pitch vs deck/report conflict** — pitch explicitly denies AI disease detection, self-healing mesh, yield gains, reliable pH, lower bills and "nothing similar exists". Deck slides 3/6/9/11 and report §§5.3/5.4/7/10 assert the opposite.

---

## 6. Verification recipes (run before claiming completion)

```powershell
# Ground truth for the timeline
git -C progeny-platform log --reverse --date=iso-strict --pretty=format:'%ad | %h | %s'
git -C progeny-platform status --short

# Backend: expect 19 passed, lastfailed empty
cd progeny-platform
python -m pytest backend/tests -q
Get-Content backend\.pytest_cache\v\cache\lastfailed

# Frontend: expect 22 tests; build runs tsc --noEmit then vite build
npm --prefix frontend test
npm --prefix frontend run build
```

No package.json or test runner exists at the PROGENY root — always work inside `progeny-platform/frontend/` or `progeny-platform/`.

---

## 7. Quick reference for future tasks

- **Need the authoritative scope/safety rules?** `PRODUCT.md`, then `DESIGN.md`, then `hardware/*`.
- **Need the actual API?** Read the routers, not `docs/openapi.json`.
- **Need to know what shipped when?** Section 3 + git log; the initial commit is `ab3fe2a`, latest is `8d44956`.
- **Need to justify claims to a reviewer?** Use the pitch PDF, not the slide deck or technical report.
- **Asked to "read everything"?** Read this file first; then source/docs under `progeny-platform/`; skip `node_modules`, `.venv`, `dist/assets`, `__pycache__`, uploads and `sahil/`.

---

## 8. What PROGENY actually does — system tree

```
PROGENY — closed-loop farm control & records
│
├── 1. SENSE (field + pump house)
│   ├── Field nodes (ESP32-class): soil moisture, indicative pH,
│   │   soil/air temperature, humidity, light, battery, radio
│   ├── Camera: crop images (uploaded, optionally analyzed)
│   ├── PIR / motion: intrusion events
│   ├── PLC: pump + valve state, faults (low voltage, phase loss,
│   │   dry run, overload)
│   └── Meters: energy (kWh), flow (litres), line pressure
│
├── 2. TRANSPORT
│   ├── LoRa field link → gateway        [contract/concept, not in code]
│   ├── MQTT  progeny/v1/+/telemetry      [implemented adapter]
│   └── Modbus TCP  PLC registers         [implemented adapter]
│
├── 3. INGEST & NORMALIZE (FastAPI)
│   ├── POST /api/telemetry (device-key auth)
│   ├── Normalize heterogeneous payloads (missing sensors stay None)
│   ├── Store readings + raise alerts (low moisture, pH band,
│   │   low battery, weak radio, no sensors)
│   └── Publish to WebSocket event bus
│
├── 4. DECIDE (rule engines)
│   ├── Irrigation evaluator: zone enabled · sensor available ·
│   │   moisture below threshold · cooldown elapsed · duration cap ·
│   │   PLC interlocks · gateway online
│   ├── Disease risk: weather rules (temperature / leaf wetness)
│   │   → risk alert, NOT image-confirmed diagnosis
│   ├── Crop recommendation: rules-based ranking + reasons + caveats
│   └── Advisory assistant: deterministic, grounded in stored data
│
├── 5. ACT (PLC keeps final authority)
│   ├── Recommendation → operator reviews → types CONFIRM
│   ├── Command → Modbus command register / MQTT command topic
│   ├── PLC independently validates; faults block start
│   └── Timer fallback if gateway/radio offline (documented concept)
│
├── 6. RECORD
│   ├── 22 tables: farms · fields · users · devices · telemetry ·
│   │   zones/events · PLC state/faults · alerts · crops · production ·
│   │   crop images · jeevamrit batches/tests · soil · calibration ·
│   │   weather · intrusion · recipients · audit · settings
│   └── Audit log note: a logged request ≠ physical execution
│
├── 7. PRESENT (React SPA, 19 pages / 18 routes)
│   ├── Farmer role: 7 pages (overview, fields, crop health,
│   │   irrigation, weather, soil, alerts)
│   ├── Technician/Admin: 18 pages (+ devices, analytics,
│   │   activity log, production, settings, field identity)
│   ├── 360° field profile (crops + irrigation + soil + devices)
│   ├── Exports: CSV · XLSX · PDF
│   └── Alerts: in-app + WebSocket; SMS/email recipients stored
│       but NO delivery worker exists
│
└── 8. SAFETY BOUNDARIES
    ├── PLC final authority; manual override never bypasses interlocks
    ├── pH is indicative; disease output is risk, not detection
    ├── Jeevamrit testing is experimental (validated: false)
    ├── No yield forecast; 20% water saving is a target, not a result
    └── Demo vs real provenance currently hidden (known issue)
```

### Control loop (one irrigation cycle)

```mermaid
flowchart LR
  subgraph Field
    N["Field nodes<br/>moisture · pH · temp · RH · battery"]
    CAM[Camera]
    PIR[PIR / motion]
  end
  subgraph PumpHouse["Pump house"]
    PLC["PLC<br/>pump + valves"]
    MET["Meters<br/>kWh · litres · pressure"]
  end

  N -->|"LoRa → gateway *"| MQ["MQTT adapter"]
  CAM -->|"image upload"| API["FastAPI backend<br/>ingest · normalize · store"]
  PIR -->|"intrusion event"| API
  MQ --> API
  PLC <-->|"Modbus TCP"| API
  MET --> PLC
  API --> DB[("SQLite / Postgres<br/>22 tables")]
  API --> E1["Irrigation rules"]
  API --> E2["Disease weather rules"]
  API --> E3["Crop recommender"]

  E1 -->|"recommendation"| UI["React SPA<br/>farmer / technician"]
  E2 -->|"risk alert"| UI
  E3 --> UI
  UI -->|"operator types CONFIRM"| CMD["Command"]
  CMD -->|"Modbus write / MQTT"| PLC
  PLC -->|"state + faults"| API
  API -->|"WebSocket"| UI
```

`*` LoRa → gateway is the intended physical path and appears in contracts/labels, but the code implements **MQTT and Modbus TCP only**. There is no mesh routing.

### Plain-English version

1. **Sensors** read soil, weather and machine state.
2. **Transport** carries readings to the backend (MQTT today; LoRa/gateway planned).
3. **Backend** normalises and stores them, then runs rule engines.
4. **Rules** decide whether irrigation is justified and flag disease risk.
5. **A human confirms** the pump command; the **PLC can still refuse** on fault.
6. **Everything is recorded** — water, energy, faults, alerts, images, audits.
7. **Farmers and technicians** see role-appropriate dashboards and exports.
8. **The system never claims** a diagnosis, yield or water saving it cannot prove.
