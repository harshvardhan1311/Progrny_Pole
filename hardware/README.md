# Hardware integration templates

These files describe how field gateways and the PLC should talk to the Progeny API. They are templates: addresses, broker credentials and topic prefixes must be set for the actual installation.

**Safety rule:** the web application and its adapters only request a pump state change. The PLC independently enforces low voltage, phase loss, overload, dry run, abnormal flow, emergency stop and local manual switch. Never move these checks into the web tier.

| File | Purpose |
| --- | --- |
| `mqtt-topics.md` | Topic layout, QoS and connection-state conventions. |
| `payload-examples.json` | Example telemetry, command, PLC state, weather and intrusion payloads. Numeric values are schema examples, not readings. |
| `plc-registers.md` | Register-map contract, scaling and commissioning checklist. |
| `plc_registers.example.json` | Example Modbus register map. Copy and edit for the installed panel. |
| `adapter-config.md` | Environment configuration and commissioning checklist. |

The backend loads its default register map from `backend/hardware/plc_registers.example.json`. The same example is kept here as the deployment-facing template. Set `PLC_REGISTER_MAP` to the edited file path when commissioning.
