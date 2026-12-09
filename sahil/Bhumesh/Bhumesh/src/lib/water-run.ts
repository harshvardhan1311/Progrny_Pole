import type { WaterRun } from "./types";

/** Pure elapsed pump-time projection, not a sensor measurement or ledger write.
 * Running values are returned to consumers without persisting read-time deltas.
 * Only a stop/expiry transition persists this projection as the final quantity. */
export function advanceWaterRun(run: WaterRun, now: number, stop = false): WaterRun {
  if (run.status === "stopped" || run.status === "expired") return { ...run, quantityBasis: "final-emulated" };
  const end = Math.min(run.until, Math.max(run.startedAt, now));
  // Never reverse credit if the gateway's wall clock moves backwards.
  const gross = Math.min(run.scheduledGrossLitres, Math.max(run.appliedGrossLitres, run.flowLpm * (end - run.startedAt) / 60_000));
  const status = now >= run.until ? "expired" : stop ? "stopped" : "running";
  return {
    ...run,
    status,
    quantityBasis: status === "running" ? "derived-emulated" : "final-emulated",
    appliedGrossLitres: gross,
    appliedNetLitres: Math.min(run.scheduledNetLitres, gross * run.efficiency),
    updatedAt: Math.max(run.updatedAt, end),
  };
}
