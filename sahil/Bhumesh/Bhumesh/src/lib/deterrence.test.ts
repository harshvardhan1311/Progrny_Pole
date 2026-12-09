import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DETERRENCE_PATTERNS,
  MAX_DETERRENCE_EVENTS,
  applyDeterrence,
  defaultDeterrenceState,
  estimateBatteryCostPct,
  patternFor,
  resolveExpiry,
  type DeterrenceCommand,
} from "./deterrence";
import type { DeterrenceEvent } from "./types";
import { deterrenceSchema } from "./validation";
import { tempStore } from "./test-support/temp-store";

let database: Awaited<ReturnType<typeof tempStore>>;
let store: typeof import("./store");
let deterrenceGet: typeof import("../../app/api/deterrence/route").GET;
let deterrencePost: typeof import("../../app/api/deterrence/route").POST;

const NOW = 1_800_000_000_000;

function command(overrides: Partial<DeterrenceCommand> = {}): DeterrenceCommand {
  return { nodeId: 1, action: "start", siren: true, seconds: 30, ...overrides };
}

function request(path: string, body?: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeAll(async () => {
  database = await tempStore("deterrence");
  store = database.store;
  const route = await import("../../app/api/deterrence/route");
  deterrenceGet = route.GET; deterrencePost = route.POST;
});
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); store.resetDemo(); });
afterEach(() => vi.useRealTimers());
afterAll(() => database.dispose());

describe("deterrence POST schema", () => {
  it("accepts a legal start and the non-output actions without seconds", () => {
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", siren: true, seconds: 1 }).success).toBe(true);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "stop" }).success).toBe(true);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "auto", autoArmed: true }).success).toBe(true);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "detect-sim" }).success).toBe(true);
  });

  it("rejects a start with neither output on", () => {
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", seconds: 10 }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", siren: false, strobe: false, seconds: 10 }).success).toBe(false);
  });

  it("rejects seconds 0 and 301 and non-integer seconds", () => {
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", siren: true, seconds: 0 }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", siren: true, seconds: 301 }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "start", siren: true, seconds: 1.5 }).success).toBe(false);
  });

  it("rejects unknown keys, out-of-range wire nodes and non-integer nodes", () => {
    expect(deterrenceSchema.safeParse({ nodeId: 1, action: "stop", extra: true }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 0, action: "stop" }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 256, action: "stop" }).success).toBe(false);
    expect(deterrenceSchema.safeParse({ nodeId: 1.5, action: "stop" }).success).toBe(false);
  });
});

describe("applyDeterrence", () => {
  it("starts a legal manual event and stores a deterministic pattern", () => {
    const result = applyDeterrence(defaultDeterrenceState(1), [], command(), NOW);
    expect(result.state).toMatchObject({ nodeId: 1, siren: true, strobe: false, until: NOW + 30_000, mode: "manual" });
    expect(result.state.pattern).toBe(patternFor(1, NOW));
    expect(DETERRENCE_PATTERNS).toContain(result.state.pattern);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      nodeId: 1,
      timestamp: NOW,
      seconds: 30,
      siren: true,
      strobe: false,
      trigger: "manual",
      outcome: "pending",
    });
  });

  it("refuses an invalid start even if it bypasses the HTTP schema", () => {
    expect(() => applyDeterrence(defaultDeterrenceState(1), [], { nodeId: 1, action: "start", seconds: 10 }, NOW))
      .toThrow(/siren or strobe/);
    expect(() => applyDeterrence(defaultDeterrenceState(1), [], { nodeId: 1, action: "start", siren: true, seconds: 0 }, NOW))
      .toThrow(/seconds/);
  });

  it("stops the newest open event and clears every output", () => {
    const started = applyDeterrence(defaultDeterrenceState(1), [], command({ strobe: true }), NOW);
    const stopped = applyDeterrence(started.state, started.events, { nodeId: 1, action: "stop" }, NOW + 5_000);
    expect(stopped.state).toMatchObject({ siren: false, strobe: false, until: null, pattern: null });
    expect(stopped.events[0].outcome).toBe("stopped");
  });

  it("marks an open manual event expired once until has passed", () => {
    const started = applyDeterrence(defaultDeterrenceState(1), [], command(), NOW);
    const expired = resolveExpiry(started.state, started.events, NOW + 30_000);
    expect(expired.state).toMatchObject({ siren: false, strobe: false, until: null, pattern: null });
    expect(expired.events[0].outcome).toBe("expired");
  });

  it("labels detect-sim as a simulated 20 s siren+strobe event", () => {
    const armed = applyDeterrence(defaultDeterrenceState(2), [], { nodeId: 2, action: "auto", autoArmed: true }, NOW);
    const result = applyDeterrence(armed.state, armed.events, { nodeId: 2, action: "detect-sim" }, NOW);
    expect(result.state).toMatchObject({ siren: true, strobe: true, until: NOW + 20_000, mode: "auto" });
    expect(result.events[0]).toMatchObject({
      seconds: 20,
      trigger: "auto-sim",
      outcome: "pending",
      note: "Simulated motion event — no PIR is connected",
    });
    const expired = resolveExpiry(result.state, result.events, NOW + 20_000);
    // Elapsed time cannot observe an animal leaving, even for a simulated trigger.
    expect(expired.events[0].outcome).toBe("expired");
  });

  it("stores auto-arm intent without touching the outputs", () => {
    const result = applyDeterrence(defaultDeterrenceState(1), [], { nodeId: 1, action: "auto", autoArmed: true }, NOW);
    expect(result.state).toMatchObject({ siren: false, strobe: false, until: null, autoArmed: true });
    expect(result.events).toHaveLength(0);
  });

  it("caps the event list at 50 and keeps newest first", () => {
    let state = defaultDeterrenceState(1);
    let events: DeterrenceEvent[] = [];
    for (let i = 0; i < 55; i++) {
      const result = applyDeterrence(state, events, command({ seconds: 300 }), NOW + i * 1_000);
      state = result.state;
      events = result.events;
    }
    expect(events).toHaveLength(MAX_DETERRENCE_EVENTS);
    expect(events[0].timestamp).toBe(NOW + 54_000);
  });

  it("estimates battery use from the last event, never as a measurement", () => {
    expect(estimateBatteryCostPct(null)).toBe(0);
    const armed = applyDeterrence(defaultDeterrenceState(1), [], { nodeId: 1, action: "auto", autoArmed: true }, NOW);
    const both = applyDeterrence(armed.state, armed.events, { nodeId: 1, action: "detect-sim" }, NOW);
    expect(estimateBatteryCostPct(both.events[0])).toBe(0.2);
    const longer = applyDeterrence(defaultDeterrenceState(1), [], command({ siren: true, strobe: true, seconds: 60 }), NOW);
    expect(estimateBatteryCostPct(longer.events[0])).toBe(0.5);
  });
});

describe("GET /api/deterrence", () => {
  it("returns state, events and an estimated battery cost", async () => {
    const event: DeterrenceEvent = {
      id: "deterrence-1-1-0",
      nodeId: 1,
      timestamp: NOW,
      seconds: 20,
      siren: true,
      strobe: true,
      pattern: DETERRENCE_PATTERNS[2],
      trigger: "auto-sim",
      outcome: "pending",
      note: "Simulated motion event — no PIR is connected",
    };
    store.writeDeterrence(1, { ...defaultDeterrenceState(1), siren: true, strobe: true, until: NOW + 20_000, pattern: event.pattern, updatedAt: NOW }, [event]);
    const response = await deterrenceGet(new Request("http://localhost/api/deterrence?node=1"));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.ok).toBe(true);
    expect(json.events[0].trigger).toBe("auto-sim");
    expect(json.batteryCostPct).toBe(0.2);
  });

  it("returns 404 for an unknown node", async () => {
    const response = await deterrenceGet(new Request("http://localhost/api/deterrence?node=9"));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, error: "unknown node" });
  });
});

describe("POST /api/deterrence", () => {
  it("applies a legal start and persists the next state", async () => {
    const response = await deterrencePost(request("/api/deterrence", { nodeId: 1, action: "start", siren: true, seconds: 30 }));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.ok).toBe(true);
    expect(json.state.siren).toBe(true);
    expect(typeof json.state.until).toBe("number");
    expect(json.state.pattern).toBeTruthy();
    // Verify actual canonical persistence, not calls to the old separate-table mock.
    expect(store.readDeterrence(1)).toEqual({ state: json.state, events: json.events });
    expect(store.getCommands().find(c => c.nodeId === 1)).toMatchObject({ siren: true, sirenUntil: NOW + 30_000 });
    expect(store.listEvents().some(event => event.nodeId === 1 && event.message.includes("emulated"))).toBe(true);
  });

  it("returns 400 with machine-readable issues on a shape error", async () => {
    const before = store.listEvents();
    const response = await deterrencePost(request("/api/deterrence", { nodeId: 1, action: "start", seconds: 10 }));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.ok).toBe(false);
    expect(json.issues.length).toBeGreaterThan(0);
    expect(json.issues[0].path).toBe("siren");
    expect(store.listEvents()).toEqual(before);
    expect(store.readDeterrence(1).events).toEqual([]);
  });

  it("returns 404 for an unknown node", async () => {
    store.getDb().prepare("DELETE FROM poles WHERE id=?").run("pole-3");
    const response = await deterrencePost(request("/api/deterrence", { nodeId: 3, action: "stop" }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ ok: false, error: "unknown node" });
  });
  it("returns 409 auto-disarmed without creating an event when simulated detection is disarmed", async () => {
    const response = await deterrencePost(request("/api/deterrence", { nodeId: 1, action: "detect-sim" }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, code: "auto-disarmed" });
    expect(store.readDeterrence(1).events).toEqual([]);
    expect(store.getCommands().find(c => c.nodeId === 1)?.siren).toBe(false);
  });
});
