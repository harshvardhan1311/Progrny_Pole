# MQTT topic conventions

Prefix: `MQTT_TOPIC_PREFIX` (default `progeny/v1`). All topics are lowercase and use `/` separators.

| Direction | Topic | Payload |
| --- | --- | --- |
| Gateway -> Progeny | `<prefix>/telemetry/<device_id>` | Telemetry object from `payload-examples.json`. |
| Gateway -> Progeny | `<prefix>/events/<event_name>` | Raw event object; forwarded to WebSocket subscribers as `raw_event`. |
| Progeny -> PLC gateway | `<prefix>/commands/irrigation/<zone_id>` | Irrigation command object. |
| Progeny -> PLC gateway | `<prefix>/state/plc` | `{"request":"read_state"}`. |

## Bridge behaviour

- The bridge subscribes to `<prefix>/telemetry/+` and `<prefix>/events/#` only after a successful connection.
- Published commands use QoS 1.
- Telemetry is validated by the same ingestion engine as `POST /api/telemetry`. Invalid messages are logged and rejected; they are not stored.
- Ingested hardware telemetry is labelled `source="hardware"`. Demo-generated readings are labelled `source="demo"` and never arrive through MQTT.
- `AWAITING_CONFIGURATION`, `CONNECTING`, `CONNECTED`, `DISCONNECTED` and `UNAVAILABLE` are the documented connection states. A missing broker host must remain `AWAITING_CONFIGURATION`.

## Gateway checklist

1. Create a device record for each node with its exact `device_id`.
2. Issue a device key if the gateway will also use `POST /api/telemetry`; store it securely on the device.
3. Configure broker TLS and credentials. Do not put broker passwords in firmware or the dashboard.
4. Publish one telemetry message per reading batch. Use UTC ISO-8601 timestamps.
5. Confirm the PLC gateway subscribes to command topics and performs final interlock validation locally.
6. Verify that radio/timer fallback state is reported by the gateway when connectivity is lost; the web app displays it but does not activate it.
