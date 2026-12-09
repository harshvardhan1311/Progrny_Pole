/**
 * Derived state.
 *
 * The store holds what was measured. This module holds what it *means*:
 * irrigation decisions, spray windows, and the wind-borne alert plume. Keeping
 * the two apart means the dashboard can never show a decision that disagrees
 * with the measurement it came from.
 */

import type {
  Alert,
  DailyWeather,
  Diagnosis,
  FieldSnapshot,
  Plot,
  Pole,
  Reading,
  SprayWindow,
  VillageFarm,
  WeatherBundle,
} from "./types";
import { irrigationDecision, type IrrigationDecision } from "./agronomy/irrigation";
import { bestSprayWindow, sprayWindows } from "./agronomy/spray";
import {
  plumeRecipients,
  tierForExposure,
  windEllipse,
  ellipseRadius,
  circleBaseline,
} from "./agronomy/wind";
import { DISEASE_BY_CODE } from "./types";

export function todayWeather(weather: WeatherBundle): DailyWeather {
  return weather.daily[weather.daily.length - 1];
}

/** Probe fraction for a plot: the latest measurement, else the seeded state. */
export function probeFractionFor(
  plot: Plot,
  poles: Pole[],
  latest: Record<string, Reading | null>,
): number | null {
  const pole = poles.find((p) => p.id === plot.poleId);
  if (pole) {
    const reading = latest[String(pole.nodeId)];
    if (reading && reading.soil15 !== null && Number.isFinite(reading.soil15)) {
      return reading.soil15 / 100;
    }
  }
  return plot.probeFraction;
}

export function computeDecisions(
  plots: Plot[],
  poles: Pole[],
  latest: Record<string, Reading | null>,
  weather: WeatherBundle,
): IrrigationDecision[] {
  const today = todayWeather(weather);
  return plots.map((plot) =>
    irrigationDecision({
      plot,
      weather: today,
      probeFraction: probeFractionFor(plot, poles, latest),
      ndvi: plot.ndvi,
      flowLpm: plot.id === "plot-a" ? 20 : 25,
      efficiency: plot.irrigationSource === "canal" ? 0.7 : 0.9,
    }),
  );
}

export function computeSpray(weather: WeatherBundle): SprayWindow[] {
  return sprayWindows(weather.hourly);
}

export function bestSpray(weather: WeatherBundle): SprayWindow | null {
  return bestSprayWindow(weather.hourly);
}

/** Latest result per plot wins. Healthy, unknown and abstention suspend prior evidence. */
export function activeDiseaseDiagnosis(diagnoses: Diagnosis[]): Diagnosis | null {
  const latest = new Map<string, Diagnosis>();
  for (const d of [...diagnoses].sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id))) {
    if (!latest.has(d.plotId)) latest.set(d.plotId, d);
  }
  return [...latest.values()].find((d) => !d.abstained && ![0, 6, 255].includes(d.classCode) && DISEASE_BY_CODE.has(d.classCode)) ?? null;
}

export interface AlertContext {
  plots: Plot[];
  farms: VillageFarm[];
  weather: WeatherBundle;
  diagnoses: Diagnosis[];
}

export interface PlumeGeometry {
  alert: Alert;
  circleAffectedIds: string[];
  plumeAffectedIds: string[];
  recipients: ReturnType<typeof plumeRecipients>;
  circleRecipients: ReturnType<typeof plumeRecipients>;
  source: Plot;
  bearing: number;
  speedKmh: number;
}

export function buildPlume(ctx: AlertContext): PlumeGeometry | null {
  const { plots, farms, weather, diagnoses } = ctx;
  if (plots.length === 0) return null;

  const diagnosis = activeDiseaseDiagnosis(diagnoses);
  if (!diagnosis) return null;
  const disease = DISEASE_BY_CODE.get(diagnosis.classCode);
  const source = plots.find((p) => p.id === diagnosis.plotId);
  if (!disease || !source || (disease.crop !== "any" && source.crop !== disease.crop)) return null;

  const today = todayWeather(weather);
  const speedKmh = Math.round(today.windMs * 3.6 * 10) / 10;
  const ellipse = windEllipse(source.centroid, today.windDirDeg, speedKmh);
  const circle = circleBaseline(source.centroid, 250);

  const candidates = [
    ...plots
      .filter((p) => p.id !== source.id && (disease.crop === "any" || p.crop === disease.crop))
      .map((p) => ({ id: p.id, point: p.centroid })),
    ...farms.filter((f) => disease.crop === "any" || f.crop === disease.crop).map((f) => ({ id: f.id, point: f.point })),
  ];

  const recipients = plumeRecipients(ellipse, candidates, speedKmh);
  const circleRecipients = plumeRecipients(circle, candidates, speedKmh);

  const label = disease.label;
  const diseaseId = disease.id;

  const innerHit = recipients.some((r) => r.radial <= 0.6);
  const tier: Alert["tier"] = innerHit && speedKmh >= 6 ? "alert" : "watch";

  const alert: Alert = {
    id: `alert-${source.id}-${today.date}`,
    plotId: source.id,
    diseaseId,
    diseaseLabel: label,
    tier,
    timestamp: Date.now(),
    windDirDeg: today.windDirDeg,
    windSpeedKmh: speedKmh,
    ellipse,
    affectedPlotIds: recipients.map((r) => r.id),
    synthetic: diagnosis.source === "demo",
    messageHi: `${diagnosis.source === "demo" ? "सिंथेटिक परिदृश्य: " : "मॉडल संकेत: "}${label}, ${source.name}। हवा आधारित ज्यामिति संक्रमण की पुष्टि नहीं है — संगत खेतों में पत्तियाँ जाँचें।`,
    messageDo: `${diagnosis.source === "demo" ? "सिंथेटिक परिदृश्य: " : "मॉडल संकेत: "}${label}, ${source.name}। हवा दे मॉडल दी ज्यामिति संक्रमण दी पुष्टि नईं — पत्तियां चेक करो।`,
    source: "wind-model",
  };

  return {
    alert,
    circleAffectedIds: circleRecipients.filter((r) => r.radial <= 1).map((r) => r.id),
    plumeAffectedIds: recipients.filter((r) => r.radial <= 1).map((r) => r.id),
    recipients,
    circleRecipients,
    source,
    bearing: (today.windDirDeg + 180) % 360,
    speedKmh,
  };
}

export interface SnapshotInput {
  plots: Plot[];
  poles: Pole[];
  farms: VillageFarm[];
  weather: WeatherBundle;
  diagnoses: Diagnosis[];
  latest: Record<string, Reading | null>;
}

export function buildSnapshot(input: SnapshotInput): Pick<FieldSnapshot, "decisions" | "alerts" | "spray"> {
  const decisions = computeDecisions(input.plots, input.poles, input.latest, input.weather);
  const plume = buildPlume(input);
  return {
    decisions,
    alerts: plume ? [plume.alert] : [],
    spray: computeSpray(input.weather),
  };
}

export function tierFor(
  radial: number,
  speedKmh: number,
): "watch" | "alert" {
  return tierForExposure(radial, speedKmh);
}

export function radialFor(point: { x: number; y: number }, alert: Alert): number {
  return ellipseRadius(point, alert.ellipse);
}

export type { IrrigationDecision };
