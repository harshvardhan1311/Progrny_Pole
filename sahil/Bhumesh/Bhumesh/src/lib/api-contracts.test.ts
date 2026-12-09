import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WaterDecision } from "./types";
import { toWireTop3 } from "./ml/inference";

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(),
  saveDiagnosis: vi.fn((diagnosis) => diagnosis),
  logEvent: vi.fn(),
  listPlots: vi.fn(() => [{ id: "plot-c", poleId: "pole-3", crop: "paddy" }]),
  listPoles: vi.fn(() => [{ id: "pole-3", plotId: "plot-c" }]),
  listDiagnoses: vi.fn(() => []),
  tickMany: vi.fn(() => ({ ok: true, posted: 28, skipped: 0, ticks: 14, lastTickAt: 1790000000000 })),
  tickOnce: vi.fn(() => ({ ok: true, posted: 2, skipped: 0, ticks: 1, lastTickAt: 1790000000000 })),
  dryMany: vi.fn(() => ({ ok: true, posted: 1, skipped: 0, ticks: 10, lastTickAt: 1790000000000 })),
  twinStatus: vi.fn(() => ({ ticks: 14, lastTickAt: 1790000000000, nodes: 2 })),
  startTwinLoop: vi.fn(),
}));

// Isolate route serialization from SQLite and the background twin timer.
// Production persistence and real probe movement are checked by the browser test.
vi.mock("@/lib/store", () => ({
  getSnapshot: mocks.getSnapshot,
  saveDiagnosis: mocks.saveDiagnosis,
  logEvent: mocks.logEvent,
  listPlots: mocks.listPlots,
  listPoles: mocks.listPoles,
  listDiagnoses: mocks.listDiagnoses,
}));
vi.mock("@/lib/twin", () => ({
  tickMany: mocks.tickMany,
  tickOnce: mocks.tickOnce,
  dryMany: mocks.dryMany,
  twinStatus: mocks.twinStatus,
  startTwinLoop: mocks.startTwinLoop,
}));

import { POST as tickPost } from "../../app/api/sim/tick/route";
import { POST as diagnosePost } from "../../app/api/diagnose/route";

const decision: WaterDecision = {
  plotId: "plot-a", timestamp: 1790000000000,
  et0Mm: 3.2, kc: 1.1, etcMm: 3.52,
  tawMm: 90, storedMm: 69, madMm: 45, deficitMm: 21,
  shouldIrrigate: false, netMm: 0, grossMm: 0, litres: 0,
  minutes: 0, flowLpm: 20, reason: "Above the stress line", method: "fao56", warnings: [],
  weather: { date: "2026-11-23", tMax: 27, tMin: 16, rhMax: 80, rhMin: 40, windMs: 1.5, windDirDeg: 180, rainMm: 0, rsMj: 18 },
  netLitres: 0, netMinutes: 0, efficiency: 0.8,
  probeFraction: 0.54, probeDerived: true, tawSource: "soil-card",
  daysUntilStress: 6.8, kcSource: "ndvi", kcRaw: 1.1, kcClamped: false,
};

function request(path: string, body?: unknown) {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSnapshot.mockReturnValue({ decisions: [decision] });
});

describe("POST /api/sim/tick contract", () => {
  it("returns the entire WaterDecision, including probeFraction, after a multi-tick pour", async () => {
    const response = await tickPost(request("/api/sim/tick", { steps: 14 }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.ok).toBe(true);
    expect(json.decisions).toEqual([decision]);
    expect(json.decisions[0].probeFraction).toBe(0.54);
    expect(mocks.tickMany).toHaveBeenCalledWith(14);
    expect(mocks.tickOnce).not.toHaveBeenCalled();
    expect(mocks.dryMany).not.toHaveBeenCalled();
    expect(mocks.startTwinLoop).toHaveBeenCalledOnce();
  });

  it("dispatches accelerated soil drying when drySteps is provided", async () => {
    const response = await tickPost(request("/api/sim/tick", { drySteps: 10, dryNodeId: 1 }));
    expect(response.status).toBe(200);
    expect(mocks.dryMany).toHaveBeenCalledWith(10, 1);
    expect(mocks.tickMany).not.toHaveBeenCalled();
    expect(mocks.tickOnce).not.toHaveBeenCalled();
  });

  it("preserves unavailable probe values rather than inventing zero", async () => {
    mocks.getSnapshot.mockReturnValue({ decisions: [{ ...decision, probeFraction: null, probeDerived: false }] });
    const json = await (await tickPost(request("/api/sim/tick", { steps: 1 }))).json();
    expect(json.decisions[0].probeFraction).toBeNull();
    expect(json.decisions[0].probeDerived).toBe(false);
    expect(mocks.tickOnce).toHaveBeenCalledOnce();
    expect(mocks.tickMany).not.toHaveBeenCalled();
  });

  it("defaults an empty body to one tick and permits an empty decision list", async () => {
    mocks.getSnapshot.mockReturnValue({ decisions: [] });
    const json = await (await tickPost(request("/api/sim/tick"))).json();
    expect(json.decisions).toEqual([]);
    expect(mocks.tickOnce).toHaveBeenCalledOnce();
  });
});

describe("POST /api/diagnose ranking contract", () => {
  it.each([
    ["top3 object", { top3: {} }],
    ["null top3", { top3: null }],
    ["null ranking entry", { top3: [null] }],
    ["browser code field instead of wire classCode", { top3: [{ code: 3, label: "Paddy leaf blast", p: 0.9 }] }],
    ["non-finite probability serialized as null", { top3: [{ classCode: 3, label: "Paddy leaf blast", p: Number.NaN }] }],
    ["NaN probability string", { top3: [{ classCode: 3, label: "Paddy leaf blast", p: "NaN" }] }],
    ["out-of-range probability", { top3: [{ classCode: 3, label: "Paddy leaf blast", p: 1.5 }] }],
    ["invalid class code", { classCode: "NaN" }],
    ["non-finite confidence", { confidence: Number.NaN }],
  ])("rejects %s with 400 and no persistence", async (_name, overrides) => {
    const response = await diagnosePost(request("/api/diagnose", {
      id: "invalid", plotId: "plot-c", poleId: "pole-3", classCode: 3, confidence: 0.9, abstained: false, ...overrides,
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).ok).toBe(false);
    expect(mocks.saveDiagnosis).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("rejects a null root body with 400 and no persistence", async () => {
    const response = await diagnosePost(request("/api/diagnose", null));
    expect(response.status).toBe(400);
    expect(mocks.saveDiagnosis).not.toHaveBeenCalled();
  });

  it("saves and returns the mapped ranking, image evidence, and low-confidence abstention", async () => {
    const top3 = toWireTop3([
      { code: 3, label: "Paddy leaf blast", p: 0.4824 },
      { code: 4, label: "Paddy bacterial blight", p: 0.3 },
      { code: 7, label: "Paddy brown spot", p: 0.2176 },
    ]);
    const body = {
      id: "regression-blast", plotId: "plot-c", poleId: "pole-3", classCode: 3, confidence: 0.4824, abstained: true,
      oodScore: 0.073, top3, latencyMs: 315, source: "demo", imageRef: "/api/shot/regression-blast",
    };
    const response = await diagnosePost(request("/api/diagnose", body));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.diagnosis).toMatchObject({ ...body, className: "Paddy leaf blast", plotId: "plot-c", poleId: "pole-3" });
    expect(json.diagnosis.top3).toEqual(top3);
    expect(json.diagnosis.top3.every((t: { classCode: unknown }) => Number.isInteger(t.classCode))).toBe(true);
    expect(mocks.saveDiagnosis).toHaveBeenCalledWith(json.diagnosis);
    expect(mocks.logEvent).toHaveBeenCalledWith("abstain", expect.stringContaining("abstained; expert photograph linked"), { plotId: "plot-c" });
  });

  it("preserves a confident healthy code zero and an empty ranking", async () => {
    const json = await (await diagnosePost(request("/api/diagnose", {
      id: "healthy", plotId: "plot-c", poleId: "pole-3", classCode: 0, confidence: 1, abstained: false,
    }))).json();
    expect(json.diagnosis.classCode).toBe(0);
    expect(json.diagnosis.className).toBe("Healthy");
    expect(json.diagnosis.top3).toEqual([]);
    expect(mocks.logEvent).toHaveBeenCalledWith("diagnosis", expect.any(String), { plotId: "plot-c" });
  });

  it("rejects invalid JSON without writing a diagnosis", async () => {
    const response = await diagnosePost(new Request("http://localhost:3000/api/diagnose", { method: "POST", body: "{" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: "invalid json" });
    expect(mocks.saveDiagnosis).not.toHaveBeenCalled();
  });
});
