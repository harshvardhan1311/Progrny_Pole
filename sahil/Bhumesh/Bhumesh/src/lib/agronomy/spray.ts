/**
 * Spray-window rules.
 *
 * A spray recommendation is only useful if it says *when*, not just *whether*.
 * These are the standard label-and-extension constraints for a knapsack
 * sprayer in the sub-tropics; each window carries its reasons so the farmer
 * can see why an hour was rejected.
 */

import type { HourlyWeather, SprayWindow } from "../types";

export interface SprayRule {
  id: string;
  test: (h: HourlyWeather, ctx: { rainNext6h: number }) => boolean;
  reason: string;
  /** Hard rules make an hour unusable; soft rules only reduce the score. */
  hard: boolean;
}

export const SPRAY_RULES: SprayRule[] = [
  {
    id: "rain-now",
    test: (h) => h.rainMm > 0.2,
    reason: "Rain at the hour — wash-off",
    hard: true,
  },
  {
    id: "rain-soon",
    test: (_h, ctx) => ctx.rainNext6h > 1,
    reason: "Rain forecast within 6 h — wash-off before uptake",
    hard: true,
  },
  {
    id: "wind-high",
    test: (h) => h.windKmh > 15,
    reason: "Wind above 15 km/h — drift onto non-target crops",
    hard: true,
  },
  {
    id: "wind-calm",
    test: (h) => h.windKmh < 3,
    reason: "Wind below 3 km/h — temperature inversion, droplets hang and drift",
    hard: true,
  },
  {
    id: "temp-high",
    test: (h) => h.tempC > 32,
    reason: "Above 32 °C — leaf scorch and rapid evaporation",
    hard: true,
  },
  {
    id: "temp-low",
    test: (h) => h.tempC < 8,
    reason: "Below 8 °C — slow uptake",
    hard: true,
  },
  {
    id: "rh-low",
    test: (h) => h.rh < 45,
    reason: "Relative humidity below 45% — droplet evaporation",
    hard: false,
  },
  {
    id: "sun-high",
    test: (h) => h.cloud < 25 && h.tempC > 28,
    reason: "Full sun and heat — prefer early morning or evening",
    hard: false,
  },
];

export function scoreHour(
  hour: HourlyWeather,
  rainNext6h: number,
): { score: number; reasons: string[]; blocked: boolean } {
  const reasons: string[] = [];
  let score = 100;
  let blocked = false;

  for (const rule of SPRAY_RULES) {
    if (!rule.test(hour, { rainNext6h })) continue;
    reasons.push(rule.reason);
    if (rule.hard) {
      blocked = true;
      score = 0;
    } else {
      score -= 15;
    }
  }

  // Prefer the 06:00–10:00 and 16:00–19:00 windows when conditions allow.
  const h = new Date(hour.time).getHours();
  const inPreferred = (h >= 6 && h <= 10) || (h >= 16 && h <= 19);
  if (!blocked && inPreferred) score = Math.min(100, score + 8);

  return { score: Math.max(0, Math.min(100, score)), reasons, blocked };
}

export interface ScoredSprayHour {
  hour: HourlyWeather;
  rainNext6h: number;
  score: number;
  reasons: string[];
  blocked: boolean;
  verdict: SprayWindow["verdict"];
}

/** Score every hour in the 24h series with 6-hour rain lookahead cleanly. */
export function scoreSprayHours(hours: HourlyWeather[]): ScoredSprayHour[] {
  return hours.map((hour, i) => {
    const rainNext6h = hours
      .slice(i, i + 6)
      .reduce((sum, h) => sum + h.rainMm, 0);
    const s = scoreHour(hour, rainNext6h);
    const verdict: SprayWindow["verdict"] = s.blocked
      ? "avoid"
      : s.score >= 75
        ? "best"
        : s.score >= 50
          ? "possible"
          : "avoid";
    return { hour, rainNext6h, ...s, verdict };
  });
}

/** Collapse consecutive hourly verdicts into windows. */
export function sprayWindows(hours: HourlyWeather[]): SprayWindow[] {
  const scored = scoreSprayHours(hours);

  const windows: SprayWindow[] = [];
  for (const row of scored) {
    const last = windows[windows.length - 1];
    if (last && last.verdict === row.verdict && last.reasons.join() === row.reasons.join()) {
      last.end = row.hour.time;
      last.score = Math.round((last.score + row.score) / 2);
      continue;
    }
    windows.push({
      start: row.hour.time,
      end: row.hour.time,
      score: row.score,
      verdict: row.verdict,
      reasons: row.reasons,
      windKmh: row.hour.windKmh,
      rainMm: row.hour.rainMm,
      tempC: row.hour.tempC,
    });
  }
  return windows;
}

/** Best contiguous window, if any. */
export function bestSprayWindow(hours: HourlyWeather[]): SprayWindow | null {
  const windows = sprayWindows(hours);
  const best = windows
    .filter((w) => w.verdict === "best")
    .sort((a, b) => b.score - a.score)[0];
  return best ?? null;
}
