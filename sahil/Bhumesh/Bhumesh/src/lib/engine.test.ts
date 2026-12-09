import { describe, expect, it } from "vitest";
import { buildPlume, buildSnapshot, type AlertContext } from "./engine";
import { buildSeed } from "./seed";
import type { Diagnosis } from "./types";

const seed = buildSeed(new Date("2026-11-23T12:00:00Z"));
const disease: Diagnosis = {
  ...seed.diagnoses[0],
  id: "older-disease", plotId: "plot-c", timestamp: 1000,
  classCode: 3, className: "Paddy leaf blast", abstained: false,
};
function context(diagnoses: Diagnosis[]): AlertContext {
  return { plots: seed.plots, farms: seed.farms, weather: seed.weather, diagnoses };
}

describe("evidence-grounded alert plume", () => {
  it("keeps a real confirmed disease as the plume source", () => {
    const plume = buildPlume(context([disease]));
    expect(plume?.alert.diseaseId).toBe("paddy_blast");
    expect(plume?.source.id).toBe("plot-c");
  });

  it("returns no plume or snapshot alert without diagnosis evidence", () => {
    const ctx = context([]);
    expect(buildPlume(ctx)).toBeNull();
    expect(buildSnapshot({ ...ctx, poles: seed.poles, latest: {} }).alerts).toEqual([]);
  });

  it.each([
    ["healthy", 0, false],
    ["not a leaf", 6, true],
    ["invalid accepted not-a-leaf flag", 6, false],
    ["unknown", 255, true],
  ] as const)("does not invent disease for a lone %s diagnosis", (_label, code, abstained) => {
    const diagnosis = { ...disease, classCode: code, abstained };
    expect(buildPlume(context([diagnosis]))).toBeNull();
  });

  it("a newer healthy result clears the older disease on the same plot", () => {
    const healthy = { ...disease, id: "newer-healthy", timestamp: 2000, classCode: 0, className: "Healthy", expertVerdict: undefined };
    expect(buildPlume(context([healthy, disease]))).toBeNull();
  });

  it("only includes host-crop plots and farms as recipients, even at the same downwind point", () => {
    const source = { ...seed.plots[2], centroid: { x: 0, y: 0 } };
    const host = { ...source, id: "host-paddy", centroid: { x: 100, y: 0 }, crop: "paddy" as const };
    const nonhost = { ...host, id: "nonhost-wheat", crop: "wheat" as const };
    const hostFarm = { ...seed.farms[0], id: "host-farm", point: { x: 100, y: 0 }, crop: "paddy" as const };
    const nonhostFarm = { ...hostFarm, id: "nonhost-farm", crop: "mustard" as const };
    const weather = { ...seed.weather, daily: seed.weather.daily.map((day) => ({ ...day, windDirDeg: 270, windMs: 3.33 })) };
    const plume = buildPlume({ plots: [source, host, nonhost], farms: [hostFarm, nonhostFarm], weather, diagnoses: [disease] });
    expect(plume).not.toBeNull();
    expect(plume?.alert.affectedPlotIds).toEqual(expect.arrayContaining(["host-paddy", "host-farm"]));
    expect(plume?.alert.affectedPlotIds).not.toContain("nonhost-wheat");
    expect(plume?.alert.affectedPlotIds).not.toContain("nonhost-farm");
    expect(plume?.recipients.map((recipient) => recipient.id)).not.toContain("nonhost-wheat");
    expect(plume?.circleRecipients.map((recipient) => recipient.id)).not.toContain("nonhost-farm");
  });
});
