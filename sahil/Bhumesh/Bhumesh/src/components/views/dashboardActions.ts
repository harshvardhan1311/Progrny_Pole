import type { Pole, WaterDecision } from "@/lib/types";
import { GatewayError } from "@/components/farmer/safety";

export type FaultKind = "packet-loss" | "low-battery" | "sensor-fail" | "gateway-offline" | "none";

export interface PendingFault {
  nodeId: number;
  kind: FaultKind;
  ts: number;
}

export type ValveMinutesResolution =
  | { ok: true; minutes: number; isBench: boolean }
  | { ok: false; reason: string };

/**
 * Allows recommended FAO-56 duration on any pole when moisture drops below MAD,
 * and allows a manual 2-minute bench-test run above MAD strictly on simulated poles.
 */
export function resolveBenchValveMinutes(
  decision: WaterDecision | undefined,
  mode: Pole["mode"],
): ValveMinutesResolution {
  if (decision?.shouldIrrigate && decision.netMinutes > 0) {
    return { ok: true, minutes: Math.max(0.2, decision.netMinutes), isBench: false };
  }
  if (mode !== "simulated") {
    return { ok: false, reason: "Manual bench test is restricted to simulated poles." };
  }
  return { ok: true, minutes: 2, isBench: true };
}

/**
 * Posts `/api/sim/water` followed immediately by `/api/sim/tick` (`steps: 14`)
 * so root-zone probe telemetry and water decisions update on the very next refresh.
 */
export async function runSimulatedPourChain(
  postFn: (path: string, body: unknown) => Promise<unknown>,
  nodeId: number,
  litres = 2,
): Promise<void> {
  await postFn("/api/sim/water", { nodeId, litres, source: "virtual" });
  await postFn("/api/sim/tick", { steps: 14 });
}

export function activeFaultForNode(
  faults: PendingFault[],
  nodeId: number,
  now: number,
  windowMs = 30_000,
): FaultKind | null {
  const recent = faults
    .filter((f) => f.nodeId === nodeId && now - f.ts < windowMs)
    .sort((a, b) => b.ts - a.ts);
  if (recent.length === 0) return null;
  return recent[0].kind === "none" ? null : recent[0].kind;
}

export function formatGatewayActionError(err: unknown): string {
  if (err instanceof GatewayError) {
    if (err.code === "stale-input") {
      return "Input is stale — clear gateway-offline fault or wait for next twin frame.";
    }
    if (err.code === "obsolete-command") {
      return "Superseded by a newer command at the gateway.";
    }
    return `${err.message} (HTTP ${err.status})`;
  }
  return err instanceof Error ? err.message : "Gateway action failed";
}
