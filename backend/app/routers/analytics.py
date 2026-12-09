"""Aggregations and exports. Targets are never reported as achieved results."""
import csv
import io
import json
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..engine.irrigation import kwh_per_m3, water_saving_pct
from ..models import (
    Alert, AuditLog, CropImage, Device, Farm, Field, IrrigationEvent, IrrigationZone,
    PlcState, SoilRecord, Telemetry, utcnow,
)
from ..security import require_role
from ..serializers import many

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
Farmer = Annotated[dict, Depends(require_role())]
Operator = Annotated[dict, Depends(require_role("technical_operator"))]


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


@router.get("/summary")
def summary(user: Farmer, db: Session = Depends(get_db)) -> dict:
    now = utcnow()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week = now - timedelta(days=7)
    farms = db.query(Farm).all()
    fields = db.query(Field).all()
    nodes = db.query(Device).filter(Device.kind == "node").all()
    recent = db.query(Telemetry).filter(Telemetry.ts >= week).all()
    soil = db.query(SoilRecord).filter(SoilRecord.ts >= week).all()
    events = db.query(IrrigationEvent).all()
    water_today = sum(e.litres for e in events if e.started_at >= today)
    water_week = sum(e.litres for e in events if e.started_at >= week)
    kwh_today = sum(e.kwh for e in events if e.started_at >= today)
    kwh_week = sum(e.kwh for e in events if e.started_at >= week)
    plc = db.query(PlcState).first()
    alerts = db.query(Alert).all()
    target = {"target_saving_pct": 20, "status": "PROJECT_TARGET",
              "basis": "measured litres vs timer at the same soil-moisture band, plants equally healthy"}
    return {
        "land": {"total_area_ha": round(sum(f.area_ha for f in farms), 2), "field_count": len(fields)},
        "nodes": {
            "active": sum(1 for n in nodes if n.status == "ONLINE"),
            "offline": sum(1 for n in nodes if n.status == "OFFLINE"),
            "awaiting_configuration": sum(1 for n in nodes if n.status == "AWAITING_CONFIGURATION"),
        },
        "soil": {
            "average_moisture_pct": _avg([r.moisture for r in soil if r.moisture is not None]),
            "indicative_ph": _avg([r.ph for r in soil if r.ph is not None]),
            "temperature_c": _avg([r.temperature for r in recent if r.temperature is not None]),
            "humidity_pct": _avg([r.humidity for r in recent if r.humidity is not None]),
            "ph_label": "INDICATIVE - verify with handheld meter",
        },
        "water": {
            "litres_today": round(water_today, 1), "litres_week": round(water_week, 1),
            "litres_total": round(sum(e.litres for e in events), 1),
            "active_zones": sum(1 for z in db.query(IrrigationZone).all() if z.enabled),
            "pump_status": plc.pump_state if plc else "UNKNOWN",
            "target": target,
        },
        "energy": {
            "kwh_today": round(kwh_today, 3), "kwh_week": round(kwh_week, 3),
            "voltage": plc.voltage if plc else None,
            "power_status": "OK" if plc and 200 <= (plc.voltage or 0) <= 250 else "CHECK",
            "pump_hours": round(sum(e.duration_s for e in events) / 3600, 2),
            "kwh_per_m3": kwh_per_m3(sum(e.litres for e in events), sum(e.kwh for e in events)),
        },
        "protection": {
            "disease_alerts": sum(1 for a in alerts if a.category == "DISEASE_RISK" and a.status == "new"),
            "intrusion_events": sum(1 for a in alerts if a.category == "ANIMAL_INTRUSION"),
            "photos": db.query(CropImage).count(),
            "pending_actions": sum(1 for a in alerts if a.status == "new"),
        },
        "source": "demo" if settings.demo_mode else "hardware/database",
    }


@router.get("/series")
def series(user: Farmer, db: Session = Depends(get_db),
           metric: str = Query(pattern="^(moisture|ph|temperature|humidity|water|energy)$"),
           hours: int = Query(default=168, ge=1, le=8760)) -> dict:
    since = utcnow() - timedelta(hours=hours)
    if metric in {"water", "energy"}:
        rows = db.query(IrrigationEvent).filter(IrrigationEvent.started_at >= since).order_by(IrrigationEvent.started_at).all()
        points = [{"ts": r.started_at.isoformat(),
                   "value": r.litres if metric == "water" else r.kwh,
                   "label": f"Zone {r.zone_id}"} for r in rows]
    else:
        rows = db.query(SoilRecord).filter(SoilRecord.ts >= since).order_by(SoilRecord.ts).all()
        attr = {"moisture": "moisture", "ph": "ph", "temperature": "temperature", "humidity": "humidity"}[metric]
        points = [{"ts": r.ts.isoformat(), "value": getattr(r, attr), "label": f"Field {r.field_id}"} for r in rows]
    return {"metric": metric, "points": points, "source": "demo" if settings.demo_mode else "hardware"}


@router.get("/irrigation/comparison")
def comparison(user: Farmer, db: Session = Depends(get_db)) -> dict:
    baseline = None
    from ..models import Setting
    row = db.query(Setting).filter(Setting.key == "timer_baseline").first()
    if row:
        baseline = row.value
    sensor_litres = sum(e.litres for e in db.query(IrrigationEvent).filter(IrrigationEvent.mode == "automatic").all())
    measured = water_saving_pct(sensor_litres, baseline["litres"]) if baseline and baseline.get("litres") else None
    return {
        "project_target": {"saving_pct": 20, "status": "PROJECT_TARGET", "equal_plant_health": True},
        "measured_saving_pct": measured,
        "sensor_litres": round(sensor_litres, 1),
        "timer_baseline_litres": baseline.get("litres") if baseline else None,
        "status": "MEASURED" if measured is not None else "NO_VALID_BASELINE",
        "note": "No saving is claimed until a timer bed is measured at the same moisture band.",
        "source": "demo" if settings.demo_mode else "hardware",
    }


@router.get("/export.csv")
def export_csv(user: Farmer, db: Session = Depends(get_db),
               type: str = Query(pattern="^(water|energy|alerts|soil)$"),
               days: int = Query(default=30, ge=1, le=365)) -> StreamingResponse:
    since = utcnow() - timedelta(days=days)
    output = io.StringIO()
    writer = csv.writer(output)
    if type in {"water", "energy"}:
        writer.writerow(["timestamp", "zone_id", "field_id", "litres", "kwh", "duration_s", "mode", "source"])
        for row in db.query(IrrigationEvent).filter(IrrigationEvent.started_at >= since).all():
            writer.writerow([row.started_at.isoformat(), row.zone_id, row.field_id, row.litres,
                             row.kwh, row.duration_s, row.mode, row.source])
    elif type == "soil":
        writer.writerow(["timestamp", "field_id", "moisture_pct", "indicative_ph", "temperature_c", "humidity_pct", "source"])
        for row in db.query(SoilRecord).filter(SoilRecord.ts >= since).all():
            writer.writerow([row.ts.isoformat(), row.field_id, row.moisture, row.ph,
                             row.temperature, row.humidity, row.source])
    else:
        writer.writerow(["timestamp", "category", "severity", "title", "message", "status", "source"])
        for row in db.query(Alert).filter(Alert.created_at >= since).all():
            writer.writerow([row.created_at.isoformat(), row.category, row.severity,
                             row.title, row.message, row.status, row.source])
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f"attachment; filename=progeny-{type}.csv"})


@router.get("/report.pdf")
def report_pdf(user: Farmer, db: Session = Depends(get_db),
               days: int = Query(default=30, ge=1, le=365)) -> Response:
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="PDF renderer is not installed") from exc
    data = summary(user, db)
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    pdf.setFont("Helvetica-Bold", 18)
    pdf.drawString(48, 800, "PROJECT PROGENY - Field Report")
    pdf.setFont("Helvetica", 10)
    pdf.drawString(48, 780, f"Generated from database records. Data source: {data['source']}")
    y = 750
    lines = [
        f"Monitored land: {data['land']['total_area_ha']} ha across {data['land']['field_count']} fields",
        f"Nodes online/offline: {data['nodes']['active']} / {data['nodes']['offline']}",
        f"Average soil moisture: {data['soil']['average_moisture_pct']}% (pH indicative: {data['soil']['indicative_ph']})",
        f"Water today / week: {data['water']['litres_today']} / {data['water']['litres_week']} litres",
        f"Electricity today / week: {data['energy']['kwh_today']} / {data['energy']['kwh_week']} kWh",
        f"Energy intensity: {data['energy']['kwh_per_m3']} kWh/m3",
        f"Project target: at least {data['water']['target']['target_saving_pct']}% less water than a timer at the same moisture band (NOT YET ACHIEVED RESULT)",
    ]
    for line in lines:
        pdf.drawString(48, y, line)
        y -= 24
    pdf.save()
    return Response(buffer.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": "attachment; filename=progeny-report.pdf"})


def _activity_rows(db: Session, days: int) -> list[AuditLog]:
    since = utcnow() - timedelta(days=days)
    return (db.query(AuditLog)
            .filter(AuditLog.created_at >= since)
            .order_by(AuditLog.created_at.desc())
            .all())


@router.get("/activity")
def activity_log(user: Operator, db: Session = Depends(get_db),
                 days: int = Query(default=30, ge=1, le=365)) -> dict:
    return {
        "days": days,
        "items": [{
            "timestamp": row.created_at.isoformat(),
            "actor": row.actor,
            "action": row.action,
            "target": row.target,
            "result": row.result,
            "detail": row.detail,
        } for row in _activity_rows(db, days)],
        "note": "Audit records only. A logged request is not proof of physical execution.",
    }


@router.get("/activity.xlsx")
def export_activity_xlsx(user: Operator, db: Session = Depends(get_db),
                         days: int = Query(default=30, ge=1, le=365)) -> Response:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Activity"
    headers = ["timestamp", "actor", "action", "target", "result", "detail"]
    for column, header in enumerate(headers, 1):
        cell = sheet.cell(row=1, column=column, value=header)
        cell.data_type = "s"
    for record_number, row in enumerate(_activity_rows(db, days), 2):
        values = [
            row.created_at.isoformat(), row.actor, row.action, row.target, row.result,
            json.dumps(row.detail, ensure_ascii=False, sort_keys=True, default=str),
        ]
        for column, value in enumerate(values, 1):
            cell = sheet.cell(row=record_number, column=column, value="" if value is None else str(value))
            cell.data_type = "s"
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    for column, width in {"A": 22, "B": 28, "C": 24, "D": 24, "E": 14, "F": 70}.items():
        sheet.column_dimensions[column].width = width
    buffer = io.BytesIO()
    workbook.save(buffer)
    filename = f"progeny-activity-{utcnow().date().isoformat()}.xlsx"
    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
