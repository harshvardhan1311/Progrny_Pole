import { describe, expect, it, vi, afterEach } from "vitest";
import { CLOCK_SKEW_ALLOWANCE_MS, FRESH_MS, GatewayError, RequestLane, nextEnvelope, sourceReady, validCommand, validGuard, commandAcknowledged, boundedJson } from "./safety";
import { MAX_START_INPUT_AGE_MS } from "@/lib/freshness";
import type { FieldSnapshot, Pole } from "@/lib/types";

const NOW = 1_000_000_000_000;
const pole = { id: "pole-1", nodeId: 1, plotId: "a", mode: "live", status: "online", lastSeen: NOW } as Pole;
const snap = { now: NOW, latest: { "1": { nodeId: 1, timestamp: NOW } } } as unknown as FieldSnapshot;
const command = { nodeId: 1, valve: "close", valveUntil: null, siren: false, water: false, updatedAt: NOW };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("request identity and priority", () => {
  it("invalidates a GET on mutation, and a late start on Stop", () => {
    const lane = new RequestLane();
    const get = lane.begin();
    const start = lane.begin();
    expect(get.signal.aborted).toBe(true);
    const stop = lane.begin();
    expect(start.signal.aborted).toBe(true);
    expect(lane.current(get)).toBe(false);
    expect(lane.current(start)).toBe(false);
    expect(lane.current(stop)).toBe(true);
  });
  it("invalidates every continuation on retake, switch or unmount", () => {
    const lane = new RequestLane();
    const photo = lane.begin();
    lane.cancel();
    expect(lane.current(photo)).toBe(false);
    expect(photo.signal.aborted).toBe(true);
  });
  it("uses stable client identity and monotonic sequences shared across node commands", () => {
    const start = nextEnvelope(121);
    const stop = nextEnvelope(121);
    expect(stop.clientId).toBe(start.clientId);
    expect(stop.sequence).toBe(start.sequence + 1);
    expect(stop.requestId).not.toBe(start.requestId);
    expect(nextEnvelope(122).sequence).toBe(1);
  });
});

describe("source readiness (matches the server START gate)", () => {
  it("keeps the UI freshness limit identical to the server gate", () => {
    expect(FRESH_MS).toBe(MAX_START_INPUT_AGE_MS);
  });
  it("allows a current software twin without invented hardware", () => {
    expect(sourceReady({ ...snap, latest: {} }, { ...pole, mode: "simulated", lastSeen: null, status: "offline" }, NOW)).toBe(true);
  });
  it("does not let a fresh snapshot hide an existing stale twin input", () => {
    const twin = { ...pole, mode: "simulated" as const };
    expect(sourceReady({ ...snap, latest: { "1": { ...snap.latest["1"]!, timestamp: NOW - MAX_START_INPUT_AGE_MS - 1 } } }, twin, NOW)).toBe(false);
    expect(sourceReady({ ...snap, latest: {} }, { ...twin, lastSeen: NOW - MAX_START_INPUT_AGE_MS - 1 }, NOW)).toBe(false);
  });
  it("requires actual current telemetry and lastSeen for live poles, not a fresh decision", () => {
    expect(sourceReady(snap, pole, NOW)).toBe(true);
    expect(sourceReady({ ...snap, latest: { "1": { ...snap.latest["1"]!, timestamp: NOW - MAX_START_INPUT_AGE_MS - 1 } } }, pole, NOW)).toBe(false);
    expect(sourceReady(snap, { ...pole, lastSeen: NOW - MAX_START_INPUT_AGE_MS - 1 }, NOW)).toBe(false);
    expect(sourceReady({ ...snap, latest: {} }, pole, NOW)).toBe(false);
    expect(sourceReady(snap, null, NOW)).toBe(false);
  });
  it("accepts the threshold and rejects stale snapshots and future telemetry", () => {
    // Exactly the server's limit is still startable; one millisecond past it is not.
    expect(sourceReady(snap, pole, NOW + MAX_START_INPUT_AGE_MS)).toBe(true);
    expect(sourceReady(snap, pole, NOW + MAX_START_INPUT_AGE_MS + 1)).toBe(false);
    expect(sourceReady(snap, pole, NOW + 2 * MAX_START_INPUT_AGE_MS)).toBe(false);
    expect(sourceReady({ ...snap, latest: { "1": { ...snap.latest["1"]!, timestamp: NOW + CLOCK_SKEW_ALLOWANCE_MS + 1 } } }, pole, NOW)).toBe(false);
  });
});

describe("canonical response validation", () => {
  it("rejects wrong-node, malformed and future command states", () => {
    expect(validCommand(command, 1, NOW)).toBe(true);
    expect(validCommand(command, 2, NOW)).toBe(false);
    expect(validCommand({ ...command, valve: "mystery" }, 1, NOW)).toBe(false);
    expect(validCommand({ ...command, updatedAt: NOW + CLOCK_SKEW_ALLOWANCE_MS + 1 }, 1, NOW)).toBe(false);
  });
  it("does not turn obsolete or envelope-less ok into a fake acknowledgment", () => {
    expect(commandAcknowledged({ ok: true, accepted: false, command }, 1, "close", NOW)).toBe(false);
    expect(commandAcknowledged({ ok: true }, 1, "close", NOW)).toBe(false);
    expect(commandAcknowledged({ ok: true, command }, 1, "close", NOW)).toBe(true);
    expect(commandAcknowledged({ ok: true, command }, 1, "open", NOW)).toBe(false);
    expect(commandAcknowledged({ ok: true, accepted: "yes", command } as unknown as Parameters<typeof commandAcknowledged>[0], 1, "close", NOW)).toBe(false);
    expect(commandAcknowledged({ ok: true, command: { ...command, updatedAt: NOW - 10_000 } }, 1, "close", NOW)).toBe(false);
  });
  it("requires correct-node guard state and event shapes", () => {
    const state = { nodeId: 1, siren: false, strobe: false, until: null, updatedAt: NOW, pattern: null, mode: "manual", autoArmed: false };
    expect(validGuard({ ok: true, state, events: [], batteryCostPct: 0 }, 1, NOW)).toBe(true);
    expect(validGuard({ ok: true, state: { ...state, nodeId: 2 }, events: [], batteryCostPct: 0 }, 1, NOW)).toBe(false);
    expect(validGuard({ ok: true, state, events: [{}], batteryCostPct: 0 }, 1, NOW)).toBe(false);
    expect(validGuard({ ok: true, accepted: "yes", state, events: [], batteryCostPct: 0 }, 1, NOW)).toBe(false);
  });
  it("bounds even a fetch that ignores abort", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const request = boundedJson("/api/command", { method: "POST" }, new AbortController().signal, 100);
    const check = expect(request).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(100);
    await check;
  });
});

describe("gateway rejections keep their reason", () => {
  const rejection = (body: string, status: number, type = "application/json") =>
    new Response(body, { status, headers: { "content-type": type } });
  const failure = async (response: Response): Promise<Error> => {
    vi.stubGlobal("fetch", async () => response);
    return boundedJson<never>("/api/command", { method: "POST" }, new AbortController().signal).catch(error => error as Error);
  };
  it("surfaces the 409 stale-input code instead of discarding the body", async () => {
    const error = await failure(rejection(JSON.stringify({ ok: false, error: "latest pole input is missing or stale", code: "stale-input" }), 409));
    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toBeInstanceOf(Error);
    expect((error as GatewayError).status).toBe(409);
    expect((error as GatewayError).code).toBe("stale-input");
  });
  it("keeps other JSON rejections typed but codeless", async () => {
    const error = await failure(rejection(JSON.stringify({ ok: false, error: "invalid request" }), 400));
    expect(error).toBeInstanceOf(GatewayError);
    expect((error as GatewayError).status).toBe(400);
    expect((error as GatewayError).code).toBeUndefined();
  });
  it("keeps the plain error path for a non-JSON body", async () => {
    const error = await failure(rejection("<html>bad gateway</html>", 502, "text/html"));
    expect(error).not.toBeInstanceOf(GatewayError);
    expect(error.message).toBe("gateway request rejected");
  });
  it("keeps cancellation immediate for an already-aborted lane signal", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const controller = new AbortController();
    controller.abort();
    await expect(boundedJson("/api/command", {}, controller.signal, 60_000)).rejects.toThrow("request cancelled or timed out");
  });
});
