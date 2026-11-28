"""Row-to-JSON helpers keep wire formats consistent across modules."""
from datetime import date, datetime
from typing import Any, Iterable


def serialize(row: Any) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for column in row.__table__.columns:
        value = getattr(row, column.name)
        if isinstance(value, (datetime, date)):
            value = value.isoformat()
        result[column.name] = value
    return result


def many(rows: Iterable[Any]) -> list[dict[str, Any]]:
    return [serialize(row) for row in rows]


def audit(db, actor: str, action: str, target: str, detail: dict, result: str = "success") -> None:
    from .models import AuditLog
    db.add(AuditLog(actor=actor, action=action, target=target, detail=detail, result=result))
    db.commit()
