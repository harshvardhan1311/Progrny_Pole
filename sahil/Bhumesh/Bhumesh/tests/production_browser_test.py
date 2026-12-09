"""Production UI regression checks for the CURRENT frozen model release.

Requires a running production server. Resets via UI and retains the resulting
diagnoses/verdicts. No fixed sleeps; waits target responses and rendered state.
"""

import argparse
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import time
import traceback

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from release_snapshot import ROOT, DEFAULT_ARTIFACTS, snapshot


def confidence_text(value):
    return ">99.9%" if value * 100 >= 99.95 else f"{value * 100:.1f}%"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:3000")
    parser.add_argument("--artifacts", default=str(DEFAULT_ARTIFACTS))
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    base = args.base_url.rstrip("/")
    artifacts = Path(args.artifacts)
    artifacts.mkdir(parents=True, exist_ok=True)
    fixtures_dir = ROOT / "public/fixtures"
    release_before = snapshot(base)
    results, errors, console_errors, failed_http, posts = [], [], [], [], []
    evidence = {"release_before": release_before}

    def check(name, fn):
        started = time.monotonic()
        try:
            fn()
            results.append(
                {
                    "name": name,
                    "passed": True,
                    "elapsed_s": round(time.monotonic() - started, 3),
                }
            )
            print("PASS", name, flush=True)
        except Exception as exc:
            # A failing injection test must not poison unrelated later checks.
            if not page.is_closed():
                page.unroute("**/api/shot")
                page.unroute("**/api/diagnose")
            results.append(
                {
                    "name": name,
                    "passed": False,
                    "error": str(exc),
                    "traceback": traceback.format_exc(),
                }
            )
            print("FAIL", name, str(exc), flush=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 1050})
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on(
            "console",
            lambda msg: (
                console_errors.append(msg.text) if msg.type == "error" else None
            ),
        )
        page.on(
            "response",
            lambda response: (
                failed_http.append({"url": response.url, "status": response.status})
                if response.status >= 400
                else None
            ),
        )
        page.on(
            "request",
            lambda request: (
                posts.append({"url": request.url, "body": request.post_data_json})
                if request.method == "POST" and "/api/" in request.url
                else None
            ),
        )
        card = context.request.get(base + "/api/model-card").json()
        assert card["ok"] and card["fixtures"], (
            "Exported model/fixture card unavailable"
        )
        floor = card["head"]["decision"]["acceptProb"]
        fixtures = card["fixtures"]
        low_fixture = next(
            f
            for f in fixtures
            if f["file"].startswith("low-confidence")
            and f["belowAcceptFloor"]
            and f["trueClassCode"] != 6
        )
        accepted_fixture = next(f for f in fixtures if f["file"] == "paddy-blast-1.jpg")
        parity_path = DEFAULT_ARTIFACTS / "parity-report.json"
        parity = (
            json.loads(parity_path.read_text(encoding="utf-8"))
            if parity_path.exists()
            else None
        )
        cpu_reference = {r["file"]: r for r in parity["records"]} if parity else {}
        evidence.update(
            {
                "accept_floor": floor,
                "fixture_manifest_count": len(fixtures),
                "low_fixture": low_fixture,
            }
        )

        def navigate(route):
            response = page.goto(base + route)
            assert response.status == 200, (route, response.status)
            page.wait_for_load_state("networkidle")
            evidence.setdefault("routes", []).append(
                {"route": route, "status": response.status, "title": page.title()}
            )

        def panel(title):
            return page.locator("section.panel").filter(
                has=page.get_by_role("heading", name=title, exact=True)
            )

        def state():
            return context.request.get(base + "/api/state").json()

        def shot(diagnosis):
            response = context.request.get(base + diagnosis["imageRef"])
            assert response.status == 200
            assert response.headers["content-type"].startswith("image/jpeg")
            image = Image.open(io.BytesIO(response.body()))
            assert image.size == (320, 320), image.size
            assert image.format == "JPEG", image.format

        def validate(diagnosis, file=None):
            assert (
                diagnosis["plotId"] == "plot-c" and diagnosis["poleId"] == "pole-3"
            ), diagnosis
            assert len(diagnosis["top3"]) == 3
            assert all(
                isinstance(rank["classCode"], int)
                and "code" not in rank
                and 0 <= rank["p"] <= 1
                for rank in diagnosis["top3"]
            )
            assert all(
                a["p"] >= b["p"]
                for a, b in zip(diagnosis["top3"], diagnosis["top3"][1:])
            )
            assert diagnosis.get("imageRef"), "No photograph saved"
            shot(diagnosis)
            if file in cpu_reference:
                reference = cpu_reference[file]
                assert diagnosis["classCode"] == reference["diagnosis"]["classCode"]
                assert (
                    abs(diagnosis["confidence"] - reference["cpu_confidence"]) <= 1e-4
                ), diagnosis

        def infer(action, file=None):
            with page.expect_response(
                lambda r: (
                    r.url.endswith("/api/diagnose") and r.request.method == "POST"
                ),
                timeout=90000,
            ) as saved:
                action()
            response = saved.value
            assert response.status == 200, response.text()
            diagnosis = response.json()["diagnosis"]
            validate(diagnosis, file)
            return diagnosis

        def ready():
            expect(
                page.get_by_role("button", name="Reset demo", exact=True)
            ).to_be_enabled()

        def hydrate_reset():
            navigate("/demo")
            expect(
                page.locator(
                    f'button:has(img[src="/fixtures/{accepted_fixture["file"]}"])'
                )
            ).to_be_enabled()
            expect(
                page.locator(f'button:has(img[src="/fixtures/{low_fixture["file"]}"])')
            ).to_be_enabled()
            with page.expect_response(
                lambda r: r.url.endswith("/api/sim/tick") and r.request.method == "POST"
            ):
                page.get_by_role("button", name="Reset demo", exact=True).click()
            ready()
            expect(
                page.get_by_text("Demo reset to the seeded baseline.", exact=False)
            ).to_be_visible()
            current = state()
            baseline = next(d for d in current["decisions"] if d["plotId"] == "plot-a")
            assert (
                baseline["shouldIrrigate"]
                and 40 <= baseline["storedMm"] <= 42
                and 0.41 <= baseline["probeFraction"] <= 0.43
            )
            assert len(current["poles"]) == 3 and all(
                p["mode"] == "simulated" for p in current["poles"]
            )
            assert not any(p["mode"] == "live" for p in current["poles"])
            expect(
                page.get_by_text("zero ESP32 connected", exact=False)
            ).to_be_visible()
            evidence["reset_decision"] = baseline

        check(
            "Hydrated demo reset: ~41 mm, IRRIGATE, .42 probe; all three poles simulated, zero ESP32",
            hydrate_reset,
        )

        def accepted():
            diagnosis = infer(
                lambda: page.locator(
                    f'button:has(img[src="/fixtures/{accepted_fixture["file"]}"])'
                ).click(),
                accepted_fixture["file"],
            )
            assert (
                diagnosis["classCode"] == 3
                and diagnosis["confidence"] >= floor
                and not diagnosis["abstained"]
            )
            assert 0 < diagnosis["latencyMs"] < 1000
            expect(
                panel("Test 1 · diseased leaf").get_by_text(
                    confidence_text(diagnosis["confidence"]), exact=True
                )
            ).to_be_visible()
            expect(
                panel("Test 1 · diseased leaf").get_by_text("under 1 s", exact=True)
            ).to_be_visible()
            current = state()
            assert current["alerts"] and current["alerts"][0]["plotId"] == "plot-c"
            crops = {p["id"]: p["crop"] for p in current["plots"] + current["farms"]}
            assert all(
                crops[recipient] == "paddy"
                for alert in current["alerts"]
                for recipient in alert["affectedPlotIds"]
            )
            evidence["accepted"] = diagnosis
            evidence["accepted_ui"] = panel("Test 1 · diseased leaf").inner_text()
            page.screenshot(path=str(artifacts / "demo-accepted.png"), full_page=True)

        check(
            "Accepted real paddy inference: correct crop association, mapped ranking, 320px photo, sub-second latency, host-compatible alerts",
            accepted,
        )

        def pour():
            ready()
            with page.expect_response(
                lambda r: (
                    r.url.endswith("/api/sim/tick")
                    and '"steps":14' in (r.request.post_data or "")
                )
            ) as tick:
                page.get_by_role(
                    "button", name="Pour 2 L into Pole A1", exact=True
                ).click()
            decision = next(
                d for d in tick.value.json()["decisions"] if d["plotId"] == "plot-a"
            )
            assert (
                not decision["shouldIrrigate"]
                and 67 <= decision["storedMm"] <= 71
                and 0.53 <= decision["probeFraction"] <= 0.55
            )
            assert set(decision) == set(evidence["reset_decision"]), (
                "Full WaterDecision fields were dropped"
            )
            water = panel("Test 2 · pour water")
            expect(
                water.get_by_text("Decision flipped IRRIGATE → HOLD", exact=False)
            ).to_be_visible()
            expect(water.get_by_text("0.42 probe", exact=True)).to_be_visible()
            expect(water.get_by_text("0.54 probe", exact=True)).to_be_visible()
            evidence.update({"water_after": decision, "water_ui": water.inner_text()})
            page.screenshot(path=str(artifacts / "demo-water.png"), full_page=True)

        check("UI pour: ~41→69 mm, IRRIGATE→HOLD, .42→.54 probe, full decision", pour)

        def low_confidence():
            ready()
            diagnosis = infer(
                lambda: page.locator(
                    f'button:has(img[src="/fixtures/{low_fixture["file"]}"])'
                ).click(),
                low_fixture["file"],
            )
            assert (
                diagnosis["classCode"] != 6
                and diagnosis["confidence"] < floor
                and diagnosis["abstained"]
            )
            low = panel("Test 3 · low-confidence leaf")
            expect(low.get_by_text("I do not know", exact=True)).to_be_visible()
            expect(
                low.get_by_text(
                    f"below the {floor * 100:.0f}% acceptance floor", exact=False
                )
            ).to_be_visible()
            expect(
                low.get_by_text("expert photograph queued", exact=True)
            ).to_be_visible()
            assert not state()["alerts"], (
                "Abstention must suspend operational disease evidence"
            )
            evidence.update(
                {"low_confidence": diagnosis, "low_confidence_ui": low.inner_text()}
            )
            page.screenshot(
                path=str(artifacts / "demo-low-confidence.png"), full_page=True
            )

        check(
            "Test 3 genuinely below NEW head floor; low-confidence leaf and photograph queued; operational evidence suspended",
            low_confidence,
        )

        def prescribed_simulation_sequence():
            # No reset/reseeding between the accepted result, water pour,
            # abstention, and this actual presenter-link navigation.
            assert not state()["alerts"]
            comparison = panel("Simulation B · village alert map").get_by_role(
                "link", name="Open the synthetic map comparison →", exact=True
            )
            expect(comparison).to_have_attribute("href", "/#alerts-demo")
            comparison.click()
            expect(page).to_have_url(base + "/#alerts-demo")
            expect(
                page.get_by_role("heading", name="Synthetic map scenario", exact=True)
            ).to_be_visible()
            expect(
                page.get_by_text(
                    "This scenario does not restore disease evidence", exact=False
                )
            ).to_be_visible()
            geometry = panel("Plume vs radius")
            expect(geometry.locator('svg path[fill="url(#plumeFill)"]')).to_be_visible()
            expect(geometry.locator('svg circle[r="250"]')).to_be_visible()
            candidates = panel("Compatible crop candidates")
            assert candidates.locator("li").count() > 0
            assert "No neighbours inside the plume" not in candidates.inner_text()
            assert not state()["alerts"], (
                "Presentation scenario fabricated operational evidence"
            )
            evidence["simulation_sequence"] = {
                "url": page.url,
                "geometry": geometry.inner_text(),
                "candidates": candidates.inner_text(),
                "operational_alerts": [],
            }
            page.screenshot(
                path=str(artifacts / "full-sequence-synthetic-map.png"), full_page=True
            )
            page.get_by_role(
                "link", name="Return to operational evidence →", exact=True
            ).click()
            expect(page).to_have_url(base + "/#alerts")
            expect(
                page.get_by_role(
                    "heading", name="No active disease evidence", exact=True
                )
            ).to_be_visible()
            assert not state()["alerts"]
            page.screenshot(
                path=str(artifacts / "return-operational-no-evidence.png"),
                full_page=True,
            )
            navigate("/demo")

        check(
            "FULL Test 1→pour→Test 3→presenter Simulation B link: labelled ellipse/circle/candidates, then empty operational evidence",
            prescribed_simulation_sequence,
        )

        def negatives():
            diagnoses = []
            for fixture in [f for f in fixtures if f["trueClassCode"] == 6]:
                ready()
                file = fixture["file"]
                diagnosis = infer(
                    lambda file=file: page.locator(
                        f'button:has(img[src="/fixtures/{file}"])'
                    ).click(),
                    file,
                )
                assert (
                    diagnosis["classCode"] == 6
                    and diagnosis["abstained"]
                    and diagnosis["confidence"] > floor
                )
                expect(
                    panel("Test 3 · low-confidence leaf").get_by_text(
                        "Image is not a leaf", exact=False
                    )
                ).to_be_visible()
                expect(
                    panel("Test 3 · low-confidence leaf").get_by_text(
                        "P(not a leaf)", exact=True
                    )
                ).to_be_visible()
                diagnoses.append({"fixture": file, **diagnosis})
            evidence["negatives"] = diagnoses

        check(
            "All four negatives abstain by class 6, not confidence floor, with truthful contrast wording",
            negatives,
        )

        def persistence_failure(endpoint):
            ready()
            low = panel("Test 3 · low-confidence leaf")
            # Native file inputs suppress change when the same file is chosen
            # twice. Clearing it reproduces a fresh upload, not a no-op.
            low.locator('input[type="file"]').set_input_files([])
            start = len(posts)
            pattern = "**" + endpoint
            page.route(
                pattern,
                lambda route: route.fulfill(
                    status=503,
                    content_type="application/json",
                    body=json.dumps(
                        {"ok": False, "error": "Injected regression failure"}
                    ),
                ),
            )
            with page.expect_response(
                lambda r: r.url.endswith(endpoint) and r.status == 503
            ) as failed:
                low.locator('input[type="file"]').set_input_files(
                    str(fixtures_dir / low_fixture["file"])
                )
            job_id = failed.value.request.post_data_json["id"]
            expect(
                low.get_by_text("expert photograph not queued yet", exact=True)
            ).to_be_visible()
            expect(
                low.get_by_role("button", name="Retry saving", exact=True)
            ).to_be_visible()
            assert not any(d["id"] == job_id for d in state()["diagnoses"]), (
                "Failed persistence must not create queue entry"
            )
            if endpoint == "/api/shot":
                assert not any(
                    p["url"].endswith("/api/diagnose") for p in posts[start:]
                ), "Diagnosis was posted despite failed thumbnail"
            page.screenshot(
                path=str(
                    artifacts
                    / (
                        "thumbnail-failed.png"
                        if endpoint == "/api/shot"
                        else "diagnosis-failed.png"
                    )
                ),
                full_page=True,
            )
            page.unroute(pattern)
            diagnosis = infer(
                lambda: low.get_by_role(
                    "button", name="Retry saving", exact=True
                ).click(),
                low_fixture["file"],
            )
            assert diagnosis["id"] == job_id, "Retry changed job ID"
            expect(
                low.get_by_text("expert photograph queued", exact=True)
            ).to_be_visible()
            assert sum(d["id"] == job_id for d in state()["diagnoses"]) == 1
            if endpoint == "/api/diagnose":
                assert (
                    sum(p["url"].endswith("/api/shot") for p in posts[start:]) == 1
                ), "Diagnosis retry re-uploaded thumbnail"
            evidence.setdefault("persistence_retries", []).append(
                {
                    "endpoint": endpoint,
                    "id": job_id,
                    "saved_once": True,
                    "posts": posts[start:],
                }
            )

        check(
            "Injected thumbnail failure: no false queue, retained inference, stable-ID successful retry",
            lambda: persistence_failure("/api/shot"),
        )
        check(
            "Injected diagnosis-save failure: no false queue, retained thumbnail, no duplicate upload, stable-ID retry",
            lambda: persistence_failure("/api/diagnose"),
        )

        def invalid_writes():
            original = {d["id"] for d in state()["diagnoses"]}
            valid = {
                "id": "production-invalid",
                "plotId": "plot-c",
                "poleId": "pole-3",
                "classCode": 3,
                "confidence": 0.9,
                "abstained": False,
            }
            invalid = [
                None,
                {**valid, "top3": {}},
                {**valid, "top3": None},
                {**valid, "top3": [None]},
                {**valid, "confidence": "NaN"},
                {**valid, "top3": [{"classCode": 3, "label": "blast", "p": None}]},
                {**valid, "plotId": "plot-a", "poleId": "pole-1"},
            ]
            for body in invalid:
                response = context.request.post(
                    base + "/api/diagnose",
                    data=json.dumps(body),
                    headers={"Content-Type": "application/json"},
                )
                assert response.status == 400 and response.json()["ok"] is False, (
                    response.text()
                )
            assert {d["id"] for d in state()["diagnoses"]} == original
            evidence["malformed_write_rejections"] = len(invalid)

        check(
            "Production API rejects malformed/null/NaN/ranking and unsupported-crop writes without poisoning persisted UI data",
            invalid_writes,
        )

        def expert():
            navigate("/expert")
            diagnosis = evidence["low_confidence"]
            packet = page.locator("section.panel").filter(
                has=page.locator(f'img[src="{diagnosis["imageRef"]}"]')
            )
            expect(packet).to_have_count(1)
            image = packet.get_by_alt_text("leaf submitted for diagnosis")
            expect(image).to_be_visible()
            assert image.evaluate("img => img.complete && img.naturalWidth > 0")
            packet.locator("select").select_option("3")
            note = "Production regression: photographed ambiguous rice leaf reviewed."
            packet.get_by_placeholder("Note for the farmer record (optional)").fill(
                note
            )
            with page.expect_response(
                lambda r: r.url.endswith("/api/expert") and r.request.method == "POST"
            ) as saved:
                packet.get_by_role("button", name="Record verdict", exact=True).click()
            verdict = saved.value.json()["diagnosis"]
            expected = f"{'confirmed' if diagnosis['classCode'] == 3 else 'corrected'}: Paddy leaf blast"
            assert (
                verdict["expertVerdict"] == expected and verdict["expertNote"] == note
            )
            page.reload()
            page.wait_for_load_state("networkidle")
            expect(panel("Answered").get_by_text(expected, exact=True)).to_be_visible()
            expect(panel("Answered").get_by_text(note, exact=False)).to_be_visible()
            persisted = next(
                d for d in state()["diagnoses"] if d["id"] == diagnosis["id"]
            )
            assert (
                persisted["expertVerdict"] == expected
                and persisted["top3"] == diagnosis["top3"]
                and persisted["imageRef"] == diagnosis["imageRef"]
            )
            evidence["expert_persisted"] = persisted
            page.screenshot(path=str(artifacts / "expert-verdict.png"), full_page=True)

        check(
            "Expert UI photograph loads; selected verdict and note persist after reload without losing model ranking",
            expert,
        )

        def capture():
            navigate("/capture")
            page.locator("select").select_option("plot-a")
            expect(
                page.get_by_text("Unsupported crop: paddy only", exact=False)
            ).to_be_visible()
            expect(page.locator('input[type="file"]')).to_be_disabled()
            page.locator("select").select_option("plot-c")
            expect(page.locator('input[type="file"]')).to_be_enabled()
            diagnosis = infer(
                lambda: page.locator('input[type="file"]').set_input_files(
                    str(fixtures_dir / accepted_fixture["file"])
                ),
                accepted_fixture["file"],
            )
            assert not diagnosis["abstained"]
            expect(
                page.get_by_text(confidence_text(diagnosis["confidence"]), exact=True)
            ).to_be_visible()
            expect(
                page.get_by_text("original image is not uploaded", exact=False)
            ).to_be_visible()
            evidence.update(
                {"capture": diagnosis, "capture_ui": page.locator("body").inner_text()}
            )
            page.screenshot(path=str(artifacts / "capture-result.png"), full_page=True)

        check(
            "Capture blocks unsupported Plot A, supports Plot C upload, honest probability/privacy and JPEG thumbnail",
            capture,
        )

        def dashboard():
            navigate("/")
            expect(page.get_by_text("0 connected ESP32", exact=False)).to_be_visible()
            page.get_by_role(
                "button", name=re.compile(r"^Diagnosis.*on-device leaf model$")
            ).click()
            leaf = panel("Leaf capture")
            leaf.locator("select").select_option("plot-c")
            file = low_fixture["file"]
            diagnosis = infer(
                lambda: page.locator(
                    f'button:has(img[src="/fixtures/{file}"])'
                ).click(),
                file,
            )
            assert (
                diagnosis["classCode"] != 6
                and diagnosis["confidence"] < floor
                and diagnosis["abstained"]
            )
            expect(
                panel("Diagnosis").get_by_text("I do not know", exact=True)
            ).to_be_visible()
            expect(
                panel("Diagnosis").get_by_text(
                    "Thumbnail and diagnosis saved to field identity", exact=True
                )
            ).to_be_visible()
            evidence.update(
                {
                    "dashboard_diagnosis": diagnosis,
                    "dashboard_diagnosis_ui": panel("Diagnosis").inner_text(),
                }
            )
            page.screenshot(
                path=str(artifacts / "dashboard-diagnosis.png"), full_page=True
            )

        check(
            "Main diagnosis navigation and genuine low-confidence model result save photograph and ranking to paddy Plot C",
            dashboard,
        )
        check("Farmer route renders hydrated field UI", lambda: navigate("/farmer"))

        def redesigned_modules():
            page.set_viewport_size({"width": 1440, "height": 900})
            navigate("/")
            expect(
                page.get_by_role("heading", name=re.compile(r"^Plot A"))
            ).to_be_visible()
            body_text = page.inner_text("body").lower()
            assert "bhalwal" not in body_text, "Unexpected Bhalwal text on /"
            assert "jammu" in body_text, "Expected Jammu branding on /"
            expect(
                page.get_by_role("heading", name="Cross-plot telemetry matrix")
            ).to_be_visible()
            page.screenshot(
                path=str(artifacts / "dashboard-overview.png"), full_page=True
            )

            page.get_by_role("button", name="3D Terrain", exact=True).click()
            terrain_region = page.locator(
                '[role="region"][aria-label="Interactive 3D Jammu field terrain"]'
            )
            expect(terrain_region).to_be_visible()
            if terrain_region.locator("canvas").count() > 0 or terrain_region.get_by_text("3D WebGL").count() > 0:
                expect(terrain_region.locator("canvas")).to_be_visible()
                page.wait_for_timeout(400)
            page.screenshot(
                path=str(artifacts / "dashboard-overview-3d.png"), full_page=True
            )
            page.get_by_role("button", name="2D Map", exact=True).click()

            with page.expect_response(
                lambda r: r.url.endswith("/api/sim/tick") and r.request.method == "POST"
            ) as step_res:
                page.get_by_role("button", name="Step +1 tick", exact=True).click()
            assert step_res.value.status == 200

            page.locator("nav button").filter(has_text="Water & ET0").click()
            expect(
                page.get_by_role("heading", name="Root-zone storage & valve actuation")
            ).to_be_visible()
            expect(
                page.get_by_role("heading", name="Root-zone 3D moisture profile")
            ).to_be_visible()

            page.get_by_role("button", name="Full 24h planner", exact=True).click()
            expect(
                page.get_by_role("heading", name="24-hour spray planner & drift thresholds")
            ).to_be_visible()
            expect(
                panel("24-hour spray planner & drift thresholds").locator(
                    "svg path.recharts-line-curve"
                ).first
            ).to_be_visible()
            page.screenshot(
                path=str(artifacts / "dashboard-spray.png"), full_page=True
            )

            page.locator("nav button").filter(has_text="Field & Soil").click()
            id_text = page.inner_text("body").lower()
            assert "bhalwal" not in id_text and "jk-bhw-" not in id_text
            expect(page.get_by_text(re.compile(r"JK-JMU-"))).to_be_visible()
            expect(
                page.get_by_role("button", name="Download Dossier JSON", exact=True)
            ).to_be_enabled()
            expect(
                page.get_by_role("button", name="Print Dossier", exact=True)
            ).to_be_enabled()
            page.locator("#fao-water-slider").fill("220")
            expect(
                page.get_by_text("Simulated FAO-33 sensitivity — not a yield guarantee")
            ).to_be_visible()
            page.screenshot(
                path=str(artifacts / "dashboard-identity.png"), full_page=True
            )

            page.locator("nav button").filter(has_text="Radio 24B").click()
            with page.expect_response(
                lambda r: r.url.endswith("/api/ingest") and r.request.method == "POST"
            ) as ingest_res:
                page.get_by_role("button", name="Send test twin frame", exact=True).click()
            assert ingest_res.value.status == 200
            assert ingest_res.value.json().get("simulated") is True
            assert all(p["mode"] == "simulated" for p in state()["poles"])

            page.locator("nav button").filter(has_text="Wildlife Guard").click()
            expect(
                page.get_by_role("heading", name="Perimeter Guard Desk")
            ).to_be_visible()
            expect(
                page.get_by_role("heading", name="Pole deterrence 3D preview")
            ).to_be_visible()
            stop_btn = page.get_by_role("button", name="Stop outputs", exact=True)
            expect(stop_btn).to_be_enabled()

            page.locator("nav button").filter(has_text="Gov Schemes").click()
            expect(
                page.get_by_text("Readiness, not entitlement", exact=True)
            ).to_be_visible()
            expect(
                page.get_by_role("heading", name="Available programmes")
            ).to_be_visible()
            page.screenshot(
                path=str(artifacts / "dashboard-schemes.png"), full_page=True
            )

            page.locator("nav button").filter(has_text="Mandi & Ledger").click()
            expect(
                page.get_by_role("heading", name="Gazetted MSP comparison")
            ).to_be_visible()
            expect(
                page.get_by_role("heading", name="Agmarknet unavailable")
            ).to_be_visible()
            expect(
                page.get_by_role("heading", name="7-day weather forecast")
            ).to_be_visible()
            expect(
                panel("7-day weather forecast").locator("svg path.recharts-line-curve")
            ).to_have_count(1)

            page.locator("nav button").filter(has_text="Poles & Twin").click()
            expect(
                page.get_by_role("heading", name="Actuators & fault sandbox")
            ).to_be_visible()
            with page.expect_response(
                lambda r: r.url.endswith("/api/sim/water") and r.request.method == "POST"
            ) as water_res, page.expect_response(
                lambda r: r.url.endswith("/api/sim/tick") and r.request.method == "POST"
            ) as tick_res:
                page.get_by_role("button", name="Pour +2 L", exact=True).click()
            assert water_res.value.status == 200
            assert tick_res.value.status == 200

            navigate("/farmer")
            expect(page.locator(".farmer-view-grid")).to_be_visible()
            expect(page.locator('[data-testid="farmer-field-3d"]')).to_be_visible()
            assert "bhalwal" not in page.inner_text("body").lower()
            page.screenshot(
                path=str(artifacts / "farmer-today-desktop.png"), full_page=True
            )
            page.set_viewport_size({"width": 360, "height": 740})
            page.wait_for_function(
                "() => window.innerWidth <= 370 && document.querySelector('.farmer-bottom-nav') !== null"
            )
            overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
            )
            assert overflow <= 1, f"Mobile /farmer horizontal overflow at 360px: {overflow}px"
            page.screenshot(
                path=str(artifacts / "farmer-today-mobile.png"), full_page=True
            )
            page.set_viewport_size({"width": 1280, "height": 720})

        check(
            "Redesigned dashboard views (Water, Guard, Schemes, Market, Poles Pour +2 L) and responsive Farmer shell verify cleanly",
            redesigned_modules,
        )

        def water_history():
            response = context.request.get(base + "/api/water/history?node=3&limit=20")
            assert response.status == 200, response.text()
            return response.json()

        def irrigation_recommendation():
            response = context.request.post(base + "/api/reset")
            assert response.status == 200
            baseline = state()
            decision = next(d for d in baseline["decisions"] if d["plotId"] == "plot-c")
            assert (
                decision["netMinutes"] == 240
                and decision["netLitres"] == 6000
                and decision["flowLpm"] == 25
            ), decision
            totals_before = water_history()["totals"]

            # Nothing is applied at START: accrual is elapsed pump time, not the
            # scheduled recommendation. 240 min x 25 L/min = 6000 L gross,
            # 5400 L net at the assumed 0.9 efficiency.
            applied = context.request.post(
                base + "/api/command",
                data={"nodeId": 3, "valve": "open", "minutes": decision["netMinutes"]},
            )
            assert applied.status == 200, applied.text()
            command = applied.json()
            run = command["run"]
            assert command["appliedLitres"] == 0, command
            assert run["status"] == "running", run
            assert run["scheduledGrossLitres"] == 6000, run
            assert run["scheduledNetLitres"] == 5400, run
            assert run["appliedGrossLitres"] == 0 and run["appliedNetLitres"] == 0, run
            assert run["flowLpm"] == 25 and run["efficiency"] == 0.9, run
            assert run["source"] == "emulated-estimate", run
            assert run["quantityBasis"] in ("derived-emulated", "final-emulated"), run
            # Server-internal duration only. A client-vs-server absolute bracket is
            # unsafe across runtimes, so the freshness check stays deliberately loose.
            assert run["until"] - run["updatedAt"] == 240 * 60000, run
            assert abs(run["updatedAt"] - int(time.time() * 1000)) <= 10_000, run

            try:
                started_totals = water_history()["totals"]
                assert started_totals["count"] == totals_before["count"] + 1, (
                    totals_before,
                    started_totals,
                )
                # Reads must not create ledger rows or credit litres.
                for _ in range(3):
                    assert context.request.get(base + "/api/state").status == 200
                after_reads = water_history()
                assert after_reads["totals"]["count"] == started_totals["count"], (
                    started_totals,
                    after_reads["totals"],
                )
                assert not any(
                    event.get("litres") == 6000 for event in after_reads["water"]
                ), after_reads["water"]

                elapsed_ms = max(0, int(time.time() * 1000) - run["startedAt"])
                stopped = context.request.post(
                    base + "/api/command", data={"nodeId": 3, "valve": "close"}
                )
                assert stopped.status == 200, stopped.text()
                final_run = stopped.json()["run"]
                assert final_run["id"] == run["id"], final_run
                assert final_run["status"] in ("stopped", "expired"), final_run
                assert final_run["quantityBasis"] == "final-emulated", final_run
                gross_expected = min(6000.0, 25 * elapsed_ms / 60000)
                net_expected = gross_expected * 0.9
                # Tolerance covers the client/server clock difference only.
                tolerance = max(2.0, 25 * 2 / 60)
                assert 0 <= final_run["appliedGrossLitres"] < 6000, final_run
                assert (
                    abs(final_run["appliedGrossLitres"] - gross_expected) <= tolerance
                ), (final_run, gross_expected)
                assert abs(final_run["appliedNetLitres"] - net_expected) <= tolerance, (
                    final_run,
                    net_expected,
                )

                finalized = water_history()
                rows = [
                    event
                    for event in finalized["water"]
                    if event.get("runId") == run["id"]
                ]
                assert len(rows) == 1, rows
                assert rows[0]["origin"] == "emulated-run", rows[0]
                assert rows[0]["source"] == "virtual", rows[0]
                assert abs(rows[0]["litres"] - net_expected) <= tolerance, rows[0]
                assert abs(rows[0]["grossLitres"] - gross_expected) <= tolerance, rows[
                    0
                ]

                # Repeated Stop and reads must not duplicate the final record.
                context.request.post(
                    base + "/api/command", data={"nodeId": 3, "valve": "close"}
                )
                for _ in range(2):
                    assert context.request.get(base + "/api/state").status == 200
                repeated = water_history()
                assert (
                    len(
                        [
                            event
                            for event in repeated["water"]
                            if event.get("runId") == run["id"]
                        ]
                    )
                    == 1
                ), repeated["water"]

                before_commands = state()["commands"]
                before_count = repeated["totals"]["count"]
                rejected = context.request.post(
                    base + "/api/command",
                    data={"nodeId": 3, "valve": "open", "minutes": 1441},
                )
                assert rejected.status == 400 and not rejected.json()["ok"]
                assert state()["commands"] == before_commands
                assert water_history()["totals"]["count"] == before_count

                evidence["seeded_irrigation_command"] = {
                    "decision": decision,
                    "start": command,
                    "final_run": final_run,
                    "final_event": rows[0],
                    "elapsed_ms": elapsed_ms,
                    "bounded_rejection_status": rejected.status,
                    "no_rejection_writes": True,
                }
            finally:
                # A failed assertion must not leave a 240-minute run open; that
                # previously cascaded into networkidle timeouts in later checks.
                try:
                    context.request.post(
                        base + "/api/command", data={"nodeId": 3, "valve": "close"}
                    )
                except Exception:  # noqa: BLE001 - cleanup must never mask a failure
                    pass

        check(
            "Seeded Plot C 240-minute recommendation applies 0 L at START, schedules 6000 L gross / 5400 L net, accrues by elapsed pump time, finalizes exactly one row, and rejects excessive duration without writes",
            irrigation_recommendation,
        )

        def cli_serialization():
            source = "import {encodeFrame,frameToHex} from './src/lib/frame'; const bytes=encodeFrame({nodeId:2,seq:61313,timestamp:1,soil15:42,soil45:48,airTemp:22,rh:60,light:1000,soilTemp:20,battery:3.8,rssi:null,snr:null,diseaseClass:255,confidence:0,flags:0}); const hex=frameToHex(bytes); bytes[4]^=1; console.log(JSON.stringify({hex,badCrc:frameToHex(bytes)}));"
            serialized = subprocess.run(
                ["node", "node_modules/tsx/dist/cli.mjs", "-e", source],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=True,
            )
            frames = json.loads(serialized.stdout)
            assert len(frames["hex"]) == 71
            headers = {"x-bhumesh-sim": "1"}
            replies = []
            for value in [frames["hex"], frames["hex"].replace(" ", "")]:
                response = context.request.post(
                    base + "/api/ingest", data={"hex": value}, headers=headers
                )
                assert response.status == 200, response.text()
                reply = response.json()
                assert (
                    reply["seq"] == 61313
                    and reply["bytes"] == 24
                    and reply["simulated"] is True
                )
                replies.append(reply)
            stored = state()
            assert all(p["mode"] == "simulated" for p in stored["poles"])
            assert any(
                p["seq"] == 61313
                and p["nodeId"] == 2
                and p["crcOk"]
                and p["decoded"]["soil15"] == 42
                for p in stored["packets"]
            )
            before_packets = [p["id"] for p in stored["packets"] if p["seq"] == 61313]
            invalid_statuses = []
            for value in [
                frames["hex"][:-3],
                frames["hex"] + " 00",
                frames["hex"].replace(" ", "  ", 1),
                frames["hex"] + "\n",
            ]:
                rejected = context.request.post(
                    base + "/api/ingest", data={"hex": value}, headers=headers
                )
                assert rejected.status == 400
                invalid_statuses.append(rejected.status)
            bad_crc = context.request.post(
                base + "/api/ingest", data={"hex": frames["badCrc"]}, headers=headers
            )
            assert bad_crc.status == 422 and bad_crc.json()["error"] == "crc"
            assert [
                p["id"] for p in state()["packets"] if p["seq"] == 61313
            ] == before_packets
            evidence["cli_hex_ingest"] = {
                "actual_serialized_hex": frames["hex"],
                "replies": replies,
                "malformed_statuses": invalid_statuses,
                "bad_crc_status": bad_crc.status,
            }

        check(
            "Actual frameToHex(encodeFrame()) CLI spaced/contiguous production ingest works; malformed forms and CRC are blocked",
            cli_serialization,
        )

        def labels():
            navigate("/demo")
            expect(
                panel("Simulation A · two-season yield").get_by_text(
                    re.compile(r"^simulated$", re.I)
                )
            ).to_be_visible()
            expect(
                panel("Simulation B · village alert map").get_by_text(
                    re.compile(r"^simulated geometry$", re.I)
                )
            ).to_be_visible()
            expect(
                panel("Simulation A · two-season yield").get_by_text(
                    "synthetic yield", exact=False
                )
            ).to_be_visible()
            expect(
                panel("Simulation B · village alert map").get_by_text(
                    "all farms, weather and seed evidence are synthetic", exact=False
                )
            ).to_be_visible()
            evidence["simulation_labels"] = [
                panel("Simulation A · two-season yield").inner_text(),
                panel("Simulation B · village alert map").inner_text(),
            ]

        check(
            "Both simulations are explicitly synthetic and no hardware is implied",
            labels,
        )
        check("No browser runtime or hydration errors", lambda: assert_empty(errors))
        check(
            "Final handoff UI reset restores baseline and leaves /demo ready",
            hydrate_reset,
        )
        page.screenshot(path=str(artifacts / "handoff-reset-demo.png"), full_page=True)
        browser.close()

    release_after = snapshot(base)
    check(
        "Frozen release bytes unchanged; all local/served model and fixture hashes match",
        lambda: assert_equal(release_before, release_after),
    )
    evidence.update(
        {
            "release_after": release_after,
            "runtime_errors": errors,
            "console_errors": console_errors,
            "failed_http": failed_http,
        }
    )
    report = {
        "passed": sum(r["passed"] for r in results),
        "failed": sum(not r["passed"] for r in results),
        "results": results,
        "evidence": evidence,
    }
    (artifacts / "browser-report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"RESULT {report['passed']} passed / {report['failed']} failed; artifacts {artifacts}"
    )
    return bool(report["failed"])


def assert_empty(values):
    assert not values, values


def assert_equal(a, b):
    assert a == b, "Frozen release changed during browser verification"


if __name__ == "__main__":
    raise SystemExit(main())
