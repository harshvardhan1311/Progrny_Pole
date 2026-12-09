"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import type { FieldSnapshot } from "@/lib/types";
import { referenceEt0 } from "@/lib/agronomy";
import { Badge, Button, Chip, Meter, Panel, Stat, cx } from "@/components/ui";
import { fmtNum, fmtTime, hhmm } from "@/lib/format";
import { SoilColumn3D } from "@/components/three/SoilColumn3D";
import { ChartBox } from "./ChartBox";
import type { DashboardViewId } from "./dashboardModel";
import { resolveBenchValveMinutes } from "./dashboardActions";
import { useGatewayActions } from "./useGatewayActions";

interface Props {
  snapshot: FieldSnapshot;
  selectedPlotId: string | null;
  onSelectPlot: (id: string) => void;
  onRefresh?: () => void;
  onNavigate?: (view: DashboardViewId) => void;
}

function TapeRow({
  step,
  label,
  formula,
  value,
  tone = "ink",
  note,
}: {
  step: number;
  label: string;
  formula: string;
  value: string;
  tone?: "ink" | "green" | "rust" | "amber";
  note?: string;
}) {
  const toneClass =
    tone === "green" ? "text-green-800" : tone === "rust" ? "text-rust" : tone === "amber" ? "text-[#b45309]" : "text-ink";
  return (
    <div className="grid grid-cols-[24px_1fr_auto] items-baseline gap-x-2.5 gap-y-0.5 border-b border-[#edf2ef] py-1.5 last:border-0">
      <span className="font-mono text-[10.5px] text-ink-faint">{String(step).padStart(2, "0")}</span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-ink">{label}</div>
        <div className="truncate font-mono text-[10.5px] text-ink-faint">{formula}</div>
        {note && <div className="mt-0.5 text-[11px] text-[#92400e]">{note}</div>}
      </div>
      <span className={cx("tabular text-right text-[13.5px] font-semibold", toneClass)}>{value}</span>
    </div>
  );
}

export function WaterView({ snapshot, selectedPlotId, onSelectPlot, onRefresh, onNavigate }: Props) {
  const [now, setNow] = useState(() => snapshot.now);
  const actions = useGatewayActions(snapshot, onRefresh);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const plot = snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0];
  const pole = snapshot.poles.find((p) => p.id === plot?.poleId || p.plotId === plot?.id) ?? null;
  const decision = snapshot.decisions.find((d) => d.plotId === plot?.id);
  const command = pole ? snapshot.commands.find((c) => c.nodeId === pole.nodeId) : undefined;
  const reading = pole ? snapshot.latest?.[String(pole.nodeId)] ?? null : null;
  const runs = pole ? (snapshot.waterRuns ?? []).filter((r) => r.nodeId === pole.nodeId).slice(0, 5) : [];

  const today = snapshot.weather.daily[snapshot.weather.daily.length - 1] ?? null;
  const et = today
    ? referenceEt0({
        date: today.date,
        tMax: today.tMax,
        tMin: today.tMin,
        rhMax: today.rhMax,
        rhMin: today.rhMin,
        windMs: today.windMs,
        rsMj: today.rsMj,
      })
    : null;

  if (!plot) return null;

  const valveOpen = command?.valve === "open";
  const awaitingClosure = Boolean(valveOpen && command?.valveUntil !== undefined && command.valveUntil !== null && command.valveUntil <= now);
  const remSec = valveOpen && command?.valveUntil ? Math.max(0, Math.round((command.valveUntil - now) / 1000)) : 0;
  const valvePlan = pole ? resolveBenchValveMinutes(decision, pole.mode) : { ok: false as const, reason: "No pole" };

  const plotSelector = (
    <div className="flex flex-wrap items-center gap-2">
      {snapshot.plots.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onSelectPlot(p.id)}
          className={cx(
            "rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition",
            p.id === plot.id
              ? "border-green-800 bg-green-800 text-white shadow-xs"
              : "border-[#dce4df] bg-white text-ink-soft hover:bg-paper-2",
          )}
        >
          {p.name.split(" · ")[0]} · {p.crop}
        </button>
      ))}
      <span className="ml-auto text-[12px] text-ink-soft">
        {plot.soilType} · root zone {plot.rootZoneMm} mm · {plot.areaHa} ha
      </span>
    </div>
  );

  const noticeBanner = actions.notice && (
    <div
      role="status"
      className={cx(
        "rounded-lg border px-3.5 py-2 text-[12.5px] font-medium",
        actions.notice.tone === "ok"
          ? "border-green-600/25 bg-green-100 text-green-900"
          : actions.notice.tone === "warn"
            ? "border-amber/35 bg-amber-soft text-[#92400e]"
            : "border-rust/30 bg-rust-soft text-rust",
      )}
    >
      {actions.notice.text}
    </div>
  );

  if (!decision) {
    return (
      <div className="flex flex-col gap-3.5">
        {plotSelector}
        {noticeBanner}
        <Panel
          title="Root-zone storage & valve actuation"
          subtitle={`${plot.name} — awaiting FAO-56 water decision`}
          badge={
            valveOpen ? (
              <Badge kind="danger">{awaitingClosure ? "Awaiting gateway closure" : `Valve open · ${remSec} s left`}</Badge>
            ) : (
              <Badge kind="neutral">No decision</Badge>
            )
          }
        >
          <p className="text-[13px] text-ink-soft">No irrigation decision is available for this plot yet. Emergency valve Stop remains active.</p>
          {pole && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button tone={valveOpen ? "danger" : "default"} onClick={() => actions.closeValve(pole.nodeId)}>
                Stop irrigation
              </Button>
            </div>
          )}
          <div className="mt-4">
            <SoilColumn3D plot={plot} decision={undefined} reading={reading} valveOpen={valveOpen} height={225} />
          </div>
        </Panel>
      </div>
    );
  }

  const weeklyChart = snapshot.weather.daily.map((d) => ({
    day: d.date.slice(5),
    et0: Number((d.et0Mm ?? referenceEt0(d).et0Mm).toFixed(2)),
    rain: Number(d.rainMm.toFixed(1)),
  }));

  const et0Rows = et
    ? [
        { d: "Δ (slope)", v: `${fmtNum(et.parts.delta, 3)} kPa/°C` },
        { d: "γ (psychrometric)", v: `${fmtNum(et.parts.gamma, 4)} kPa/°C` },
        { d: "u₂ (wind at 2 m)", v: `${fmtNum(et.parts.u2, 2)} m/s` },
        { d: "eₛ − eₐ (VPD)", v: `${fmtNum(et.parts.vpd, 2)} kPa` },
        { d: "Rn (net radiation)", v: `${fmtNum(et.parts.rn, 1)} MJ/m²` },
        { d: "Rs / Rso", v: `${fmtNum(et.parts.rsRso, 2)}` },
        { d: "Ra (extraterrestrial)", v: `${fmtNum(et.parts.ra, 1)} MJ/m²` },
        { d: "Daylight", v: `${fmtNum(et.parts.daylightHours, 1)} h` },
      ]
    : [];

  return (
    <div className="flex flex-col gap-3.5">
      {plotSelector}
      {noticeBanner}

      {/* Interactive Valve Control + Root-Zone Gauge */}
      <div className="grid gap-3.5 lg:grid-cols-[1.15fr_1fr]">
        <Panel
          title="Root-zone storage & valve actuation"
          subtitle={`${plot.name} · ${decision.method === "fao56" ? "Penman–Monteith FAO-56" : "Hargreaves–Samani"}`}
          badge={
            valveOpen ? (
              <Badge kind="danger">{awaitingClosure ? "Awaiting gateway closure" : `Valve open · ${remSec} s left`}</Badge>
            ) : (
              <Badge kind={decision.shouldIrrigate ? "warn" : "ok"}>
                {decision.shouldIrrigate ? "Irrigate needed" : "Hold"}
              </Badge>
            )
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Stored" value={fmtNum(decision.storedMm, 1)} unit="mm" tone={decision.shouldIrrigate ? "amber" : "green"} />
            <Stat label="Threshold (MAD)" value={fmtNum(decision.madMm, 1)} unit="mm" />
            <Stat label="Net set" value={fmtNum(decision.netLitres, 0)} unit="L" hint={`${fmtNum(decision.netMinutes, 0)} min`} />
            <Stat label="Crop ETc" value={fmtNum(decision.etcMm, 2)} unit="mm/d" hint={`Kc ${fmtNum(decision.kc, 2)}`} />
          </div>

          <div className="mt-4">
            <Meter
              value={decision.storedMm}
              max={decision.tawMm}
              threshold={decision.madMm}
              tone={decision.shouldIrrigate ? "amber" : "green"}
              height={11}
              label={
                <>
                  <span className="font-medium text-ink-soft">Available moisture (TAW {fmtNum(decision.tawMm, 0)} mm)</span>
                  <span className="tabular font-semibold text-ink">
                    {decision.daysUntilStress === null ? "—" : `${decision.daysUntilStress} d to stress`}
                  </span>
                </>
              }
            />
          </div>

          {pole && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                tone="primary"
                disabled={actions.busy !== null || !valvePlan.ok || valveOpen}
                onClick={() => actions.openValve(pole, decision)}
              >
                {decision.shouldIrrigate ? `Schedule ${fmtNum(decision.netMinutes, 0)} min (${fmtNum(decision.netLitres, 0)} L)` : "Bench-test valve (2 min)"}
              </Button>
              <Button
                tone={valveOpen ? "danger" : "default"}
                onClick={() => actions.closeValve(pole.nodeId)}
              >
                Stop irrigation
              </Button>
              {pole.mode === "simulated" && (
                <>
                  <Button disabled={actions.busy !== null} onClick={() => actions.pourWater(pole, 2)}>
                    Pour +2 L
                  </Button>
                  <Button disabled={actions.busy !== null} onClick={() => actions.drySoil(pole, 12)}>
                    Dry soil
                  </Button>
                </>
              )}
            </div>
          )}

          {decision.warnings.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-lg border border-amber/35 bg-amber-soft/70 p-2.5 text-[11.5px] text-[#92400e]">
              {decision.warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Seven-day ET₀ & rainfall" subtitle="Daily atmospheric demand vs rain" dense>
          <ChartBox height={206} label="Seven-day ET0 and rainfall bar chart">
            <BarChart data={weeklyChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#6c7f75" }} />
              <YAxis tick={{ fontSize: 11, fill: "#6c7f75" }} unit=" mm" />
              <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px", borderColor: "#dce4df" }} />
              <Legend wrapperStyle={{ fontSize: "11.5px" }} />
              <Bar dataKey="et0" name="ET₀ (mm)" fill="#0b6e4f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="rain" name="Rain (mm)" fill="#0284c7" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartBox>
        </Panel>
      </div>

      {/* 3D Root-Zone Soil Column Profile */}
      <Panel title="Root-zone 3D moisture profile" subtitle={`${plot.soilType} · ${plot.rootZoneMm} mm active horizon · MAD cutoff`} dense>
        <SoilColumn3D plot={plot} decision={decision} reading={reading} valveOpen={valveOpen} height={240} />
      </Panel>

      {/* Penman-Monteith Intermediates & Spray Windows */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Panel title="Reference ET₀ intermediates" subtitle="Penman–Monteith physical breakdown" dense>
          <div className="grid grid-cols-2 gap-x-5">
            {et0Rows.map((r) => (
              <div key={r.d} className="flex items-baseline justify-between border-b border-[#edf2ef] py-1.5 text-[12px]">
                <span className="text-ink-soft">{r.d}</span>
                <span className="tabular font-medium text-ink">{r.v}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Spray windows (next 24 h)"
          subtitle="Wind, rain & temperature clearance"
          actions={
            <button
              type="button"
              onClick={() => {
                if (onNavigate) onNavigate("spray");
                else window.location.hash = "#spray";
              }}
              className="text-[11.5px] font-medium text-green-800 hover:underline focus-visible:outline-2 focus-visible:outline-green-700"
            >
              Full 24h planner
            </button>
          }
          dense
        >
          <div className="flex flex-wrap gap-1.5">
            {snapshot.spray.map((w, i) => (
              <div
                key={`${w.start}-${i}`}
                className={cx(
                  "flex min-w-[70px] flex-col rounded-lg border px-2 py-1 text-[11px]",
                  w.verdict === "best"
                    ? "border-green-600/30 bg-green-100 text-green-900"
                    : w.verdict === "possible"
                      ? "border-amber/35 bg-amber-soft text-[#92400e]"
                      : "border-rust/25 bg-rust-soft/60 text-rust",
                )}
                title={w.reasons.join(" · ") || "Acceptable conditions"}
              >
                <span className="tabular font-semibold">
                  {hhmm(w.start)}–{hhmm(w.end)}
                </span>
                <span className="capitalize opacity-85">{w.verdict}</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Chip tone="green">Best</Chip>
            <Chip tone="amber">Possible</Chip>
            <Chip tone="rust">Avoid</Chip>
          </div>
        </Panel>
      </div>

      {/* Scheduled vs Applied Pump Runs */}
      {runs.length > 0 && (
        <Panel title="Recent valve runs" subtitle="Elapsed accrual vs scheduled target" dense>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[#dce4df] text-left text-[11px] font-medium text-ink-soft">
                  <th className="py-1.5 pr-3">Started</th>
                  <th className="py-1.5 pr-3">Status</th>
                  <th className="py-1.5 pr-3 text-right">Scheduled net</th>
                  <th className="py-1.5 pr-3 text-right">Applied net</th>
                  <th className="py-1.5 text-right">Flow</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-[#edf2ef] last:border-0">
                    <td className="tabular py-1.5 pr-3 text-ink-soft">{fmtTime(r.startedAt)}</td>
                    <td className="py-1.5 pr-3">
                      <Badge kind={r.status === "running" ? "warn" : "neutral"}>{r.status}</Badge>
                    </td>
                    <td className="tabular py-1.5 pr-3 text-right font-medium text-ink">{fmtNum(r.scheduledNetLitres, 0)} L</td>
                    <td className="tabular py-1.5 pr-3 text-right font-semibold text-green-800">{fmtNum(r.appliedNetLitres, 1)} L</td>
                    <td className="tabular py-1.5 text-right text-ink-soft">{fmtNum(r.flowLpm, 0)} L/m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Collapsible Full Calculation Tape */}
      <details className="panel group p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-semibold text-ink">
          <span>Full FAO-56 step-by-step calculation tape</span>
          <span className="text-[12px] font-normal text-ink-soft group-open:hidden">Expand 13 steps</span>
        </summary>
        <div className="mt-3 border-t border-[#e6ece8] pt-3">
          <TapeRow step={1} label="Weather, today" formula="Tmax / Tmin / RH / wind / Rs" value={today ? `${fmtNum(today.tMax, 1)} / ${fmtNum(today.tMin, 1)} °C` : "No weather profile"} />
          <TapeRow
            step={2}
            label="Reference evapotranspiration"
            formula="FAO-56 Eq. 6: [0.408Δ(Rn−G) + γ(900/(T+273))u₂(eₛ−eₐ)] / [Δ+γ(1+0.34u₂)]"
            value={`${fmtNum(decision.et0Mm, 2)} mm/d`}
          />
          <TapeRow
            step={3}
            label={`Crop coefficient · ${decision.kcSource === "ndvi" ? "from NDVI" : "stage table"}`}
            formula={
              decision.kcSource === "ndvi"
                ? `Kc = 5.204 × ${fmtNum(plot.ndvi, 2)} − 0.3499 = ${fmtNum(decision.kc, 3)}`
                : `Stage table = ${fmtNum(decision.kc, 2)}`
            }
            value={fmtNum(decision.kc, 3)}
            note={decision.kcClamped ? "Published NDVI equation clamped" : undefined}
          />
          <TapeRow step={4} label="Crop evapotranspiration" formula="ETc = ET0 × Kc" value={`${fmtNum(decision.etcMm, 2)} mm/d`} />
          <TapeRow
            step={5}
            label="Total available water"
            formula={`TAW = (θfc − θwp) × ${plot.rootZoneMm} mm`}
            value={`${fmtNum(decision.tawMm, 1)} mm`}
          />
          <TapeRow
            step={6}
            label="Stored root-zone water"
            formula={
              decision.probeDerived && decision.probeFraction !== null
                ? `Probe ${fmtNum(decision.probeFraction * 100, 1)}% × ${plot.rootZoneMm} mm`
                : "Soil-card modeled water budget"
            }
            value={`${fmtNum(decision.storedMm, 1)} mm`}
            tone="green"
          />
          <TapeRow step={7} label="Depletion" formula="Dr = TAW − stored" value={`${fmtNum(decision.tawMm - decision.storedMm, 1)} mm`} />
          <TapeRow step={8} label="Management-allowed depletion" formula="MAD = p × TAW, p = 0.5" value={`${fmtNum(decision.madMm, 1)} mm`} />
          <TapeRow
            step={9}
            label="Decision"
            formula={`stored ${decision.shouldIrrigate ? "<" : "≥"} MAD`}
            value={decision.shouldIrrigate ? "IRRIGATE" : "HOLD"}
            tone={decision.shouldIrrigate ? "amber" : "green"}
          />
          <TapeRow step={10} label="Net depth required" formula="d = MAD − stored" value={`${fmtNum(decision.netMm, 2)} mm`} />
          <TapeRow step={11} label="Net volume" formula={`V = d × ${plot.areaHa} ha`} value={`${fmtNum(decision.netLitres, 0)} L`} tone="amber" />
          <TapeRow step={12} label="Application time" formula={`t = V / ${decision.flowLpm} L/min`} value={`${fmtNum(decision.netMinutes, 0)} min`} tone="amber" />
          <TapeRow step={13} label="Gross requirement" formula={`V_gross = V / ${fmtNum(decision.efficiency * 100, 0)}%`} value={`${fmtNum(decision.litres, 0)} L · ${fmtNum(decision.minutes, 0)} min`} />
        </div>
      </details>
    </div>
  );
}
