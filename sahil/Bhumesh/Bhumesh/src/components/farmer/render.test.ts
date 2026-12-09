import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuardView } from "./GuardView";
import { WaterView } from "./WaterView";
import { CropView } from "./CropView";
import { TodayView } from "./TodayView";
import { MoreView } from "./MoreView";
import { Tag, ValueRow } from "./ui";
import { t, type Lang } from "@/lib/i18n";
import type { FarmerViewProps } from "./model";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

function props(lang: Lang): FarmerViewProps {
  const plot = { id: "a", poleId: "pole-1", farmer: "Test", crop: "paddy", growthStage: "mid", name: "Plot A", areaHa: 0.4, variety: "1121", sowingDate: "2026-06-20", storedMm: 10, tawMm: 100,
    soilCard: { sampledOn: "2026-01-01", nitrogen: 200, phosphorus: 20, potassium: 130, pH: 7, ec: 0.2, organicCarbon: 0.5 } };
  const pole = { id: "pole-1", nodeId: 1, plotId: "a", mode: "simulated" };
  return { lang, plot, pole, online: false, onNavigate: () => {}, onOpenLanguage: () => {}, snapshot: { now: Date.now(), plots: [plot], poles: [pole], latest: {}, decisions: [], commands: [], diagnoses: [], alerts: [], spray: [], seasons: [], weather: { daily: [], hourly: [] } } } as unknown as FarmerViewProps;
}

describe("farmer safety render regressions", () => {
  it.each(["en", "hi", "doi"] as const)("renders enabled Stop for a known node before state loads/offline (%s)", lang => {
    for (const [View, key] of [[GuardView, "guard.stopOutputs"], [WaterView, "water.stop"]] as const) {
      const html = renderToStaticMarkup(createElement(View, props(lang)));
      const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
      const stop = buttons.find(button => button.includes(t(lang, key)));
      expect(stop).toBeDefined();
      expect(stop).not.toMatch(/\sdisabled(?:=|\s|>)/);
      expect(html).not.toMatch(/\{(?:time|stage|date)\}/);
    }
  });
  it.each(["hi", "doi"] as const)("does not render upstream diagnosis/alert English and includes source alerts (%s)", lang => {
    const p = props(lang);
    p.snapshot.diagnoses = [{ id: "d", plotId: "a", timestamp: Date.now(), classCode: 999, className: "RAW_UNKNOWN_DIAGNOSIS", confidence: 0.5 }] as FarmerViewProps["snapshot"]["diagnoses"];
    p.snapshot.alerts = [{ id: "alert", plotId: "a", diseaseId: "unknown", diseaseLabel: "RAW_UNKNOWN_DISEASE", timestamp: Date.now(), tier: "watch", windDirDeg: 90, windSpeedKmh: 5, affectedPlotIds: ["b"], messageHi: "RAW_ENGLISH_ALERT", messageDo: "RAW_ENGLISH_ALERT" }] as FarmerViewProps["snapshot"]["alerts"];
    for (const View of [TodayView, MoreView, CropView]) {
      const html = renderToStaticMarkup(createElement(View, p));
      expect(html).not.toContain("RAW_");
      expect(html).not.toMatch(/\{(?:time|stage|date)\}/);
      if (View !== CropView) expect(html).toContain(t(lang, "alert.sourceMessage", { label: t(lang, "safety.unknownClass") }));
    }
  });
  it("withholds unsupported fertiliser timing for paddy and mustard", () => {
    for (const crop of ["paddy", "mustard"] as const) {
      const p = props("en");
      p.plot.crop = crop;
      const html = renderToStaticMarkup(createElement(CropView, p));
      expect(html).toContain(t("en", "safety.splitWithheld"));
      expect(html).not.toContain("First irrigation (CRI)");
    }
  });
  it("allows values to shrink/wrap and critical tags are at least twelve pixels", () => {
    const value = renderToStaticMarkup(createElement(ValueRow, { label: "Long label", value: "A very long Hindi or English value" }));
    const dd = value.match(/<dd\b[^>]*>/)?.[0];
    expect(dd).toContain("min-w-0");
    expect(dd).not.toContain("shrink-0");
    expect(renderToStaticMarkup(createElement(Tag, { children: "Critical" }))).toContain("text-[12px]");
  });

  it("renders inline pure-SVG water balance chart in WaterView without Recharts", () => {
    const p = props("en");
    p.snapshot.weather = {
      daily: [
        { date: "2026-11-26", tMin: 11, tMax: 23, windMs: 2.1, rainMm: 0, et0Mm: 2.9 },
        { date: "2026-11-27", tMin: 10, tMax: 22, windMs: 2.5, rainMm: 4.2, et0Mm: 2.6 },
      ],
      hourly: [],
    } as unknown as FarmerViewProps["snapshot"]["weather"];
    const html = renderToStaticMarkup(createElement(WaterView, p));
    expect(html).toContain("<svg");
    expect(html).toContain(`aria-label="${t("en", "water.balanceCaption")}"`);
    expect(html).toContain("<table");
  });

  it("TodayView displays Dogri Hindi audio disclosure and service quick shortcuts", () => {
    const p = { ...props("doi"), onOpenService: () => {} };
    const html = renderToStaticMarkup(createElement(TodayView, p));
    expect(html).toContain("बक्खरा हिन्दी सार");
    expect(html).toContain(t("doi", "services.schemes"));
    expect(html).toContain(t("doi", "services.market"));
  });

  it("MoreView keeps service list rows, flags STCR soil card thresholds, and collapses prototype note", () => {
    const p = props("en");
    p.plot.soilCard.pH = 8.4;
    p.plot.soilCard.organicCarbon = 0.38;
    const html = renderToStaticMarkup(createElement(MoreView, p));
    expect(html).toContain("<details");
    expect(html).toContain('<ul class="divide-y divide-farmer-divider">');
    expect(html).toContain("Alkaline");

    const hi = props("hi");
    hi.plot.soilCard.pH = 8.4;
    const hiHtml = renderToStaticMarkup(createElement(MoreView, hi));
    expect(hiHtml).not.toContain("Flagged");
    expect(hiHtml).not.toContain("Alkaline");
    expect(hiHtml).toContain("क्षारीय");
  });

  it("renders isometric SVG FarmerField3D cleanly in TodayView and WaterView without raw English in hi/doi", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      const p = props(lang);
      const todayHtml = renderToStaticMarkup(createElement(TodayView, p));
      expect(todayHtml).toContain('data-testid="farmer-field-3d"');
      expect(todayHtml).toContain("<svg");
      if (lang !== "en") {
        expect(todayHtml).not.toContain(">MAD ");
      }

      const waterHtml = renderToStaticMarkup(createElement(WaterView, p));
      expect(waterHtml).toContain('data-testid="farmer-field-3d"');
    }
  });

  it("localizes spray rule reasons in CropView without leaking English phrases in hi/doi", () => {
    for (const lang of ["hi", "doi"] as const) {
      const p = props(lang);
      p.snapshot.spray = [
        {
          start: "2026-11-28T10:00:00",
          end: "2026-11-28T11:00:00",
          score: 70,
          verdict: "possible",
          reasons: ["Relative humidity below 45% — droplet evaporation"],
          windKmh: 8,
          rainMm: 0,
          tempC: 26,
        },
      ];
      const possibleHtml = renderToStaticMarkup(createElement(CropView, p));
      expect(possibleHtml).not.toContain("Relative humidity below 45%");
      expect(possibleHtml).toContain(t(lang, "spray.reason.rhLow"));

      p.snapshot.spray = [
        {
          start: "2026-11-28T13:00:00",
          end: "2026-11-28T15:00:00",
          score: 0,
          verdict: "avoid",
          reasons: [
            "Wind above 15 km/h — drift onto non-target crops",
            "Rain forecast within 6 h — wash-off before uptake",
          ],
          windKmh: 18,
          rainMm: 0,
          tempC: 24,
        },
      ];
      const avoidHtml = renderToStaticMarkup(createElement(CropView, p));
      expect(avoidHtml).not.toContain("Wind above 15 km/h");
      expect(avoidHtml).not.toContain("Rain forecast within 6 h");
      expect(avoidHtml).toContain(t(lang, "spray.reason.windHigh"));
      expect(avoidHtml).toContain(t(lang, "spray.reason.rainSoon"));
    }
  });
});
