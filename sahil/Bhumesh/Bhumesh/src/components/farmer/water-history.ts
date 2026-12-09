import type { WaterEvent, WaterRun } from "@/lib/types";

export interface WaterHistory {
  runs: WaterRun[] | null;
  water: WaterEvent[];
  nextBefore: string | null;
}

/** Reject another node or impossible estimates, and preserve missing legacy metadata as unknown. */
export function parseWaterHistory(value: unknown, nodeId: number, now: number): WaterHistory {
  if (!value || typeof value !== "object") throw new Error("history unavailable");
  const data = value as { ok?: boolean; nodeId?: number; runs?: WaterRun[]; water?: WaterEvent[]; nextBefore?: string | null };
  const nonnegative = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const time = (v: unknown): v is number => nonnegative(v) && v <= now + 60_000;
  if (data.ok !== true || data.nodeId !== nodeId || !Array.isArray(data.water) || data.water.some(e =>
    !e || e.nodeId !== nodeId || !Number.isInteger(e.id) || !time(e.timestamp) || !nonnegative(e.litres) ||
    !["real", "virtual"].includes(e.source) ||
    (e.origin !== undefined && !["manual-pour", "emulated-run", "legacy-record"].includes(e.origin)) ||
    (e.basis !== undefined && !["pour-volume", "net-estimate", "legacy-unknown"].includes(e.basis)) ||
    (e.runId !== undefined && typeof e.runId !== "string"))) throw new Error("invalid water history");
  if (data.runs !== undefined && (!Array.isArray(data.runs) || data.runs.some(r =>
    !r || r.nodeId !== nodeId || typeof r.id !== "string" || !["scheduled", "running", "stopped", "expired"].includes(r.status) ||
    !time(r.startedAt) || !time(r.updatedAt) || r.updatedAt < r.startedAt || !nonnegative(r.until) || r.until < r.startedAt ||
    ![r.scheduledGrossLitres, r.scheduledNetLitres, r.appliedGrossLitres, r.appliedNetLitres].every(nonnegative) ||
    r.scheduledNetLitres > r.scheduledGrossLitres || r.appliedNetLitres > r.appliedGrossLitres ||
    r.appliedGrossLitres > r.scheduledGrossLitres + 0.01 || r.appliedNetLitres > r.scheduledNetLitres + 0.01 ||
    !nonnegative(r.flowLpm) || r.flowLpm === 0 || !nonnegative(r.efficiency) || r.efficiency === 0 || r.efficiency > 1 ||
    r.source !== "emulated-estimate"))) throw new Error("invalid run history");
  if (data.nextBefore !== undefined && data.nextBefore !== null && typeof data.nextBefore !== "string") throw new Error("invalid history cursor");
  return { runs: data.runs ?? null, water: data.water, nextBefore: data.nextBefore ?? null };
}

/** Run totals and their delta events describe the same water, never display/add them twice. */
export function standaloneWaterEvents(data: WaterHistory): WaterEvent[] {
  const shown = new Set(data.runs?.map(run => run.id) ?? []);
  return data.water.filter(event => !event.runId || !shown.has(event.runId));
}

export function mergeWaterHistory(current: WaterHistory, older: WaterHistory): WaterHistory {
  const runs = new Map<string, WaterRun>();
  for (const run of [...current.runs ?? [], ...older.runs ?? []]) {
    const prior = runs.get(run.id);
    if (!prior || run.updatedAt > prior.updatedAt) runs.set(run.id, run);
  }
  const water = new Map<number, WaterEvent>();
  for (const event of [...older.water, ...current.water]) water.set(event.id, event);
  return {
    runs: current.runs === null && older.runs === null ? null : [...runs.values()].sort((a, b) => b.startedAt - a.startedAt),
    water: [...water.values()].sort((a, b) => b.timestamp - a.timestamp || b.id - a.id),
    nextBefore: older.nextBefore,
  };
}
