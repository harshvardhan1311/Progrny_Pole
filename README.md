# Project PROGENY — Command Platform

A full-stack smart-agriculture command centre for field telemetry, irrigation requests, crop records, weather advisories, device management and reporting. The web application is a decision and recording surface; it is **not** a safety controller.

## Scope and safety boundaries

These rules are enforced in the product, not just documented:

- The **PLC retains final authority** for the pump. Low voltage, phase loss, overload, dry run, abnormal flow, emergency stop and local manual switch are enforced outside the web app. A web request can be refused by the PLC.
- Remote/manual irrigation requires an explicit `CONFIRM` value. It can bypass agronomic timing rules only when an operator confirms the reason; it never bypasses PLC safety interlocks.
- When `DEMO_MODE=true`, all simulated records come from the backend demo generator and are tagged `source="demo"`. The UI shows a DEMO banner and provenance badges. Demo mode is never reported as a hardware connection.
- Weather disease risk is **rule-based** and labelled as risk, not image-confirmed diagnosis. With no model configured, crop-image analysis returns `MODEL_UNAVAILABLE`; verification remains `PENDING_ANALYSIS` until an authorized reviewer acts.
- Soil pH is indicative. Thresholds are configurable rules, not laboratory certification.
- Jeevamrit readiness is **experimental and unvalidated**. Its threshold is a configurable indicator.
- Harvest quantities are entered by users or generated as demo records. The platform does not generate yield forecasts.
- 20% water saving is a `PROJECT_TARGET`. It is only shown as a measured result after a measured timer baseline is stored.

## Architecture

```text
Browser (React + TypeScript)
  -> REST / WebSocket
FastAPI (RBAC, validation, audit, rules, exports)
  -> SQLAlchemy models (PostgreSQL in deployment, SQLite for local verification)
  -> Hardware adapters (optional MQTT bridge, optional Modbus TCP client)
       -> PLC/gateway (final safety authority)
```

Hardware adapters are optional imports. Until environment configuration is supplied they report `AWAITING_CONFIGURATION`; they never invent a connection or a reading.

## Modules

| Module | Route | Backend surface |
| --- | --- | --- |
| Overview | `/` | `/api/analytics/summary`, `/api/system/status` |
| Live Field Monitoring | `/field-monitoring` | `/api/telemetry`, `/api/devices/health` |
| Smart Irrigation | `/irrigation` | `/api/irrigation/*` |
| Crop Health & Disease | `/crop-health` | `/api/crop-health`, `/api/crop-images` |
| Animal Intrusion | `/intrusion` | `/api/intrusion/*` |
| Weather & Environment | `/weather` | `/api/weather`, `/api/crop-health/risk` |
| Crop Management | `/crops` | `/api/crops`, `/api/production`, `/api/recommendations` |
| Soil & Field Identity | `/soil` | `/api/calibration`, `/api/fields/{id}/profile` |
| Field Identity | `/field-identity` | `/api/fields/{id}/profile` |
| Jeevamrit | `/jeevamrit` | `/api/jeevamrit/*` |
| Analytics & Reports | `/analytics` | `/api/analytics/*` |
| Devices & Network | `/devices` | `/api/devices`, `/api/system/status` |
| Notifications | `/notifications` | `/api/alerts`, `/api/recipients` |
| Settings & Governance | `/settings` | `/api/settings`, `/api/farms`, `/api/fields` |

## Quick start (local)

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` from `../.env.example` and keep SQLite for a first run:

```dotenv
DATABASE_URL=sqlite:///./progeny.db
DEMO_MODE=true
JWT_SECRET=replace-this-with-a-long-random-value
```

Start the API:

```bash
python -m uvicorn app.main:app --reload --port 8000
```

Interactive API docs: <http://localhost:8000/docs>. Machine-readable spec: `docs/openapi.json` (snapshot) or `/openapi.json` (live).

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api`, `/health`, `/docs`, `/openapi.json`, `/media` and `/ws` to port 8000.

### Demo accounts

With `DEMO_MODE=true`, the login page offers these accounts. Password: `DemoPass123!`.

| Email | Role | Access |
| --- | --- | --- |
| `admin@progeny.local` | administrator | Configuration, device keys, recipients |
| `operator@progeny.local` | technical_operator | Irrigation requests, image verification |
| `farmer@progeny.local` | farmer | Monitoring and record entry |

When demo mode is disabled, a bootstrap administrator is created as `admin@progeny.local` with password `ChangeMe123!Progeny`. Change it immediately.

## Configuration

Copy `.env.example` and set deployment values. Important variables:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLAlchemy URL. Use `postgresql+psycopg2://...` in deployment. |
| `DEMO_MODE`, `DEMO_INTERVAL_SECONDS` | Enable the labelled backend demo generator and its tick interval. |
| `JWT_SECRET`, `TOKEN_TTL_HOURS` | HMAC token signing secret and expiry. |
| `MQTT_HOST`, `MQTT_PORT`, `MQTT_USERNAME`, `MQTT_PASSWORD`, `MQTT_TOPIC_PREFIX` | Optional MQTT bridge. Empty host means `AWAITING_CONFIGURATION`. |
| `MODBUS_HOST`, `MODBUS_PORT`, `MODBUS_UNIT_ID`, `PLC_REGISTER_MAP` | Optional Modbus TCP adapter and register-map path. |
| `MODEL_INFERENCE_URL` | Optional crop-image model endpoint. Without it: `MODEL_UNAVAILABLE`. |
| `SMS_GATEWAY_URL` | Reserved for delivery wiring. Recipients are stored but no message is sent by this build. |
| `UPLOAD_DIR` | Local image storage directory. Mount persistent storage in containers. |
| `OFFLINE_NODE_SECONDS` | Threshold for offline device detection. |
| `CORS_ORIGINS` | Comma-separated browser origins. Include the frontend origin. |
| `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_EXEMPT_PATHS` | In-process API rate limiting. |
| `TRUST_PROXY_HEADERS` | Use `X-Forwarded-For` for rate-limit keys only behind a trusted reverse proxy. |
| `BACKUP_DIR` | Output directory used by `scripts/backup.py`. |

See `hardware/adapter-config.md` for broker/PLC commissioning details and `hardware/mqtt-topics.md` for topic conventions.

## Docker deployment

```bash
cp .env.example .env
# Edit .env: set strong JWT_SECRET, PostgreSQL URL, demo_mode=false, CORS_ORIGINS.
docker compose up --build
```

- Frontend: <http://localhost:8080>
- API docs: <http://localhost:8000/docs>
- PostgreSQL data: named volume `postgres_data`
- Uploaded images: `./uploads`
- Backups: `./backups`

Create a backup manually:

```bash
docker compose --profile backup run --rm backup
```

Docker configuration was authored but not executed in the development environment because the Docker CLI was unavailable. Validate it on the target host before production use.

## Free online deployment

`DEPLOY.md` documents the live, free, no-credit-card stack: the React frontend on Firebase Hosting and the FastAPI backend with private PostgreSQL 16 on Uppcoder Spark. There is no Render service in this deployment. The app remains a decision/recording surface, not a safety controller.

| Surface | Live URL |
| --- | --- |
| Frontend | <https://progeny-platform-20261128.web.app> |
| API base | <https://k5b98eih-fastapi-progeny-api.apps-4.websson.cloud> |
| API docs | <https://k5b98eih-fastapi-progeny-api.apps-4.websson.cloud/docs> |

The repository-root `main.py` imports the FastAPI app for hosts that run `uvicorn main:app`. `startup-app.sh` is available for hosts that expose a custom start command, and `firebase.json` is the Hosting config. Uppcoder intercepts `/health` and returns its own plain `OK`; use `/docs`, login, or an authenticated API call to verify the PROGENY API on that host.

## Verification

```bash
# Backend
cd backend
.\.venv\Scripts\python -m pytest tests -q

# Frontend
cd frontend
npm run build
```

Current results: `19 passed` backend tests, `15 passed` frontend UI regression tests; frontend TypeScript check and Vite production build pass. A local Playwright smoke pass also rendered all 14 routes with zero console/page/request errors and completed 9/9 interaction checks (login helpers, notification filters/ack/recipient, irrigation CONFIRM and PLC safety block, crop upload/analysis/verification, device key lifecycle, settings rules/baseline, analytics exports and role gating). The smoke run used an isolated SQLite database, `DEMO_MODE=true` and a raised test-only rate limit; Docker deployment still needs validation on a host with Docker CLI.

The live Firebase/Uppcoder deployment was smoke-checked on 2026-11-28. It passed SPA HTTP deep links (`/`, `/analytics`, `/map`, `/mission-recorder`), production-bundle API URL verification, CORS for the Firebase origin, demo login, authenticated REST reads, WebSocket event delivery, and an image upload followed by retrieval from `/media`. `/map` and `/mission-recorder` are not application routes; unregistered paths now show an explicit “Page not found” screen instead of silently redirecting.

The Field Operations Console redesign has a separate visual verification pass. The visual detector returns `[]`, and the browser audit confirms 14 navigation links, 4 numbered priority sections, 3 ranked advisories, one primary action on the first advisory, no hard-coded `source="demo"` labels, no topbar tagline or clock, mobile width 390px with no horizontal overflow, a reachable advisory slide-over, and zero console/page/request errors on recapture. Rail-text contrast is 4.57:1 and demo-strip contrast is 5.10:1. The assistant smoke answer stays rule-grounded: “this is a rule hold, not a safety interlock.” The finish review closed after two correction rounds with all code findings resolved and no regressions; TYPE, MATERIAL and the ceiling score remain uncertifiable because no approved comp or QUALITY BAR card was supplied and screenshot vision was unavailable in the review harness.

## Operational prerequisites before public exposure

- Terminate TLS at a reverse proxy; do not expose the API or MQTT broker directly.
- Replace `JWT_SECRET`, bootstrap passwords and any broker/PLC credentials.
- Use PostgreSQL with scheduled backups. `scripts/backup.py` supports SQLite online backup and PostgreSQL `pg_dump`; schedule it externally.
- The bundled rate limiter is in-process. Use a shared limiter (for example Redis) when running multiple workers or replicas.
- Uploads use a local directory. Add object storage and malware scanning for multi-node or untrusted-upload deployments.
- SMS, email and push recipients are stored; delivery workers are not wired in this build.
- Schema creation uses `create_all` for initial setup. Introduce migrations before evolving a production database.
- Configure PLC register addresses from the panel drawings. Never hardcode them in firmware-facing UI code.

## Documentation

- `PRODUCT.md` — confirmed product truth, scope and safety constraints.
- `DESIGN.md` — shipped Field Operations Console visual system.
- `.impeccable/design.json` — machine-readable design sidecar.
- `docs/API.md` — authentication, key workflows and response conventions.
- `docs/openapi.json` — generated OpenAPI snapshot.
- `hardware/README.md` — index for integration templates.
- `docs/plans/2026-11-27-progeny-platform.md` — implementation plan.

