"""Core behaviour tests: ingestion, rules, safety, auth, history, reports."""
import io
from datetime import datetime, timedelta
from zipfile import ZipFile

from openpyxl import load_workbook

from .conftest import auth


def test_health_and_login(client):
    assert client.get("/health").json()["status"] == "ok"
    response = client.post("/api/auth/login", json={"email": "admin@progeny.local", "password": "wrong-password"})
    assert response.status_code == 401


def test_rbac_blocks_farmer_admin_action(client, admin_token):
    login = client.post("/api/auth/login", json={"email": "farmer@progeny.local", "password": "DemoPass123!"}).json()
    response = client.post("/api/farms", json={"name": "Unauthorized farm"}, headers=auth(login["token"]))
    assert response.status_code == 403
    assert client.post("/api/farms", json={"name": "Authorized farm"}, headers=auth(admin_token)).status_code == 201


def test_telemetry_missing_sensors_accepted(client, admin_token):
    payload = {
        "schema_version": "1.0", "device_id": "NODE-002", "field_id": 2,
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "measurements": {"soil_moisture": 28.4}, "battery_voltage": 3.88, "rssi": -72,
    }
    response = client.post("/api/telemetry", json=payload, headers=auth(admin_token))
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["soil_ph"] is None and body["humidity"] is None
    assert body["source"] == "hardware"


def test_telemetry_rejects_unknown_device_and_bad_schema(client, admin_token):
    base = {"schema_version": "1.0", "device_id": "NODE-404", "measurements": {}}
    assert client.post("/api/telemetry", json=base, headers=auth(admin_token)).status_code == 404
    base["device_id"] = "NODE-001"
    base["schema_version"] = "9.0"
    assert client.post("/api/telemetry", json=base, headers=auth(admin_token)).status_code == 422


def test_hardware_device_credential_required(client, admin_token):
    issued = client.post("/api/devices/NODE-001/credentials", headers=auth(admin_token)).json()
    assert issued["api_key"].startswith("progeny_")
    payload = {"schema_version": "1.0", "device_id": "NODE-001", "measurements": {}}
    assert client.post("/api/telemetry", json=payload, headers=auth(admin_token)).status_code == 401
    response = client.post("/api/telemetry", json=payload,
                           headers={**auth(admin_token), "X-Device-Key": issued["api_key"]})
    assert response.status_code == 201


def test_history_and_summary(client, admin_token):
    history = client.get("/api/telemetry/history?device_id=NODE-001&hours=168", headers=auth(admin_token)).json()
    assert history["count"] > 0
    points = client.get("/api/analytics/series?metric=moisture&hours=168", headers=auth(admin_token)).json()
    assert len(points["points"]) > 0
    summary = client.get("/api/analytics/summary", headers=auth(admin_token)).json()
    assert summary["water"]["target"]["status"] == "PROJECT_TARGET"
    assert summary["source"] == "demo"


def test_offline_node_reported_not_simulated_as_online(client, admin_token):
    health = client.get("/api/devices/health", headers=auth(admin_token)).json()
    node3 = next(item for item in health["items"] if item["device_id"] == "NODE-003")
    assert node3["computed_status"] == "OFFLINE"


def test_pump_command_requires_confirmation_and_safety(client, admin_token):
    zones = client.get("/api/irrigation/zones", headers=auth(admin_token)).json()["items"]
    payload = {"zone_id": zones[0]["id"], "action": "start", "mode": "manual",
               "requested_duration_min": 30, "confirmation": "maybe"}
    assert client.post("/api/irrigation/command", json=payload, headers=auth(admin_token)).status_code == 422
    payload["confirmation"] = "CONFIRM"
    response = client.post("/api/irrigation/command", json=payload, headers=auth(admin_token))
    assert response.status_code == 200, response.text
    assert response.json()["delivery"]["transport"] == "demo_only"
    assert response.json()["plc_authority"] is True


def test_plc_fault_blocks_irrigation(client, admin_token):
    injected = client.post("/api/irrigation/demo/fault", json={"code": "dry_run"}, headers=auth(admin_token))
    assert injected.status_code == 200
    assert injected.json()["fault_flags"]["dry_run"] is True
    zones = client.get("/api/irrigation/zones", headers=auth(admin_token)).json()["items"]
    payload = {"zone_id": zones[0]["id"], "action": "start", "mode": "automatic",
               "requested_duration_min": 20, "confirmation": "CONFIRM"}
    response = client.post("/api/irrigation/command", json=payload, headers=auth(admin_token))
    assert response.status_code == 409
    assert "safety" in response.json()["detail"].lower()
    client.post("/api/irrigation/demo/fault", json={"code": "clear"}, headers=auth(admin_token))


def test_weather_risk_is_not_image_classification(client, admin_token):
    body = client.get("/api/crop-health", headers=auth(admin_token)).json()
    assert body["model_status"] == "MODEL_UNAVAILABLE"
    assert "risk" in body and "basis" in body["risk"]
    assert body["risk"]["basis"].startswith("weather-rule")


def test_recommendations_without_readings_are_unscored(client, admin_token):
    response = client.post("/api/recommendations/evaluate", json={}, headers=auth(admin_token))
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert items and all(item["suitability_score"] is None for item in items)
    assert all(item["missing_information"] for item in items)


def test_jeevamrit_rule_is_experimental(client, admin_token):
    body = client.get("/api/jeevamrit/batches", headers=auth(admin_token)).json()
    assert body["experimental"] is True
    assert all(item["validated_against_lab"] is False for item in body["items"])


def test_farmer_records_scoped_to_assigned_farm(client, admin_token):
    farm = client.post("/api/farms", json={"name": "Scoping test farm"}, headers=auth(admin_token))
    assert farm.status_code == 201, farm.text
    field = client.post("/api/fields", json={
        "farm_id": farm.json()["id"], "code": "SCOPE-1", "name": "Scoping test field", "area_ha": 1,
    }, headers=auth(admin_token))
    assert field.status_code == 201, field.text
    other_field_id = field.json()["id"]
    other_crop = client.post("/api/crops", json={
        "field_id": other_field_id, "name": "Other farm crop", "area_ha": 1,
    }, headers=auth(admin_token))
    assert other_crop.status_code == 201, other_crop.text
    other_device = client.post("/api/devices", json={
        "device_id": "SCOPE-NODE", "kind": "node", "label": "Scoping test node", "field_id": other_field_id,
    }, headers=auth(admin_token))
    assert other_device.status_code == 201, other_device.text
    other_alert = client.post("/api/crop-health/risk", json={"field_id": other_field_id}, headers=auth(admin_token))
    assert other_alert.status_code == 201, other_alert.text
    other_image = client.post("/api/crop-images", params={"field_id": other_field_id},
                              files={"file": ("scope.jpg", b"not-an-image", "image/jpeg")},
                              headers=auth(admin_token))
    assert other_image.status_code == 201, other_image.text

    login = client.post("/api/auth/login", json={"email": "farmer@progeny.local", "password": "DemoPass123!"}).json()
    farmer_headers = auth(login["token"])
    assert client.get(f"/api/fields/{other_field_id}/profile", headers=farmer_headers).status_code == 404
    assert all(item["id"] != other_crop.json()["id"] for item in client.get("/api/crops", headers=farmer_headers).json()["items"])
    assert all(item.get("field_id") != other_field_id for item in client.get("/api/production", headers=farmer_headers).json()["items"])
    assert client.post("/api/crops", json={"field_id": other_field_id, "name": "Forbidden crop"}, headers=farmer_headers).status_code == 404
    assert client.post("/api/production", json={
        "field_id": other_field_id, "harvest_date": datetime.utcnow().isoformat() + "Z", "quantity_kg": 1,
    }, headers=farmer_headers).status_code == 404
    assert client.post("/api/recommendations/evaluate", json={"field_id": other_field_id}, headers=farmer_headers).status_code == 404
    assert all(item["device_id"] != "SCOPE-NODE" for item in client.get("/api/devices", headers=farmer_headers).json()["items"])
    assert all(item["device_id"] != "SCOPE-NODE" for item in client.get("/api/devices/health", headers=farmer_headers).json()["items"])
    assert all(item["id"] != other_alert.json()["alert"]["id"]
               for item in client.get("/api/alerts?limit=500", headers=farmer_headers).json()["items"])
    assert all(item["id"] != other_image.json()["id"]
               for item in client.get("/api/crop-health", headers=farmer_headers).json()["images"])


def test_exports(client, admin_token):
    csv_response = client.get("/api/analytics/export.csv?type=water", headers=auth(admin_token))
    assert csv_response.status_code == 200 and "litres" in csv_response.text
    pdf = client.get("/api/analytics/report.pdf", headers=auth(admin_token))
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_pure_irrigation_rules():
    from app.engine.irrigation import evaluate_irrigation, kwh_per_m3, water_saving_pct
    zone = {"enabled": True, "moisture_threshold": 30, "cooldown_min": 60, "max_duration_min": 60}
    plc = {"voltage": 220, "phase_status": "OK", "inlet_water": True, "fault_flags": {}, "pump_state": "OFF"}
    now = datetime.utcnow()
    good = evaluate_irrigation(zone, 25, plc, now - timedelta(hours=2), now)
    assert good["allow"] is True
    blocked = evaluate_irrigation(zone, 25, {**plc, "voltage": 180}, None, now)
    assert blocked["allow"] is False and blocked["safety_blocked"] is True
    assert kwh_per_m3(1000, 0.5) == 0.5 and kwh_per_m3(0, 0.5) is None
    assert water_saving_pct(800, 1000) == 20.0


def test_rate_limit_returns_429():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.middleware import RateLimitMiddleware

    probe = FastAPI()
    probe.add_middleware(RateLimitMiddleware, limit=2, window_seconds=60, exempt_paths={"/health"})
    probe.get("/ping")(lambda: {"ok": True})
    probe.get("/health")(lambda: {"ok": True})
    with TestClient(probe) as probe_client:
        assert probe_client.get("/ping").status_code == 200
        assert probe_client.get("/ping").status_code == 200
        limited = probe_client.get("/ping")
        assert limited.status_code == 429
        assert limited.headers["Retry-After"].isdigit()
        assert probe_client.get("/health").status_code == 200


def test_sqlite_backup(tmp_path):
    from scripts.backup import backup_database

    target = backup_database(tmp_path)
    assert target.exists()
    assert target.stat().st_size > 0


def test_activity_log_is_technician_only(client):
    farmer = client.post(
        "/api/auth/login",
        json={"email": "farmer@progeny.local", "password": "DemoPass123!"},
    ).json()
    headers = auth(farmer["token"])
    assert client.get("/api/analytics/activity", headers=headers).status_code == 403
    assert client.get("/api/analytics/activity.xlsx", headers=headers).status_code == 403


def test_activity_log_json_and_xlsx_export(client, admin_token):
    created = client.post(
        "/api/crops",
        json={"field_id": 1, "name": "Export Wheat", "area_ha": 1},
        headers=auth(admin_token),
    )
    assert created.status_code == 201, created.text
    assert client.post(
        "/api/farms", json={"name": "=1+1"}, headers=auth(admin_token)
    ).status_code == 201

    preview = client.get("/api/analytics/activity?days=30", headers=auth(admin_token))
    assert preview.status_code == 200, preview.text
    items = preview.json()["items"]
    assert any(item["action"] == "crop.register" and item["actor"] == "admin@progeny.local" for item in items)
    assert all(set(item) == {"timestamp", "actor", "action", "target", "result", "detail"} for item in items)

    workbook = client.get("/api/analytics/activity.xlsx?days=30", headers=auth(admin_token))
    assert workbook.status_code == 200, workbook.text
    assert workbook.content.startswith(b"PK")
    assert "spreadsheetml" in workbook.headers["content-type"]
    assert "attachment;" in workbook.headers["content-disposition"]
    with ZipFile(io.BytesIO(workbook.content)) as archive:
        names = set(archive.namelist())
        assert "xl/workbook.xml" in names
        assert "xl/worksheets/sheet1.xml" in names
    sheet = load_workbook(io.BytesIO(workbook.content)).active
    assert [cell.value for cell in sheet[1]] == ["timestamp", "actor", "action", "target", "result", "detail"]
    assert any(row[2] == "crop.register" for row in sheet.iter_rows(min_row=2, values_only=True))
    formula_targets = [row for row in sheet.iter_rows(min_row=2) if row[3].value == "=1+1"]
    assert formula_targets
    assert all(cell.data_type == "s" for cell in formula_targets[0])


def test_cookie_session_auth_and_logout(client):
    response = client.post("/api/auth/login", json={"email": "admin@progeny.local", "password": "DemoPass123!"})
    assert response.status_code == 200
    assert response.cookies.get("progeny_session")
    header = response.headers.get("set-cookie", "").lower()
    assert "httponly" in header
    assert "samesite=" in header

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "admin@progeny.local"

    out = client.post("/api/auth/logout")
    assert out.status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_websocket_uses_cookie_session_not_query_token(client):
    login = client.post("/api/auth/login", json={"email": "admin@progeny.local", "password": "DemoPass123!"})
    token = login.json()["token"]
    try:
        with client.websocket_connect(f"/ws?token={token}") as ws:
            ws.receive_json()
        raise AssertionError("query token websocket should have been rejected")
    except Exception:
        pass
    with client.websocket_connect("/ws") as ws:
        msg = ws.receive_json()
        assert isinstance(msg, dict)
        assert "type" in msg
    client.post("/api/auth/logout")
