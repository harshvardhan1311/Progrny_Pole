"""Explainable, rules-based crop suitability. Prepared for future ML replacement."""
from typing import Any

# Indicative agronomic bands only; not local calibration or a yield guarantee.
CROP_RULES: dict[str, dict[str, Any]] = {
    "Wheat": {"ph": (6.0, 7.5), "moisture": (30, 60), "temp": (10, 25), "water": "moderate"},
    "Maize": {"ph": (5.8, 7.5), "moisture": (35, 70), "temp": (18, 32), "water": "moderate-high"},
    "Rice": {"ph": (5.5, 7.0), "moisture": (60, 95), "temp": (20, 35), "water": "high"},
    "Chickpea": {"ph": (6.5, 8.0), "moisture": (20, 45), "temp": (15, 30), "water": "low"},
    "Apple": {"ph": (6.0, 7.5), "moisture": (35, 65), "temp": (8, 26), "water": "moderate"},
    "Tomato": {"ph": (6.0, 7.5), "moisture": (40, 70), "temp": (18, 30), "water": "moderate-high"},
}


def _in_band(value: float | None, band: tuple[float, float]) -> bool | None:
    return None if value is None else band[0] <= value <= band[1]


def rank_crops(inputs: dict[str, Any]) -> list[dict[str, Any]]:
    """Return ranked crops with reasons, caveats and explicitly missing data."""
    ph = inputs.get("soil_ph")
    moisture = inputs.get("soil_moisture")
    temperature = inputs.get("temperature")
    humidity = inputs.get("humidity")
    missing = [name for name, value in {
        "soil pH": ph, "soil moisture": moisture, "temperature": temperature,
    }.items() if value is None]
    results: list[dict[str, Any]] = []
    for name, rule in CROP_RULES.items():
        checks = {
            "pH": _in_band(ph, rule["ph"]),
            "moisture": _in_band(moisture, rule["moisture"]),
            "temperature": _in_band(temperature, rule["temp"]),
        }
        known = [v for v in checks.values() if v is not None]
        # No core reading means no score at all; zero would imply a failed crop.
        score = round(sum(1 for v in known if v) / len(known) * 100) if known else None
        if humidity is not None and humidity > 85:
            caveat = "High humidity may raise disease risk; check weather alerts."
        else:
            caveat = "Field validation and local trials required before adoption."
        results.append({
            "crop": name,
            "suitability_score": score,
            "checks": checks,
            "water_requirement_estimate": rule["water"],
            "irrigation_suggestion": f"Keep soil moisture in {rule['moisture'][0]}–{rule['moisture'][1]}% band using the configured zone threshold.",
            "natural_input_suggestion": "Use verified jeevamrit batches; record the batch ID against this field.",
            "explanation": f"Bands used: pH {rule['ph'][0]}–{rule['ph'][1]}, moisture {rule['moisture'][0]}–{rule['moisture'][1]}%, temperature {rule['temp'][0]}–{rule['temp'][1]} °C.",
            "missing_information": missing,
            "caveat": caveat,
        })
    return sorted(results, key=lambda item: (
        item["suitability_score"] is None,
        -(item["suitability_score"] or 0),
        item["crop"],
    ))
