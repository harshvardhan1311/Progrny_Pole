"use client";

import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import type { FieldSnapshot } from "@/lib/types";
import { fertiliserRecommendation } from "@/lib/agronomy/stcr";
import { simulateSeason } from "@/lib/agronomy/yield";
import { Badge, Button, Chip, Empty, KeyValue, Meter, Panel, Stat, cx } from "@/components/ui";
import { fmtDate, fmtDateLong, fmtNum, fmtTime } from "@/lib/format";
import { SoilColumn3D } from "@/components/three/SoilColumn3D";
import { ChartBox } from "./ChartBox";
import {
  YieldSimulatorPanel,
  buildFieldDossierPayload,
  defaultEtcForCrop,
  type YieldScenarioState,
} from "./YieldSimulatorPanel";
import {
  SOIL_CARD_METRICS,
  buildSeasonChartSeries,
  formatFieldCode,
  seasonSpanLabel,
  soilNutrientStatus,
} from "./dashboardModel";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot: (id: string) => void;
}

export function IdentityView({ snapshot, selectedPlotId, onSelectPlot }: Props) {
  const plot = snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0];
  const seasons = useMemo(
    () => (plot ? snapshot.seasons.filter((s) => s.plotId === plot.id) : []),
    [snapshot.seasons, plot],
  );
  const seasonSeries = useMemo(() => buildSeasonChartSeries(seasons), [seasons]);
  const [scenario, setScenario] = useState<YieldScenarioState>({
    waterSupplyMm: 380,
    heatDays: 2,
    diseasePressurePct: 0,
  });

  if (!plot) return null;

  const past = seasons.filter((s) => s.harvestDate);
  const current = seasons.find((s) => !s.harvestDate);
  const diagnoses = snapshot.diagnoses.filter((d) => d.plotId === plot.id);
  const advice = snapshot.advice.filter((a) => a.plotId === plot.id);
  const pole = snapshot.poles.find((p) => p.id === plot.poleId || p.plotId === plot.id) ?? null;
  const decision = snapshot.decisions.find((d) => d.plotId === plot.id);
  const command = pole ? snapshot.commands.find((c) => c.nodeId === pole.nodeId) : undefined;
  const reading = pole ? snapshot.latest?.[String(pole.nodeId)] ?? null : null;

  const irrigationMm = (season: { waterM3?: number }) =>
    season.waterM3 && plot.areaHa > 0 ? (season.waterM3 * 1000) / (plot.areaHa * 10_000) : 0;

  const etcBaseline = defaultEtcForCrop(plot.crop);
  const lastSeason = past[past.length - 1];
  const lastSim = lastSeason
    ? simulateSeason({
        crop: lastSeason.crop,
        etcSeasonMm: defaultEtcForCrop(lastSeason.crop),
        waterSupplyMm: irrigationMm(lastSeason) + 120,
        heatDays: 2,
        diseasePressure: Math.min(1, lastSeason.diseaseEvents * 0.28),
      })
    : null;

  const currentSim = simulateSeason({
    crop: plot.crop,
    etcSeasonMm: etcBaseline,
    waterSupplyMm: irrigationMm(current ?? {}) + 120,
    heatDays: 0,
    diseasePressure: Math.min(1, (current?.diseaseEvents ?? 0) * 0.28),
  });

  const fert = fertiliserRecommendation(plot.soilCard, plot.crop, 45, plot.areaHa);
  const fieldCode = formatFieldCode(plot);

  const downloadDossierJson = () => {
    const payload = buildFieldDossierPayload({
      plot,
      seasons,
      advice,
      diagnoses,
      waterSupplyMm: scenario.waterSupplyMm,
      heatDays: scenario.heatDays,
      diseasePressurePct: scenario.diseasePressurePct,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fieldCode.toLowerCase()}-dossier.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="no-print flex flex-wrap items-center gap-2">
        {snapshot.plots.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelectPlot(p.id)}
            className={cx(
              "rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition",
              p.id === plot.id ? "border-green-800 bg-green-800 text-white" : "border-[#dce4df] bg-white text-ink-soft hover:bg-paper-2",
            )}
          >
            {p.name.split(" · ")[0]} · {p.farmer.split(" ")[0]}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-ink-soft">
            {fieldCode}
          </span>
          <Button size="sm" onClick={downloadDossierJson}>
            <Download size={13} />
            <span>Download Dossier JSON</span>
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer size={13} />
            <span>Print Dossier</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[1fr_1.35fr]">
        <Panel title="Field dossier" badge={<Badge kind="real">Persistent record</Badge>}>
          <div className="space-y-3">
            <div>
              <div className="font-display text-[20px] font-bold leading-tight text-ink">{plot.farmer}</div>
              <div className="mt-0.5 text-[12px] text-ink-soft">
                {plot.farmerHi} · {plot.village} · {plot.polygon.length}-vertex boundary
              </div>
            </div>
            <KeyValue
              rows={[
                { k: "Plot", v: plot.name },
                { k: "Crop", v: `${plot.crop} · ${plot.variety}` },
                { k: "Area", v: `${plot.areaHa} ha (${Math.round(plot.areaHa * 10_000)} m²)` },
                { k: "Sown", v: fmtDateLong(plot.sowingDate) },
                { k: "Stage", v: plot.growthStage },
                { k: "Soil", v: plot.soilType },
                { k: "Water source", v: plot.irrigationSource },
                { k: "Root zone", v: `${plot.rootZoneMm} mm` },
                { k: "Pole", v: plot.poleId },
                { k: "Voice language", v: plot.language === "doi" ? "Dogri" : plot.language === "en" ? "English" : "Hindi" },
              ]}
            />
          </div>
        </Panel>

        <Panel
          title="Season performance & FAO-33 yield twin"
          subtitle="Synthetic historical baseline alongside current water balance estimate"
          badge={<Badge kind="sim">Synthetic yield model</Badge>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {past.slice(-1).map((s) => (
              <div key={s.id} className="rounded-lg border border-[#dce4df] bg-paper p-3">
                <div className="font-mono text-[11px] font-medium text-ink-soft">
                  {seasonSpanLabel(s.sowingDate, s.harvestDate)}
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="tabular text-[22px] font-bold text-ink">{fmtNum(s.yieldTHa, 2)}</span>
                  <span className="text-[11px] text-ink-soft">t/ha recorded</span>
                </div>
                <div className="mt-1 text-[11.5px] text-ink-soft">
                  {fmtNum(s.waterM3, 0)} m³ · {s.diseaseEvents} disease event(s)
                </div>
                {lastSim && (
                  <div className="mt-1 text-[11px] text-ink-faint">
                    FAO-33 twin: {fmtNum(lastSim.yieldTHa, 2)} t/ha
                  </div>
                )}
              </div>
            ))}
            <div className="rounded-lg border border-green-600/25 bg-green-100/60 p-3">
              <div className="font-mono text-[11px] font-medium text-green-900">
                {current ? `${current.sowingDate.slice(0, 4)} · Current` : "Current"}
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="tabular text-[22px] font-bold text-green-900">{fmtNum(currentSim.yieldTHa, 2)}</span>
                <span className="text-[11px] text-green-900">t/ha twin estimate</span>
              </div>
              <div className="mt-1 text-[11.5px] text-green-900/80">
                {fmtNum(irrigationMm(current ?? {}), 0)} mm applied · {current?.diseaseEvents ?? 0} event(s)
              </div>
              <div className="mt-1 text-[11px] text-ink-soft">
                Stress losses: water {fmtNum(currentSim.waterLossPct, 0)}% · heat {fmtNum(currentSim.heatLossPct, 0)}% · disease {fmtNum(currentSim.diseaseLossPct, 0)}%
              </div>
            </div>
          </div>

          <ChartBox height={140} label="Seasonal yield and water volume chart" className="mt-3">
            <BarChart data={seasonSeries} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
              <XAxis dataKey="span" tick={{ fontSize: 11, fill: "#6c7f75" }} />
              <YAxis yAxisId="left" tick={{ fontSize: 10, fill: "#6c7f75" }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: "#6c7f75" }} />
              <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px" }} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar yAxisId="left" dataKey="yieldTHa" name="Yield (t/ha)" fill="#0b6e4f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar yAxisId="right" dataKey="waterM3" name="Water (m³)" fill="#0284c7" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartBox>

          <div className="mt-2 space-y-1">
            {seasons.map((s) => (
              <div key={s.id} className="flex items-center justify-between border-b border-[#edf2ef] py-1 text-[11.5px] last:border-0">
                <span className="text-ink-soft">
                  {fmtDate(s.sowingDate)} → {s.harvestDate ? fmtDate(s.harvestDate) : "Harvest pending"}
                </span>
                <span className="tabular font-medium text-ink">
                  {s.yieldTHa != null ? `${fmtNum(s.yieldTHa, 2)} t/ha` : "—"} · {s.diseaseEvents} events
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* 3D Root-zone Profile + Interactive FAO-33 Yield Simulator */}
      <div className="grid gap-3.5 lg:grid-cols-[0.95fr_1.4fr]">
        <Panel title="Root-zone cutaway" subtitle={`${plot.soilType} · ${plot.rootZoneMm} mm`} dense>
          <SoilColumn3D
            plot={plot}
            decision={decision}
            reading={reading}
            valveOpen={command?.valve === "open"}
            height={240}
          />
        </Panel>
        <YieldSimulatorPanel key={plot.id} plot={plot} seasons={seasons} onScenarioChange={setScenario} />
      </div>

      {/* Soil Card Visual Profile + Fertiliser STCR Plan + Advice */}
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Panel title="Soil health card" subtitle={`Sampled ${fmtDateLong(plot.soilCard.sampledOn)}`} dense>
          <div className="space-y-2.5">
            {SOIL_CARD_METRICS.map((row) => {
              const val = Number(plot.soilCard[row.key]);
              const flag = soilNutrientStatus(row.key, val);
              const tone = flag === "low" ? "amber" : flag === "high" ? "rust" : "sky";
              return (
                <div key={row.key}>
                  <div className="mb-1 flex items-center justify-between text-[11.5px]">
                    <span className="font-medium text-ink-soft">{row.label}</span>
                    <span className="flex items-center gap-1.5">
                      {flag !== "neutral" && (
                        <Chip tone={flag === "low" ? "amber" : "rust"}>
                          {flag === "low" ? "Low (STCR)" : "Alkaline (STCR)"}
                        </Chip>
                      )}
                      <span className="tabular font-semibold text-ink">
                        {val} {row.unit}
                      </span>
                    </span>
                  </div>
                  <Meter value={val} max={row.barMax} tone={tone} height={6} />
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="STCR fertiliser plan" subtitle="Target 45 q/ha · Jammu sub-tropics" badge={<Badge kind="sim">Indicative</Badge>} dense>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="N" value={fmtNum(fert.nKgPlot, 1)} unit="kg" />
            <Stat label="P₂O₅" value={fmtNum(fert.p2o5KgPlot, 1)} unit="kg" />
            <Stat label="K₂O" value={fmtNum(fert.k2oKgPlot, 1)} unit="kg" />
          </div>
          {plot.crop === "wheat" ? (
            <div className="mt-3 space-y-1.5 border-t border-[#e6ece8] pt-2.5">
              {fert.splitPlan.map((s) => (
                <div key={s.stage} className="flex items-center justify-between text-[12px]">
                  <span className="text-ink-soft">{s.stage}</span>
                  <span className="tabular font-medium text-ink">{fmtNum(s.ureaKgPlot, 2)} kg urea</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-amber/30 bg-amber-soft/50 px-2.5 py-1.5 text-[11px] leading-snug text-[#92400e]">
              Split timing withheld — wheat CRI split ratios are not applied to {plot.crop}. Confirm split schedule with local KVK.
            </p>
          )}
          <ul className="mt-3 space-y-1">
            {fert.notes.slice(0, 3).map((n) => (
              <li key={n} className="text-[11px] leading-snug text-ink-soft">
                · {n}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Advice history" subtitle="Latest plot guidance records" dense>
          {advice.length === 0 ? (
            <Empty>No advice recorded for this plot.</Empty>
          ) : (
            <ul className="space-y-2">
              {advice.map((a) => (
                <li key={a.id} className="border-b border-[#edf2ef] pb-2 last:border-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-ink">{a.title}</span>
                    <Chip tone={a.type === "water" ? "sky" : a.type === "spray" ? "rust" : "neutral"}>{a.type}</Chip>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-soft">{plot.language === "doi" ? a.titleDo : a.titleHi}</div>
                  <div className="mt-0.5 text-[10.5px] text-ink-faint">{a.source}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Diagnosis History Table */}
      <Panel title="Diagnosis history" subtitle="Model classifications and expert verdicts" dense>
        {diagnoses.length === 0 ? (
          <Empty>No diagnoses recorded for this plot.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[#dce4df] text-left text-[11px] font-medium text-ink-soft">
                  <th className="py-1.5 pr-3">Time</th>
                  <th className="py-1.5 pr-3">Class</th>
                  <th className="py-1.5 pr-3 text-right">Confidence</th>
                  <th className="py-1.5 pr-3 text-right">OOD</th>
                  <th className="py-1.5 pr-3">Abstained</th>
                  <th className="py-1.5">Expert verdict</th>
                </tr>
              </thead>
              <tbody>
                {diagnoses.map((d) => (
                  <tr key={d.id} className="border-t border-[#edf2ef]">
                    <td className="tabular py-1.5 pr-3 text-ink-soft">{fmtTime(d.timestamp)}</td>
                    <td className="py-1.5 pr-3 font-medium text-ink">{d.className}</td>
                    <td className="tabular py-1.5 pr-3 text-right">{(d.confidence * 100).toFixed(0)}%</td>
                    <td className="tabular py-1.5 pr-3 text-right">{fmtNum(d.oodScore, 2)}</td>
                    <td className="py-1.5 pr-3">{d.abstained ? <span className="font-medium text-rust">Yes</span> : "No"}</td>
                    <td className="py-1.5 text-ink-soft">{d.expertVerdict ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
