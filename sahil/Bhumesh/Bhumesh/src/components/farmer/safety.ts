import type { CommandState, FieldSnapshot, Pole } from "@/lib/types";
import { MAX_START_INPUT_AGE_MS } from "@/lib/freshness";
import type { DeterrenceResponse } from "./model";

/** Same limit the server enforces on START, imported so the two cannot drift. */
export const FRESH_MS = MAX_START_INPUT_AGE_MS;
/**
 * How far ahead of this device's clock a server-generated timestamp may be.
 * This is a clock-skew allowance, not a prediction of the server gate: the
 * backend still decides whether a START is accepted.
 */
export const CLOCK_SKEW_ALLOWANCE_MS = 60_000;
export const REQUEST_MS = 8_000;
export interface RequestToken { generation: number; signal: AbortSignal }

/** One current operation. Stop never waits for a lower-priority operation. */
export class RequestLane {
  private generation = 0;
  private controller: AbortController | null = null;
  begin(): RequestToken {
    this.cancel();
    this.controller = new AbortController();
    return { generation: this.generation, signal: this.controller.signal };
  }
  current(token: RequestToken): boolean {
    return token.generation === this.generation && !token.signal.aborted;
  }
  cancel(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
  }
}

let clientId: string | null = null;
const sequences = new Map<number, number>();
/** Shared for Guard and Water, stable for this browser session/module lifetime. */
export function nextEnvelope(nodeId: number) {
  clientId ??= crypto.randomUUID();
  const sequence = (sequences.get(nodeId) ?? 0) + 1;
  sequences.set(nodeId, sequence);
  return { requestId: crypto.randomUUID(), clientId, sequence };
}

function currentTime(ts: unknown, now: number, allowZero = false): ts is number {
  return typeof ts === "number" && Number.isFinite(ts) && ts >= (allowZero ? 0 : 1) && ts <= now + CLOCK_SKEW_ALLOWANCE_MS;
}
function fresh(ts: unknown, now: number): boolean {
  return currentTime(ts, now) && now - ts <= FRESH_MS;
}
export function sourceReady(snapshot: FieldSnapshot, pole: Pole | null, now: number): boolean {
  if (!pole || !fresh(snapshot.now, now)) return false;
  const reading = snapshot.latest?.[String(pole.nodeId)];
  // Twins need no physical hardware, but an existing twin input cannot be
  // refreshed merely by recomputing a decision/snapshot. Seed-only demo fields
  // with no input yet use the current demo snapshot; the gateway still gates START.
  if (pole.mode === "simulated") {
    if (reading) return reading.nodeId === pole.nodeId && fresh(reading.timestamp, now);
    return pole.lastSeen === null ? true : fresh(pole.lastSeen, now);
  }
  return pole.status === "online" && fresh(pole.lastSeen, now) && Boolean(
    reading && reading.nodeId === pole.nodeId && fresh(reading.timestamp, now),
  );
}

export function validCommand(value: unknown, nodeId: number, now: number): value is CommandState {
  if (!value || typeof value !== "object") return false;
  const c = value as CommandState;
  return c.nodeId === nodeId && typeof c.siren === "boolean" && typeof c.water === "boolean" &&
    (c.valve === "open" || c.valve === "close" || c.valve === null) && currentTime(c.updatedAt, now, true) &&
    (c.valveUntil == null || (typeof c.valveUntil === "number" && Number.isFinite(c.valveUntil) && c.valveUntil >= c.updatedAt)) &&
    (c.valve !== "open" || c.valveUntil != null);
}
export function commandAcknowledged(data: { ok?: boolean; accepted?: boolean; code?: string; command?: unknown }, nodeId: number, valve: "open" | "close", sentAt: number): boolean {
  return data.ok === true && (data.accepted === undefined || data.accepted === true) && data.code !== "obsolete-command" && validCommand(data.command, nodeId, Date.now()) &&
    data.command.valve === valve && data.command.updatedAt >= sentAt - 5_000;
}
export function validGuard(value: unknown, nodeId: number, now: number): value is DeterrenceResponse {
  if (!value || typeof value !== "object") return false;
  const d = value as DeterrenceResponse;
  const s = d.state;
  return d.ok === true && (d.accepted === undefined || typeof d.accepted === "boolean") && Boolean(s && s.nodeId === nodeId && typeof s.siren === "boolean" &&
    typeof s.strobe === "boolean" && typeof s.autoArmed === "boolean" && currentTime(s.updatedAt, now, true) &&
    (s.until === null || (typeof s.until === "number" && Number.isFinite(s.until) && s.until >= s.updatedAt)) &&
    (s.pattern === null || typeof s.pattern === "string") && (s.mode === "manual" || s.mode === "auto")) &&
    Number.isFinite(d.batteryCostPct) && d.batteryCostPct >= 0 && Array.isArray(d.events) && d.events.every(e =>
      e && e.nodeId === nodeId && typeof e.id === "string" && currentTime(e.timestamp, now) &&
      Number.isFinite(e.seconds) && typeof e.siren === "boolean" && typeof e.strobe === "boolean" &&
      typeof e.pattern === "string" && ["manual", "auto-sim"].includes(e.trigger) &&
      ["pending", "stopped", "expired", "animal-left-sim"].includes(e.outcome));
}

/** A rejected gateway response, keeping the status and the body's stable `code`
 * (for example `stale-input`) so the UI can explain the reason instead of
 * discarding it. A non-JSON body stays a plain `Error`. */
export class GatewayError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = "GatewayError";
  }
}

/** Abort both transport and local wait; the latter is bounded even with a broken transport. */
export async function boundedJson<T>(url: string, init: RequestInit, signal: AbortSignal, timeoutMs = REQUEST_MS): Promise<T> {
  const controller = new AbortController();
  let rejectWait: (reason: Error) => void = () => {};
  const cancelled = new Promise<never>((_, reject) => { rejectWait = reject; });
  const cancel = () => { controller.abort(); rejectWait(new Error("request cancelled or timed out")); };
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, timeoutMs);
  try {
    if (signal.aborted) cancel();
    const request = (async () => {
      const res = await fetch(url, { ...init, signal: controller.signal });
      let data: unknown;
      let parsed = true;
      try { data = await res.json(); } catch { parsed = false; }
      if (!res.ok) {
        // A non-JSON rejection keeps the original plain error; a JSON body lets
        // the UI read the gateway's own reason code.
        if (!parsed) throw new Error("gateway request rejected");
        const raw = data !== null && typeof data === "object" ? (data as { code?: unknown }).code : undefined;
        throw new GatewayError("gateway request rejected", res.status, typeof raw === "string" ? raw : undefined);
      }
      // A 2xx body that is not JSON is a broken response, not a gateway decision.
      if (!parsed) throw new Error("gateway response was not JSON");
      return data as T;
    })();
    return await Promise.race([request, cancelled]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export function postOptions(body: unknown): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
