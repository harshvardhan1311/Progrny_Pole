"""Irrigation rules. The PLC remains the sole authority for physical safety."""
from datetime import datetime, timedelta
from typing import Any


def evaluate_irrigation(
    zone: dict[str, Any],
    moisture: float | None,
    plc: dict[str, Any],
    last_end: datetime | None,
    now: datetime,
    gateway_online: bool = True,
    requested_duration_min: int = 30,
    manual: bool = False,
) -> dict[str, Any]:
    """Return a decision with every check visible to the operator.

    A confirmed manual override may bypass agronomic timing rules, but never
    the PLC safety interlocks.
    """
    checks: dict[str, bool] = {
        "zone_enabled": bool(zone.get("enabled", True)),
        "sensor_available": moisture is not None,
        "moisture_below_threshold": moisture is not None and moisture < float(zone.get("moisture_threshold", 30)),
        "cooldown_elapsed": last_end is None or (now - last_end) >= timedelta(minutes=int(zone.get("cooldown_min", 0))),
        "duration_within_limit": requested_duration_min <= int(zone.get("max_duration_min", 60)),
        "gateway_online": gateway_online,
        "power_nominal": plc.get("voltage") is not None and 200 <= float(plc["voltage"]) <= 250,
        "phases_ok": not plc.get("phase_status") or plc.get("phase_status") == "OK",
        "inlet_water_ok": plc.get("inlet_water") is not False,
        "no_emergency_stop": not plc.get("emergency_stop", False),
        "no_manual_override": not plc.get("manual_switch_active", False),
        "no_active_fault": not any(plc.get("fault_flags", {}).values()),
        "pump_available": plc.get("pump_state", "OFF") == "OFF",
    }
    # Safety checks are never overridable by the web application.
    safety = ("power_nominal", "phases_ok", "inlet_water_ok", "no_emergency_stop", "no_manual_override", "no_active_fault")
    failed = [name for name, passed in checks.items() if not passed]
    if manual:
        failed = [name for name in failed if name not in {"moisture_below_threshold", "cooldown_elapsed"}]
    failed_safety = [name for name in failed if name in safety]
    allow = not failed
    if failed_safety:
        reason = "PLC safety interlock active: " + ", ".join(failed_safety)
    elif failed:
        reason = "Irrigation conditions not met: " + ", ".join(failed)
    else:
        reason = "All conditions satisfied; request handed to PLC gateway."
    return {"allow": allow, "reason": reason, "checks": checks, "safety_blocked": bool(failed_safety), "plc_authority": True}


def kwh_per_m3(litres: float, kwh: float) -> float | None:
    """Energy intensity; returns None when no measured water was pumped."""
    if litres <= 0:
        return None
    return round(kwh / (litres / 1000.0), 3)


def water_saving_pct(sensor_litres: float, timer_litres: float) -> float | None:
    """Compared measured litres only; never a projected or promised saving."""
    if timer_litres <= 0:
        return None
    return round((timer_litres - sensor_litres) / timer_litres * 100, 1)
