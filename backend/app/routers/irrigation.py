"""Irrigation control, PLC status, faults and audit trail."""
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..engine.irrigation import evaluate_irrigation, kwh_per_m3, water_saving_pct
from ..events import publish
from ..hardware.registry import mqtt, modbus
from ..models import Alert, Device, IrrigationEvent, IrrigationZone, PlcFault, PlcState, Telemetry, utcnow
from ..schemas import IrrigationCommand, ZoneCreate
from ..security import require_role
from ..serializers import audit, many, serialize

router = APIRouter(prefix="/api/irrigation", tags=["irrigation"])
Admin = Annotated[dict, Depends(require_role("administrator"))]
Operator = Annotated[dict, Depends(require_role("technical_operator"))]
Farmer = Annotated[dict, Depends(require_role())]


def _plc(db: Session) -> PlcState:
    row = db.query(PlcState).first()
    if not row:
        row = PlcState()
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def _latest_moisture(db: Session, field_id: int) -> float | None:
    row = db.query(Telemetry).filter(Telemetry.field_id == field_id, Telemetry.soil_moisture.is_not(None))\
        .order_by(Telemetry.ts.desc()).first()
    return row.soil_moisture if row else None


def _context(db: Session, zone: IrrigationZone, minutes: int = 30, manual: bool = False) -> dict:
    plc = _plc(db)
    last = db.query(IrrigationEvent).filter(IrrigationEvent.zone_id == zone.id,
                                            IrrigationEvent.status == "completed")\
        .order_by(IrrigationEvent.ended_at.desc()).first()
    gateway = db.query(Device).filter(Device.kind == "gateway").first()
    return evaluate_irrigation(
        zone=serialize(zone), moisture=_latest_moisture(db, zone.field_id),
        plc=serialize(plc), last_end=last.ended_at if last else None,
        now=utcnow(),
        gateway_online=bool(gateway and gateway.status == "ONLINE") or settings.demo_mode,
        requested_duration_min=minutes, manual=manual,
    )


@router.get("/zones")
def zones(user: Farmer, db: Session = Depends(get_db)) -> dict:
    return {"items": many(db.query(IrrigationZone).order_by(IrrigationZone.priority).all())}


@router.post("/zones", status_code=201)
def create_zone(payload: ZoneCreate, user: Admin, db: Session = Depends(get_db)) -> dict:
    row = IrrigationZone(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "zone.create", row.name, payload.model_dump())
    return serialize(row)


@router.patch("/zones/{zone_id}")
def update_zone(zone_id: int, payload: dict, user: Admin, db: Session = Depends(get_db)) -> dict:
    row = db.query(IrrigationZone).filter(IrrigationZone.id == zone_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Zone not found")
    allowed = {"name", "valve_ref", "crop", "moisture_threshold", "target_moisture",
               "max_duration_min", "cooldown_min", "priority", "schedule", "enabled"}
    for key in allowed & payload.keys():
        setattr(row, key, payload[key])
    if row.target_moisture <= row.moisture_threshold:
        db.rollback()
        raise HTTPException(status_code=422, detail="Target moisture must exceed threshold")
    db.commit()
    audit(db, user["email"], "zone.update", str(zone_id), payload)
    return serialize(row)


@router.get("/status")
def status(user: Farmer, db: Session = Depends(get_db)) -> dict:
    plc = _plc(db)
    return {
        **serialize(plc),
        "timer_fallback_active": plc.timer_fallback,
        "plc_authority": True,
        "web_app_can_bypass_interlocks": False,
        "connections": {"mqtt": mqtt.status(), "modbus": modbus.status()},
        "source": "demo" if settings.demo_mode else "hardware",
    }


@router.get("/recommendations")
def recommendations(user: Farmer, db: Session = Depends(get_db)) -> dict:
    return {"items": [{"zone": serialize(zone), "decision": _context(db, zone)}
                      for zone in db.query(IrrigationZone).all()]}


@router.post("/command")
def command(payload: IrrigationCommand, user: Operator, db: Session = Depends(get_db)) -> dict:
    zone = db.query(IrrigationZone).filter(IrrigationZone.id == payload.zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail="Irrigation zone not found")
    plc = _plc(db)
    decision = _context(db, zone, payload.requested_duration_min, manual=payload.mode == "manual")
    if payload.action == "stop":
        decision = {**decision, "allow": True, "reason": "Stop request forwarded; PLC always accepts a stop."}
    if not decision["allow"]:
        audit(db, user["email"], "irrigation.command", zone.name, payload.model_dump(), "blocked")
        raise HTTPException(status_code=409, detail=decision["reason"])
    delivery = {"delivered": False, "transport": "none"}
    if mqtt.connected:
        delivery = mqtt.send_irrigation_command(payload.model_dump())
        delivery["transport"] = "mqtt"
    elif modbus.client is not None:
        delivery = modbus.send_irrigation_command(payload.model_dump())
        delivery["transport"] = "modbus"
    elif settings.demo_mode:
        delivery = {"delivered": False, "transport": "demo_only",
                    "note": "No hardware gateway connected; simulated for demonstration only."}
    else:
        raise HTTPException(status_code=503, detail="No connected PLC gateway. Command was not sent.")
    ref = f"CMD-{utcnow().strftime('%Y%m%d%H%M%S')}-{zone.id}"
    if payload.action == "start":
        db.add(IrrigationEvent(
            zone_id=zone.id, field_id=zone.field_id, started_at=utcnow(), mode=payload.mode,
            status="running", reason=payload.reason or decision["reason"],
            source="demo" if delivery["transport"] == "demo_only" else "hardware", command_ref=ref,
        ))
        if delivery["transport"] == "demo_only":
            plc.pump_state = "ON"
            plc.active_zone = zone.name
            plc.flow_rate = 12.4
            plc.pressure = 2.1
    else:
        event = db.query(IrrigationEvent).filter(IrrigationEvent.zone_id == zone.id,
                                                 IrrigationEvent.status == "running").order_by(IrrigationEvent.started_at.desc()).first()
        if event:
            now = utcnow()
            event.ended_at = now
            event.duration_s = int((now - event.started_at).total_seconds())
            event.status = "completed"
            if event.source == "demo":
                event.litres = round(event.duration_s / 60 * 12.4, 1)
                event.kwh = round(event.litres / 1000 * 0.42, 3)
        plc.pump_state = "OFF"
        plc.active_zone = None
        plc.flow_rate = 0
        plc.pressure = 0
    plc.updated_at = utcnow()
    db.commit()
    audit(db, user["email"], "irrigation.command", zone.name, {**payload.model_dump(), "decision": decision}, delivery["transport"])
    publish({"type": "irrigation", "zone_id": zone.id, "action": payload.action, "source": delivery["transport"]})
    return {"command_ref": ref, "decision": decision, "delivery": delivery, "plc_authority": True}


@router.get("/history")
def history(user: Farmer, db: Session = Depends(get_db), days: int = 7) -> dict:
    rows = db.query(IrrigationEvent).filter(IrrigationEvent.started_at >= utcnow() - timedelta(days=days))\
        .order_by(IrrigationEvent.started_at.desc()).all()
    return {"items": many(rows), "source": "demo" if settings.demo_mode else "hardware"}


@router.get("/faults")
def faults(user: Farmer, db: Session = Depends(get_db)) -> dict:
    return {"items": many(db.query(PlcFault).order_by(PlcFault.created_at.desc()).all())}


@router.post("/demo/fault")
def demo_fault(payload: dict, user: Admin, db: Session = Depends(get_db)) -> dict:
    """Fault injection for training and demonstrations. Only available in demo mode."""
    if not settings.demo_mode:
        raise HTTPException(status_code=403, detail="Fault injection is only available in DEMO MODE")
    code = payload.get("code")
    if code not in {"low_voltage", "phase_loss", "overload", "dry_run", "abnormal_flow", "clear"}:
        raise HTTPException(status_code=422, detail="Unknown fault code")
    plc = _plc(db)
    if code == "clear":
        plc.fault_flags = {key: False for key in plc.fault_flags}
    else:
        plc.fault_flags = {**plc.fault_flags, code: True}
        db.add(PlcFault(code=code, severity="critical", message=f"Demo injected fault: {code}", source="demo"))
        db.add(Alert(category=code.upper(), severity="critical", title=code.replace("_", " ").title(),
                     message=f"Demo fault injection: {code}; PLC would stop the pump.", source="demo"))
    db.commit()
    audit(db, user["email"], "demo.fault", code, payload)
    publish({"type": "plc_fault", "code": code})
    return serialize(plc)
