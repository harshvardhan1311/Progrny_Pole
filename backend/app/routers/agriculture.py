"""Crop management, health, intrusion, Jeevamrit, weather and recommendations."""
from datetime import timedelta
from pathlib import Path
from typing import Annotated
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..engine.disease import assess_risk
from ..engine.recommend import rank_crops
from ..events import publish
from ..models import (
    Alert, Crop, CropImage, Device, Field, IntrusionEvent, JeevamritBatch, JeevamritTest,
    Production, Setting, SoilRecord, WeatherObservation, utcnow,
)
from ..schemas import BatchCreate, CropCreate, JeevamritTestCreate, ProductionCreate
from ..security import require_role
from ..serializers import audit, many, serialize

router = APIRouter(tags=["agriculture"])
Admin = Annotated[dict, Depends(require_role("administrator"))]
Operator = Annotated[dict, Depends(require_role("technical_operator"))]
Farmer = Annotated[dict, Depends(require_role())]
ALLOWED_CLASSES = ["Early Blight", "Late Blight", "Rust", "Powdery Mildew"]
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _visible_field_ids(db: Session, user: dict) -> list[int]:
    query = db.query(Field.id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    return [row[0] for row in query.all()]


def _require_field(db: Session, user: dict, field_id: int) -> Field:
    query = db.query(Field).filter(Field.id == field_id)
    if user["role"] == "farmer" and user.get("farm_id"):
        query = query.filter(Field.farm_id == user["farm_id"])
    field = query.first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")
    return field


def _scope_field_query(query, column, db: Session, user: dict):
    if user["role"] == "farmer":
        return query.filter(column.in_(_visible_field_ids(db, user)))
    return query


@router.get("/api/crops")
def crops(user: Farmer, db: Session = Depends(get_db), field_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(Crop), Crop.field_id, db, user)
    if field_id:
        query = query.filter(Crop.field_id == field_id)
    return {"items": many(query.order_by(Crop.created_at.desc()).all())}


@router.post("/api/crops", status_code=201)
def add_crop(payload: CropCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    _require_field(db, user, payload.field_id)
    row = Crop(**payload.model_dump(), source="operator")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "crop.register", row.name, payload.model_dump())
    return serialize(row)


@router.patch("/api/crops/{crop_id}")
def update_crop(crop_id: int, payload: dict, user: Farmer, db: Session = Depends(get_db)) -> dict:
    row = db.query(Crop).filter(Crop.id == crop_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Crop not found")
    if user["role"] == "farmer" and row.field_id not in _visible_field_ids(db, user):
        raise HTTPException(status_code=404, detail="Crop not found")
    for key in ("stage", "status", "variety", "area_ha", "inputs", "expected_harvest"):
        if key in payload:
            setattr(row, key, payload[key])
    db.commit()
    audit(db, user["email"], "crop.update", str(crop_id), payload)
    return serialize(row)


@router.get("/api/production")
def production(user: Farmer, db: Session = Depends(get_db), crop_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(Production), Production.field_id, db, user)
    if crop_id:
        query = query.filter(Production.crop_id == crop_id)
    return {"items": many(query.order_by(Production.harvest_date.desc()).all()),
            "note": "Quantities are operator-entered or demo records, never generated yield claims."}


@router.post("/api/production", status_code=201)
def add_production(payload: ProductionCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    _require_field(db, user, payload.field_id)
    if payload.crop_id is not None and not db.query(Crop).filter(
        Crop.id == payload.crop_id, Crop.field_id == payload.field_id
    ).first():
        raise HTTPException(status_code=422, detail="Crop does not belong to this field")
    row = Production(**payload.model_dump(), source="operator")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "production.record", str(row.crop_id), payload.model_dump())
    return serialize(row)


@router.get("/api/crop-health")
def crop_health(user: Farmer, db: Session = Depends(get_db)) -> dict:
    weather = _scope_field_query(db.query(WeatherObservation), WeatherObservation.field_id, db, user)\
        .order_by(WeatherObservation.ts.desc()).first()
    setting = db.query(Setting).filter(Setting.key == "disease_rules").first()
    config = setting.value if setting else {}
    risk = assess_risk(
        temperature=weather.temperature if weather else None,
        humidity=weather.humidity if weather else None,
        leaf_wetness_hours=weather.leaf_wetness_hours if weather else None,
        config=config, crop=config.get("crop", "apple"),
    )
    images = _scope_field_query(db.query(CropImage), CropImage.field_id, db, user)\
        .order_by(CropImage.created_at.desc()).limit(50).all()
    return {
        "risk": risk,
        "images": many(images),
        "model_status": "CONNECTED" if settings.model_inference_url else "MODEL_UNAVAILABLE",
        "model_classes": ALLOWED_CLASSES,
        "distinction": "Weather rules produce risk alerts only; image classification requires a connected model and expert review.",
        "source": "demo" if settings.demo_mode else "hardware/database",
    }


@router.post("/api/crop-health/risk", status_code=201)
def save_risk(payload: dict, user: Operator, db: Session = Depends(get_db)) -> dict:
    field_id = payload.get("field_id")
    weather = db.query(WeatherObservation).filter(WeatherObservation.field_id == field_id)\
        .order_by(WeatherObservation.ts.desc()).first() if field_id else None
    setting = db.query(Setting).filter(Setting.key == "disease_rules").first()
    risk = assess_risk(
        temperature=weather.temperature if weather else payload.get("temperature"),
        humidity=weather.humidity if weather else payload.get("humidity"),
        leaf_wetness_hours=payload.get("leaf_wetness_hours"),
        config=setting.value if setting else None,
        crop=payload.get("crop", "apple"),
    )
    row = Alert(category="DISEASE_RISK", severity="warning" if risk["level"] == "HIGH" else "info",
                title=risk["disease"] or "Disease risk assessment", message=f"{risk['explanation']} {risk['action']}",
                field_id=field_id, source="demo" if settings.demo_mode else "weather-rule",
                meta={"level": risk["level"], "basis": risk.get("basis", "weather-rule risk (not image classification)")})
    db.add(row)
    db.commit()
    db.refresh(row)
    publish({"type": "alert", "category": "DISEASE_RISK"})
    return {"alert": serialize(row), "risk": risk}


@router.post("/api/crop-images", status_code=201)
async def upload_image(
    user: Farmer,
    db: Session = Depends(get_db),
    file: UploadFile = File(...),
    field_id: int | None = None,
    device_id: str | None = None,
) -> dict:
    if user["role"] == "farmer":
        if not field_id:
            raise HTTPException(status_code=422, detail="Choose a field for this image")
        _require_field(db, user, field_id)
        if device_id:
            device = db.query(Device).filter(Device.device_id == device_id).first()
            if not device or device.field_id not in _visible_field_ids(db, user):
                raise HTTPException(status_code=404, detail="Device not found")
    if file.content_type not in IMAGE_TYPES:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG and WebP images are accepted")
    content = await file.read()
    if len(content) > 12 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds 12 MB limit")
    name = f"{uuid4().hex}{Path(file.filename or 'image').suffix.lower()}"
    target = settings.upload_dir / name
    target.write_bytes(content)
    row = CropImage(field_id=field_id, device_id=device_id, file_path=str(target),
                    original_name=file.filename or name, source="upload")
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "crop_image.upload", str(row.id), {"file": row.original_name})
    return serialize(row)


@router.post("/api/crop-images/{image_id}/analyze")
def analyze_image(image_id: int, user: Operator, db: Session = Depends(get_db)) -> dict:
    row = db.query(CropImage).filter(CropImage.id == image_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Image not found")
    if not settings.model_inference_url:
        row.ai_status = "MODEL_UNAVAILABLE"
        row.detail = {"reason": "No inference endpoint configured"}
        db.commit()
        return {"status": row.ai_status, "note": "No AI model is connected; no prediction was invented."}
    try:
        with Path(row.file_path).open("rb") as image:
            response = httpx.post(settings.model_inference_url, files={"file": (row.original_name, image)}, timeout=30)
            response.raise_for_status()
            result = response.json()
        label = str(result.get("class") or result.get("label") or "")
        if label not in ALLOWED_CLASSES:
            row.ai_status = "EXPERT_REVIEW_REQUIRED"
            row.detail = result
        else:
            row.ai_status = "ANALYZED"
            row.predicted_class = label
            row.confidence = float(result.get("confidence", 0))
            row.detail = result
    except (httpx.HTTPError, ValueError, OSError) as exc:
        row.ai_status = "MODEL_UNAVAILABLE"
        row.detail = {"error": str(exc)}
    db.commit()
    return {"status": row.ai_status, "predicted_class": row.predicted_class, "confidence": row.confidence,
            "expert_review_required": True}


@router.post("/api/crop-images/{image_id}/verify")
def verify_image(image_id: int, payload: dict, user: Operator, db: Session = Depends(get_db)) -> dict:
    row = db.query(CropImage).filter(CropImage.id == image_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Image not found")
    label = str(payload.get("label", "")).strip()
    if not label:
        raise HTTPException(status_code=422, detail="An expert label is required")
    row.expert_label = label
    row.expert_verified = True
    row.notes = str(payload.get("notes", row.notes or ""))
    db.commit()
    audit(db, user["email"], "crop_image.verify", str(image_id), payload)
    return serialize(row)


@router.get("/api/intrusion/events")
def intrusion_events(user: Farmer, db: Session = Depends(get_db), field_id: int | None = None) -> dict:
    query = _scope_field_query(db.query(IntrusionEvent), IntrusionEvent.field_id, db, user)
    if field_id:
        query = query.filter(IntrusionEvent.field_id == field_id)
    return {"items": many(query.order_by(IntrusionEvent.created_at.desc()).limit(200).all()),
            "deterrent_note": "Deterrent activation is not evidence that animals were kept out."}


@router.post("/api/intrusion/{event_id}/acknowledge")
def acknowledge_intrusion(event_id: int, user: Farmer, db: Session = Depends(get_db)) -> dict:
    row = db.query(IntrusionEvent).filter(IntrusionEvent.id == event_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Event not found")
    if user["role"] == "farmer" and row.field_id not in _visible_field_ids(db, user):
        raise HTTPException(status_code=404, detail="Event not found")
    row.acknowledged = True
    db.commit()
    return serialize(row)


@router.get("/api/jeevamrit/batches")
def batches(user: Farmer, db: Session = Depends(get_db)) -> dict:
    rows = db.query(JeevamritBatch).order_by(JeevamritBatch.preparation_date.desc()).all()
    return {"items": many(rows), "experimental": True,
            "note": "Readiness rule is configurable and not validated against laboratory counts."}


@router.post("/api/jeevamrit/batches", status_code=201)
def add_batch(payload: BatchCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    if db.query(JeevamritBatch).filter(JeevamritBatch.batch_id == payload.batch_id).first():
        raise HTTPException(status_code=409, detail="Batch ID already exists")
    setting = db.query(Setting).filter(Setting.key == "jeevamrit_rules").first()
    row = JeevamritBatch(**payload.model_dump(), experimental=True,
                         validated_against_lab=False, decision_rule=setting.value if setting else {})
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "jeevamrit.batch", row.batch_id, payload.model_dump())
    return serialize(row)


@router.post("/api/jeevamrit/test", status_code=201)
def add_test(payload: JeevamritTestCreate, user: Farmer, db: Session = Depends(get_db)) -> dict:
    batch = db.query(JeevamritBatch).filter(JeevamritBatch.id == payload.batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    rule = batch.decision_rule or {}
    threshold = float(rule.get("co2_ready_ppm", 1200))
    min_days = int(rule.get("minimum_days", 5))
    decision = "READY" if payload.co2_ppm >= threshold and batch.fermentation_days >= min_days else "NOT_READY"
    row = JeevamritTest(**payload.model_dump(), decision=decision)
    db.add(row)
    batch.status = decision
    db.commit()
    db.refresh(row)
    audit(db, user["email"], "jeevamrit.test", batch.batch_id, payload.model_dump())
    publish({"type": "jeevamrit", "batch_id": batch.id, "decision": decision})
    return serialize(row)


@router.get("/api/jeevamrit/tests/{batch_id}")
def tests(batch_id: int, user: Farmer, db: Session = Depends(get_db)) -> dict:
    return {"items": many(db.query(JeevamritTest).filter(JeevamritTest.batch_id == batch_id)
                          .order_by(JeevamritTest.ts).all())}


@router.get("/api/weather")
def weather(user: Farmer, db: Session = Depends(get_db), hours: int = 72) -> dict:
    query = _scope_field_query(db.query(WeatherObservation), WeatherObservation.field_id, db, user)
    rows = query.filter(WeatherObservation.ts >= utcnow() - timedelta(hours=hours))\
        .order_by(WeatherObservation.ts).all()
    forecast = db.query(Setting).filter(Setting.key == "weather_api").first()
    return {
        "observations": many(rows),
        "forecast": {"status": "CONNECTED" if forecast else "AWAITING_CONFIGURATION",
                     "items": forecast.value.get("items", []) if forecast else []},
        "source_labels": {"observation": "local field sensor or demo", "forecast": "external weather provider"},
    }


@router.post("/api/recommendations/evaluate")
def evaluate(payload: dict, user: Farmer, db: Session = Depends(get_db)) -> dict:
    inputs = dict(payload)
    if payload.get("field_id"):
        try:
            field_id = int(payload["field_id"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Invalid field_id")
        _require_field(db, user, field_id)
        record = db.query(SoilRecord).filter(SoilRecord.field_id == field_id)\
            .order_by(SoilRecord.ts.desc()).first()
        if record:
            inputs = {
                "soil_ph": record.ph if inputs.get("soil_ph") is None else inputs["soil_ph"],
                "soil_moisture": record.moisture if inputs.get("soil_moisture") is None else inputs["soil_moisture"],
                "temperature": record.temperature if inputs.get("temperature") is None else inputs["temperature"],
                "humidity": record.humidity if inputs.get("humidity") is None else inputs["humidity"],
            }
    return {"items": rank_crops(inputs), "engine": "rules-v1", "guarantee": False,
            "source": "demo" if settings.demo_mode else "field records"}
