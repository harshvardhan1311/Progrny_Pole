import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tempStore } from "./test-support/temp-store";
import { subscribe, type BusEvent } from "./events";

const NOW = 1_800_000_000_000;
let database: Awaited<ReturnType<typeof tempStore>>;
let command: typeof import("../../app/api/command/route");
let guard: typeof import("../../app/api/deterrence/route");
let history: typeof import("../../app/api/water/history/route");
let state: typeof import("../../app/api/state/route");
let twin: typeof import("./twin");
const frames: BusEvent[] = [];
let unsubscribe: () => void;
function post(route: typeof command | typeof guard, body: unknown) {
  return route.POST(new Request("http://localhost/api/output", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}
function rowCount() {
  return (database.store.getDb().prepare("SELECT COUNT(*) AS n FROM water_events WHERE node=3").get() as { n: number }).n;
}
async function ledger() {
  const response = await history.GET(new Request("http://localhost/api/water/history?node=3"));
  expect(response.status).toBe(200);
  return response.json();
}
beforeAll(async () => {
  database = await tempStore("water-read-regression");
  command = await import("../../app/api/command/route");
  guard = await import("../../app/api/deterrence/route");
  history = await import("../../app/api/water/history/route");
  state = await import("../../app/api/state/route");
  twin = await import("./twin");
});
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); vi.stubEnv("BHUMESH_TWIN", "0");
  database.store.resetDemo(); twin.twinReset();
  frames.length = 0;
  unsubscribe = subscribe(frame => frames.push(frame));
});
afterEach(() => { unsubscribe(); twin.twinReset(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs(); });
afterAll(() => database.dispose());

describe("GET cannot generate its own water/SSE fetch loop", () => {
  it("state/history/deterrence/command GETs emit zero water/command frames and insert no running ledger rows as time advances", async () => {
    expect((await post(command, { nodeId: 3, valve: "open", minutes: 240 })).status).toBe(200);
    frames.length = 0;
    for (let i = 1; i <= 10; i++) {
      vi.setSystemTime(NOW + i * 6_000);
      expect((await state.GET()).status).toBe(200);
      await ledger();
      expect((await guard.GET(new Request("http://localhost/api/deterrence?node=3"))).status).toBe(200);
      expect((await command.GET(new Request("http://localhost/api/command?node=3"))).status).toBe(200);
    }
    expect(frames.filter(frame => frame.type === "water" || frame.type === "command")).toEqual([]);
    expect(rowCount()).toBe(0);
    expect((await ledger()).runs[0]).toMatchObject({ status: "running", appliedGrossLitres: 25, appliedNetLitres: 22.5, quantityBasis: "derived-emulated" });
    const persisted = database.store.getDb().prepare("SELECT json FROM water_runs WHERE node=3").get() as { json: string };
    expect(JSON.parse(persisted.json).appliedNetLitres).toBe(0);
  });

  it("includes running accrual in totals, then finalizes 37.5 gross/33.75 net in one row and one water frame exactly once", async () => {
    await post(command, { nodeId: 3, valve: "open", minutes: 240 });
    vi.setSystemTime(NOW + 60_000);
    const before = await ledger();
    expect(before.runs[0]).toMatchObject({ appliedGrossLitres: 25, appliedNetLitres: 22.5 });
    expect(before.water).toEqual([]);
    expect(before.totals).toMatchObject({ count: 1, litres: 22.5 });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 22.5 });
    expect(rowCount()).toBe(0);
    frames.length = 0;
    vi.setSystemTime(NOW + 90_000);
    const stopped = await post(command, { nodeId: 3, valve: "close" });
    expect(stopped.status).toBe(200);
    expect((await stopped.json()).run).toMatchObject({ status: "stopped", appliedGrossLitres: 37.5, appliedNetLitres: 33.75 });
    for (let i = 0; i < 5; i++) { await ledger(); await command.GET(new Request("http://localhost/api/command?node=3")); await post(command, { nodeId: 3, valve: "close" }); }
    expect(rowCount()).toBe(1);
    expect(frames.filter(frame => frame.type === "water")).toHaveLength(1);
    expect(frames.find(frame => frame.type === "water")?.payload).toMatchObject({ grossLitres: 37.5, netLitres: 33.75, litres: 33.75, basis: "net-estimate", origin: "emulated-run" });
    expect((await ledger()).totals).toMatchObject({ count: 1, litres: 33.75 });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 33.75 });
  });

  it("expiry read resolves valve/guard outputs quietly and creates only one final event", async () => {
    await post(command, { nodeId: 3, valve: "open", minutes: 1 });
    await post(guard, { nodeId: 3, action: "start", siren: true, strobe: true, seconds: 60 });
    frames.length = 0;
    vi.setSystemTime(NOW + 60_000);
    const response = await state.GET();
    expect((await response.json()).commands.find((c: { nodeId: number }) => c.nodeId === 3)).toMatchObject({ valve: "close", siren: false, strobe: false });
    for (let i = 0; i < 5; i++) { await state.GET(); await ledger(); await guard.GET(new Request("http://localhost/api/deterrence?node=3")); }
    expect(rowCount()).toBe(1);
    expect(frames.filter(frame => frame.type === "water" || frame.type === "command")).toEqual([]);
    expect((await ledger()).runs[0]).toMatchObject({ status: "expired", appliedGrossLitres: 25, appliedNetLitres: 22.5 });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 1, litres: 22.5 });
  });

  it("counts a pour and active/finalized run once each, independently of history pagination", async () => {
    database.store.addWaterEvent(3, 2, "real");
    await post(command, { nodeId: 3, valve: "open", minutes: 240 });
    vi.setSystemTime(NOW + 60_000);
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 2, litres: 24.5 });
    await post(command, { nodeId: 3, valve: "close" });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 2, litres: 24.5 });
    expect((await ledger()).totals).toMatchObject({ count: 2, litres: 24.5 });
  });

  it("consolidates old finalized fragments and removes active fragments without losing delivered quantities on reopen", async () => {
    const first = await (await post(command, { nodeId: 3, valve: "open", minutes: 240 })).json();
    const db = database.store.getDb();
    // Recreate the pre-fix schema/data (the new unique final-run index would
    // correctly prohibit these legacy fragment duplicates).
    db.exec("DROP INDEX IF EXISTS idx_water_event_final_run");
    const ended = { ...first.run, status: "stopped", appliedGrossLitres: 37.5, appliedNetLitres: 33.75, updatedAt: NOW + 90_000 };
    db.prepare("UPDATE water_runs SET active=0,json=? WHERE id=?").run(JSON.stringify(ended), first.run.id);
    const fragment = db.prepare("INSERT INTO water_events(node,ts,litres,source,origin,run_id,basis) VALUES (3,?,?,'virtual','emulated-run',?,'net-estimate')");
    fragment.run(NOW + 60_000, 22.5, first.run.id);
    fragment.run(NOW + 90_000, 11.25, first.run.id);
    vi.setSystemTime(NOW + 90_000);
    const second = await (await post(command, { nodeId: 3, valve: "open", minutes: 240 })).json();
    const active = { ...second.run, appliedGrossLitres: 12.5, appliedNetLitres: 11.25, updatedAt: NOW + 120_000 };
    db.prepare("UPDATE water_runs SET json=? WHERE id=?").run(JSON.stringify(active), second.run.id);
    fragment.run(NOW + 105_000, 5.625, second.run.id);
    fragment.run(NOW + 120_000, 5.625, second.run.id);
    db.prepare("DELETE FROM kv WHERE k='waterLedgerFinalOnly'").run();
    db.close();
    delete (globalThis as typeof globalThis & { __bhumeshDb?: unknown }).__bhumeshDb;
    vi.setSystemTime(NOW + 120_000);
    frames.length = 0;
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 2, litres: 45 });
    expect(rowCount()).toBe(1);
    expect((await ledger()).water[0]).toMatchObject({ runId: first.run.id, grossLitres: 37.5, netLitres: 33.75 });
    expect(frames.filter(frame => frame.type === "water" || frame.type === "command")).toEqual([]);
    vi.setSystemTime(NOW + 150_000);
    await post(command, { nodeId: 3, valve: "close" });
    expect(database.store.waterTotalsForNode(3)).toEqual({ count: 2, litres: 56.25 });
    expect(rowCount()).toBe(2);
  });

  it("twin consumes running derived delivery and only the remaining delta from the final row", async () => {
    database.store.updatePlot("plot-a", { probeFraction: 0.4, areaHa: 0.001, tawMm: 100 });
    twin.tickOnce();
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    vi.setSystemTime(NOW + 30_000); twin.tickOnce();
    expect((database.store.getDb().prepare("SELECT COUNT(*) AS n FROM water_events WHERE node=1").get() as { n: number }).n).toBe(0);
    expect(database.store.latestReadings()["1"]!.soil15!).toBeCloseTo(40.2, 1);
    vi.setSystemTime(NOW + 60_000);
    await post(command, { nodeId: 1, valve: "close" }); twin.tickOnce();
    expect(database.store.latestReadings()["1"]!.soil15!).toBeCloseTo(40.5, 1);
    expect(database.store.waterTotalsForNode(1)).toEqual({ count: 1, litres: 18 });
  });
  it("twin cannot consume a stale active projection again if expiry happens between its snapshot and ledger read", async () => {
    database.store.updatePlot("plot-a", { probeFraction: 0.4, areaHa: 0.001, tawMm: 100 });
    twin.tickOnce();
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    vi.setSystemTime(NOW + 30_000); twin.tickOnce();
    vi.setSystemTime(NOW + 59_999);
    const original = database.store.waterEventsSince;
    // Move the clock at the actual read boundary; all store/ledger/twin code
    // still runs for real and the spy returns the original function's result.
    vi.spyOn(database.store, "waterEventsSince").mockImplementationOnce((id, limit) => {
      vi.setSystemTime(NOW + 60_000);
      return original(id, limit);
    });
    twin.tickOnce();
    expect(database.store.latestReadings()["1"]!.soil15!).toBeCloseTo(40.5, 1);
    expect(database.store.waterTotalsForNode(1)).toEqual({ count: 1, litres: 18 });
  });
});
