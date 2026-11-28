# Project Progeny API

The live contract is available at `/docs` and `/openapi.json`. `docs/openapi.json` is a generated snapshot of the same schema.

## Base URL and authentication

- Local development: `http://localhost:8000`
- Docker frontend proxy: `http://localhost:8080` (the SPA calls relative `/api` paths)
- Bearer token: `Authorization: Bearer <token>`
- WebSocket: `/ws?token=<token>`

Roles are hierarchical: `farmer` < `technical_operator` < `administrator`. Endpoints that create farms, fields, device keys or recipients require administrator access. Irrigation commands and image verification require operator access.

Obtain a token:

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@progeny.local","password":"DemoPass123!"}'
```

## Endpoint groups

| Group | Endpoints |
| --- | --- |
| Auth | `/api/auth/login`, `/api/auth/me`, `/api/auth/password` |
| Farms & fields | `/api/farms`, `/api/fields`, `/api/fields/{field_id}/profile` |
| Devices | `/api/devices`, `/api/devices/health`, `/api/devices/{device_id}`, `/api/devices/{device_id}/credentials` |
| Telemetry | `/api/telemetry`, `/api/telemetry/latest`, `/api/telemetry/history`, `/api/calibration` |
| Irrigation | `/api/irrigation/status`, `/api/irrigation/zones`, `/api/irrigation/recommendations`, `/api/irrigation/command`, `/api/irrigation/history`, `/api/irrigation/faults`, `/api/irrigation/demo/fault` |
| Crop health | `/api/crop-health`, `/api/crop-health/risk`, `/api/crop-images`, `/api/crop-images/{image_id}/analyze`, `/api/crop-images/{image_id}/verify` |
| Crops & production | `/api/crops`, `/api/crops/{crop_id}`, `/api/production`, `/api/recommendations/evaluate` |
| Soil & identity | `/api/fields/{field_id}/profile`, `/api/calibration` |
| Jeevamrit | `/api/jeevamrit/batches`, `/api/jeevamrit/test`, `/api/jeevamrit/tests/{batch_id}` |
| Weather & intrusion | `/api/weather`, `/api/intrusion/events`, `/api/intrusion/{event_id}/acknowledge` |
| Alerts & recipients | `/api/alerts`, `/api/alerts/acknowledge`, `/api/recipients` |
| Analytics & exports | `/api/analytics/summary`, `/api/analytics/series`, `/api/analytics/irrigation/comparison`, `/api/analytics/export.csv`, `/api/analytics/report.pdf` |
| System | `/health`, `/api/system/status` |

## Key workflows

### Telemetry ingestion

`POST /api/telemetry` accepts schema version `1.x`. Missing optional sensors are accepted and stored as `null`. Values in examples are schema samples, not readings.

```json
{
  "schema_version": "1.0",
  "device_id": "NODE-002",
  "field_id": 2,
  "timestamp": "2026-11-28T06:00:00Z",
  "measurements": {
    "soil_moisture": 27.4,
    "soil_ph": 6.5,
    "temperature": 24.1,
    "humidity": 68
  },
  "battery_voltage": 3.91,
  "rssi": -67
}
```

If the device has an issued credential, include `X-Device-Key: <key>`. Credentials are shown once and stored only as salted hashes.

MQTT telemetry uses the same payload on `<MQTT_TOPIC_PREFIX>/telemetry/<device_id>`; the bridge ingests it with `source="hardware"`.

### Irrigation request

```bash
curl -X POST http://localhost:8000/api/irrigation/command \
  -H 'Authorization: Bearer <token>' \
  -H 'Content-Type: application/json' \
  -d '{
    "zone_id": 1,
    "action": "start",
    "mode": "automatic",
    "requested_duration_min": 30,
    "confirmation": "CONFIRM",
    "reason": "Moisture below threshold"
  }'
```

- `confirmation` must be `CONFIRM`; other values are rejected by validation.
- A PLC safety block returns `409` with the rule explanation. The web app cannot override it.
- With no MQTT/Modbus transport configured, delivery is reported as `transport: "demo_only"` (or an unconfigured transport state); this is not a physical command.
- `POST /api/irrigation/demo/fault` injects faults only while `DEMO_MODE=true`.

### Crop image analysis and verification

Upload JPEG, PNG or WebP up to 12 MB as multipart form data to `POST /api/crop-images`.

- Without `MODEL_INFERENCE_URL`, analysis returns `model_status: "MODEL_UNAVAILABLE"`.
- `POST /api/crop-images/{image_id}/verify` records an authorized reviewer decision. It never invents a diagnosis.
- Weather risk from `GET /api/crop-health/risk` is rule-based and returned as risk, not confirmation.

### Reports and exports

- `GET /api/analytics/export.csv?kind=water|energy|alerts|soil`
- `GET /api/analytics/report.pdf`

The irrigation comparison endpoint reports `status: "PROJECT_TARGET"` until `timer_baseline` is configured from measured litres.

## Response conventions

- List endpoints return `{ "items": [...] }`, often with a `source` field.
- `source` values include `demo`, `hardware`, `operator`, `rule` and `manual`. The UI renders provenance as a badge.
- Unknown IDs return `404`; validation failures return `422`; authentication failures return `401`; RBAC failures return `403`; PLC safety blocks return `409`; rate-limit breaches return `429`.
- Rate-limited responses include `Retry-After`; successful API responses include `X-RateLimit-Limit` and `X-RateLimit-Remaining`.
- The limiter keys on the client IP. Behind a trusted reverse proxy, set `TRUST_PROXY_HEADERS=true` so `X-Forwarded-For` is used; otherwise it is ignored.

## WebSocket events

Connect to `/ws?token=<token>`. Events are JSON objects with a `type` field such as `telemetry`, `alert`, `irrigation`, `connection`, `raw_event` and `ping`. The `ping` event is a 20-second keepalive and does not represent hardware activity.

## Out of scope

The API does not provide yield forecasts, image-only disease diagnoses, certified pH results, SMS/email/push delivery confirmation, or a hardware connection claim in demo mode.
