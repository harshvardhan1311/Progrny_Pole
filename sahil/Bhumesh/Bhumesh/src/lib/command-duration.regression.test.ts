import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tempStore } from "./test-support/temp-store";

let database: Awaited<ReturnType<typeof tempStore>>;
let route: typeof import("../../app/api/command/route");
let history: typeof import("../../app/api/water/history/route");
const NOW = 1_800_000_000_000;
beforeAll(async () => {
  database = await tempStore("command-duration");
  route = await import("../../app/api/command/route");
  history = await import("../../app/api/water/history/route");
});
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); database.store.resetDemo(); });
afterEach(() => vi.useRealTimers());
afterAll(() => database.dispose());

describe("demonstrated command duration regression", () => {
  it("does not credit a one-minute run with the full 240-minute recommendation", async () => {
    // Real seeded Plot C recommends 6000 L; a 25 L/min pump running one minute
    // delivers only 25 gross / 22.5 net L at its captured 90% assumption.
    expect(database.store.getSnapshot().decisions.find(d => d.plotId === "plot-c")?.netLitres).toBe(6000);
    const response = await route.POST(new Request("http://localhost/api/command", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId: 3, valve: "open", minutes: 1 }),
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.appliedLitres).toBe(0);
    expect(body.run).toMatchObject({ flowLpm: 25, efficiency: 0.9, scheduledGrossLitres: 25, scheduledNetLitres: 22.5, appliedNetLitres: 0 });
    expect(database.store.waterEventsSince(0)).toEqual([]);
    vi.setSystemTime(NOW + 60_000);
    const read = await route.GET(new Request("http://localhost/api/command?node=3"));
    expect(read.status).toBe(200);
    expect((await read.json()).command.valve).toBe("close");
    const ledgerResponse = await history.GET(new Request("http://localhost/api/water/history?node=3"));
    expect(ledgerResponse.status).toBe(200);
    const ledger = await ledgerResponse.json();
    expect(ledger.runs[0]).toMatchObject({ status: "expired", appliedGrossLitres: 25, appliedNetLitres: 22.5 });
    expect(ledger.runs[0].appliedNetLitres).toBeLessThanOrEqual(25);
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 22.5 });
  });
});
