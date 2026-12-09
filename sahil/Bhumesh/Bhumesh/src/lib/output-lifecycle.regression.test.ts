/** Real route -> SQLite -> twin regressions. No actuator/store mocks. */
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Vite 5 predates node:sqlite; load the actual Node builtin instead of letting
// its resolver mistake this builtin for a package named "sqlite".
vi.mock("node:sqlite", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(import.meta.url)("node:sqlite");
});

const NOW = 1_800_000_000_000;
let dir: string;
let store: typeof import("./store");
let twin: typeof import("./twin");
let command: typeof import("../../app/api/command/route");
let guard: typeof import("../../app/api/deterrence/route");
const globals = globalThis as typeof globalThis & { __bhumeshDb?: { close(): void }; __bhumeshWeather?: unknown };

function post(route: { POST(request: Request): Promise<Response> }, body: unknown) {
  return route.POST(new Request("http://localhost/api/output", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }));
}
async function history(node = 1, limit = 20, before?: string) {
  const route = await import("../../app/api/water/history/route");
  const response = await route.GET(new Request(`http://localhost/api/water/history?node=${node}&limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}`));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response.json();
}
beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "bhumesh-output-"));
  vi.stubEnv("BHUMESH_DB", path.join(dir, "test.db"));
  store = await import("./store");
  twin = await import("./twin");
  command = await import("../../app/api/command/route");
  guard = await import("../../app/api/deterrence/route");
});
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  store.resetDemo(); twin.twinReset(); twin.tickOnce();
});
afterEach(() => { twin.twinReset(); vi.restoreAllMocks(); vi.useRealTimers(); });
afterAll(() => {
  globals.__bhumeshDb?.close(); delete globals.__bhumeshDb;
  vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true });
});

describe("elapsed simulated water delivery", () => {
  it("starts at zero instead of crediting the full recommendation, then expires at pump minutes", async () => {
    const start = await (await post(command, { nodeId: 1, valve: "open", minutes: 1 })).json();
    expect(start.appliedLitres).toBe(0);
    expect(start.accepted).toBe(true);
    expect(store.waterEventsSince(0)).toEqual([]);
    const first = await history();
    expect(first.runs[0]).toMatchObject({ nodeId: 1, flowLpm: 20, efficiency: 0.9, scheduledGrossLitres: 20, scheduledNetLitres: 18, appliedGrossLitres: 0, appliedNetLitres: 0, source: "emulated-estimate" });
    vi.setSystemTime(NOW + 60_000);
    expect(store.getSnapshot().commands.find(c => c.nodeId === 1)?.valve).toBe("close");
    const expired = await history();
    expect(expired.runs[0]).toMatchObject({ status: "expired", appliedGrossLitres: 20, appliedNetLitres: 18 });
    expect(expired.water.reduce((n: number, e: { litres: number }) => n + e.litres, 0)).toBe(18);
    expect(expired.water[0]).toMatchObject({ basis: "net-estimate", origin: "emulated-run", source: "virtual", runId: first.runs[0].id });
  });
  it("credits a half-minute stop once and freezes the immutable start assumptions", async () => {
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    store.updatePlot("plot-a", { irrigationSource: "canal" });
    vi.setSystemTime(NOW + 30_000);
    await post(command, { nodeId: 1, valve: "close" });
    for (let i = 0; i < 4; i++) { store.getSnapshot(); await history(); }
    expect(store.waterEventsSince(0)).toHaveLength(1);
    expect((await history()).runs[0]).toMatchObject({ status: "stopped", flowLpm: 20, efficiency: 0.9, appliedGrossLitres: 10, appliedNetLitres: 9 });
    vi.setSystemTime(NOW + 120_000);
    expect((await history()).runs[0].appliedNetLitres).toBe(9);
  });
  it("repeated reads derive delivery without fragments and a database reopen finalizes exactly once", async () => {
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    vi.setSystemTime(NOW + 15_000);
    store.getSnapshot(); store.getSnapshot();
    expect(store.waterTotalsForNode(1)).toEqual({ count: 1, litres: 4.5 });
    expect(store.waterEventsSince(0)).toEqual([]);
    globals.__bhumeshDb?.close(); delete globals.__bhumeshDb;
    vi.setSystemTime(NOW + 30_000);
    store.getSnapshot(); store.getSnapshot();
    expect(store.waterTotalsForNode(1)).toEqual({ count: 1, litres: 9 });
    expect(store.waterEventsSince(0)).toEqual([]);
    vi.setSystemTime(NOW + 90_000); twin.tickOnce();
    expect(store.waterEventsSince(0).reduce((n, e) => n + e.litres, 0)).toBe(18);
    expect(store.waterEventsSince(0)).toHaveLength(1);
    expect((await history()).runs[0].status).toBe("expired");
  });
  it("does not wet the twin at START and preserves explicit manual pours", async () => {
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    const before = store.latestReadings()["1"]!.soil15!;
    twin.tickOnce();
    expect(store.latestReadings()["1"]!.soil15!).toBeLessThanOrEqual(before);
    store.addWaterEvent(1, 2, "real"); twin.tickOnce();
    expect(store.latestReadings()["1"]!.soil15!).toBeGreaterThan(before);
    expect((await history()).water[0]).toMatchObject({ litres: 2, source: "real", basis: "pour-volume", origin: "manual-pour" });
  });
  it("supersedes a water run without continuing the old timer", async () => {
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    vi.setSystemTime(NOW + 30_000);
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    expect((await history()).runs[1]).toMatchObject({ status: "stopped", appliedNetLitres: 9 });
    vi.setSystemTime(NOW + 90_000);
    expect((await history()).runs.map((r: { appliedNetLitres: number }) => r.appliedNetLitres)).toEqual([18, 9]);
  });
});

describe("canonical guard outputs", () => {
  it("guard START drives command/snapshot and actual 24-byte twin flags; legacy Stop extinguishes both", async () => {
    const start = await (await post(guard, { nodeId: 2, action: "start", siren: true, strobe: true, seconds: 60 })).json();
    expect(start.state.nodeId).toBe(2);
    const read = await (await command.GET(new Request("http://localhost/api/command?node=2"))).json();
    expect(read.command).toMatchObject({ nodeId: 2, siren: true, strobe: true });
    twin.tickOnce();
    const packet = store.listPackets().find(p => p.nodeId === 2 && p.seq === store.latestReadings()["2"]!.seq)!;
    expect(packet.bytes).toBe(24);
    expect(packet.frameHex.split(" ")).toHaveLength(24);
    expect(packet.decoded.flags & 0x30).toBe(0x30);
    await post(command, { nodeId: 2, siren: false }); twin.tickOnce();
    expect(store.latestReadings()["2"]!.flags & 0x30).toBe(0);
    expect(store.readDeterrence(2).state).toMatchObject({ siren: false, strobe: false, until: null });
    expect(store.readDeterrence(2).events[0].outcome).toBe("stopped");
  });
  it("legacy START can be stopped by guard and expiry clears both flag bits", async () => {
    await post(command, { nodeId: 1, siren: true, seconds: 20 });
    expect(store.readDeterrence(1).state.siren).toBe(true);
    await post(guard, { nodeId: 1, action: "stop" });
    expect(store.getSnapshot().commands.find(c => c.nodeId === 1)?.siren).toBe(false);
    await post(guard, { nodeId: 1, action: "start", strobe: true, siren: true, seconds: 20 });
    vi.setSystemTime(NOW + 20_000); twin.tickOnce();
    expect(store.latestReadings()["1"]!.flags & 0x30).toBe(0);
    expect(store.readDeterrence(1).events[0].outcome).toBe("expired");
  });
  it("requires auto-arm and never infers animal departure from elapsed time", async () => {
    const rejected = await post(guard, { nodeId: 1, action: "detect-sim" });
    expect(rejected.status).toBe(409);
    expect((await rejected.json()).code).toBe("auto-disarmed");
    await post(guard, { nodeId: 1, action: "auto", autoArmed: true });
    await post(guard, { nodeId: 1, action: "detect-sim" });
    vi.setSystemTime(NOW + 20_000);
    expect(store.readDeterrence(1).events[0]).toMatchObject({ trigger: "auto-sim", outcome: "expired" });
  });
  it("uses unique IDs and stable insertion ordering through >50 same-timestamp restarts", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 55; i++) {
      const json = await (await post(guard, { nodeId: 1, action: "start", strobe: true, seconds: 300 })).json();
      ids.push(json.events[0].id);
    }
    expect(new Set(ids).size).toBe(55);
    const events = store.readDeterrence(1).events;
    expect(events.map(e => e.id)).toEqual(ids.slice(5).reverse());
    expect(events.filter(e => e.outcome === "pending")).toHaveLength(1);
    expect(events[1]).toMatchObject({ outcome: "stopped", note: expect.stringContaining("superseded") });
    await post(guard, { nodeId: 1, action: "stop" });
    expect(store.readDeterrence(1).events.map(e => e.id)).toEqual(ids.slice(5).reverse());
    expect(store.readDeterrence(1).events.filter(e => e.outcome === "pending")).toEqual([]);
    const row = store.getDb().prepare("SELECT COUNT(*) AS n FROM deterrence_events WHERE node=1").get() as { n: number };
    expect(row.n).toBe(50);
  });
});

describe("mutation safety envelope", () => {
  const envelope = (requestId: string, sequence: number, clientId = "dashboard") => ({ requestId, clientId, sequence });
  it.each(["water", "guard"])("retries %s START after time/reopen without extending timers or duplicating events", async kind => {
    const route = kind === "water" ? command : guard;
    const body = kind === "water" ? { nodeId: 1, valve: "open", minutes: 1, ...envelope("retry-start", 1) } : { nodeId: 1, action: "start", strobe: true, seconds: 60, ...envelope("retry-start", 1) };
    const first = await (await post(route, body)).json();
    expect(first.accepted).toBe(true);
    vi.setSystemTime(NOW + 10_000);
    globals.__bhumeshDb?.close(); delete globals.__bhumeshDb;
    const second = await (await post(route, body)).json();
    expect(second.accepted).toBe(false);
    expect(second.code).toBe("duplicate-request");
    if (kind === "water") { expect((await history()).runs).toHaveLength(1); expect(second.command.valveUntil).toBe(NOW + 60_000); }
    else { expect(second.events).toHaveLength(1); expect(second.state.until).toBe(NOW + 60_000); }
  });
  it("higher sequence Stop rejects delayed START across both APIs and GET resets nothing", async () => {
    await post(guard, { nodeId: 1, action: "stop", ...envelope("stop-first", 2) });
    await command.GET(new Request("http://localhost/api/command?node=1"));
    const late = await (await post(command, { nodeId: 1, siren: true, seconds: 60, ...envelope("late-start", 1) })).json();
    expect(late).toMatchObject({ ok: true, accepted: false, code: "obsolete-command", command: { siren: false } });
    expect(store.readDeterrence(1).events).toEqual([]);
    const independent = await (await post(command, { nodeId: 2, siren: true, ...envelope("other-node", 1) })).json();
    expect(independent.accepted).toBe(true);
  });
  it("higher sequence valve Stop rejects delayed water START", async () => {
    await post(command, { nodeId: 1, valve: "close", ...envelope("water-stop", 9) });
    const late = await (await post(command, { nodeId: 1, valve: "open", minutes: 1, ...envelope("water-start", 8) })).json();
    expect(late.code).toBe("obsolete-command");
    expect((await history()).runs).toEqual([]);
  });
  it.each([
    { requestId: "only" }, { requestId: "x", clientId: "y", sequence: 0 },
    { requestId: "x", clientId: "y", sequence: Number.MAX_SAFE_INTEGER + 1 },
    { requestId: "x".repeat(129), clientId: "y", sequence: 1 },
  ])("rejects invalid/incomplete mutation envelopes %j", async bad => {
    for (const [route, body] of [[command, { nodeId: 1, siren: false }], [guard, { nodeId: 1, action: "stop" }]] as const) {
      expect((await post(route, { ...body, ...bad })).status).toBe(400);
    }
  });
});

describe("input gates and filtered ledger", () => {
  it("blocks starts on stale actual input but always allows Stop", async () => {
    vi.setSystemTime(NOW + 300_001);
    for (const [route, body] of [[command, { nodeId: 1, valve: "open" }], [guard, { nodeId: 1, action: "start", strobe: true, seconds: 20 }]] as const) {
      const result = await post(route, body);
      expect(result.status).toBe(409); expect((await result.json()).code).toBe("stale-input");
    }
    expect((await post(command, { nodeId: 1, valve: "close", siren: false })).status).toBe(200);
    expect((await post(guard, { nodeId: 1, action: "stop" })).status).toBe(200);
  });
  it("new poles without real input timestamps cannot use seeded-demo freshness", async () => {
    const pole = store.listPoles()[0];
    store.getDb().prepare("INSERT INTO poles(id,json) VALUES (?,?)").run("new-pole", JSON.stringify({ ...pole, id: "new-pole", nodeId: 4, lastSeen: null }));
    const response = await post(command, { nodeId: 4, valve: "open" });
    expect(response.status).toBe(409); expect((await response.json()).code).toBe("stale-input");
  });
  it("known seeded demo permits quick commands; unknown nodes are 404 and reads are no-store", async () => {
    store.resetDemo();
    expect((await post(command, { nodeId: 3, valve: "open", minutes: 1 })).status).toBe(200);
    for (const route of [command, guard]) {
      const get = await route.GET(new Request("http://localhost/api/output?node=99"));
      expect(get.status).toBe(404); expect(get.headers.get("Cache-Control")).toBe("no-store");
    }
    expect((await post(command, { nodeId: 99, siren: false })).status).toBe(404);
  });
  it("both POST APIs return 404 for a shaped wire node that does not exist", async () => {
    for (const [route, body] of [[command, { nodeId: 99, siren: false }], [guard, { nodeId: 99, action: "stop" }]] as const) {
      const response = await post(route, body);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ ok: false, error: "unknown node" });
    }
  });
  it("history filters node, keeps newest first and paginates; totals are unbounded recorded quantities only", async () => {
    for (let i = 0; i < 55; i++) { store.addWaterEvent(1, 2, "virtual"); store.addWaterEvent(2, 7, "real"); }
    await post(command, { nodeId: 1, valve: "open", minutes: 1 });
    const first = await history(1, 2);
    expect(first.water.map((e: { nodeId: number }) => e.nodeId)).toEqual([1, 1]);
    expect(first.water[0].id).toBeGreaterThan(first.water[1].id);
    expect(first.runs[0].appliedNetLitres).toBe(0);
    expect(first.nextBefore).toBeTruthy();
    const second = await history(1, 2, first.nextBefore);
    expect(second.water[0].id).toBeLessThan(first.water[1].id);
    expect(store.waterTotalsForNode(1)).toEqual({ count: 55, litres: 110 });
    expect(store.waterTotalsForNode(2)).toEqual({ count: 55, litres: 385 });
  });
});
