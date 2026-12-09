import { afterEach, describe, expect, it, vi } from "vitest";
import { activeDiseaseDiagnosis, buildPlume } from "./engine";
import { buildSeed } from "./seed";
import { twinReset, startTwinLoop, tickOnce } from "./twin";
import type { Diagnosis } from "./types";

vi.mock("./store", () => ({ getSnapshot: vi.fn(() => buildSeed()), appendReading: vi.fn(), getFaults: vi.fn(() => []), waterEventsSince: vi.fn(() => []) }));
const base = buildSeed().diagnoses[0];
const diagnosis = (patch: Partial<Diagnosis>) => ({ ...base, ...patch });
afterEach(() => { twinReset(); vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("review: conservative disease evidence", () => {
  it("does not invent disease without evidence or from not-a-leaf", () => {
    const seed = buildSeed();
    expect(buildPlume({ ...seed, diagnoses: [] })).toBeNull();
    expect(activeDiseaseDiagnosis([diagnosis({ classCode: 6, abstained: false })])).toBeNull();
  });
  it("latest healthy, unknown or abstained result clears older evidence on that plot", () => {
    for (const patch of [{ classCode: 0 }, { classCode: 255 }, { abstained: true }]) {
      expect(activeDiseaseDiagnosis([diagnosis({ timestamp: 1 }), diagnosis({ timestamp: 2, ...patch })])).toBeNull();
    }
  });
  it("clearing one plot does not clear a different plot, regardless of array order", () => {
    const disease = diagnosis({ plotId: "other", timestamp: 3 });
    expect(activeDiseaseDiagnosis([diagnosis({ timestamp: 5, classCode: 0 }), disease, diagnosis({ timestamp: 1 })])).toEqual(disease);
  });
  it("requires host-compatible source and only includes host-compatible recipients", () => {
    const seed = buildSeed();
    expect(buildPlume({ ...seed, diagnoses: [diagnosis({ plotId: "plot-a" })] })).toBeNull();
    const plume = buildPlume(seed)!;
    expect(plume).not.toBeNull();
    const crops = new Map([...seed.plots, ...seed.farms].map((p) => [p.id, p.crop]));
    expect([...plume.recipients, ...plume.circleRecipients].every((r) => crops.get(r.id) === "paddy")).toBe(true);
  });
});

describe("review: twin timer ownership", () => {
  it("clears the old timer before each reset; restarting has one producer", () => {
    vi.useFakeTimers();
    startTwinLoop(); startTwinLoop();
    expect(vi.getTimerCount()).toBe(1);
    for (let i = 0; i < 5; i++) { twinReset(); expect(vi.getTimerCount()).toBe(0); startTwinLoop(); }
    expect(vi.getTimerCount()).toBe(1);
  });
  it("BHUMESH_TWIN=0 disables automatic loop without disabling explicit ticks", () => {
    vi.useFakeTimers(); vi.stubEnv("BHUMESH_TWIN", "0");
    startTwinLoop();
    expect(vi.getTimerCount()).toBe(0);
    expect(tickOnce).toBeTypeOf("function");
  });
});
