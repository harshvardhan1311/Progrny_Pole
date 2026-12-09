import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tempStore } from "./test-support/temp-store";

let database: Awaited<ReturnType<typeof tempStore>>;
let command: typeof import("../../app/api/command/route");
let history: typeof import("../../app/api/water/history/route");
const NOW = 1_800_000_000_000;
beforeAll(async () => {
  database = await tempStore("review-water");
  command = await import("../../app/api/command/route");
  history = await import("../../app/api/water/history/route");
});
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); database.store.resetDemo(); });
afterEach(() => vi.useRealTimers());
afterAll(() => database.dispose());
function post(body: unknown) {
  return command.POST(new Request("http://localhost/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}
async function runs() {
  const response = await history.GET(new Request("http://localhost/api/water/history?node=3"));
  expect(response.status).toBe(200);
  return response.json();
}

describe("final review: own irrigation recommendation is executable", () => {
  it("schedules the seeded 240-minute recommendation without crediting 6000 L at START", async () => {
    const decision = database.store.getSnapshot().decisions.find(d => d.plotId === "plot-c")!;
    expect(decision).toMatchObject({ madMm: 45, storedMm: 33, netLitres: 6000, flowLpm: 25, netMinutes: 240 });
    const response = await post({ nodeId: 3, valve: "open", minutes: decision.netMinutes });
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.appliedLitres).toBe(0);
    expect(json.command.valveUntil).toBe(NOW + 240 * 60_000);
    expect(json.run).toMatchObject({ status: "running", flowLpm: 25, efficiency: 0.9, scheduledGrossLitres: 6000, scheduledNetLitres: 5400, appliedGrossLitres: 0, appliedNetLitres: 0, source: "emulated-estimate" });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 0, litres: 0 });

    vi.setSystemTime(NOW + 60_000);
    const read = await command.GET(new Request("http://localhost/api/command?node=3"));
    expect(read.status).toBe(200);
    expect((await read.json()).command.valve).toBe("open");
    expect((await runs()).runs[0]).toMatchObject({ status: "running", appliedGrossLitres: 25, appliedNetLitres: 22.5 });
    for (let i = 0; i < 5; i++) await command.GET(new Request("http://localhost/api/command?node=3"));
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 22.5 });

    // STOP finalizes elapsed time once. Repeating it without an envelope still
    // cannot extend the run or duplicate application records.
    expect((await post({ nodeId: 3, valve: "close" })).status).toBe(200);
    expect((await post({ nodeId: 3, valve: "close" })).status).toBe(200);
    vi.setSystemTime(NOW + 240 * 60_000);
    expect((await runs()).runs[0]).toMatchObject({ status: "stopped", appliedGrossLitres: 25, appliedNetLitres: 22.5 });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 22.5 });
  });

  it("still rejects durations above the bounded 24-hour prototype limit before changing state", async () => {
    const before = database.store.getCommands();
    expect((await post({ nodeId: 3, valve: "open", minutes: 1441 })).status).toBe(400);
    expect(database.store.getCommands()).toEqual(before);
    expect((await runs()).runs).toEqual([]);
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 0, litres: 0 });
  });
});
