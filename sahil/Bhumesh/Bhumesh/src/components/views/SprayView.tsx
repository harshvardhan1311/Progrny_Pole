"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FieldSnapshot } from "@/lib/types";
import { scoreSprayHours, sprayWindows } from "@/lib/agronomy/spray";
import { Badge, Chip, Empty, Panel, Stat, cx } from "@/components/ui";
import { fmtNum, hhmm } from "@/lib/format";
import { ChartBox } from "./ChartBox";

interface Props {
  snapshot: FieldSnapshot;
}

export function SprayView({ snapshot }: Props) {
  const scored = useMemo(() => scoreSprayHours(snapshot.weather.hourly), [snapshot.weather.hourly]);
  const windows = useMemo(() => sprayWindows(snapshot.weather.hourly), [snapshot.weather.hourly]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const safeIdx = Math.min(selectedIdx, Math.max(0, scored.length - 1));
  const selected = scored[safeIdx] ?? null;

  const bestHours = scored.filter((h) => h.verdict === "best").length;
  const possibleHours = scored.filter((h) => h.verdict === "possible").length;
  const avoidHours = scored.filter((h) => h.verdict === "avoid").length;
  const peakWind = scored.reduce((m, h) => Math.max(m, h.hour.windKmh), 0);

  const chartData = useMemo(
    () =>
      scored.map((row) => ({
        time: hhmm(row.hour.time),
        windKmh: Number(row.hour.windKmh.toFixed(1)),
        tempC: Number(row.hour.tempC.toFixed(1)),
        rainMm: Number(row.hour.rainMm.toFixed(1)),
        rh: Number(row.hour.rh.toFixed(0)),
        score: row.score,
      })),
    [scored],
  );

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Panel dense title="Clean hours">
          <Stat label="Best windows" value={bestHours} unit={`/ ${scored.length}h`} tone={bestHours > 0 ? "green" : "amber"} />
        </Panel>
        <Panel dense title="Marginal hours">
          <Stat label="Possible" value={possibleHours} unit="h" tone="amber" />
        </Panel>
        <Panel dense title="Blocked hours">
          <Stat label="Avoid spray" value={avoidHours} unit="h" tone={avoidHours > 12 ? "rust" : "ink"} />
        </Panel>
        <Panel dense title="Peak wind">
          <Stat
            label="24 h maximum"
            value={fmtNum(peakWind, 1)}
            unit="km/h"
            hint="Drift ceiling 15 km/h"
            tone={peakWind > 15 ? "rust" : "green"}
          />
        </Panel>
      </div>

      <Panel
        title="24-hour spray planner & drift thresholds"
        subtitle="Knapsack spraying clearance across wind (3–15 km/h), temperature (8–32 °C), humidity & 6 h rain lookahead"
        badge={<Badge kind="real">{windows.length} contiguous windows</Badge>}
      >
        {scored.length === 0 ? (
          <Empty>No hourly weather scenario available.</Empty>
        ) : (
          <ChartBox height={230} label="24-hour spray drift and weather chart">
            <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
              <XAxis dataKey="time" tick={{ fontSize: 10.5, fill: "#6c7f75" }} />
              <YAxis yAxisId="left" tick={{ fontSize: 10.5, fill: "#6c7f75" }} />
              <YAxis yAxisId="rain" orientation="right" tick={{ fontSize: 10.5, fill: "#0284c7" }} />
              <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px", borderColor: "#dce4df" }} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <ReferenceLine
                yAxisId="left"
                y={15}
                stroke="#c83e2b"
                strokeDasharray="4 4"
                label={{ value: "15 km/h drift", position: "insideTopRight", fontSize: 10, fill: "#c83e2b" }}
              />
              <ReferenceLine
                yAxisId="left"
                y={3}
                stroke="#d97706"
                strokeDasharray="3 3"
                label={{ value: "3 km/h inversion", position: "insideBottomRight", fontSize: 10, fill: "#92400e" }}
              />
              <Bar yAxisId="rain" dataKey="rainMm" name="Rain (mm)" fill="#0284c7" fillOpacity={0.55} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line yAxisId="left" type="monotone" dataKey="windKmh" name="Wind (km/h)" stroke="#d97706" strokeWidth={2.2} dot={{ r: 2 }} isAnimationActive={false} />
              <Line yAxisId="left" type="monotone" dataKey="tempC" name="Temp (°C)" stroke="#0b6e4f" strokeWidth={1.8} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ChartBox>
        )}
      </Panel>

      <div className="grid gap-3.5 xl:grid-cols-[1.35fr_1fr]">
        <Panel title="Hourly rule matrix" subtitle="Select any hour to inspect triggered agronomist rules" dense>
          {scored.length === 0 ? (
            <Empty>No hourly weather scenario available.</Empty>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {scored.map((row, idx) => {
                const active = idx === safeIdx;
                const toneCls =
                  row.verdict === "best"
                    ? "border-green-600/30 bg-green-100/75 text-green-900"
                    : row.verdict === "possible"
                      ? "border-amber/35 bg-amber-soft text-[#92400e]"
                      : "border-rust/25 bg-rust-soft/65 text-rust";
                return (
                  <button
                    key={row.hour.time}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={cx(
                      "flex flex-col rounded-lg border px-2.5 py-2 text-left transition",
                      toneCls,
                      active && "ring-2 ring-green-800",
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="tabular font-mono text-[11.5px] font-semibold">{hhmm(row.hour.time)}</span>
                      <span className="tabular text-[10.5px] font-bold">{row.score}</span>
                    </div>
                    <div className="mt-1 text-[10.5px] opacity-85">
                      {fmtNum(row.hour.windKmh, 0)} km/h · {fmtNum(row.hour.tempC, 0)}°
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold capitalize">{row.verdict}</div>
                    {row.reasons[0] && (
                      <div className="mt-0.5 truncate text-[9.5px] opacity-85" title={row.reasons.join(" · ")}>
                        {row.reasons[0]}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel
          title={selected ? `Hour ${hhmm(selected.hour.time)} inspection` : "Hour inspection"}
          subtitle="Evaluated rules & 6 h wash-off window"
          badge={
            selected ? (
              <Badge kind={selected.verdict === "best" ? "ok" : selected.verdict === "possible" ? "warn" : "danger"}>
                {selected.verdict} · {selected.score}/100
              </Badge>
            ) : undefined
          }
          dense
        >
          {selected ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Wind" value={fmtNum(selected.hour.windKmh, 1)} unit="km/h" />
                <Stat label="Temp" value={fmtNum(selected.hour.tempC, 1)} unit="°C" />
                <Stat label="RH" value={fmtNum(selected.hour.rh, 0)} unit="%" />
                <Stat label="6h rain" value={fmtNum(selected.rainNext6h, 1)} unit="mm" />
              </div>

              <div className="rounded-lg border border-[#e6ece8] bg-paper/70 p-3">
                <div className="mb-1.5 text-[11.5px] font-semibold text-ink">Rule outcomes</div>
                {selected.reasons.length === 0 ? (
                  <p className="text-[12px] font-medium text-green-800">
                    Clear — no drift or wash-off rules triggered.
                  </p>
                ) : (
                  <ul className="space-y-1 text-[12px] text-rust">
                    {selected.reasons.map((r) => (
                      <li key={r}>· {r}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-1.5 border-t border-[#e6ece8] pt-2.5">
                <div className="text-[11.5px] font-medium text-ink-soft">Contiguous windows</div>
                {windows.map((w, idx) => (
                  <div key={`${w.start}-${idx}`} className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="tabular font-medium text-ink">
                      {hhmm(w.start)}–{hhmm(w.end)}
                    </span>
                    <Chip tone={w.verdict === "best" ? "green" : w.verdict === "possible" ? "amber" : "rust"}>
                      {w.verdict} ({w.score})
                    </Chip>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Empty>Select an hour to inspect rule checks.</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
