import { describe, expect, it } from "vitest";
import { parseWaterHistory, standaloneWaterEvents, mergeWaterHistory } from "./water-history";

const now = 1_800_000_000_000;
const run = { id: "run-1", nodeId: 2, startedAt: now - 60_000, until: now + 60_000, updatedAt: now, status: "running", flowLpm: 20, efficiency: 0.75, scheduledGrossLitres: 40, scheduledNetLitres: 30, appliedGrossLitres: 20, appliedNetLitres: 15, source: "emulated-estimate" };
const event = { id: 1, nodeId: 2, timestamp: now, litres: 15, source: "virtual", origin: "emulated-run", runId: "run-1", basis: "net-estimate" };

describe("node-filtered water history", () => {
  it("keeps scheduled gross/net distinct from applied estimates and consumes the cursor", () => {
    const data = parseWaterHistory({ ok: true, nodeId: 2, runs: [run], water: [event], nextBefore: "cursor" }, 2, now);
    expect(data.runs?.[0].scheduledNetLitres).toBe(30);
    expect(data.runs?.[0].appliedNetLitres).toBe(15);
    expect(data.nextBefore).toBe("cursor");
  });
  it("does not invent runs when an older gateway omits them", () => {
    expect(parseWaterHistory({ ok: true, nodeId: 2, water: [event] }, 2, now).runs).toBeNull();
  });
  it("rejects wrong-node, malformed, future and impossible quantities", () => {
    for (const patch of [{ nodeId: 3 }, { appliedGrossLitres: 50 }, { appliedNetLitres: 25 }, { updatedAt: now + 60_001 }, { flowLpm: 0 }, { efficiency: 2 }]) {
      expect(() => parseWaterHistory({ ok: true, nodeId: 2, runs: [{ ...run, ...patch }], water: [] }, 2, now)).toThrow();
    }
    expect(() => parseWaterHistory({ ok: true, nodeId: 3, runs: [], water: [] }, 2, now)).toThrow();
    expect(() => parseWaterHistory({ ok: true, nodeId: 2, runs: [], water: [{ ...event, nodeId: 3 }] }, 2, now)).toThrow();
  });
  it("does not display a run delta twice, but keeps manual/legacy pours", () => {
    const manual = { ...event, id: 2, origin: "manual-pour", runId: undefined, basis: "pour-volume" };
    const legacy = { ...event, id: 3, origin: undefined, runId: undefined, basis: undefined };
    const data = parseWaterHistory({ ok: true, nodeId: 2, runs: [run], water: [event, manual, legacy] }, 2, now);
    expect(standaloneWaterEvents(data).map(e => e.id)).toEqual([2, 3]);
  });
  it("deduplicates paginated rows by identity rather than adding quantities", () => {
    const first = parseWaterHistory({ ok: true, nodeId: 2, runs: [run], water: [event] }, 2, now);
    const older = parseWaterHistory({ ok: true, nodeId: 2, runs: [{ ...run, updatedAt: now - 1000, appliedNetLitres: 14, appliedGrossLitres: 19 }], water: [event] }, 2, now);
    const merged = mergeWaterHistory(first, older);
    expect(merged.runs).toHaveLength(1);
    expect(merged.runs?.[0].appliedNetLitres).toBe(15);
    expect(merged.water).toHaveLength(1);
  });
});
