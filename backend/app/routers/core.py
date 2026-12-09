"""Farms, fields, devices, telemetry, alerts, settings and system status."""
from datetime import datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..engine.telemetry import ingest, is_offline
from ..events import publish
from ..models import (
    Alert, CalibrationRecord, Crop, CropImage, Device, Farm, Field, IrrigationEvent,
    Production, Recipient, Setting, SoilRecord, Telemetry, utcnow,
)
from ..schemas import CalibrationCreate, DeviceCreate, FarmCreate, FieldCreate, RecipientCreate, SettingUpdate, TelemetryIngest
from ..security import require_role, verify_secret
from ..serializers import audit, many, serialize

router = APIRouter(tags=["core"])
Admin = Annotated[dict, Depends(require_role("administrator"))]
Operator = Annotated[dict, Depends(require_role("technical_operator"))]
Farmer = Annotated[dict, Depends(require_role())]


def _visible_field_ids(db: Session, user: dict) -> list[int]:
    query = db.query(Field.id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    return [row[0] for row in query.all()]


def _scope_field_query(query, column, db: Session, user: dict):
    if user["role"] == "farmer":
        return query.filter(column.in_(_visible_field_ids(db, user)))
    return query


@router.get("/api/farms")
def farms(user: Farmer, db: Session = Depends(get_db)) -> dict:
    rows = db.query(Farm).order_by(Farm.name).all()
    if user["role"] == "farmer" and user.get("farm_id"):
        rows = [row for row in rows if row.id == user["farm_id"]]
    return {"items": many(rows), "source": "database"}


@router.post("/api/farms", status_code=201)
def add_farm(payload: FarmCreate, user: Admin, db: Session = Depends(get_db)) -> dict:
    row = Farm(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "farm.create", row.name, payload.model_dump())
    return serialize(row)


@router.get("/api/fields")
def fields(user: Farmer, db: Session = Depends(get_db), farm_id: int | None = None) -> dict:
    query = db.query(Field)
    if farm_id:
        query = query.filter(Field.farm_id == farm_id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    return {"items": many(query.order_by(Field.code).all()), "source": "database"}


@router.get("/api/fields/{field_id}/profile")
def field_profile(field_id: int, user: Farmer, db: Session = Depends(get_db)) -> dict:
    """360-degree digital identity assembled from persistent records."""
    query = db.query(Field).filter(Field.id == field_id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    field = query.first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")
    soil = db.query(SoilRecord).filter(SoilRecord.field_id == field_id).order_by(SoilRecord.ts).all()
    crops = db.query(Crop).filter(Crop.field_id == field_id).order_by(Crop.created_at.desc()).all()
    events = db.query(IrrigationEvent).filter(IrrigationEvent.field_id == field_id)\
        .order_by(IrrigationEvent.started_at.desc()).limit(100).all()
    production = db.query(Production).filter(Production.field_id == field_id)\
        .order_by(Production.harvest_date.desc()).all()
    alerts = db.query(Alert).filter(Alert.field_id == field_id)\
        .order_by(Alert.created_at.desc()).limit(100).all()
    images = db.query(CropImage).filter(CropImage.field_id == field_id)\
        .order_by(CropImage.created_at.desc()).limit(50).all()
    devices = db.query(Device).filter(Device.field_id == field_id).all()
    return {
        "field": serialize(field),
        "nodes": many(devices),
        "soil": many(soil),
        "crops": many(crops),
        "irrigation": many(events),
        "production": many(production),
        "alerts": many(alerts),
        "images": many(images),
        "totals": {
            "litres": round(sum(event.litres for event in events), 1),
            "kwh": round(sum(event.kwh for event in events), 3),
            "harvest_kg": round(sum(record.quantity_kg for record in production), 1),
        },
        "ph_label": "Indicative only; verify with a calibrated handheld meter.",
        "source": "demo" if any(record.source == "demo" for record in soil) else "database",
    }


@router.post("/api/fields", status_code=201)
def add_field(payload: FieldCreate, user: Admin, db: Session = Depends(get_db)) -> dict:
    if not db.query(Farm).filter(Farm.id == payload.farm_id).first():
        raise HTTPException(status_code=404, detail="Farm not found")
    if db.query(Field).filter(Field.code == payload.code).first():
        raise HTTPException(status_code=409, detail="Field code already exists")
    row = Field(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "field.create", row.code, payload.model_dump())
    return serialize(row)


@router.get("/api/devices")
def devices(user: Farmer, db: Session = Depends(get_db), kind: str | None = None) -> dict:
    query = _scope_field_query(db.query(Device), Device.field_id, db, user)
    if kind:
        query = query.filter(Device.kind == kind)
    rows = query.order_by(Device.device_id).all()
    now = utcnow()
    items = [{**serialize(row), "computed_status": "OFFLINE" if is_offline(row, now) else row.status} for row in rows]
    return {"items": items, "source": "demo" if settings.demo_mode else "database"}


@router.post("/api/devices", status_code=201)
def register_device(payload: DeviceCreate, user: Admin, db: Session = Depends(get_db)) -> dict:
    if db.query(Device).filter(Device.device_id == payload.device_id).first():
        raise HTTPException(status_code=409, detail="Device ID already registered")
    row = Device(**payload.model_dump(), status="AWAITING_CONFIGURATION")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "device.register", row.device_id, payload.model_dump())
    publish({"type": "device", "device_id": row.device_id, "status": row.status})
    return serialize(row)


@router.patch("/api/devices/{device_id}")
def update_device(device_id: str, payload: dict, user: Operator, db: Session = Depends(get_db)) -> dict:
    row = db.query(Device).filter(Device.device_id == device_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Device not found")
    for key in ("label", "field_id", "zone_id", "capabilities", "config"):
        if key in payload:
            setattr(row, key, payload[key])
    db.commit()
    audit(db, user["email"], "device.update", device_id, payload)
    return serialize(row)


@router.post("/api/devices/{device_id}/credentials")
def device_credentials(device_id: str, user: Admin, db: Session = Depends(get_db)) -> dict:
    """Issue a device-specific API key (shown once; only its hash is stored)."""
    import secrets
    from ..security import hash_secret
    row = db.query(Device).filter(Device.device_id == device_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Device not found")
    key = f"progeny_{secrets.token_urlsafe(24)}"
    row.api_key_hash = hash_secret(key)
    db.commit()
    audit(db, user["email"], "device.credential", device_id, {})
    return {"device_id": device_id, "api_key": key, "note": "Store this key in the device firmware; it cannot be retrieved again."}


@router.get("/api/devices/health")
def device_health(user: Farmer, db: Session = Depends(get_db)) -> dict:
    rows = _scope_field_query(db.query(Device), Device.field_id, db, user).all()
    return {
        "items": [{
            "device_id": row.device_id, "kind": row.kind, "status": row.status,
            "computed_status": "OFFLINE" if is_offline(row) else row.status,
            "last_seen": row.last_seen.isoformat() + "Z" if row.last_seen else None,
            "battery_voltage": row.battery_voltage, "rssi": row.rssi,
        } for row in rows],
        "source": "demo" if settings.demo_mode else "database",
    }


@router.get("/api/telemetry/latest")
def telemetry_latest(user: Farmer, db: Session = Depends(get_db),
                     device_id: str | None = None, field_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(Telemetry), Telemetry.field_id, db, user)
    if device_id:
        query = query.filter(Telemetry.device_id == device_id)
    if field_id:
        query = query.filter(Telemetry.field_id == field_id)
    rows = query.order_by(Telemetry.ts.desc()).limit(200).all()
    latest: dict[str, dict] = {}
    for row in rows:
        latest.setdefault(row.device_id, serialize(row))
    return {"items": list(latest.values()), "source": "demo" if settings.demo_mode else "database"}


@router.get("/api/telemetry/history")
def telemetry_history(
    user: Farmer,
    db: Session = Depends(get_db),
    device_id: str = "NODE-001",
    hours: int = Query(default=72, ge=1, le=8760),
) -> dict:
    since = utcnow() - timedelta(hours=hours)
    query = _scope_field_query(db.query(Telemetry), Telemetry.field_id, db, user)
    rows = query.filter(Telemetry.device_id == device_id, Telemetry.ts >= since)\
        .order_by(Telemetry.ts).all()
    return {"items": many(rows), "count": len(rows), "source": "demo" if settings.demo_mode else "hardware/database"}


@router.post("/api/telemetry", status_code=201)
def ingest_telemetry(
    payload: TelemetryIngest,
    user: Farmer,
    x_device_key: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
) -> dict:
    device = db.query(Device).filter(Device.device_id == payload.device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Unregistered device; register it before ingestion")
    if device.api_key_hash:
        if not x_device_key or not verify_secret(x_device_key, device.api_key_hash):
            raise HTTPException(status_code=401, detail="Invalid device credential")
    try:
        row = ingest(db, payload.model_dump(), source="hardware")
    except (ValueError, ValidationError, LookupError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    event = {"type": "telemetry", "device_id": row.device_id, "field_id": row.field_id, "source": "hardware"}
    publish(event)
    return {**serialize(row), "accepted": True}


@router.get("/api/alerts")
def alerts(
    user: Farmer,
    db: Session = Depends(get_db),
    category: str | None = None,
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> dict:
    query = _scope_field_query(db.query(Alert), Alert.field_id, db, user)
    if category:
        query = query.filter(Alert.category == category)
    if status:
        query = query.filter(Alert.status == status)
    rows = query.order_by(Alert.created_at.desc()).limit(limit).all()
    return {"items": many(rows), "source": "demo" if settings.demo_mode else "database"}


@router.post("/api/alerts/acknowledge")
def acknowledge(payload: dict, user: Farmer, db: Session = Depends(get_db)) -> dict:
    from ..schemas import AlertAcknowledge
    data = AlertAcknowledge(**{key: payload[key] for key in ("by",) if key in payload})
    row = db.query(Alert).filter(Alert.id == payload.get("id")).first()
    if not row:
        raise HTTPException(status_code=404, detail="Alert not found")
    if user["role"] == "farmer" and row.field_id not in _visible_field_ids(db, user):
        raise HTTPException(status_code=404, detail="Alert not found")
    row.status = "acknowledged"
    row.acknowledged_by = data.by
    row.acknowledged_at = utcnow()
    db.commit()
    publish({"type": "alert_acknowledged", "id": row.id})
    return serialize(row)


@router.get("/api/recipients")
def recipients(user: Admin, db: Session = Depends(get_db)) -> dict:
    return {"items": many(db.query(Recipient).order_by(Recipient.name).all())}


@router.post("/api/recipients", status_code=201)
def add_recipient(payload: RecipientCreate, user: Admin, db: Session = Depends(get_db)) -> dict:
    row = Recipient(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "recipient.create", row.name, payload.model_dump())
    return serialize(row)


@router.get("/api/calibration/{device_id}")
def calibration(device_id: str, user: Farmer, db: Session = Depends(get_db)) -> dict:
    rows = db.query(CalibrationRecord).filter(CalibrationRecord.device_id == device_id).order_by(CalibrationRecord.created_at.desc()).all()
    return {"items": many(rows)}


@router.post("/api/calibration", status_code=201)
def add_calibration(payload: CalibrationCreate, user: Operator, db: Session = Depends(get_db)) -> dict:
    row = CalibrationRecord(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "calibration.create", row.device_id, payload.model_dump())
    return serialize(row)


@router.get("/api/settings")
def get_settings(user: Admin, db: Session = Depends(get_db)) -> dict:
    return {"items": {row.key: row.value for row in db.query(Setting).all()}}


@router.put("/api/settings/{key}")
def put_setting(key: str, payload: SettingUpdate, user: Admin, db: Session = Depends(get_db)) -> dict:
    row = db.query(Setting).filter(Setting.key == key).first()
    if not row:
        row = Setting(key=key, value={})
        db.add(row)
    row.value = payload.value
    db.commit()
    audit(db, user["email"], "setting.update", key, payload.value)
    return serialize(row)


@router.get("/api/system/status")
def system_status(user: Farmer, db: Session = Depends(get_db)) -> dict:
    from ..hardware.registry import status as adapter_status
    return {
        "demo_mode": settings.demo_mode,
        "source": "demo" if settings.demo_mode else "hardware",
        "connections": adapter_status(),
        "database": settings.database_url.split("://")[0],
        "server_time": utcnow().isoformat() + "Z",
        "telemetry_schema": "1.0",
    }
