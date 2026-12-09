"""Deterministic demo data generator.

Everything produced here is tagged source='demo'. It is never presented as a real
sensor reading, verification result, harvest record or hardware connection.
"""
from datetime import timedelta
import random

from sqlalchemy.orm import Session

from .engine.disease import assess_risk
from .models import (
    Alert, CalibrationRecord, Crop, CropImage, Device, Farm, Field, IntrusionEvent,
    IrrigationEvent, IrrigationZone, JeevamritBatch, JeevamritTest, PlcFault, PlcState,
    Production, Recipient, Setting, SoilRecord, Telemetry, User, WeatherObservation, utcnow,
)
from .security import hash_secret

rng = random.Random(20261127)
DEMO_PASSWORD = "DemoPass123!"


def _users(db: Session, farm: Farm) -> None:
    for email, name, role in (
        ("admin@progeny.local", "Farm Administrator", "administrator"),
        ("farmer@progeny.local", "Farmer", "farmer"),
        ("operator@progeny.local", "Technical Operator", "technical_operator"),
    ):
        if not db.query(User).filter(User.email == email).first():
            db.add(User(email=email, name=name, role=role, password_hash=hash_secret(DEMO_PASSWORD), farm_id=farm.id))


def _infrastructure(db: Session, fields: list[Field]) -> list[IrrigationZone]:
    devices = [
        ("NODE-001", "node", "Orchard soil pole", fields[0].id, 1, ["moisture", "ph", "temperature", "humidity", "camera", "pir"]),
        ("NODE-002", "node", "Wheat bed soil pole", fields[1].id, 2, ["moisture", "temperature", "humidity"]),
        ("NODE-003", "node", "Vegetable plot pole", fields[2].id, 3, ["moisture", "temperature"]),
        ("GW-001", "gateway", "LoRa gateway", fields[0].id, None, ["lora", "sms"]),
        ("PLC-001", "plc", "Pump-house PLC", fields[0].id, None, ["pump", "valves", "protection"]),
        ("METER-001", "meter", "Energy and flow meters", fields[0].id, None, ["energy", "flow", "pressure"]),
        ("CAM-001", "camera", "Field camera", fields[0].id, None, ["image"]),
        ("TESTER-001", "tester", "Jeevamrit bench CO2 tester", None, None, ["co2"]),
    ]
    for device_id, kind, label, field_id, zone_id, capabilities in devices:
        if db.query(Device).filter(Device.device_id == device_id).first():
            continue
        device = Device(
            device_id=device_id, kind=kind, label=label, field_id=field_id, zone_id=zone_id,
            capabilities={cap: True for cap in capabilities}, config={},
        )
        device.status = "OFFLINE" if device_id == "NODE-003" else (
            "AWAITING_CONFIGURATION" if kind in {"plc", "meter", "tester", "gateway"} else "ONLINE"
        )
        device.last_seen = utcnow() - (timedelta(hours=2) if device_id == "NODE-003" else timedelta(minutes=2))
        device.battery_voltage = 3.92 if kind == "node" else None
        device.rssi = -78 if kind == "node" else None
        db.add(device)
    zones = [
        IrrigationZone(field_id=fields[0].id, name="Zone A", valve_ref="V-A", crop="Apple",
                       moisture_threshold=32, target_moisture=48, max_duration_min=60, cooldown_min=180, priority=1),
        IrrigationZone(field_id=fields[1].id, name="Zone B", valve_ref="V-B", crop="Wheat",
                       moisture_threshold=30, target_moisture=45, max_duration_min=45, cooldown_min=240, priority=2),
        IrrigationZone(field_id=fields[2].id, name="Zone C", valve_ref="V-C", crop="Tomato",
                       moisture_threshold=35, target_moisture=55, max_duration_min=30, cooldown_min=120, priority=3),
    ]
    for zone in zones:
        if not db.query(IrrigationZone).filter(IrrigationZone.field_id == zone.field_id, IrrigationZone.name == zone.name).first():
            db.add(zone)
    if not db.query(PlcState).first():
        db.add(PlcState(
            pump_state="OFF", mode="automatic", voltage=218.0, phase_status="OK", current=0.0,
            inlet_water=True, flow_rate=0.0, pressure=0.0, active_zone=None,
            fault_flags={"low_voltage": False, "phase_loss": False, "overload": False, "dry_run": False, "abnormal_flow": False},
            timer_fallback=False, emergency_stop=False, manual_switch_active=False, source="demo",
        ))
    db.flush()
    return db.query(IrrigationZone).order_by(IrrigationZone.id).all()


def _history(db: Session, fields: list[Field], zones: list[IrrigationZone]) -> None:
    now = utcnow()
    if db.query(Telemetry).filter(Telemetry.source == "demo").count() == 0:
        for hours_ago in range(24 * 7, -1, -3):
            ts = now - timedelta(hours=hours_ago)
            for index, field in enumerate(fields[:3]):
                device_id = f"NODE-{index + 1:03d}"
                moisture = 28 + 9 * (1 + __import__("math").sin(hours_ago / 16 + index)) + rng.uniform(-2, 2)
                moisture = round(max(8, min(85, moisture)), 1)
                row = Telemetry(
                    device_id=device_id, field_id=field.id, ts=ts,
                    soil_moisture=moisture,
                    soil_ph=round(6.5 + index * 0.2 + rng.uniform(-0.2, 0.2), 2),
                    temperature=round(17 + 8 * __import__("math").sin(hours_ago / 24) + rng.uniform(-1, 1), 1),
                    humidity=round(63 + rng.uniform(-6, 10), 1),
                    light_intensity=round(max(0, 900 * __import__("math").sin((hours_ago % 24) / 24 * 3.14))),
                    battery_voltage=round(3.7 + rng.uniform(0, 0.25), 2), rssi=round(rng.uniform(-95, -65)),
                    source="demo", raw={"generator": "progeny.demo.v1"},
                )
                db.add(row)
                db.add(SoilRecord(field_id=field.id, ts=ts, moisture=row.soil_moisture, ph=row.soil_ph,
                                  temperature=row.temperature, humidity=row.humidity,
                                  source="demo", ph_verification="indicative"))
    for offset in range(0, 14):
        day = now - timedelta(days=offset)
        db.add(WeatherObservation(field_id=fields[0].id, ts=day, temperature=round(18 + rng.uniform(-4, 9), 1),
                                  humidity=round(70 + rng.uniform(-15, 20), 1),
                                  rainfall_mm=round(rng.choice([0, 0, 0, 1.2, 4.5]), 1),
                                  wind_kph=round(rng.uniform(2, 18), 1),
                                  leaf_wetness_hours=round(rng.uniform(0, 10), 1), source="demo"))
    if db.query(IrrigationEvent).filter(IrrigationEvent.source == "demo").count() == 0:
        for zone in zones:
            for day in (1, 3, 5, 7, 9):
                start = now - timedelta(days=day, hours=-8)
                litres = round(rng.uniform(420, 780), 1)
                kwh = round(litres / 1000 * rng.uniform(0.35, 0.55), 3)
                db.add(IrrigationEvent(
                    zone_id=zone.id, field_id=zone.field_id, started_at=start,
                    ended_at=start + timedelta(minutes=42), duration_s=2520,
                    litres=litres, kwh=kwh, mode="automatic", status="completed",
                    reason="Demo soil-moisture threshold reached", source="demo",
                    command_ref=f"DEMO-{day}-{zone.id}",
                ))


def _records(db: Session, fields: list[Field]) -> None:
    now = utcnow()
    if db.query(Crop).filter(Crop.source == "demo").count() == 0:
        crops = [
            Crop(field_id=fields[0].id, name="Apple", variety="Royal Delicious", area_ha=1.2,
                 sowing_date=now - timedelta(days=160), expected_harvest=now + timedelta(days=40),
                 stage="fruiting", inputs={"jeevamrit_batch": "JEV-DEMO-01"}, source="demo"),
            Crop(field_id=fields[1].id, name="Wheat", variety="PBW-621", area_ha=0.8,
                 sowing_date=now - timedelta(days=95), expected_harvest=now + timedelta(days=25),
                 stage="vegetative", source="demo"),
            Crop(field_id=fields[2].id, name="Tomato", variety="Local hybrid", area_ha=0.3,
                 sowing_date=now - timedelta(days=50), expected_harvest=now + timedelta(days=35),
                 stage="flowering", source="demo"),
        ]
        db.add_all(crops)
        db.flush()
        for crop in crops:
            for season in (1, 2):
                db.add(Production(crop_id=crop.id, field_id=crop.field_id,
                                  harvest_date=now - timedelta(days=180 * season),
                                  quantity_kg=round(rng.uniform(180, 420), 1),
                                  quality_grade="Demo grade A" if season == 1 else "Demo grade B",
                                  storage="Demo store", note="Simulated historical record", source="demo"))
    if db.query(CropImage).filter(CropImage.source == "demo").count() == 0:
        for field in fields[:2]:
            db.add(CropImage(field_id=field.id, device_id="CAM-001", file_path="",
                             original_name=f"demo-{field.code.lower()}.jpg", source="demo",
                             ai_status="MODEL_UNAVAILABLE", notes="Demo placeholder; no AI model connected."))
    risk = assess_risk(22.4, 91.0, 7.5)
    for field in fields[:2]:
        db.add(Alert(category="DISEASE_RISK", severity="warning", title=risk["disease"] or "Disease risk",
                     message=f"{risk['explanation']} {risk['action']}", field_id=field.id,
                     device_id="NODE-001", status="new", source="demo", meta={"basis": risk["basis"]}))
        db.add(IntrusionEvent(field_id=field.id, device_id="NODE-001", severity="warning",
                              photo_path="", source="demo", detail={"note": "Demo event, photo not attached"}))
    db.add_all([
        Alert(category="LOW_VOLTAGE", severity="critical", title="Low voltage trip",
              message="Demo: pump stopped on low voltage; safe restart after stable power.", field_id=fields[0].id, source="demo"),
        Alert(category="RADIO_FALLBACK", severity="info", title="Timer fallback active",
              message="Demo: gateway offline; PLC timer fallback active.", field_id=fields[1].id, source="demo"),
        Alert(category="NODE_OFFLINE", severity="warning", title="Field node offline",
              message="Demo: NODE-003 has not reported for 2 hours.", field_id=fields[2].id, device_id="NODE-003", source="demo"),
    ])
    db.add_all([
        PlcFault(code="LOW_VOLTAGE", severity="critical", message="Demo historical low-voltage trip",
                 cleared_at=now - timedelta(days=2), source="demo"),
        PlcFault(code="DRY_RUN", severity="critical", message="Demo historical dry-run trip",
                 cleared_at=now - timedelta(days=5), source="demo"),
    ])
    db.add_all([
        CalibrationRecord(device_id="NODE-001", sensor="soil_moisture", reference_value=31.0,
                          measured_value=30.2, note="Demo oven-dry comparison", verified_by="Demo lab"),
        CalibrationRecord(device_id="NODE-001", sensor="soil_ph", reference_value=6.6,
                          measured_value=6.8, note="Demo handheld meter spot check", verified_by="Demo lab"),
    ])
    db.add_all([
        Recipient(name="Demo Farmer", channel="sms", target="+910000000000", categories=["irrigation", "power_fault", "disease_risk"]),
        Recipient(name="Demo Administrator", channel="email", target="admin@progeny.local", categories=["*"]),
    ])
    db.add_all([
        Setting(key="disease_rules", value={"temperature_min": 8, "temperature_max": 26, "humidity_min": 85, "leaf_wetness_hours": 6, "crop": "apple"}),
        Setting(key="jeevamrit_rules", value={"co2_ready_ppm": 1200, "minimum_days": 5, "experimental": True, "validated": False}),
        Setting(key="water_target", value={"target_saving_pct": 20, "status": "PROJECT_TARGET", "basis": "measured litres vs timer at same moisture band"}),
    ])


def _jeevamrit(db: Session) -> None:
    if db.query(JeevamritBatch).filter(JeevamritBatch.batch_id.like("JEV-DEMO-%")).count():
        return
    now = utcnow()
    for index, status in enumerate(("READY", "NOT_READY", "PENDING"), 1):
        batch = JeevamritBatch(
            batch_id=f"JEV-DEMO-{index:02d}", preparation_date=now - timedelta(days=8 + index),
            ingredients={"cow_dung_kg": 2, "cow_urine_l": 1, "jaggery_kg": 0.5, "pulse_flour_kg": 0.5, "soil": "local"},
            operator="Demo operator", fermentation_days=8 + index, temperature=round(26 + rng.uniform(-2, 3), 1),
            ph=round(6.8 + rng.uniform(-0.3, 0.3), 2), status=status, experimental=True,
            validated_against_lab=False,
            decision_rule={"co2_ready_ppm": 1200, "minimum_days": 5, "experimental": True},
        )
        db.add(batch)
        db.flush()
        for day in range(1, 7):
            co2 = round(300 + day * 160 + rng.uniform(-40, 40) + (index - 1) * 60)
            db.add(JeevamritTest(
                batch_id=batch.id, ts=now - timedelta(days=7 - day), co2_ppm=co2,
                temperature=batch.temperature, decision="READY" if co2 >= 1200 else "NOT_READY",
                note="Demo bench reading; not validated against lab counts", source="demo",
            ))


def seed_demo(db: Session) -> None:
    """Populate all modules once with clearly labelled demo records."""
    if db.query(Farm).filter(Farm.name == "Progeny Demonstration Farm").first():
        return
    farm = Farm(name="Progeny Demonstration Farm", location="Jammu & Kashmir (demo data)",
                district="Demo district", cluster="Demo cluster", area_ha=2.3)
    db.add(farm)
    db.flush()
    fields = [
        Field(farm_id=farm.id, code="FIELD-001", name="Apple Orchard", area_ha=1.2, soil_type="Loam (demo)",
              latitude=32.73, longitude=74.86, notes="Demo field"),
        Field(farm_id=farm.id, code="FIELD-002", name="Wheat Bed", area_ha=0.8, soil_type="Sandy loam (demo)",
              latitude=32.731, longitude=74.862, notes="Demo field"),
        Field(farm_id=farm.id, code="FIELD-003", name="Vegetable Plot", area_ha=0.3, soil_type="Clay loam (demo)",
              latitude=32.732, longitude=74.864, notes="Demo field"),
    ]
    db.add_all(fields)
    db.flush()
    _users(db, farm)
    zones = _infrastructure(db, fields)
    _history(db, fields, zones)
    _records(db, fields)
    _jeevamrit(db)
    db.commit()


def tick(db: Session) -> dict:
    """Append one demo telemetry point per online node and emit an event."""
    from .events import publish
    now = utcnow()
    for device in db.query(Device).filter(Device.kind == "node", Device.status == "ONLINE").all():
        db.add(Telemetry(
            device_id=device.device_id, field_id=device.field_id, ts=now,
            soil_moisture=round(rng.uniform(25, 42), 1),
            soil_ph=round(rng.uniform(6.2, 7.2), 2),
            temperature=round(rng.uniform(16, 28), 1),
            humidity=round(rng.uniform(55, 88), 1),
            light_intensity=round(rng.uniform(400, 1500)),
            battery_voltage=round(rng.uniform(3.6, 4.0), 2),
            rssi=round(rng.uniform(-92, -68)),
            source="demo", raw={"generator": "progeny.demo.tick"},
        ))
        if device.field_id:
            db.add(SoilRecord(field_id=device.field_id, ts=now,
                              moisture=round(rng.uniform(25, 42), 1),
                              ph=round(rng.uniform(6.2, 7.2), 2),
                              temperature=round(rng.uniform(16, 28), 1),
                              humidity=round(rng.uniform(55, 88), 1),
                              source="demo", ph_verification="indicative"))
    db.commit()
    event = {"type": "demo_tick", "timestamp": now.isoformat() + "Z"}
    publish(event)
    return event
