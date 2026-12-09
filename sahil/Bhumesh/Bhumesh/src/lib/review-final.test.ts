import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "./seed";
import { buildPlume, buildSnapshot } from "./engine";
import { encodeFrame, frameToHex } from "./frame";
import { normalizeReading } from "./gateway";
import type { FieldSnapshot } from "./types";
import { AlertsView } from "@/components/views/AlertsView";

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(), listPoles: vi.fn(), getCommands: vi.fn(() => []),
  appendReading: vi.fn(), noteDroppedFrame: vi.fn(), logEvent: vi.fn(),
  setCommand: vi.fn((nodeId, patch) => ({ nodeId, siren: false, water: false, valve: null, ...patch })),
  updatePole: vi.fn(), addWaterEvent: vi.fn(),
}));
vi.mock("@/lib/store", () => mocks);
import { POST as ingestPost } from "../../app/api/ingest/route";

function snapshot(): FieldSnapshot {
  const seed = buildSeed(new Date("2026-11-23T12:00:00Z"));
  return { ...seed, ...buildSnapshot({ ...seed, latest: {} }), now: Date.parse("2026-11-23T12:00:00Z"), latest: {}, packets: [], events: [], stats: { frames: 0, crcErrors: 0, droppedFrames: 0, startedAt: 1, lastFrameAt: null } };
}
function post(path: string, body: unknown, simulated = false) {
  return new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", ...(simulated ? { "x-bhumesh-sim": "1" } : {}) }, body: JSON.stringify(body) });
}
beforeEach(() => { vi.clearAllMocks(); const s = snapshot(); mocks.getSnapshot.mockReturnValue(s); mocks.listPoles.mockReturnValue(s.poles); });

describe("final review: CLI hex transport", () => {
  it.each([true, false])("accepts the actual frame serializer (spaced=%s), retaining SIM and CRC", async (spaced) => {
    const hex = frameToHex(encodeFrame(normalizeReading({ nodeId: 2, seq: 123, soil15: 42, diseaseClass: 255 })));
    expect(hex.length).toBe(71);
    const response = await ingestPost(post("/api/ingest", { hex: spaced ? hex : hex.replaceAll(" ", "") }, true));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, seq: 123, bytes: 24, simulated: true });
    expect(mocks.appendReading).toHaveBeenCalledWith(expect.objectContaining({ simulated: true, crcOk: true, reading: expect.objectContaining({ nodeId: 2, seq: 123 }) }));
  });
  it("rejects malformed/truncated/oversized pairs before recording, and rejects valid-shaped bad CRC", async () => {
    const bytes = encodeFrame(normalizeReading({ nodeId: 2, seq: 123 }));
    const hex = frameToHex(bytes);
    for (const value of [hex.slice(0, -3), hex + " 00", hex.replace(" ", "  "), hex.replace(" ", "-"), hex + "\n", hex.replaceAll(" ", "") + "\n", "z".repeat(48)]) {
      expect((await ingestPost(post("/api/ingest", { hex: value }, true))).status).toBe(400);
    }
    expect(mocks.appendReading).not.toHaveBeenCalled();
    bytes[4] ^= 1;
    expect((await ingestPost(post("/api/ingest", { hex: frameToHex(bytes) }, true))).status).toBe(422);
    expect(mocks.appendReading).not.toHaveBeenCalled();
    expect(mocks.noteDroppedFrame).toHaveBeenCalledOnce();
  });
});

// Irrigation route checks moved to review-water-lifecycle.regression.test.ts:
// they now use real SQLite, independent of these unrelated ingest/UI mocks.

describe("final review: Test 1 → water → Test 3 → Simulation B", () => {
  it("renders both synthetic comparison geometries after abstention, without restoring operational disease evidence", () => {
    const s = snapshot();
    s.diagnoses = [{ ...s.diagnoses[0], id: "test-one", timestamp: s.now, source: "demo" }];
    expect(buildPlume(s)).not.toBeNull();
    s.latest = { "1": normalizeReading({ nodeId: 1, soil15: 75 }) }; // Test 2 changes water, not rice evidence.
    expect(buildPlume(s)).not.toBeNull();
    s.diagnoses.unshift({ ...s.diagnoses[0], id: "test-three", timestamp: s.now + 1, confidence: .47, abstained: true });
    expect(buildPlume(s)).toBeNull();
    expect(buildSnapshot(s).alerts).toEqual([]);
    const operational = renderToStaticMarkup(createElement(AlertsView, { snapshot: s, selectedPlotId: null, onSelectPlot: () => {} }));
    expect(operational).toContain("No active disease evidence");
    const scenario = renderToStaticMarkup(createElement(AlertsView, { snapshot: s, selectedPlotId: null, onSelectPlot: () => {}, syntheticScenario: true }));
    expect(scenario).toContain("Synthetic map scenario");
    expect(scenario).toContain('fill="url(#plumeFill)"');
    expect(scenario).toContain('r="250"');
    expect(scenario).toContain("not confirmed exposure");
    expect(buildPlume(s)).toBeNull(); expect(buildSnapshot(s).alerts).toEqual([]);
  });
});
