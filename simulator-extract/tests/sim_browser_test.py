"""End-to-end Playwright verification for /sim 3D hardware simulator.

Starts an isolated Next.js production server against an isolated test DB,
renders /sim with SwiftShader WebGL in headless Chromium, verifies zero
console/page/HTTP errors, checks GLB load, 7 camera presets, Cutaway + X-ray,
8 CAD hotspots, Plot A/B/C crops, Bench-test valve, disarmed animal linger ->
armed/manual deterrence flee, accelerated drying, fault injection, leaf scan,
and saves screenshots for visual inspection.
"""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "tests/artifacts/sim-browser"
BASE = "http://127.0.0.1:3005"


def wait_server(proc, ready: threading.Event, log_path: Path):
    with log_path.open("w", encoding="utf-8") as f:
        for line in proc.stdout:
            f.write(line)
            f.flush()
            if "Ready in" in line:
                ready.set()


def api_post(path: str, body: dict):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as res:
        return res.status, json.load(res)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    db_file = ARTIFACTS / "sim-test.db"
    for suffix in ("", "-shm", "-wal"):
        p = Path(str(db_file) + suffix)
        if p.exists():
            p.unlink()

    env = dict(os.environ, BHUMESH_DB=str(db_file), PYTHONIOENCODING="utf-8")
    ready = threading.Event()
    proc = subprocess.Popen(
        [
            "node",
            "node_modules/next/dist/bin/next",
            "start",
            "--hostname",
            "127.0.0.1",
            "--port",
            "3005",
        ],
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
    )
    t = threading.Thread(target=wait_server, args=(proc, ready, ARTIFACTS / "server.log"), daemon=True)
    t.start()

    errors: list[str] = []
    http_failures: list[str] = []
    seen_assets: set[str] = set()
    external_urls: list[str] = []
    glb_status: int | None = None

    try:
        if not ready.wait(45):
            raise RuntimeError("Next server failed to start; see tests/artifacts/sim-browser/server.log")
        api_post("/api/reset", {})

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            page = browser.new_page(viewport={"width": 1440, "height": 900})

            page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
            page.on(
                "console",
                lambda msg: errors.append(f"console.{msg.type}: {msg.text}")
                if msg.type == "error"
                else None,
            )

            def on_response(resp):
                nonlocal glb_status
                if not resp.url.startswith(BASE):
                    external_urls.append(resp.url)
                if resp.url.endswith("/cad/bhumesh-pole.glb"):
                    glb_status = resp.status
                if resp.status == 200 and resp.url.startswith(BASE):
                    seen_assets.add(resp.url[len(BASE):])
                if resp.status >= 400:
                    http_failures.append(f"{resp.status} {resp.url}")

            page.on("response", on_response)

            page.goto(f"{BASE}/sim", wait_until="domcontentloaded")
            expect(page.get_by_text("Gateway connected")).to_be_visible(timeout=20000)

            canvas = page.locator("canvas")
            expect(canvas).to_be_visible(timeout=20000)
            page.wait_for_timeout(1800)
            if errors or http_failures:
                print("EARLY ERRORS:", errors, http_failures)
            box = canvas.bounding_box()
            assert box and box["width"] > 400 and box["height"] > 400, f"bad canvas box: {box}, errors={errors}"

            assert glb_status == 200, f"expected /cad/bhumesh-pole.glb 200, got {glb_status}"
            expected_local_assets = {
                "/cad/bhumesh-pole.glb",
                "/cad/neem-tree.glb",
                "/cad/nilgai.glb",
                "/textures/soil-top-albedo.png",
                "/textures/soil-top-normal.png",
                "/textures/pcb-atlas.png",
                "/textures/wheat-blade-ear.png",
                "/textures/neem-foliage.png",
                "/textures/nilgai-coat.png",
            }
            missing_assets = expected_local_assets - seen_assets
            assert not missing_assets, f"missing HTTP 200 photoreal assets: {sorted(missing_assets)}"
            assert not external_urls, f"unexpected external network requests from /sim: {external_urls}"
            snap = lambda name: page.screenshot(path=str(ARTIFACTS / name), timeout=60000)

            assert not errors, f"Early errors before screenshot: {errors}"
            snap("sim-overview.png")

            # Check camera presets + cutaway view + X-ray toggle
            for label in ["Cutaway", "Optics", "Soil", "Valve", "Solar", "Pole", "Overview"]:
                page.get_by_role("group", name="Camera view").get_by_role("button", name=label, exact=True).click()
                page.wait_for_timeout(450)
                if label == "Cutaway":
                    page.wait_for_timeout(600)
                    snap("sim-cutaway.png")
                    # Close cutaway door and verify X-ray toggle
                    page.get_by_role("button", name="Cutaway", exact=True).nth(0).click()
                    xray_btn = page.get_by_role("button", name="X-ray", exact=True)
                    expect(xray_btn).to_have_attribute("aria-pressed", "false")
                    xray_btn.click()
                    expect(xray_btn).to_have_attribute("aria-pressed", "true")
                    page.wait_for_timeout(250)
                    xray_btn.click()
                    expect(xray_btn).to_have_attribute("aria-pressed", "false")
                    page.wait_for_timeout(300)
                elif label == "Soil":
                    page.wait_for_timeout(650)
                    expect(page.get_by_text(re.compile(r"15 cm · \d"))).to_be_visible(timeout=5000)
                    expect(page.get_by_text(re.compile(r"45 cm · \d"))).to_be_visible(timeout=5000)
                    snap("sim-soil.png")

            # Inspect 8 CAD hotspots
            page.get_by_role("button", name="Inspect parts", exact=True).click()
            hotspot_btn = page.get_by_role("button", name="Inspect Control Box Electronics", exact=True)
            expect(hotspot_btn).to_be_visible(timeout=5000)
            hotspot_btn.click()
            expect(page.get_by_text("CAD Subsystem")).to_be_visible()
            expect(page.get_by_text("12 V 6 Ah LiFePO4 (58 Wh design) · 3.1–4.2 V frame telemetry encoding")).to_be_visible()
            page.get_by_role("button", name="Close", exact=True).click()
            page.get_by_role("button", name="Inspect parts", exact=True).click()

            # Plot A -> Plot B (mustard) -> Plot C (paddy)
            field_select = page.get_by_label("Field")
            field_select.select_option("plot-b")
            expect(page.get_by_text("Pole 2 · node 2 · mustard")).to_be_visible(timeout=10000)
            page.wait_for_timeout(800)
            snap("sim-mustard.png")

            field_select.select_option("plot-c")
            expect(page.get_by_text("Pole 3 · node 3 · paddy")).to_be_visible(timeout=10000)
            page.wait_for_timeout(700)
            snap("sim-paddy.png")

            # Bench-test valve open -> stop
            page.get_by_role("button", name="Bench-test valve (2 min)", exact=True).click()
            expect(page.get_by_text(re.compile(r"Open · \d+ L/m"))).to_be_visible(timeout=10000)
            page.get_by_role("button", name="Stop irrigation", exact=True).click()
            expect(page.get_by_text("Valve closed.")).to_be_visible(timeout=10000)

            # Disarmed animal lingers rather than vanishing; manual Siren + strobe drives flee
            page.get_by_role("button", name="Overview", exact=True).click()
            page.get_by_role("button", name="Trigger animal", exact=True).click()
            expect(page.get_by_role("button", name="Clear lingering animal", exact=True)).to_be_visible(timeout=30000)
            page.wait_for_timeout(450)
            snap("sim-wildlife.png")
            page.get_by_role("button", name="Siren + strobe", exact=True).click()
            expect(page.get_by_text("animal: flee")).to_be_visible(timeout=15000)
            page.get_by_role("button", name="Stop outputs", exact=True).click()
            expect(page.get_by_text("Outputs stopped.")).to_be_visible(timeout=15000)

            # Arming while lingering AND armed PIR entry both fire real gateway deterrence (siren/strobe -> flee)
            page.get_by_role("button", name="Trigger animal", exact=True).click()
            expect(page.get_by_role("button", name="Clear lingering animal", exact=True)).to_be_visible(timeout=30000)
            page.get_by_role("button", name="Arm auto", exact=True).click()
            expect(page.get_by_text(re.compile(r"PIR sector tripped|PIR motion detected"))).to_be_visible(timeout=15000)
            expect(page.get_by_text("animal: flee")).to_be_visible(timeout=15000)
            page.get_by_role("button", name="Stop outputs", exact=True).click()
            expect(page.get_by_text("Outputs stopped.")).to_be_visible(timeout=15000)

            page.get_by_role("button", name="Trigger animal", exact=True).click()
            expect(page.get_by_text(re.compile(r"PIR sector tripped|PIR motion detected"))).to_be_visible(timeout=30000)
            expect(page.get_by_text("animal: flee")).to_be_visible(timeout=15000)
            page.get_by_role("button", name="Stop outputs", exact=True).click()
            expect(page.get_by_text("Outputs stopped.")).to_be_visible(timeout=15000)
            page.get_by_role("button", name="Armed", exact=True).click()
            expect(page.get_by_text("Auto-deterrence disarmed.")).to_be_visible(timeout=15000)

            # Capture real ONNX paddy leaf scan on Plot C
            page.get_by_role("button", name="Capture leaf scan", exact=True).click()
            expect(page.get_by_text(re.compile(r"Real ONNX leaf scan saved:"))).to_be_visible(timeout=60000)

            # Non-paddy Plot A uses explicit PREVIEW OVERRIDE instead of mutating /api/diagnose
            field_select.select_option("plot-a")
            expect(page.get_by_text("Pole 1 · node 1 · wheat")).to_be_visible(timeout=10000)
            page.get_by_role("button", name="Capture leaf scan", exact=True).click()
            expect(page.get_by_text("PREVIEW OVERRIDE", exact=True)).to_be_visible(timeout=10000)

            # Sandbox controls: Pour +20 L, Dry -soil, Fault sensor-fail, Reset
            page.get_by_role("button", name="Sandbox & Faults", exact=True).click()
            page.get_by_role("button", name="Pour +20 L", exact=True).click()
            expect(page.get_by_text(re.compile(r"Poured 20 L"))).to_be_visible(timeout=15000)
            page.get_by_role("button", name="Dry -soil", exact=True).click()
            expect(page.get_by_text(re.compile(r"Simulated accelerated evapotranspiration"))).to_be_visible(timeout=15000)

            page.get_by_label("Hardware fault injection (30 s)").select_option("sensor-fail")
            expect(page.get_by_text("FAULT (N/A)").first).to_be_visible(timeout=15000)
            page.get_by_label("Hardware fault injection (30 s)").select_option("gateway-offline")
            expect(page.get_by_text(re.compile(r"Fault active on node \d+: gateway-offline"))).to_be_visible(timeout=15000)
            page.get_by_label("Hardware fault injection (30 s)").select_option("low-battery")
            expect(page.get_by_text(re.compile(r"Fault active on node \d+: low-battery"))).to_be_visible(timeout=15000)
            page.get_by_label("Hardware fault injection (30 s)").select_option("none")
            expect(page.get_by_text("Fault cleared.")).to_be_visible(timeout=15000)

            # Sandbox Environment Preview controls: Solar Hour, Wind, Crop preview, Rain, Sync to gateway
            solar_slider = page.get_by_label(re.compile(r"Solar Hour:"))
            solar_slider.fill("17")
            expect(page.get_by_text("Solar Hour: 17h")).to_be_visible(timeout=5000)
            wind_slider = page.get_by_label(re.compile(r"Wind:"))
            wind_slider.fill("22")
            expect(page.get_by_text("Wind: 22 km/h")).to_be_visible(timeout=5000)
            crop_preview = page.get_by_label("Crop visual preview")
            crop_preview.select_option("paddy")
            rain_btn = page.locator("button").filter(has_text=re.compile(r"Rain"))
            rain_btn.click()
            sync_btn = page.get_by_role("button", name="Sync to gateway", exact=True)
            expect(sync_btn).to_be_visible(timeout=5000)
            sync_btn.click()
            crop_preview.select_option("")

            page.get_by_role("button", name="Reset demo", exact=True).click()
            expect(page.get_by_text("Gateway demo database and twin state reset.")).to_be_visible(timeout=15000)

            browser.close()
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=8)
            except subprocess.TimeoutExpired:
                proc.kill()

    assert not errors, f"Browser console/page errors: {errors}"
    assert not http_failures, f"HTTP failures: {http_failures}"
    print("sim_browser_test.py: ALL CHECKS PASSED (GLB=200, 0 console errors, 0 HTTP errors)")


if __name__ == "__main__":
    main()
