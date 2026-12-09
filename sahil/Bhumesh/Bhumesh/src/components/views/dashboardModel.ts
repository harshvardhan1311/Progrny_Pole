import type { FieldSnapshot, PacketRecord, Plot, Season } from "@/lib/types";
import { fmtNum } from "@/lib/format";

export function formatFieldCode(plot: Pick<Plot, "id" | "areaHa">): string {
  return `JK-JMU-${plot.id.slice(-1).toUpperCase()}0${Math.round(plot.areaHa * 1000)}`;
}

export type DashboardViewId =
  | "overview"
  | "water"
  | "spray"
  | "guard"
  | "diagnosis"
  | "poles"
  | "alerts"
  | "packets"
  | "identity"
  | "schemes"
  | "market";

export interface DashboardNavItem {
  id: DashboardViewId;
  label: string;
  hi: string;
  blurb: string;
  ariaLabel?: string;
}

export const DASHBOARD_VIEWS: DashboardNavItem[] = [
  { id: "overview", label: "Overview", hi: "खेत", blurb: "Jammu map & live field status" },
  { id: "water", label: "Water & ET0", hi: "पानी", blurb: "FAO-56 schedule & valve" },
  { id: "spray", label: "Spray Plan", hi: "छिड़काव", blurb: "24h wind, dew & rain rules" },
  { id: "guard", label: "Wildlife Guard", hi: "रखवाली", blurb: "Deterrence siren & PIR watch" },
  {
    id: "diagnosis",
    label: "Diagnosis",
    hi: "निदान",
    blurb: "on-device leaf model",
    ariaLabel: "Diagnosis · on-device leaf model",
  },
  { id: "poles", label: "Poles & Twin", hi: "खंभे", blurb: "Sensors, actuators & faults" },
  { id: "alerts", label: "Disease Watch", hi: "चेतावनी", blurb: "Plume vs radius spread" },
  { id: "packets", label: "Radio 24B", hi: "पैकेट", blurb: "LoRa frames & airtime" },
  { id: "identity", label: "Field & Soil", hi: "पहचान", blurb: "Plot record, NPK & seasons" },
  { id: "schemes", label: "Gov Schemes", hi: "योजना", blurb: "PMFBY, KUSUM, KISAN readiness" },
  { id: "market", label: "Mandi & Ledger", hi: "मंडी", blurb: "MSP rates & season balance" },
];

export function readDashboardHash(rawHash: string): { view: DashboardViewId; demoMap: boolean } {
  const hash = rawHash.replace(/^#/, "");
  if (hash === "alerts-demo") return { view: "alerts", demoMap: true };
  const match = DASHBOARD_VIEWS.find((v) => v.id === hash);
  return { view: match?.id ?? "overview", demoMap: false };
}

export type SoilNutrientFlag = "low" | "high" | "neutral";

/**
 * Surfaces ONLY the three soil thresholds codified in `src/lib/agronomy/stcr.ts`
 * (`OC < 0.5%`, `Zn < 0.6 ppm`, `pH > 8.2`) so ungrounded agronomic claims
 * are never fabricated for N/P/K/EC/Fe/Mn/B/Cu/S.
 */
export function soilNutrientStatus(key: keyof Plot["soilCard"], value: number): SoilNutrientFlag {
  if (key === "organicCarbon" && value < 0.5) return "low";
  if (key === "zinc" && value < 0.6) return "low";
  if (key === "pH" && value > 8.2) return "high";
  return "neutral";
}

export interface SoilMetricRow {
  key: Exclude<keyof Plot["soilCard"], "sampledOn">;
  label: string;
  unit: string;
  barMax: number;
}

export const SOIL_CARD_METRICS: SoilMetricRow[] = [
  { key: "pH", label: "Soil pH", unit: "", barMax: 10 },
  { key: "ec", label: "EC", unit: "dS/m", barMax: 2 },
  { key: "organicCarbon", label: "Organic carbon", unit: "%", barMax: 1.5 },
  { key: "nitrogen", label: "Available N", unit: "kg/ha", barMax: 350 },
  { key: "phosphorus", label: "Available P", unit: "kg/ha", barMax: 50 },
  { key: "potassium", label: "Available K", unit: "kg/ha", barMax: 300 },
  { key: "sulphur", label: "Sulphur", unit: "ppm", barMax: 30 },
  { key: "zinc", label: "Zinc", unit: "ppm", barMax: 2 },
  { key: "iron", label: "Iron", unit: "ppm", barMax: 15 },
  { key: "boron", label: "Boron", unit: "ppm", barMax: 1.5 },
];

export type ActivityFilter = "all" | "water" | "guard" | "radio";

export interface ActivityEntry {
  ts: number;
  kind: string;
  message: string;
}

export function buildActivityFeed(snapshot: FieldSnapshot, filter: ActivityFilter, limit = 16): ActivityEntry[] {
  const events: ActivityEntry[] = snapshot.events.map((e) => ({
    ts: e.timestamp,
    kind: e.kind,
    message: e.message,
  }));
  const frames: ActivityEntry[] = snapshot.packets.slice(0, 18).map((p) => ({
    ts: p.timestamp,
    kind: "frame",
    message: `Node ${p.nodeId} #${p.seq} · SF${p.sf} · ${fmtNum(p.airtimeMs, 1)} ms · ${fmtNum(p.rssiDbm, 0)} dBm · ${p.crcOk ? "CRC ok" : "CRC FAIL"}`,
  }));

  return [...events, ...frames]
    .filter((entry) => {
      if (filter === "all") return true;
      if (filter === "radio") return entry.kind === "frame";
      if (filter === "water") return entry.kind === "water" || entry.kind === "command";
      if (filter === "guard") return entry.kind === "guard" || entry.kind === "deterrence";
      return true;
    })
    .sort((a, b) => b.ts - a.ts)
    .slice(0, limit);
}

export interface PacketSeriesPoint {
  label: string;
  soil15: number;
  soil45: number;
  battery: number;
}

export function buildPacketSeries(packets: PacketRecord[], nodeId: number, limit = 18): PacketSeriesPoint[] {
  return packets
    .filter((p) => p.nodeId === nodeId)
    .slice(0, limit)
    .reverse()
    .map((p) => ({
      label: `#${p.seq}`,
      soil15: Number((p.decoded.soil15 ?? 0).toFixed(1)),
      soil45: Number((p.decoded.soil45 ?? 0).toFixed(1)),
      battery: Number((p.decoded.battery ?? 0).toFixed(2)),
    }));
}

export interface SeasonChartPoint {
  span: string;
  yieldTHa: number | null;
  waterM3: number | null;
}

export function seasonSpanLabel(sowingDate: string, harvestDate?: string): string {
  const start = Number(sowingDate.slice(0, 4));
  const end = harvestDate ? Number(harvestDate.slice(0, 4)) : start;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return sowingDate;
  return end > start ? `${start}–${String(end).slice(2)}` : `${start}`;
}

export function buildSeasonChartSeries(seasons: Season[]): SeasonChartPoint[] {
  return seasons.map((s) => ({
    span: seasonSpanLabel(s.sowingDate, s.harvestDate),
    yieldTHa: s.yieldTHa ?? null,
    waterM3: s.waterM3 ?? null,
  }));
}

export function syncPlotAndPole(
  plots: FieldSnapshot["plots"],
  poles: FieldSnapshot["poles"],
  requestedPlotId: string | null | undefined,
): { plotId: string | null; poleId: string } {
  const plot = plots.find((p) => p.id === requestedPlotId) ?? plots[0] ?? null;
  if (!plot) return { plotId: null, poleId: poles[0]?.id ?? "pole-1" };
  const pole = poles.find((p) => p.id === plot.poleId || p.plotId === plot.id) ?? poles[0];
  return { plotId: plot.id, poleId: pole?.id ?? "pole-1" };
}

export function formatNodeInventorySummary(poles: FieldSnapshot["poles"]): string {
  const liveOnline = poles.filter((p) => p.mode === "live" && p.status === "online").length;
  const twins = poles.filter((p) => p.mode === "simulated").length;
  return `${liveOnline} connected ESP32 · ${twins} simulated twins`;
}
