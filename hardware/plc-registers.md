# PLC register map contract

The Modbus adapter reads register keys from a JSON file and writes only the `command_register`. Addresses are deployment configuration, never hardcoded in application code or UI components.

## File format

Each key is a register specification:

```json
{
  "voltage": {
    "address": 40010,
    "count": 1,
    "scale": 0.1,
    "description": "Supply voltage in 0.1 V counts"
  }
}
```

The returned value is `first_register * scale`. `count` is used for multi-register values; the current adapter reads the first register only, so map single-register values unless the adapter is extended.

## Required keys

| Key | Meaning | Typical scale |
| --- | --- | --- |
| `command_register` | `1` requests start, `0` requests stop. Written by the backend only. | raw integer |
| `voltage` | Supply voltage. | 0.1 V per count |
| `phase_status` | Phase health code. Agree code values with the panel vendor. | raw integer |
| `current` | Pump current. | 0.01 A per count |
| `inlet_water` | Dry-run permission. | boolean register |
| `flow_rate` | Flow meter. | 0.1 L/min per count |
| `pressure` | Line pressure. | 0.01 bar per count |

Optional state keys used by the dashboard: `pump_state`, `mode`, `active_zone`, `emergency_stop`, `manual_switch_active`, `timer_fallback` and `fault_flags`.

## Safety responsibilities

- The PLC must validate interlocks before energising the pump. A written `1` is a request, not a guarantee.
- Emergency stop and local manual switch are physical/PLC-level authorities. The web app only displays their state.
- Timer fallback is a gateway/PLC behaviour shown in the UI. It must not be simulated by the web app.
- Do not expose a Modbus write path from the browser. Only the backend adapter writes `command_register`.

## Commissioning checklist

1. Copy `hardware/plc_registers.example.json` into the deployment and replace addresses with values from the panel drawings.
2. Set `PLC_REGISTER_MAP` to that file path (for example `hardware/plc_registers.json`).
3. Set `MODBUS_HOST`, `MODBUS_PORT` and `MODBUS_UNIT_ID`.
4. Confirm `/api/system/status` reports `modbus.state = CONNECTED` and the expected mapped register count.
5. Test each interlock with the pump disabled. Confirm an irrigation request returns `409` and no command is written.
6. Confirm a stop request works even when the web app or network is unavailable, using the physical/PLC path.
