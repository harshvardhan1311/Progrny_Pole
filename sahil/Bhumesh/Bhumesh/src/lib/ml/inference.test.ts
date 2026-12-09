import { afterEach, describe, expect, it, vi } from "vitest";
import { toWireTop3, type Prediction } from "./inference";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("toWireTop3", () => {
  it("renames code to classCode while preserving all ranked labels and probabilities", () => {
    const top3: Prediction["top3"] = [
      { code: 3, label: "Paddy leaf blast", p: 0.4824 },
      { code: 4, label: "Paddy bacterial blight", p: 0.3 },
      { code: 7, label: "Paddy brown spot", p: 0.2176 },
    ];
    expect(toWireTop3(top3)).toEqual([
      { classCode: 3, label: "Paddy leaf blast", p: 0.4824 },
      { classCode: 4, label: "Paddy bacterial blight", p: 0.3 },
      { classCode: 7, label: "Paddy brown spot", p: 0.2176 },
    ]);
  });

  it("does not mutate the browser ranking or share its entry objects", () => {
    const top3: Prediction["top3"] = [{ code: 0, label: "Healthy", p: 1 }];
    const wire = toWireTop3(top3);
    wire[0].label = "changed";
    expect(top3).toEqual([{ code: 0, label: "Healthy", p: 1 }]);
    expect(wire[0]).not.toHaveProperty("code");
  });

  it("preserves code zero, the negative class, and zero probability", () => {
    expect(toWireTop3([
      { code: 6, label: "Not a leaf", p: 1 },
      { code: 0, label: "Healthy", p: 0 },
    ])).toEqual([
      { classCode: 6, label: "Not a leaf", p: 1 },
      { classCode: 0, label: "Healthy", p: 0 },
    ]);
  });

  it("accepts an empty ranking", () => {
    expect(toWireTop3([])).toEqual([]);
  });
});

describe("loader retry recovery", () => {
  it("clears rejected headPromise so transient model load failures can recover without reload", async () => {
    vi.resetModules();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          version: 1,
          backbone: "mobilenetv2",
          inputSize: 224,
          featureDim: 1280,
          preprocess: { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], layout: "NCHW", scale: 1 / 255 },
          classes: [{ code: 0, id: "healthy", label: "Healthy" }],
          weights: [[0]],
          bias: [0],
          temperature: 1,
          ood: { method: "cosine", centroids: [], threshold: 0.4 },
          decision: { acceptProb: 0.63, abstainProb: 0.63 },
          metrics: {},
          sources: [],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./inference");
    const first = await mod.modelReady();
    expect(first.ok).toBe(false);
    expect(first.error).toContain("503");

    const second = await mod.modelReady();
    expect(second.ok).toBe(true);
    expect(second.head?.inputSize).toBe(224);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
