"""Weather-based disease risk rules. This is risk, not image-confirmed detection."""
from typing import Any


DISEASES = {
    "apple_scab": {
        "label": "Apple scab risk",
        "action": "Inspect leaves for olive-green spots; record a photograph if symptoms appear.",
    },
    "late_blight": {
        "label": "Late blight risk",
        "action": "Inspect foliage and stems; photograph suspicious lesions for expert review.",
    },
    "general_humidity": {
        "label": "Humidity-related disease risk",
        "action": "Improve airflow where practical and inspect the crop.",
    },
}


def assess_risk(
    temperature: float | None,
    humidity: float | None,
    leaf_wetness_hours: float | None = None,
    config: dict[str, Any] | None = None,
    crop: str = "apple",
) -> dict[str, Any]:
    cfg = config or {}
    t_min = float(cfg.get("temperature_min", 8))
    t_max = float(cfg.get("temperature_max", 26))
    h_min = float(cfg.get("humidity_min", 85))
    wet_min = float(cfg.get("leaf_wetness_hours", 6))
    evidence: list[str] = []
    score = 0

    if temperature is None or humidity is None:
        return {
            "level": "UNKNOWN", "score": 0, "disease": None,
            "explanation": "Temperature or humidity is unavailable; risk cannot be assessed.",
            "action": "Install or check the missing sensor before relying on this alert.",
            "basis": "weather-rule risk assessment (sensor data unavailable; not image classification)",
        }

    if t_min <= temperature <= t_max:
        score += 1
        evidence.append(f"temperature {temperature:.1f} °C is in the conducive band ({t_min:g}–{t_max:g} °C)")
    else:
        evidence.append(f"temperature {temperature:.1f} °C is outside the conducive band")
    if humidity >= h_min:
        score += 1
        evidence.append(f"humidity {humidity:.0f}% is at or above {h_min:g}%")
    else:
        evidence.append(f"humidity {humidity:.0f}% is below {h_min:g}%")
    if leaf_wetness_hours is not None:
        if leaf_wetness_hours >= wet_min:
            score += 1
            evidence.append(f"leaf wetness {leaf_wetness_hours:.1f} h exceeds {wet_min:g} h")
        else:
            evidence.append(f"leaf wetness {leaf_wetness_hours:.1f} h is below {wet_min:g} h")
    else:
        evidence.append("leaf wetness sensor not installed")

    level = "HIGH" if score >= 3 else "MEDIUM" if score == 2 else "LOW"
    disease_key = "apple_scab" if crop.lower() in {"apple", "malus"} else "general_humidity"
    info = DISEASES[disease_key]
    return {
        "level": level,
        "score": score,
        "disease": info["label"] if level != "LOW" else None,
        "explanation": "; ".join(evidence) + ".",
        "action": info["action"] if level != "LOW" else "Continue routine scouting.",
        "basis": "weather-rule risk (not image classification)",
    }
