"""Run against browser-check.mjs's isolated HTML. No server lifecycle or production API writes."""

import base64
import json
import pathlib
import struct
import sys
import zlib
from playwright.sync_api import sync_playwright


def png():
    # Deterministic valid test photo; the production model is replaced in this fixture.
    def chunk(kind, data):
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    rows = b"".join(b"\x00" + b"\x20\xa0\x40" * 32 for _ in range(32))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 32, 32, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def nav(page, label):
    selector = (
        ".farmer-side-nav"
        if page.locator(".farmer-side-nav").is_visible()
        else ".farmer-bottom-nav"
    )
    page.locator(selector).get_by_role("button", name=label, exact=True).click()


def choose_field(page, number):
    page.locator('header button[aria-haspopup="dialog"]').last.click()
    page.get_by_role("dialog").locator("li button").nth(number - 1).click()


def language(page, index):
    page.locator('header button[aria-haspopup="dialog"]').first.click()
    page.get_by_role("dialog").locator("li button").nth(index).click()


def check_layout(page, width):
    state = page.evaluate("""() => ({width:document.documentElement.clientWidth, scroll:document.documentElement.scrollWidth,
      nav:getComputedStyle(document.querySelector('.farmer-side-nav')).display,
      bottom:getComputedStyle(document.querySelector('.farmer-bottom-nav')).display,
      columns:getComputedStyle(document.querySelector('.farmer-view-grid')).gridTemplateColumns,
      tags:[...document.querySelectorAll('.farmer-card span.rounded')].map(e=>parseFloat(getComputedStyle(e).fontSize)),
      raw:/\\{(?:time|stage|date)\\}/.test(document.body.innerText)})""")
    assert state["scroll"] <= state["width"] + 1, state
    assert not state["raw"], state
    assert all(size >= 12 for size in state["tags"]), state
    assert (state["nav"] != "none") == (width >= 1024), state
    assert (state["bottom"] != "none") == (width < 1024), state
    assert (len(state["columns"].split()) == 2) == (width >= 1024), state


def main():
    folder = pathlib.Path(sys.argv[1]).resolve()
    url = (folder / "farmer.html").as_uri()
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 360, "height": 800})
        context.add_init_script("localStorage.setItem('bhumesh.lang','en')")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="load")
        try:
            page.wait_for_selector(".farmer-view-grid", timeout=10000)
        except Exception:
            print("Fixture errors:", errors)
            print(page.locator("body").inner_text()[:1000])
            raise
        for width in [360, 1024, 1280]:
            page.set_viewport_size({"width": width, "height": 800})
            for lang_index, tabs in enumerate(
                [
                    ["Today", "Water", "Crop", "Guard", "More"],
                    ["आज", "पानी", "फसल", "रखवाली", "अधिक"],
                    ["अज्ज", "पाणी", "फसल", "रखवाली", "होर"],
                ]
            ):
                language(page, lang_index)
                for tab in tabs:
                    nav(page, tab)
                    check_layout(page, width)
                    if lang_index > 0:
                        assert "RAW_" not in page.locator("#farmer-main").inner_text()
            results.append(
                f"{width}px: 3 languages x 5 views, no horizontal overflow; correct navigation and columns"
            )
        # Equivalent 200%-zoom desktop CSS viewport: 1280 device pixels / 2 = 640 CSS pixels.
        page.set_viewport_size({"width": 640, "height": 450})
        cdp = context.new_cdp_session(page)
        cdp.send(
            "Emulation.setDeviceMetricsOverride",
            {"width": 640, "height": 450, "deviceScaleFactor": 2, "mobile": False},
        )
        language(page, 0)
        for tab in ["Today", "Water", "Crop", "Guard", "More"]:
            nav(page, tab)
            check_layout(page, 640)
        page.screenshot(path=str(folder / "zoom-200-equivalent.png"), full_page=True)
        cdp.send("Emulation.clearDeviceMetricsOverride")
        results.append(
            "200%-zoom-equivalent viewport (640 CSS px at 2x): five views remain readable without overflow"
        )
        page.set_viewport_size({"width": 360, "height": 800})
        # Chosen field survives reload; language change does not reset the tab.
        choose_field(page, 2)
        assert page.evaluate("localStorage.getItem('bhumesh.plotId')") == "plot-2"
        nav(page, "Guard")
        language(page, 1)
        assert (
            page.locator('.farmer-bottom-nav [aria-current="page"]').inner_text()
            == "रखवाली"
        )
        page.reload(wait_until="load")
        page.wait_for_selector(".farmer-view-grid")
        assert "Plot 2" in page.locator("header").inner_text()
        results.append("Field selection persisted; language change retains active tab")
        # Dogri speaks independent Hindi copy, with a visible note and field-change cancellation.
        language(page, 2)
        nav(page, "अज्ज")
        page.get_by_role("button", name="सुणो", exact=True).click()
        spoken = page.evaluate("window.fixture.speeches.at(-1)")
        assert spoken["lang"] == "hi-IN" and "स्रोत:" in spoken["text"], spoken
        assert "बक्खरा हिन्दी सार" in page.locator("#farmer-main").inner_text()
        cancellations = page.evaluate("window.fixture.cancels")
        choose_field(page, 1)
        assert page.evaluate("window.fixture.cancels") > cancellations
        results.append(
            "Dogri uses separate Hindi speech; visible note and field-change cancellation verified"
        )
        language(page, 0)
        # Stop bypasses an in-flight start, and a late start response cannot replace newer Stop.
        nav(page, "Water")
        start = page.get_by_role("button", name="Review and start", exact=True)
        start.wait_for(state="visible")
        page.wait_for_function(
            "!document.querySelector('#farmer-main button.bg-farmer-action').disabled"
        )
        page.evaluate("window.fixture.deferStart=true")
        start.click()
        page.get_by_role("button", name="Confirm start", exact=True).click()
        page.wait_for_function("!!window.fixture.resolveStart")
        page.get_by_role("button", name="Stop irrigation", exact=True).first.click()
        page.get_by_text(
            "Stop confirmed by the gateway. No water is claimed as delivered.",
            exact=True,
        ).wait_for()
        page.evaluate("window.fixture.resolveStart()")
        assert "Command active" not in page.locator("#farmer-main").inner_text()
        requests = page.evaluate(
            "window.fixture.requests.filter(r=>r.body?.nodeId===1&&r.url==='/api/command')"
        )
        assert requests[-2]["body"]["minutes"] == 160  # Gross duration, not net 120.
        assert requests[-1]["body"]["sequence"] > requests[-2]["body"]["sequence"]
        assert requests[-1]["body"]["clientId"] == requests[-2]["body"]["clientId"]
        assert requests[-1]["body"]["requestId"] != requests[-2]["body"]["requestId"]
        results.append(
            "Priority Stop, gross-duration/envelope wiring and late-start suppression verified"
        )
        # A delayed Guard GET captured before Stop is ignored even when it resolves late.
        page.evaluate(
            "window.fixture.deferGuardGet=true; window.fixture.states[0]={...window.fixture.states[0],siren:true,until:Date.now()+20000}"
        )
        nav(page, "Guard")
        page.wait_for_function("!!window.fixture.resolveGuardGet")
        page.get_by_role("button", name="Stop outputs", exact=True).click()
        page.get_by_text(
            "Stop confirmed by the gateway. No output is running.", exact=True
        ).wait_for()
        page.evaluate("window.fixture.resolveGuardGet()")
        assert "No output is active" in page.locator("#farmer-main").inner_text()
        results.append(
            "Stop reachable during Guard state read; obsolete GET suppressed"
        )
        # A photo/inference result from one field never renders or saves under another.
        nav(page, "Crop")
        page.evaluate("window.fixture.deferPrediction=true")
        file = {"name": "leaf.png", "mimeType": "image/png", "buffer": png()}
        page.locator('input[type="file"]').last.set_input_files(file)
        page.wait_for_function("!!window.fixture.resolvePrediction")
        choose_field(page, 2)
        page.evaluate("window.fixture.resolvePrediction(window.fixture.prediction)")
        assert page.locator("#farmer-main img").count() == 0
        assert (
            page.evaluate(
                "window.fixture.requests.filter(r=>r.url==='/api/diagnose').length"
            )
            == 0
        )
        results.append(
            "Late photo inference after field switch neither renders nor saves"
        )
        # An already-started save finishes only for the captured original field; new field UI stays clear.
        page.evaluate(
            "window.fixture.deferPrediction=false; window.fixture.deferShot=true"
        )
        page.locator('input[type="file"]').last.set_input_files(file)
        page.wait_for_function("!!window.fixture.resolveShot")
        choose_field(page, 1)
        page.evaluate("window.fixture.resolveShot()")
        page.wait_for_function(
            "window.fixture.requests.some(r=>r.url==='/api/diagnose')"
        )
        saved = page.evaluate(
            "window.fixture.requests.filter(r=>r.url==='/api/diagnose').at(-1).body"
        )
        assert saved["plotId"] == "plot-2", saved
        assert page.locator("#farmer-main img").count() == 0
        assert (
            "Thumbnail and diagnosis saved"
            not in page.locator("#farmer-main").inner_text()
        )
        results.append(
            "Detached persistence remains bound to original field with no cross-field UI state"
        )
        assert not errors, errors
        page.screenshot(path=str(folder / "farmer-360.png"), full_page=True)
        (folder / "browser-results.json").write_text(
            json.dumps(results, indent=2), encoding="utf-8"
        )
        print(json.dumps(results, indent=2))
        context.close()
        browser.close()


if __name__ == "__main__":
    main()
