"""Independent browser/API checks; native Playwright actions, read-only JS observations.

Uses an explicitly selected local simulation server. Failures are retained, not
silenced by weaker assertions. Test evidence includes HTTP intent and screenshots.
"""

import argparse
import io
import json
from pathlib import Path
import re
import sys
import time
import traceback

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", required=True)
    parser.add_argument("--artifacts", required=True)
    args = parser.parse_args()
    base, artifacts = args.base_url.rstrip("/"), Path(args.artifacts)
    artifacts.mkdir(parents=True, exist_ok=True)
    results, evidence, posts, errors = [], {}, [], []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 390, "height": 844}, reduced_motion="reduce"
        )
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on(
            "request",
            lambda request: (
                posts.append({"url": request.url, "body": request.post_data_json})
                if request.method == "POST" and "/api/" in request.url
                else None
            ),
        )

        def api(route, body=None):
            response = (
                context.request.get(base + route)
                if body is None
                else context.request.post(base + route, data=body)
            )
            return response.status, response.json()

        def screenshot(name):
            page.screenshot(path=str(artifacts / (name + ".png")), full_page=True)

        def check(name, fn):
            try:
                fn()
                results.append({"name": name, "passed": True})
                print("PASS", name, flush=True)
            except Exception as error:
                results.append(
                    {
                        "name": name,
                        "passed": False,
                        "error": str(error),
                        "traceback": traceback.format_exc(),
                    }
                )
                print("FAIL", name, str(error), flush=True)
                screenshot("failure-" + str(len(results)))
            finally:
                page.unroute("**/api/deterrence*")
                page.unroute("**/api/command")
                page.unroute("**/api/shot")
                page.unroute("**/api/diagnose")

        def navigate():
            response = page.goto(base + "/farmer")
            assert response.status == 200
            page.wait_for_load_state("networkidle")
            expect(
                page.locator("header button[aria-haspopup=dialog]").first
            ).to_be_visible()

        def language(native, code):
            page.locator("header button[aria-haspopup=dialog]").first.click()
            page.get_by_role("dialog").get_by_role(
                "button", name=re.compile("^" + native)
            ).click()
            expect(page.locator(".farmer-shell")).to_have_attribute("lang", code)

        def field(farmer):
            page.locator("header button[aria-haspopup=dialog]").nth(1).click()
            page.get_by_role("dialog").get_by_role(
                "button", name=re.compile("^" + farmer)
            ).click()
            expect(page.locator("header")).to_contain_text(farmer)

        def tab(name):
            page.locator("nav:visible").get_by_role(
                "button", name=name, exact=True
            ).click()

        def guard():
            tab("Guard")
            expect(
                page.get_by_role("button", name="Stop outputs", exact=True)
            ).to_be_visible()

        def stop_guard(node=1):
            assert api("/api/deterrence", {"nodeId": node, "action": "stop"})[0] == 200

        navigate()
        language("English", "en")

        def layouts():
            measurements = []
            for native, code, tabs in [
                ("English", "en", ["Today", "Water", "Crop", "Guard", "More"]),
                ("हिन्दी", "hi", ["आज", "पानी", "फसल", "रखवाली", "अधिक"]),
                ("डोगरी", "doi", ["अज्ज", "पाणी", "फसल", "रखवाली", "होर"]),
            ]:
                language(native, code)
                for width in [360, 390, 768, 1280, 1440]:
                    page.set_viewport_size({"width": width, "height": 900})
                    for name in tabs:
                        # Read rendered labels rather than assuming a stale Dogri label.
                        nav_buttons = page.locator("nav:visible button")
                        index = tabs.index(name)
                        nav_buttons.nth(index).click()
                        if index == 3:
                            expect(page.locator("main section").first).to_be_visible()
                        row = page.evaluate("""() => ({width:innerWidth, scroll:document.documentElement.scrollWidth,
                            sidebar: getComputedStyle(document.querySelector('aside')).display,
                            bottom:getComputedStyle(document.querySelector('.farmer-bottom-nav')).display,
                            overflow:[...document.querySelectorAll('main *')].filter(e=> {
                              const r=e.getBoundingClientRect();return r.width && (r.right>innerWidth+1 || r.left < -1)
                            }).map(e=>({tag:e.tagName,text:e.innerText?.slice(0,100)})).slice(0,8)})""")
                        row.update(lang=code, tab=index)
                        measurements.append(row)
                        if index in (0, 4):
                            screenshot(f"layout-{code}-{width}-{index}")
            evidence["layouts"] = measurements
            language("English", "en")
            page.set_viewport_size({"width": 390, "height": 844})
            bad = [
                row
                for row in measurements
                if row["scroll"] > row["width"] + 1
                or row["overflow"]
                or (
                    row["width"] >= 1024
                    and (row["sidebar"] == "none" or row["bottom"] != "none")
                )
                or (
                    row["width"] < 1024
                    and (row["sidebar"] != "none" or row["bottom"] == "none")
                )
            ]
            assert not bad, json.dumps(bad, ensure_ascii=False)

        check(
            "75 responsive/language/tab samples: no overflow; desktop side rail, phone bottom nav",
            layouts,
        )

        def localization_persistence():
            for native, code in [("हिन्दी", "hi"), ("डोगरी", "doi"), ("English", "en")]:
                language(native, code)
                page.reload()
                page.wait_for_load_state("networkidle")
                expect(page.locator(".farmer-shell")).to_have_attribute("lang", code)
                evidence.setdefault("language_bodies", {})[code] = page.locator(
                    "body"
                ).inner_text()
            field("Ghulam Nabi")
            page.reload()
            page.wait_for_load_state("networkidle")
            assert "Ghulam Nabi" in page.locator("header").inner_text(), page.locator(
                "header"
            ).inner_text()

        check(
            "All three languages persist after reload; selected field also persists",
            localization_persistence,
        )

        def keyboard():
            opener = page.locator("header button[aria-haspopup=dialog]").first
            opener.focus()
            page.keyboard.press("Enter")
            dialog = page.get_by_role("dialog")
            expect(dialog).to_be_visible()
            for _ in range(8):
                page.keyboard.press("Tab")
                assert dialog.evaluate("e=>e.contains(document.activeElement)")
            page.keyboard.press("Escape")
            expect(dialog).not_to_be_visible()
            assert opener.evaluate("e=>e===document.activeElement")
            # Focus-visible is a keyboard-navigation pseudo-class, not the same
            # as programmatic focus after earlier pointer activity.
            page.keyboard.press("Tab")
            page.keyboard.press("Shift+Tab")
            expect(opener).to_have_css("outline-width", "2px")
            screenshot("keyboard-focus")

        check(
            "Keyboard Enter/Tab trap/Escape/focus restoration and visible focus",
            keyboard,
        )

        field("Rekha Devi")

        def guard_manual():
            guard()
            for choice, action, outputs in [
                ("Both", "Start both", (True, True)),
                ("Strobe", "Start strobe", (False, True)),
                ("Siren", "Start siren", (True, False)),
            ]:
                page.get_by_role("button", name="10 s", exact=True).click()
                page.get_by_role("group", name="Outputs", exact=True).get_by_role(
                    "button", name=choice, exact=True
                ).click()
                with page.expect_response(
                    lambda r: (
                        r.url.endswith("/api/deterrence") and r.request.method == "POST"
                    )
                ) as saved:
                    page.get_by_role("button", name=action, exact=True).click()
                remote = saved.value.json()
                assert (remote["state"]["siren"], remote["state"]["strobe"]) == outputs
                expect(page.get_by_text(re.compile("^Active outputs:"))).to_be_visible()
                screenshot("guard-" + choice.lower())
                page.reload()
                page.wait_for_load_state("networkidle")
                guard()
                expect(page.get_by_text(re.compile("^Active outputs:"))).to_be_visible()
                page.get_by_role("button", name="Stop outputs", exact=True).click()
                expect(
                    page.get_by_text("No output is active", exact=True)
                ).to_be_visible()
                remote = api("/api/deterrence?node=1")[1]
                assert remote["events"][0]["outcome"] == "stopped"
                assert not remote["state"]["siren"] and not remote["state"]["strobe"]
            evidence["guard_manual"] = api("/api/deterrence?node=1")[1]

        check(
            "Guard both/strobe-only/siren start, reload and immediate STOP with closed history",
            guard_manual,
        )

        def guard_expiry_auto():
            guard()
            page.get_by_role("button", name="Both", exact=True).click()
            page.get_by_role("button", name="10 s", exact=True).click()
            page.get_by_role("button", name="Start both", exact=True).click()
            expect(page.get_by_text(re.compile("^Active outputs:"))).to_be_visible()
            expect(page.get_by_text("No output is active", exact=True)).to_be_visible(
                timeout=20000
            )
            remote = api("/api/deterrence?node=1")[1]
            assert remote["events"][0]["outcome"] == "expired"
            page.get_by_role("button", name=re.compile("^Auto-arm intent: off")).click()
            expect(
                page.get_by_role("button", name=re.compile("^Auto-arm intent: on"))
            ).to_be_visible()
            assert not api("/api/deterrence?node=1")[1]["state"]["siren"]
            page.get_by_role("button", name="Simulate motion", exact=True).click()
            expect(
                page.get_by_text(re.compile("^Simulated detection recorded"))
            ).to_be_visible()
            remote = api("/api/deterrence?node=1")[1]
            assert (
                remote["events"][0]["trigger"] == "auto-sim"
                and "no PIR" in remote["events"][0]["note"]
            )
            page.get_by_role("button", name=re.compile("^Auto-arm intent: on")).click()
            assert api("/api/deterrence?node=1")[1]["state"]["autoArmed"] is False
            page.get_by_role("button", name="Stop outputs", exact=True).click()
            expect(page.get_by_text("No output is active", exact=True)).to_be_visible()
            evidence["guard_expiry_auto"] = remote

        check(
            "Gateway expiry closes event; explicit auto intent, disarm and labelled detect-sim",
            guard_expiry_auto,
        )

        def failed_start():
            guard()
            stop_guard()
            before = api("/api/deterrence?node=1")[1]
            page.route(
                "**/api/deterrence*",
                lambda route: (
                    route.fulfill(
                        status=503,
                        json={
                            "ok": False,
                            "error": "Injected independent test failure",
                        },
                    )
                    if route.request.method == "POST"
                    else route.continue_()
                ),
            )
            page.get_by_role("button", name="Start both", exact=True).click()
            expect(page.get_by_text(re.compile("^Not confirmed"))).to_be_visible()
            expect(page.get_by_text("No output is active", exact=True)).to_be_visible()
            assert api("/api/deterrence?node=1")[1] == before
            screenshot("guard-failed-request")

        check(
            "Failed Guard POST never fabricates an active output or server event",
            failed_start,
        )

        def field_race():
            field("Rekha Devi")
            guard()
            stop_guard(1)
            stop_guard(2)
            held = []
            page.route(
                "**/api/deterrence*",
                lambda route: (
                    held.append(route)
                    if route.request.method == "POST"
                    else route.continue_()
                ),
            )
            page.get_by_role("button", name="Start both", exact=True).click()
            field("Mohan Singh")
            expect(page.get_by_text("No output is active", exact=True)).to_be_visible()
            assert held, "No delayed command captured"
            body = held[0].request.post_data_json
            status, response = api("/api/deterrence", body)
            held[0].fulfill(status=status, json=response)
            # The superseded node-1 response must be dropped entirely: no success
            # message and no active-output claim while node 2 is selected.
            page.wait_for_timeout(700)
            assert (
                page.get_by_text(re.compile("Start confirmed by the gateway")).count()
                == 0
            ), "Superseded response rendered a success message"
            screenshot("guard-field-switch-race")
            evidence["guard_field_race"] = {
                "body": body,
                "response": response,
                "visible": page.locator("main").inner_text(),
                "node2": api("/api/deterrence?node=2")[1],
            }
            assert "Active outputs:" not in page.locator("main").inner_text(), (
                "Node 1 response displayed as active on selected Node 2"
            )

        check("Guard in-flight field switch rejects obsolete node response", field_race)
        stop_guard(1)
        stop_guard(2)
        field("Rekha Devi")

        def guard_unavailable():
            tab("Today")
            page.route(
                "**/api/deterrence*",
                lambda route: (
                    route.fulfill(
                        status=503,
                        json={"ok": False, "error": "Injected unavailable read"},
                    )
                    if route.request.method == "GET"
                    else route.continue_()
                ),
            )
            tab("Guard")
            expect(
                page.get_by_text(
                    "The guard state could not be read from the gateway.", exact=True
                )
            ).to_be_visible()
            assert page.get_by_role(
                "button", name="Stop outputs", exact=True
            ).is_visible(), "STOP absent when GET state fails"
            assert page.get_by_role(
                "button", name="Start both", exact=True
            ).is_disabled(), "Start enabled with unknown output state"

        check(
            "Unknown Guard state preserves STOP and blocks new starts",
            guard_unavailable,
        )

        def overlapping_events():
            stop_guard(3)
            for seconds in (60, 20):
                assert (
                    api(
                        "/api/deterrence",
                        {
                            "nodeId": 3,
                            "action": "start",
                            "siren": True,
                            "strobe": True,
                            "seconds": seconds,
                        },
                    )[0]
                    == 200
                )
            stop_guard(3)
            response = api("/api/deterrence?node=3")[1]
            evidence["overlapping_events"] = response
            assert not any(
                event["outcome"] == "pending" for event in response["events"]
            ), "Superseded event stays pending after STOP"

        check(
            "Repeated Guard starts plus STOP leave no pending historical event",
            overlapping_events,
        )

        def water_duration():
            assert api("/api/reset", {})[0] == 200
            decision = next(
                d for d in api("/api/state")[1]["decisions"] if d["plotId"] == "plot-c"
            )
            client_start = int(time.time() * 1000)
            status, response = api(
                "/api/command", {"nodeId": 3, "valve": "open", "minutes": 1}
            )
            client_end = int(time.time() * 1000)
            assert status == 200
            stop = api("/api/command", {"nodeId": 3, "valve": "close"})
            events = api("/api/sim/pending?since=0")[1]["water"]
            evidence["one_minute_water"] = {
                "decision": decision,
                "start": response,
                "stop": stop,
                "events_after_stop": events,
                "client_start": client_start,
                "client_end": client_end,
            }
            # START credits nothing: the scheduled quantity is not delivered water.
            assert response["appliedLitres"] == 0, response

        check(
            "One-minute water command cannot credit full 240-minute recommended quantity",
            water_duration,
        )

        def water_ui():
            api("/api/reset", {})
            navigate()
            field("Ghulam Nabi")
            tab("Water")
            page.get_by_role("button", name="Review and start", exact=True).click()
            dialog = page.get_by_role("dialog")
            expect(dialog).to_contain_text("Requested duration")
            expect(dialog).to_contain_text("Estimated net quantity")
            expect(dialog).to_contain_text("EMULATED")
            screenshot("water-confirmation")
            with page.expect_response(
                lambda r: r.url.endswith("/api/command") and r.request.method == "POST"
            ) as saved:
                dialog.get_by_role("button", name="Confirm start", exact=True).click()
            expect(
                page.get_by_text(re.compile("^Start confirmed by the gateway"))
            ).to_be_visible()
            expect(
                page.get_by_role("button", name="Stop irrigation", exact=True).first
            ).to_be_visible()
            screenshot("water-start-history")
            evidence["water_ui"] = {
                "start": saved.value.json(),
                "running_body": page.locator("main").inner_text(),
            }
            page.get_by_role("button", name="Stop irrigation", exact=True).first.click()
            expect(page.get_by_text(re.compile("^Stop confirmed"))).to_be_visible()
            screenshot("water-stopped-history")
            evidence["water_ui"]["stopped_body"] = page.locator("main").inner_text()

            def litres_after(body, label):
                lines = body.splitlines()
                return float(
                    lines[lines.index(label) + 1]
                    .replace("L", "")
                    .replace(",", "")
                    .strip()
                )

            running = evidence["water_ui"]["running_body"]
            stopped = evidence["water_ui"]["stopped_body"]
            for body in (running, stopped):
                # Scheduled and applied must stay separate rows, and applied must be
                # labelled an estimate. What must never happen is applied reaching the
                # full scheduled quantity just because a run was requested.
                assert "Scheduled net (efficiency-adjusted)" in body
                assert "Estimated applied net (twin)" in body, (
                    "Applied quantity is not labelled as an estimate"
                )
                assert litres_after(
                    body, "Estimated applied net (twin)"
                ) < litres_after(body, "Scheduled net (efficiency-adjusted)"), (
                    "Applied quantity reached the full scheduled quantity"
                )

        check(
            "Water confirmation/start/STOP works without crediting scheduled litres as applied",
            water_ui,
        )

        def water_failed_request():
            api("/api/reset", {})
            navigate()
            field("Ghulam Nabi")
            tab("Water")
            page.route(
                "**/api/command",
                lambda route: route.fulfill(
                    status=503,
                    json={"ok": False, "error": "Injected water start failure"},
                ),
            )
            page.get_by_role("button", name="Review and start", exact=True).click()
            page.get_by_role("dialog").get_by_role(
                "button", name="Confirm start", exact=True
            ).click()
            expect(page.get_by_text(re.compile("not confirmed", re.I))).to_be_visible()
            assert not page.get_by_role(
                "heading", name="Command active", exact=True
            ).is_visible()
            assert api("/api/command?node=3")[1]["command"]["valve"] != "open"
            screenshot("water-failed-request")

        check(
            "Failed water start does not claim an active command", water_failed_request
        )

        def crop_fixture():
            field("Rekha Devi")
            tab("Crop")
            expect(
                page.get_by_role("button", name="Choose a photo", exact=True)
            ).to_be_disabled()
            expect(page.get_by_text(re.compile("diagnoses paddy only"))).to_be_visible()
            field("Ghulam Nabi")
            fixture = ROOT / "public/fixtures/paddy-blast-1.jpg"
            with page.expect_file_chooser() as chooser:
                page.get_by_role("button", name="Choose a photo", exact=True).click()
            with page.expect_response(
                lambda r: (
                    r.url.endswith("/api/diagnose") and r.request.method == "POST"
                ),
                timeout=90000,
            ) as saved:
                chooser.value.set_files(str(fixture))
            response = saved.value
            assert response.status == 200, response.text()
            diagnosis = response.json()["diagnosis"]
            assert diagnosis["classCode"] == 3 and not diagnosis["abstained"]
            image = Image.open(
                io.BytesIO(context.request.get(base + diagnosis["imageRef"]).body())
            )
            assert image.size == (320, 320) and image.format == "JPEG"
            expect(
                page.get_by_text(
                    "Thumbnail and diagnosis saved to the field record.", exact=True
                )
            ).to_be_visible()
            screenshot("crop-real-saved")
            evidence["crop_fixture"] = diagnosis
            page.reload()
            page.wait_for_load_state("networkidle")
            field("Ghulam Nabi")
            tab("Crop")
            expect(
                page.get_by_role("heading", name="Latest saved result", exact=True)
            ).to_be_visible()
            expect(page.locator("main")).to_contain_text("Paddy leaf blast")

        check(
            "Crop wheat restriction; real paddy diagnosis with saved 320x320 JPEG and reload",
            crop_fixture,
        )

        def crop_retry():
            field("Ghulam Nabi")
            tab("Crop")
            page.route(
                "**/api/shot",
                lambda route: route.fulfill(
                    status=503,
                    json={"ok": False, "error": "Injected thumbnail failure"},
                ),
            )
            with page.expect_file_chooser() as chooser:
                page.get_by_role("button", name="Choose a photo", exact=True).click()
            with page.expect_response(
                lambda r: r.url.endswith("/api/shot") and r.status == 503, timeout=90000
            ) as failed:
                chooser.value.set_files(str(ROOT / "public/fixtures/paddy-blast-1.jpg"))
            job = failed.value.request.post_data_json["id"]
            expect(
                page.get_by_role("button", name="Retry saving", exact=True)
            ).to_be_visible()
            assert not any(d["id"] == job for d in api("/api/state")[1]["diagnoses"])
            screenshot("crop-save-error")
            page.unroute("**/api/shot")
            with page.expect_response(
                lambda r: r.url.endswith("/api/diagnose") and r.request.method == "POST"
            ) as saved:
                page.get_by_role("button", name="Retry saving", exact=True).click()
            assert saved.value.json()["diagnosis"]["id"] == job
            expect(
                page.get_by_text(
                    "Thumbnail and diagnosis saved to the field record.", exact=True
                )
            ).to_be_visible()
            assert sum(d["id"] == job for d in api("/api/state")[1]["diagnoses"]) == 1
            evidence["crop_retry"] = saved.value.json()

        check(
            "Farmer crop persistence error/retry retains diagnosis and stable ID",
            crop_retry,
        )

        def complete_crop_strings():
            observations = {}
            for native, code in [("English", "en"), ("हिन्दी", "hi"), ("डोगरी", "doi")]:
                language(native, code)
                page.locator("nav:visible button").nth(2).click()
                observations[code] = page.locator("main").inner_text()
            evidence["crop_localization"] = observations
            language("English", "en")
            assert not any(
                re.search(r"\{\w+\}", text) for text in observations.values()
            ), observations

        check(
            "Rendered crop stage/date labels interpolate in all three languages",
            complete_crop_strings,
        )

        def paddy_fertiliser():
            field("Ghulam Nabi")
            tab("Crop")
            text = page.locator("main").inner_text()
            assert "First irrigation (CRI)" not in text, (
                "Paddy field receives wheat crown-root-initiation stage"
            )

        check(
            "Paddy fertiliser plan does not display wheat-only CRI timing",
            paddy_fertiliser,
        )

        def long_field_layouts():
            samples = []
            field("Ghulam Nabi")
            for native, code in [("English", "en"), ("हिन्दी", "hi"), ("डोगरी", "doi")]:
                language(native, code)
                page.locator("nav:visible button").nth(4).click()
                for width in (360, 390, 768, 1280, 1440):
                    page.set_viewport_size({"width": width, "height": 900})
                    sample = page.evaluate(
                        "() => ({width:innerWidth,scroll:document.documentElement.scrollWidth})"
                    )
                    sample["lang"] = code
                    samples.append(sample)
                    screenshot(f"long-field-more-{code}-{width}")
            evidence["long_field_layouts"] = samples
            language("English", "en")
            page.set_viewport_size({"width": 390, "height": 844})
            assert all(row["scroll"] <= row["width"] + 1 for row in samples), samples

        check(
            "Long paddy field identity fits five viewports and three languages",
            long_field_layouts,
        )

        def clock_observation():
            samples = []
            for _ in range(15):
                before = int(time.time() * 1000)
                state = api("/api/state")[1]
                after = int(time.time() * 1000)
                samples.append(
                    {
                        "python_before": before,
                        "node_now": state["now"],
                        "python_after": after,
                    }
                )
            evidence["clock_samples"] = samples
            print("CLOCK", json.dumps(samples), flush=True)

        check(
            "Capture Python/Node clock brackets to diagnose strict deadline assertion",
            clock_observation,
        )

        def services():
            status, schemes = api("/api/schemes")
            assert status == 200 and len(schemes["schemes"]) == 6
            assert schemes["snapshotDate"] and schemes["disclaimer"] and schemes["gaps"]
            matches = api("/api/schemes", {"plotId": "plot-a", "answers": {}})[1]
            assert len(matches["matches"]) == 6
            keys = {
                reason["key"].split(".")[-1]: True
                for match in matches["matches"]
                for reason in match["reasons"]
            }
            status, positive = api(
                "/api/schemes", {"plotId": "plot-a", "answers": keys}
            )
            assert status == 200
            for ident in ("pmfby", "pmkusum-b"):
                match = next(m for m in positive["matches"] if m["schemeId"] == ident)
                assert match["verdict"] == "check", match
                assert any(
                    r["key"] == "stateGateUnverified" and r["ok"] is None
                    for r in match["reasons"]
                )
            assert api("/api/schemes", {"plotId": "unknown", "answers": {}})[0] == 404
            assert (
                api(
                    "/api/schemes",
                    {"plotId": "plot-a", "answers": {"offGridSite": "yes"}},
                )[0]
                == 400
            )
            status, market = api("/api/market?plotId=plot-c")
            assert status == 200 and market["snapshotDate"]
            assert (
                market["mandi"]["status"] == "unavailable"
                and "prices" not in market["mandi"]
            )
            assert market["ledger"]["dataOrigin"] == "demo-synthetic"
            assert market["ledger"]["carbon"]["status"] == "not-estimated"
            assert "last season" in " ".join(market["ledger"]["notes"])
            assert (
                api("/api/market")[0] == 400
                and api("/api/market?plotId=unknown")[0] == 404
            )
            evidence["services"] = {
                "schemes": schemes,
                "matches": positive,
                "market": market,
            }
            tab("More")
            screenshot("more-missing-services")
            evidence["more"] = page.locator("main").inner_text()

        check(
            "Scheme HTTP shapes/gates; market unavailable, dates, historical yield, carbon missing",
            services,
        )
        check("Farmer browser runtime has no errors", lambda: assert_empty(errors))
        evidence["posts"] = posts
        evidence["runtime_errors"] = errors
        browser.close()

    report = {
        "passed": sum(r["passed"] for r in results),
        "failed": sum(not r["passed"] for r in results),
        "results": results,
        "evidence": evidence,
    }
    (artifacts / "farmer-report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(
        f"RESULT {report['passed']} passed / {report['failed']} failed; artifacts {artifacts}"
    )
    return int(report["failed"] > 0)


def assert_empty(values):
    assert not values, values


if __name__ == "__main__":
    raise SystemExit(main())
