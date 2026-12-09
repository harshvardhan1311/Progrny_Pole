"""Telemetry validation, normalization and anomaly detection."""
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from ..config import settings
from ..models import Alert, Device, SoilRecord, Telemetry, utcnow

OPTIONAL_FIELDS = (
    "soil_moisture", "soil_ph", "temperature", "humidity",
    "light_intensity", "battery_voltage", "rssi",
)


def normalize(payload: dict) -> dict:
    """Accept nodes with different sensor sets; missing sensors stay null."""
    measurements = payload.get("measurements") or {}
    if not isinstance(measurements, dict):
        raise ValueError("measurements must be an object")
    result = {field: measurements.get(field) for field in OPTIONAL_FIELDS[:5]}
    result["battery_voltage"] = payload.get("battery_voltage")
    result["rssi"] = payload.get("rssi")
    ts = payload.get("timestamp") or payload.get("ts")
    result["timestamp"] = _as_utc(ts) if ts else utcnow()
    result["raw"] = _json_safe(payload)
    return result


def _json_safe(value: Any) -> Any:
    """Pydantic turns ISO timestamps into datetime objects; JSON columns need primitives."""
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    return value


def _as_utc(value) -> datetime:
    if isinstance(value, datetime):
        return value.replace(tzinfo=None) if value.tzinfo else value
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).replace(tzinfo=None)


def anomalies(values: dict) -> list[dict]:
    """Return human-readable warnings; never invent a reading."""
    found: list[dict] = []
    moisture, ph = values.get("soil_moisture"), values.get("soil_ph")
    battery, rssi = values.get("battery_voltage"), values.get("rssi")
    if moisture is not None and moisture < 10:
        found.append({"code": "LOW_MOISTURE", "severity": "warning", "message": f"Soil moisture very low ({moisture:.1f}%)."})
    if ph is not None and not 5.5 <= ph <= 8.5:
        found.append({"code": "PH_OUT_OF_BAND", "severity": "info", "message": f"Indicative pH {ph:.2f} outside typical band; verify with handheld meter."})
    if battery is not None and battery < 3.4:
        found.append({"code": "LOW_BATTERY", "severity": "warning", "message": f"Node battery low ({battery:.2f} V)."})
    if rssi is not None and rssi < -100:
        found.append({"code": "WEAK_RADIO", "severity": "warning", "message": f"Weak LoRa signal ({rssi:.0f} dBm)."})
    if all(values.get(k) is None for k in OPTIONAL_FIELDS[:5]):
        found.append({"code": "NO_SENSORS", "severity": "info", "message": "Packet contained no sensor measurements."})
    return found


def is_offline(device: Device, now: datetime | None = None) -> bool:
    if device.kind != "node":
        return False
    now = now or utcnow()
    if device.last_seen is None:
        return True
    return (now - device.last_seen).total_seconds() > settings.offline_node_seconds


def ingest(db: Session, payload: dict, source: str = "hardware") -> Telemetry:
    values = normalize(payload)
    device_id = str(payload["device_id"])
    device = db.query(Device).filter(Device.device_id == device_id).first()
    if not device:
        raise LookupError(f"Unregistered device: {device_id}")
    row = Telemetry(
        device_id=device_id,
        field_id=payload.get("field_id") or device.field_id,
        ts=values["timestamp"],
        soil_moisture=values["soil_moisture"],
        soil_ph=values["soil_ph"],
        temperature=values["temperature"],
        humidity=values["humidity"],
        light_intensity=values["light_intensity"],
        battery_voltage=values["battery_voltage"],
        rssi=values["rssi"],
        source=source,
        raw=values["raw"],
    )
    db.add(row)
    if row.field_id:
        db.add(SoilRecord(
            field_id=row.field_id, ts=row.ts, moisture=row.soil_moisture, ph=row.soil_ph,
            temperature=row.temperature, humidity=row.humidity, source=source,
        ))
    device.last_seen = row.ts
    device.status = "ONLINE"
    if row.battery_voltage is not None:
        device.battery_voltage = row.battery_voltage
    if row.rssi is not None:
        device.rssi = row.rssi
    for warning in anomalies(values):
        db.add(Alert(
            created_at=row.ts, category=warning["code"], severity=warning["severity"],
            title=warning["code"].replace("_", " ").title(), message=warning["message"],
            field_id=row.field_id, device_id=device_id, source=source,
        ))
    db.commit()
    db.refresh(row)
    return row
