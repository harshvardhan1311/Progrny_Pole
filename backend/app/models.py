"""Persistent domain model for the Progeny platform."""
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Entity(Base):
    __abstract__ = True
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Farm(Entity):
    __tablename__ = "farms"
    name: Mapped[str] = mapped_column(String(120))
    location: Mapped[str] = mapped_column(String(200), default="")
    district: Mapped[str] = mapped_column(String(120), default="")
    cluster: Mapped[str] = mapped_column(String(120), default="")
    area_ha: Mapped[float] = mapped_column(Float, default=0)
    fields: Mapped[list["Field"]] = relationship(back_populates="farm", cascade="all, delete-orphan")


class Field(Entity):
    __tablename__ = "fields"
    farm_id: Mapped[int] = mapped_column(ForeignKey("farms.id"), index=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    area_ha: Mapped[float] = mapped_column(Float, default=0)
    soil_type: Mapped[str | None] = mapped_column(String(80))
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str] = mapped_column(Text, default="")
    farm: Mapped[Farm] = relationship(back_populates="fields")
    nodes: Mapped[list["Device"]] = relationship(back_populates="field", cascade="all, delete-orphan")


class User(Entity):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(24))  # farmer | administrator | technical_operator
    password_hash: Mapped[str] = mapped_column(String(200))
    farm_id: Mapped[int | None] = mapped_column(ForeignKey("farms.id"))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Device(Entity):
    __tablename__ = "devices"
    device_id: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    field_id: Mapped[int | None] = mapped_column(ForeignKey("fields.id"), index=True)
    kind: Mapped[str] = mapped_column(String(24), index=True)  # node|gateway|plc|meter|camera|tester
    label: Mapped[str] = mapped_column(String(140))
    status: Mapped[str] = mapped_column(String(24), default="AWAITING_CONFIGURATION")
    api_key_hash: Mapped[str | None] = mapped_column(String(200))
    battery_voltage: Mapped[float | None] = mapped_column(Float)
    rssi: Mapped[float | None] = mapped_column(Float)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime)
    capabilities: Mapped[dict] = mapped_column(JSON, default=dict)
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    zone_id: Mapped[int | None] = mapped_column(Integer)
    field: Mapped[Field | None] = relationship(back_populates="nodes")


class Telemetry(Base):
    __tablename__ = "telemetry"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    device_id: Mapped[str] = mapped_column(String(60), index=True)
    field_id: Mapped[int | None] = mapped_column(Integer, index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    soil_moisture: Mapped[float | None] = mapped_column(Float)
    soil_ph: Mapped[float | None] = mapped_column(Float)
    temperature: Mapped[float | None] = mapped_column(Float)
    humidity: Mapped[float | None] = mapped_column(Float)
    light_intensity: Mapped[float | None] = mapped_column(Float)
    battery_voltage: Mapped[float | None] = mapped_column(Float)
    rssi: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(16), default="hardware")
    raw: Mapped[dict] = mapped_column(JSON, default=dict)


Index("ix_telemetry_device_ts", Telemetry.device_id, Telemetry.ts)


class IrrigationZone(Entity):
    __tablename__ = "irrigation_zones"
    field_id: Mapped[int] = mapped_column(ForeignKey("fields.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    valve_ref: Mapped[str] = mapped_column(String(60), default="")
    crop: Mapped[str] = mapped_column(String(80), default="")
    moisture_threshold: Mapped[float] = mapped_column(Float, default=30)
    target_moisture: Mapped[float] = mapped_column(Float, default=45)
    max_duration_min: Mapped[int] = mapped_column(Integer, default=60)
    cooldown_min: Mapped[int] = mapped_column(Integer, default=120)
    priority: Mapped[int] = mapped_column(Integer, default=1)
    schedule: Mapped[dict] = mapped_column(JSON, default=dict)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class IrrigationEvent(Entity):
    __tablename__ = "irrigation_events"
    zone_id: Mapped[int] = mapped_column(Integer, index=True)
    field_id: Mapped[int] = mapped_column(Integer, index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime)
    duration_s: Mapped[int] = mapped_column(Integer, default=0)
    litres: Mapped[float] = mapped_column(Float, default=0)
    kwh: Mapped[float] = mapped_column(Float, default=0)
    mode: Mapped[str] = mapped_column(String(20), default="automatic")
    status: Mapped[str] = mapped_column(String(24), default="running")
    reason: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(16), default="hardware")
    command_ref: Mapped[str | None] = mapped_column(String(80))


class PlcState(Base):
    __tablename__ = "plc_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pump_state: Mapped[str] = mapped_column(String(12), default="OFF")
    mode: Mapped[str] = mapped_column(String(20), default="automatic")
    voltage: Mapped[float | None] = mapped_column(Float)
    phase_status: Mapped[str | None] = mapped_column(String(24))
    current: Mapped[float | None] = mapped_column(Float)
    inlet_water: Mapped[bool | None] = mapped_column(Boolean)
    flow_rate: Mapped[float | None] = mapped_column(Float)
    pressure: Mapped[float | None] = mapped_column(Float)
    active_zone: Mapped[str | None] = mapped_column(String(80))
    fault_flags: Mapped[dict] = mapped_column(JSON, default=dict)
    timer_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    emergency_stop: Mapped[bool] = mapped_column(Boolean, default=False)
    manual_switch_active: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    source: Mapped[str] = mapped_column(String(16), default="hardware")


class PlcFault(Entity):
    __tablename__ = "plc_faults"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    code: Mapped[str] = mapped_column(String(40))
    severity: Mapped[str] = mapped_column(String(16), default="critical")
    message: Mapped[str] = mapped_column(Text)
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime)
    source: Mapped[str] = mapped_column(String(16), default="hardware")


class Alert(Entity):
    __tablename__ = "alerts"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    category: Mapped[str] = mapped_column(String(40), index=True)
    severity: Mapped[str] = mapped_column(String(16), default="info")
    title: Mapped[str] = mapped_column(String(180))
    message: Mapped[str] = mapped_column(Text)
    field_id: Mapped[int | None] = mapped_column(Integer, index=True)
    device_id: Mapped[str | None] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(16), default="new", index=True)
    photo_path: Mapped[str | None] = mapped_column(String(300))
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    acknowledged_by: Mapped[str | None] = mapped_column(String(120))
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime)
    source: Mapped[str] = mapped_column(String(16), default="hardware")


class Crop(Entity):
    __tablename__ = "crops"
    field_id: Mapped[int] = mapped_column(Integer, index=True)
    name: Mapped[str] = mapped_column(String(100))
    variety: Mapped[str] = mapped_column(String(100), default="")
    area_ha: Mapped[float] = mapped_column(Float, default=0)
    sowing_date: Mapped[datetime | None] = mapped_column(DateTime)
    expected_harvest: Mapped[datetime | None] = mapped_column(DateTime)
    stage: Mapped[str] = mapped_column(String(40), default="sowing")
    method: Mapped[str] = mapped_column(String(60), default="natural farming")
    inputs: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="active")
    source: Mapped[str] = mapped_column(String(16), default="operator")


class Production(Entity):
    __tablename__ = "production"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    crop_id: Mapped[int | None] = mapped_column(Integer, index=True)
    field_id: Mapped[int] = mapped_column(Integer, index=True)
    harvest_date: Mapped[datetime] = mapped_column(DateTime)
    quantity_kg: Mapped[float] = mapped_column(Float)
    quality_grade: Mapped[str | None] = mapped_column(String(40))
    storage: Mapped[str] = mapped_column(String(120), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(16), default="operator")


class CropImage(Entity):
    __tablename__ = "crop_images"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    field_id: Mapped[int | None] = mapped_column(Integer, index=True)
    device_id: Mapped[str | None] = mapped_column(String(60))
    file_path: Mapped[str] = mapped_column(String(300))
    original_name: Mapped[str] = mapped_column(String(200))
    source: Mapped[str] = mapped_column(String(16), default="upload")
    ai_status: Mapped[str] = mapped_column(String(24), default="PENDING_ANALYSIS")
    predicted_class: Mapped[str | None] = mapped_column(String(80))
    confidence: Mapped[float | None] = mapped_column(Float)
    expert_label: Mapped[str | None] = mapped_column(String(80))
    expert_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str] = mapped_column(Text, default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class JeevamritBatch(Entity):
    __tablename__ = "jeevamrit_batches"
    batch_id: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    preparation_date: Mapped[datetime] = mapped_column(DateTime)
    ingredients: Mapped[dict] = mapped_column(JSON, default=dict)
    operator: Mapped[str] = mapped_column(String(120), default="")
    fermentation_days: Mapped[int] = mapped_column(Integer, default=0)
    temperature: Mapped[float | None] = mapped_column(Float)
    ph: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    experimental: Mapped[bool] = mapped_column(Boolean, default=True)
    validated_against_lab: Mapped[bool] = mapped_column(Boolean, default=False)
    decision_rule: Mapped[dict] = mapped_column(JSON, default=dict)


class JeevamritTest(Entity):
    __tablename__ = "jeevamrit_tests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    batch_id: Mapped[int] = mapped_column(Integer, index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    co2_ppm: Mapped[float] = mapped_column(Float)
    temperature: Mapped[float | None] = mapped_column(Float)
    decision: Mapped[str] = mapped_column(String(20), default="NOT_READY")
    note: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(16), default="manual")


class SoilRecord(Entity):
    __tablename__ = "soil_records"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    field_id: Mapped[int] = mapped_column(Integer, index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    moisture: Mapped[float | None] = mapped_column(Float)
    ph: Mapped[float | None] = mapped_column(Float)
    temperature: Mapped[float | None] = mapped_column(Float)
    humidity: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(16), default="node")
    ph_verification: Mapped[str] = mapped_column(String(60), default="indicative")


class CalibrationRecord(Entity):
    __tablename__ = "calibration_records"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    device_id: Mapped[str] = mapped_column(String(60), index=True)
    sensor: Mapped[str] = mapped_column(String(40))
    reference_value: Mapped[float] = mapped_column(Float)
    measured_value: Mapped[float] = mapped_column(Float)
    note: Mapped[str] = mapped_column(Text, default="")
    verified_by: Mapped[str] = mapped_column(String(120), default="")


class WeatherObservation(Entity):
    __tablename__ = "weather_observations"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    field_id: Mapped[int | None] = mapped_column(Integer, index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    temperature: Mapped[float | None] = mapped_column(Float)
    humidity: Mapped[float | None] = mapped_column(Float)
    rainfall_mm: Mapped[float | None] = mapped_column(Float)
    wind_kph: Mapped[float | None] = mapped_column(Float)
    leaf_wetness_hours: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(20), default="sensor")


class IntrusionEvent(Entity):
    __tablename__ = "intrusion_events"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    field_id: Mapped[int | None] = mapped_column(Integer, index=True)
    device_id: Mapped[str | None] = mapped_column(String(60))
    severity: Mapped[str] = mapped_column(String(16), default="warning")
    photo_path: Mapped[str | None] = mapped_column(String(300))
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(16), default="hardware")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class Recipient(Entity):
    __tablename__ = "notification_recipients"
    name: Mapped[str] = mapped_column(String(120))
    channel: Mapped[str] = mapped_column(String(20))  # sms|push|email|inapp
    target: Mapped[str] = mapped_column(String(200))
    categories: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class AuditLog(Entity):
    __tablename__ = "audit_logs"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    actor: Mapped[str] = mapped_column(String(120))
    action: Mapped[str] = mapped_column(String(80))
    target: Mapped[str] = mapped_column(String(160), default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    result: Mapped[str] = mapped_column(String(20), default="success")


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON, default=dict)
