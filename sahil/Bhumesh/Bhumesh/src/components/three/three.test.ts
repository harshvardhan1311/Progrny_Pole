import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FieldSnapshot, Reading } from "@/lib/types";
import { buildSeed } from "@/lib/seed";
import { buildSnapshot } from "@/lib/engine";
import { probeWebGL } from "./webgl";
import { Canvas3DBox } from "./Canvas3DBox";
import { SoilColumn3D } from "./SoilColumn3D";
import { PoleModel3D } from "./PoleModel3D";
import { FieldDiorama3D } from "./FieldDiorama3D";

function makeSnapshot(): FieldSnapshot {
  const seed = buildSeed(new Date("2026-11-28T10:00:00Z"));
  const latest: Record<string, Reading | null> = { "1": null, "2": null, "3": null };
  const computed = buildSnapshot({
    plots: seed.plots,
    poles: seed.poles,
    farms: seed.farms,
    weather: seed.weather,
    diagnoses: seed.diagnoses,
    latest,
  });
  return {
    now: Date.parse("2026-11-28T10:00:00Z"),
    ...seed,
    latest,
    ...computed,
    packets: [],
    waterRuns: [],
    events: [],
    stats: {
      frames: 12,
      crcErrors: 0,
      droppedFrames: 0,
      startedAt: Date.parse("2026-11-28T09:00:00Z"),
      lastFrameAt: Date.parse("2026-11-28T10:00:00Z"),
    },
  };
}

describe("3D component wrappers and SSR/headless WebGL fallback", () => {
  it("probeWebGL fails closed silently in SSR or with ?webgl=0 and never calls console.error", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(probeWebGL()).toBe(false);
    expect(probeWebGL("?webgl=0")).toBe(false);
    expect(probeWebGL("?foo=webgl=10")).toBe(false);
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("Canvas3DBox renders accessible fallback in Node SSR without executing WebGL", () => {
    const html = renderToStaticMarkup(
      React.createElement(Canvas3DBox, {
        label: "Test 3D viewport",
        fallback: React.createElement("div", { "data-testid": "fallback-box" }, "Isometric twin"),
        renderWebGL: () => React.createElement("div", null, "WebGL"),
      }),
    );
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Test 3D viewport"');
    expect(html).toContain("Isometric twin");
  });

  it("SoilColumn3D renders isometric soil cutaway across 500mm/600mm root zones and handles missing decisions", () => {
    const snap = makeSnapshot();
    const plot600 = snap.plots[0]; // 600mm root zone
    const plot500 = snap.plots[1]; // 500mm root zone
    const html600 = renderToStaticMarkup(
      React.createElement(SoilColumn3D, {
        plot: plot600,
        decision: snap.decisions.find((d) => d.plotId === plot600.id),
        reading: snap.latest["1"],
        valveOpen: true,
      }),
    );
    expect(html600).toContain("600 mm");
    expect(html600).toContain("15 cm");
    expect(html600).toContain("45 cm");
    expect(html600).toContain("<svg");

    const htmlNoDecision = renderToStaticMarkup(
      React.createElement(SoilColumn3D, {
        plot: plot500,
        decision: undefined,
        reading: null,
        valveOpen: false,
      }),
    );
    expect(htmlNoDecision).toContain("500 mm");
    expect(htmlNoDecision).toContain("<svg");
  });

  it("PoleModel3D renders isometric pole twin cleanly for normal and active guard/fault states", () => {
    const snap = makeSnapshot();
    const pole = snap.poles[2];
    const plot = snap.plots[2];
    const html = renderToStaticMarkup(
      React.createElement(PoleModel3D, {
        pole,
        plot,
        reading: snap.latest[String(pole.nodeId)],
        command: snap.commands.find((c) => c.nodeId === pole.nodeId),
        guardActive: true,
        sirenOn: true,
        strobeOn: true,
        fault: "sensor-fail",
      }),
    );
    expect(html).toContain("Pole");
    expect(html).toContain("<svg");
    expect(html.toLowerCase()).not.toContain("bhalwal");
  });

  it("FieldDiorama3D renders Jammu isometric field twin cleanly with no Bhalwal strings", () => {
    const snap = makeSnapshot();
    const html = renderToStaticMarkup(
      React.createElement(FieldDiorama3D, {
        snapshot: snap,
        mode: "both",
        selectedPlotId: "plot-a",
      }),
    );
    expect(html).toContain("Jammu canal");
    expect(html).toContain("<svg");
    expect(html.toLowerCase()).not.toContain("bhalwal");
  });
});
