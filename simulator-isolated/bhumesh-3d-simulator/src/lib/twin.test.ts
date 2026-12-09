import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSnapshot: vi.fn(() => ({ plots: [], poles: [] })),
  getFaults: vi.fn(() => []),
  waterEventsSince: vi.fn(
    (_id: number, _limit?: number) =>
      [] as Array<{ id: number; nodeId: number; litres: number; source: string; timestamp: number }>,
  ),
  latestWaterEventId: vi.fn(() => 0),
  appendReading: vi.fn(),
}));
vi.mock("./store", () => mocks);
import { startTwinLoop, tickOnce, dryMany, twinReset, twinStatus } from "./twin";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("BHUMESH_TWIN", "1");
  delete (globalThis as typeof globalThis & { __bhumeshTwin?: unknown }).__bhumeshTwin;
  vi.clearAllMocks();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  delete (globalThis as typeof globalThis & { __bhumeshTwin?: unknown }).__bhumeshTwin;
});

describe("server twin timer lifecycle", () => {
  it("starts only one interval when called repeatedly", () => {
    startTwinLoop();
    startTwinLoop();
    startTwinLoop();
    expect(vi.getTimerCount()).toBe(1);
  });

  it("keeps exactly one active interval across repeated reset/restart cycles", () => {
    startTwinLoop();
    for (let i = 0; i < 4; i++) {
      twinReset();
      startTwinLoop();
      expect(vi.getTimerCount()).toBe(1);
    }
    vi.advanceTimersByTime(3000);
    expect(mocks.getSnapshot).toHaveBeenCalledOnce();
    expect(twinStatus().ticks).toBe(1);
  });

  it("does not replay water recorded before a restart", () => {
    mocks.latestWaterEventId.mockReturnValue(42);
    mocks.waterEventsSince.mockReturnValue([
      { id: 41, nodeId: 1, litres: 5, source: "virtual", timestamp: Date.now() },
    ]);
    tickOnce();
    // Starts from the persisted maximum, so a prior process's rows are skipped.
    expect(mocks.waterEventsSince).toHaveBeenCalledWith(42, 50);
  });

  it("does not start any interval when the real-pole mode disables the twin", () => {
    vi.stubEnv("BHUMESH_TWIN", "0");
    startTwinLoop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dryMany depletes root-zone moisture on target node without going below floor", () => {
    mocks.getSnapshot.mockReturnValue({
      plots: [{ id: "plot-a", poleId: "pole-1", probeFraction: 0.72 }] as never,
      poles: [{ id: "pole-1", nodeId: 1, plotId: "plot-a", mode: "simulated", batteryV: 3.86, seq: 0, camera: false }] as never,
      weather: { hourly: [{ tempC: 21, rh: 52 }] } as never,
      commands: [] as never,
      waterRuns: [] as never,
    } as never);
    const result = dryMany(10, 1);
    expect(result.ok).toBe(true);
    expect(result.posted).toBe(1);
    expect(mocks.appendReading).toHaveBeenCalledTimes(10);
    const last = mocks.appendReading.mock.calls[mocks.appendReading.mock.calls.length - 1][0].reading;
    expect(last.soil15).toBeLessThan(55);
    expect(last.soil15).toBeGreaterThanOrEqual(14);
    expect(last.soil45).toBeGreaterThanOrEqual(16);
  });
});
