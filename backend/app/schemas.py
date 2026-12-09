"""Versioned request contracts. Example telemetry values are schema examples, not readings."""
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginRequest(Strict):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=8, max_length=200)


class Measurements(BaseModel):
    soil_moisture: float | None = Field(default=None, ge=0, le=100)
    soil_ph: float | None = Field(default=None, ge=0, le=14)
    temperature: float | None = Field(default=None, ge=-40, le=80)
    humidity: float | None = Field(default=None, ge=0, le=100)
    light_intensity: float | None = Field(default=None, ge=0)
    leaf_wetness_hours: float | None = Field(default=None, ge=0, le=24)


class TelemetryIngest(BaseModel):
    model_config = ConfigDict(extra="allow")
    schema_version: str = "1.0"
    device_id: str = Field(min_length=2, max_length=60)
    field_id: int | None = None
    timestamp: datetime | None = None
    measurements: Measurements
    battery_voltage: float | None = Field(default=None, ge=0, le=30)
    rssi: float | None = Field(default=None, le=0)

    @field_validator("schema_version")
    @classmethod
    def supported(cls, value: str) -> str:
        if value.split(".")[0] != "1":
            raise ValueError("unsupported telemetry schema version")
        return value


class FarmCreate(Strict):
    name: str = Field(min_length=2, max_length=120)
    location: str = ""
    district: str = ""
    cluster: str = ""
    area_ha: float = Field(default=0, ge=0)


class FieldCreate(Strict):
    farm_id: int
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=120)
    area_ha: float = Field(default=0, ge=0)
    soil_type: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    notes: str = ""


class DeviceCreate(Strict):
    device_id: str = Field(min_length=2, max_length=60)
    kind: str = Field(pattern="^(node|gateway|plc|meter|camera|tester)$")
    label: str = Field(min_length=2, max_length=140)
    field_id: int | None = None
    zone_id: int | None = None
    capabilities: list[str] = Field(default_factory=list)
    config: dict[str, Any] = Field(default_factory=dict)


class ZoneCreate(Strict):
    field_id: int
    name: str = Field(min_length=2, max_length=80)
    valve_ref: str = ""
    crop: str = ""
    moisture_threshold: float = Field(default=30, ge=0, le=100)
    target_moisture: float = Field(default=45, ge=0, le=100)
    max_duration_min: int = Field(default=60, ge=1, le=720)
    cooldown_min: int = Field(default=120, ge=0, le=10080)
    priority: int = Field(default=1, ge=1, le=100)
    schedule: dict[str, Any] = Field(default_factory=dict)
    enabled: bool = True

    @field_validator("target_moisture")
    @classmethod
    def target_above_threshold(cls, value: float, info) -> float:
        threshold = info.data.get("moisture_threshold")
        if threshold is not None and value <= threshold:
            raise ValueError("target moisture must be above the irrigation threshold")
        return value


class IrrigationCommand(Strict):
    zone_id: int
    action: str = Field(pattern="^(start|stop)$")
    mode: str = Field(pattern="^(automatic|manual)$")
    requested_duration_min: int = Field(default=30, ge=1, le=720)
    confirmation: str = Field(min_length=4)
    reason: str = ""

    @field_validator("confirmation")
    @classmethod
    def explicit_confirmation(cls, value: str, info) -> str:
        if value.strip().upper() != "CONFIRM":
            raise ValueError("manual and remote irrigation commands require CONFIRM")
        return value


class AlertAcknowledge(Strict):
    by: str = Field(min_length=2, max_length=120)


class CropCreate(Strict):
    field_id: int
    name: str = Field(min_length=2, max_length=100)
    variety: str = ""
    area_ha: float = Field(default=0, ge=0)
    sowing_date: datetime | None = None
    expected_harvest: datetime | None = None
    stage: str = "sowing"
    method: str = "natural farming"
    inputs: dict[str, Any] = Field(default_factory=dict)


class ProductionCreate(Strict):
    crop_id: int | None = None
    field_id: int
    harvest_date: datetime
    quantity_kg: float = Field(gt=0)
    quality_grade: str | None = None
    storage: str = ""
    note: str = ""


class BatchCreate(Strict):
    batch_id: str = Field(min_length=2, max_length=60)
    preparation_date: datetime
    ingredients: dict[str, Any] = Field(default_factory=dict)
    operator: str = ""
    fermentation_days: int = Field(default=0, ge=0)
    temperature: float | None = Field(default=None, ge=-10, le=80)
    ph: float | None = Field(default=None, ge=0, le=14)


class JeevamritTestCreate(Strict):
    batch_id: int
    co2_ppm: float = Field(ge=0, le=50000)
    temperature: float | None = None
    note: str = ""
    source: str = "manual"


class RecipientCreate(Strict):
    name: str = Field(min_length=2, max_length=120)
    channel: str = Field(pattern="^(sms|push|email|inapp)$")
    target: str = Field(min_length=3, max_length=200)
    categories: list[str] = Field(default_factory=list)


class CalibrationCreate(Strict):
    device_id: str
    sensor: str
    reference_value: float
    measured_value: float
    note: str = ""
    verified_by: str = ""


class SettingUpdate(Strict):
    value: dict[str, Any] = Field(default_factory=dict)


class RuleConfig(Strict):
    temperature_min: float = 8
    temperature_max: float = 26
    humidity_min: float = 85
    leaf_wetness_hours: float = 6
    experiment: bool = False
