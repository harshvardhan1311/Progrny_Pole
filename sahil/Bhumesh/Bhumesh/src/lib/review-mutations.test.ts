import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlots, buildPoles } from "./seed";
import { diagnoseSchema, commandSchema, expertSchema, faultSchema, waterSchema, tickSchema, resetSchema, shotSchema, ingestSchema } from "./validation";

const mocks = vi.hoisted(() => ({ saveDiagnosis: vi.fn((d) => d), logEvent: vi.fn(), listDiagnoses: vi.fn(() => []) }));
vi.mock("@/lib/store", () => ({ ...mocks, listPlots: () => buildPlots(), listPoles: () => buildPoles() }));
import { POST } from "../../app/api/diagnose/route";
const valid = { id: "review-diagnosis", plotId: "plot-c", classCode: 3, confidence: .9, abstained: false, source: "demo" };
const req = (body: unknown) => new Request("http://localhost/api/diagnose", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => vi.clearAllMocks());

describe("review mutation validation", () => {
  it.each([null, [], { ...valid, confidence: "NaN" }, { ...valid, confidence: null }, { ...valid, top3: {} }, { ...valid, abstained: "false" }, { ...valid, expertVerdict: "confirmed" }, { ...valid, imageRef: "https://evil.example/photo" }, { ...valid, imageRef: "/api/shot/different-id" }, { ...valid, saliency: [Array(33).fill(0)] }, { ...valid, top3: Array(4).fill({ classCode: 3, label: "blast", p: .9 }) }])("rejects malformed diagnose without writes: %j", async (body) => {
    expect((await POST(req(body))).status).toBe(400);
    expect(mocks.saveDiagnosis).not.toHaveBeenCalled();
  });
  it("resolves paddy pole from plot, rejects mismatched pole and unsupported wheat", async () => {
    const response = await POST(req(valid));
    expect((await response.json()).diagnosis).toMatchObject({ plotId: "plot-c", poleId: "pole-3" });
    expect((await POST(req({ ...valid, poleId: "pole-1" }))).status).toBe(400);
    expect((await POST(req({ ...valid, plotId: "plot-a" }))).status).toBe(400);
    expect((await POST(req({ ...valid, plotId: "no-plot" }))).status).toBe(404);
  });
  it("not-leaf always abstains regardless of claimed acceptance", async () => {
    expect((await (await POST(req({ ...valid, classCode: 6 }))).json()).diagnosis.abstained).toBe(true);
  });
  it("validates every mutation envelope and finite bounded quantities", () => {
    for (const schema of [diagnoseSchema, commandSchema, expertSchema, faultSchema, waterSchema, tickSchema, resetSchema, shotSchema, ingestSchema]) {
      expect(schema.safeParse(null).success).toBe(false);
      expect(schema.safeParse([]).success).toBe(false);
    }
    expect(commandSchema.safeParse({ nodeId: 1, siren: "false" }).success).toBe(false);
    expect(commandSchema.safeParse({ nodeId: 1, valve: "open", minutes: Infinity }).success).toBe(false);
    expect(waterSchema.safeParse({ litres: -1 }).success).toBe(false);
    expect(tickSchema.safeParse({ steps: 41 }).success).toBe(false);
    expect(faultSchema.safeParse({ kind: "arbitrary" }).success).toBe(false);
    expect(ingestSchema.safeParse({ reading: { nodeId: 1, confidence: "NaN" } }).success).toBe(false);
  });
});
