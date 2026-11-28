# Adapter configuration and commissioning

All integrations are optional. The application starts without them and reports truthful states instead of inventing connections.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `MQTT_HOST` | unset | Empty means `AWAITING_CONFIGURATION`. |
| `MQTT_PORT` | `1883` | Use `8883` with TLS at the broker. |
| `MQTT_USERNAME`, `MQTT_PASSWORD` | unset | Broker credentials; never place these in frontend code. |
| `MQTT_TOPIC_PREFIX` | `progeny/v1` | Must match gateway configuration. |
| `MODBUS_HOST` | unset | Empty means no connection attempt. |
| `MODBUS_PORT` | `502` | Modbus TCP. |
| `MODBUS_UNIT_ID` | `1` | PLC unit/slave id. |
| `PLC_REGISTER_MAP` | `hardware/plc_registers.example.json` | Relative to the backend root when not absolute. |
| `MODEL_INFERENCE_URL` | unset | Optional crop-image model endpoint. |
| `SMS_GATEWAY_URL` | unset | Reserved for delivery wiring; recipients are stored only. |

Optional Python packages `paho-mqtt` and `pymodbus` are listed in `backend/requirements.txt`. Missing packages are reported as `UNAVAILABLE`, not silently replaced with simulation.

## Connection states

| State | Meaning |
| --- | --- |
| `AWAITING_CONFIGURATION` | Required host/path is not configured. No connection attempted. |
| `CONFIGURED` | A register map is loaded, but no host was supplied. |
| `CONNECTING` | MQTT client started; connection not yet confirmed. |
| `CONNECTED` | Live transport confirmed. |
| `DISCONNECTED` | Configuration exists but connection failed or dropped. |
| `UNAVAILABLE` | Required optional dependency is missing. |

The status page and device page show these states directly. Demo mode never changes them to `CONNECTED`.

## Commissioning order

1. Disable demo mode: `DEMO_MODE=false`.
2. Configure TLS, secrets and firewall rules for the broker and PostgreSQL.
3. Register farms, fields and devices; issue device keys where REST ingestion is used.
4. Configure MQTT and verify telemetry appears with `source="hardware"`.
5. Configure the Modbus register map and verify PLC state readback.
6. Test irrigation start/stop with an operator account and confirm PLC interlocks still have final authority.
7. Test offline/radio fallback behaviour at the gateway. The dashboard should display timer fallback without claiming to control it.
8. Configure scheduled backups and verify a restore into a non-production database.

## What this build does not wire

- No SMS, email or push delivery worker; the recipient register is storage only.
- No image model by default; analysis returns `MODEL_UNAVAILABLE`.
- No cloud object storage; uploads use `UPLOAD_DIR`.
- No shared rate-limit store; the in-process limiter is single-worker only.
