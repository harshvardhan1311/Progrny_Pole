"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Box, Droplets, FastForward, Play, ShieldAlert, Sprout } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import type { FieldSnapshot } from "@/lib/types";
import { FieldMap, type MapMode } from "@/components/FieldMap";
import { FieldDiorama3D } from "@/components/three/FieldDiorama3D";
import { Badge, Button, Chip, Meter, Panel, Stat, cx } from "@/components/ui";
import { fmtNum, fmtTime, hhmm, relative } from "@/lib/format";
import { ChartBox } from "./ChartBox";
import {
  buildActivityFeed,
  buildPacketSeries,
  soilNutrientStatus,
  type ActivityFilter,
  type DashboardViewId,
} from "./dashboardModel";
import { resolveBenchValveMinutes } from "./dashboardActions";
import { useGatewayActions } from "./useGatewayActions";

interface Props {
  snapshot: FieldSnapshot;
  mode: MapMode;
  setMode: (mode: MapMode) => void;
  selectedPlotId: string | null;
  onSelectPlot: (id: string) => void;
  onRefresh?: () => void;
  onNavigate?: (view: DashboardViewId) => void;
}

export function Overview({ snapshot, mode, setMode, selectedPlotId, onSelectPlot, onRefresh, onNavigate }: Props) {
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [mapSurface, setMapSurface] = useState<"2d" | "3d">("2d");
  const actions = useGatewayActions(snapshot, onRefresh);

  const online = snapshot.poles.filter((p) => p.status === "online").length;
  const worst = snapshot.alerts[0] ?? null;
  const nextIrrigation = [...snapshot.decisions]
    .filter((d) => d.shouldIrrigate)
    .sort((a, b) => b.deficitMm - a.deficitMm)[0];
  const pdrPct =
    snapshot.stats.frames > 0
      ? Math.max(0, (1 - snapshot.stats.crcErrors / snapshot.stats.frames) * 100)
      : 100;
  const twinCount = snapshot.poles.filter((p) => p.mode === "simulated").length;

  const selectedPlot = snapshot.plots.find((p) => p.id === selectedPlotId) ?? snapshot.plots[0];
  const selectedPole = selectedPlot
    ? snapshot.poles.find((p) => p.id === selectedPlot.poleId || p.plotId === selectedPlot.id) ?? null
    : null;
  const selectedDecision = selectedPlot
    ? snapshot.decisions.find((d) => d.plotId === selectedPlot.id)
    : undefined;
  const selectedReading = selectedPole ? snapshot.latest?.[String(selectedPole.nodeId)] ?? null : null;
  const selectedCommand = selectedPole
    ? snapshot.commands.find((c) => c.nodeId === selectedPole.nodeId)
    : undefined;

  const cockpitSeries = useMemo(
    () => (selectedPole ? buildPacketSeries(snapshot.packets, selectedPole.nodeId, 14) : []),
    [snapshot.packets, selectedPole],
  );
  const feed = useMemo(
    () => buildActivityFeed(snapshot, activityFilter, 14),
    [snapshot, activityFilter],
  );

  const valvePlan = selectedPole
    ? resolveBenchValveMinutes(selectedDecision, selectedPole.mode)
    : { ok: false as const, reason: "No pole" };
  const valveOpen = Boolean(selectedCommand?.valve === "open" || selectedPole?.valve === "open");

  return (
    <div className="flex flex-col gap-4">
      {/* KPI Bento Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Panel dense title="Field poles" badge={<Badge kind="sim">{twinCount} twins</Badge>}>
          <Stat
            label="Online"
            value={`${online}/${snapshot.poles.length}`}
            hint={snapshot.stats.lastFrameAt ? `Last frame ${relative(snapshot.stats.lastFrameAt, snapshot.now)}` : "Awaiting frames"}
            tone={online === snapshot.poles.length ? "green" : "amber"}
          />
        </Panel>
        <Panel dense title="Root-zone demand" badge={<Badge kind="real">FAO-56</Badge>}>
          <Stat
            label={nextIrrigation ? "Priority plot" : "All plots"}
            value={nextIrrigation ? fmtNum(nextIrrigation.netLitres, 0) : "0"}
            unit="L"
            hint={nextIrrigation ? `${nextIrrigation.plotId.toUpperCase()} · ${fmtNum(nextIrrigation.netMinutes, 0)} min` : "Above action threshold"}
            tone={nextIrrigation ? "amber" : "green"}
          />
        </Panel>
        <Panel dense title="Disease plume" badge={<Badge kind={worst ? "danger" : "ok"}>{worst ? worst.tier : "Clear"}</Badge>}>
          <Stat
            label="Parcels downwind"
            value={worst ? worst.affectedPlotIds.length : 0}
            hint={worst ? `${worst.diseaseLabel} · ${worst.windSpeedKmh.toFixed(0)} km/h` : "No active spore plume"}
            tone={worst ? "rust" : "green"}
          />
        </Panel>
        <Panel dense title="LoRa PDR" badge={<Badge kind="emulated">IN865</Badge>}>
          <Stat
            label="Packet delivery"
            value={`${pdrPct.toFixed(1)}%`}
            hint={`${snapshot.stats.frames} frames · ${snapshot.stats.crcErrors} CRC err`}
            tone={pdrPct > 95 ? "green" : "rust"}
          />
        </Panel>
      </div>

      {actions.notice && (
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
      )}

      {/* Main Map + Interactive Selected Plot Cockpit */}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Jammu · 1 km field map"
          subtitle="Click any parcel to inspect telemetry, actuation & alerts"
          badge={<Badge kind="real">geometry</Badge>}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex overflow-hidden rounded-lg border border-[#dce4df]" role="group" aria-label="Map surface">
                <button
                  type="button"
                  onClick={() => setMapSurface("2d")}
                  className={cx(
                    "px-2.5 py-1 text-[11px] font-medium transition",
                    mapSurface === "2d" ? "bg-green-800 text-white" : "bg-white text-ink-soft hover:bg-paper-2",
                  )}
                >
                  2D Map
                </button>
                <button
                  type="button"
                  onClick={() => setMapSurface("3d")}
                  className={cx(
                    "px-2.5 py-1 text-[11px] font-medium transition",
                    mapSurface === "3d" ? "bg-green-800 text-white" : "bg-white text-ink-soft hover:bg-paper-2",
                  )}
                >
                  3D Terrain
                </button>
              </div>
              <div className="flex overflow-hidden rounded-lg border border-[#dce4df]">
                {(["plume", "circle", "both"] as MapMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cx(
                      "px-2.5 py-1 text-[11px] font-medium capitalize transition",
                      mode === m ? "bg-green-800 text-white" : "bg-white text-ink-soft hover:bg-paper-2",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          }
          bodyClassName="p-2.5"
        >
          {mapSurface === "3d" ? (
            <FieldDiorama3D
              snapshot={snapshot}
              mode={mode}
              selectedPlotId={selectedPlotId}
              onSelectPlot={onSelectPlot}
              height={430}
            />
          ) : (
            <FieldMap
              snapshot={snapshot}
              mode={mode}
              selectedPlotId={selectedPlotId}
              onSelect={onSelectPlot}
              className="h-[clamp(330px,49vh,510px)]"
            />
          )}
        </Panel>

        {/* Live Selected Plot Cockpit */}
        <div className="flex flex-col gap-3.5">
          {selectedPlot && (
            <Panel
              title={`${selectedPlot.name.split(" · ")[0]} · ${selectedPlot.farmer}`}
              subtitle={`${selectedPlot.crop} (${selectedPlot.variety}) · ${selectedPlot.areaHa} ha · ${selectedPlot.soilType}`}
              badge={<Badge kind={selectedDecision?.shouldIrrigate ? "warn" : "ok"}>{selectedDecision?.shouldIrrigate ? "Irrigate" : "Hold"}</Badge>}
              actions={
                <Link
                  href="/sim"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1 text-[11.5px] font-medium text-ink hover:bg-paper-2"
                >
                  <Box size={13} />
                  <span>Open 3D</span>
                </Link>
              }
            >
              <div className="grid grid-cols-3 gap-2.5">
                <Stat
                  label="15 cm probe"
                  value={fmtNum(selectedReading?.soil15, 1)}
                  unit="%"
                  tone="green"
                />
                <Stat
                  label="45 cm probe"
                  value={fmtNum(selectedReading?.soil45, 1)}
                  unit="%"
                />
                <Stat
                  label="Battery"
                  value={fmtNum(selectedReading?.battery ?? selectedPole?.batteryV, 2)}
                  unit="V"
                />
              </div>

              <div className="mt-3.5">
                <Meter
                  value={selectedDecision?.storedMm ?? selectedPlot.storedMm}
                  max={selectedDecision?.tawMm ?? selectedPlot.tawMm}
                  threshold={selectedDecision?.madMm}
                  tone={selectedDecision?.shouldIrrigate ? "amber" : "green"}
                  height={9}
                  label={
                    <>
                      <span className="text-ink-soft">Root-zone balance</span>
                      <span className="tabular font-semibold text-ink">
                        {fmtNum(selectedDecision?.storedMm ?? selectedPlot.storedMm, 1)} / {fmtNum(selectedDecision?.tawMm ?? selectedPlot.tawMm, 0)} mm
                      </span>
                    </>
                  }
                />
              </div>

              <div className="mt-3">
                <ChartBox height={116} label="Selected plot soil moisture trend">
                  <AreaChart data={cockpitSeries} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#6c7f75" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#6c7f75" }} />
                    <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px", borderColor: "#dce4df" }} />
                    <Area type="monotone" dataKey="soil15" name="15 cm (%)" stroke="#0284c7" fill="#0284c7" fillOpacity={0.14} strokeWidth={2} isAnimationActive={false} />
                    <Area type="monotone" dataKey="soil45" name="45 cm (%)" stroke="#0b6e4f" fill="#0b6e4f" fillOpacity={0.08} strokeWidth={1.6} isAnimationActive={false} />
                  </AreaChart>
                </ChartBox>
              </div>

              {selectedPole && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#e6ece8] pt-3">
                  <Button
                    size="sm"
                    tone="primary"
                    disabled={actions.busy !== null || !valvePlan.ok || valveOpen}
                    onClick={() => actions.openValve(selectedPole, selectedDecision)}
                  >
                    <Droplets size={13} />
                    <span>{selectedDecision?.shouldIrrigate ? "Irrigate" : "Bench valve"}</span>
                  </Button>
                  <Button
                    size="sm"
                    tone={valveOpen ? "danger" : "default"}
                    onClick={() => actions.closeValve(selectedPole.nodeId)}
                  >
                    Stop valve
                  </Button>
                  <Button
                    size="sm"
                    disabled={actions.busy !== null}
                    onClick={() => actions.triggerSiren(selectedPole, 4)}
                  >
                    <ShieldAlert size={13} />
                    <span>Siren</span>
                  </Button>
                  {selectedPole.mode === "simulated" && (
                    <>
                      <Button size="sm" disabled={actions.busy !== null} onClick={() => actions.pourWater(selectedPole, 2)}>
                        Pour +2 L
                      </Button>
                      <Button size="sm" disabled={actions.busy !== null} onClick={() => actions.drySoil(selectedPole, 12)}>
                        Dry soil
                      </Button>
                    </>
                  )}
                </div>
              )}
            </Panel>
          )}

          {/* Quick Project Shortcuts (Schemes, Mandi, Spray Window) */}
          <Panel dense title="Spray & field shortcuts">
            {(() => {
              const best = snapshot.spray.find((w) => w.verdict === "best");
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[12px] font-medium text-ink">
                      {best ? `Next clean spray window: ${hhmm(best.start)}–${hhmm(best.end)}` : "No clean spray window today"}
                    </div>
                    {best && (
                      <div className="text-[11px] text-ink-soft">
                        Wind {fmtNum(best.windKmh, 0)} km/h · {fmtNum(best.tempC, 0)} °C · score {best.score}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" disabled={actions.busy !== null} onClick={() => actions.runTick(1)}>
                      <Play size={12} />
                      <span>Step +1 tick</span>
                    </Button>
                    <Button size="sm" disabled={actions.busy !== null} onClick={() => actions.runTick(6)}>
                      <FastForward size={12} />
                      <span>Step +6 ticks</span>
                    </Button>
                    {onNavigate && (
                      <>
                        <Button size="sm" onClick={() => onNavigate("spray")}>Spray Plan</Button>
                        <Button size="sm" onClick={() => onNavigate("schemes")}>Schemes</Button>
                        <Button size="sm" onClick={() => onNavigate("market")}>Mandi & MSP</Button>
                        <Button size="sm" onClick={() => onNavigate("guard")}>Guard desk</Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
          </Panel>
        </div>
      </div>

      {/* All Field Plots Strip */}
      <div className="grid gap-3 md:grid-cols-3">
        {snapshot.plots.map((plot) => {
          const decision = snapshot.decisions.find((d) => d.plotId === plot.id);
          const pole = snapshot.poles.find((p) => p.id === plot.poleId || p.plotId === plot.id);
          const selected = plot.id === selectedPlot?.id;
          const irrigate = decision?.shouldIrrigate;
          const stored = decision?.storedMm ?? plot.storedMm;
          const taw = decision?.tawMm ?? plot.tawMm;
          return (
            <button
              key={plot.id}
              type="button"
              onClick={() => onSelectPlot(plot.id)}
              className={cx(
                "panel p-3.5 text-left transition",
                selected ? "ring-2 ring-green-800/60" : "hover:border-[#bcc9c1]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <Sprout size={14} className="text-green-800" />
                    <span className="truncate">{plot.name}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-ink-soft">
                    {plot.farmer} · {plot.crop} {plot.variety} · {plot.areaHa} ha
                  </div>
                </div>
                <Badge kind={pole?.mode === "live" ? "real" : "sim"}>{pole?.mode === "live" ? "ESP32" : "Twin"}</Badge>
              </div>
              <div className="mt-2.5">
                <Meter
                  value={stored}
                  max={taw}
                  threshold={decision?.madMm ?? taw / 2}
                  tone={irrigate ? "amber" : "green"}
                  height={7}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11.5px]">
                <Chip tone={irrigate ? "amber" : "green"}>
                  {irrigate ? `Irrigate · ${fmtNum(decision?.deficitMm ?? 0, 1)} mm` : "Hold"}
                </Chip>
                <span className="tabular text-ink-soft">
                  ETc {fmtNum(decision?.etcMm, 1)} mm/d
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Cross-plot Telemetry Comparison Matrix */}
      <Panel title="Cross-plot telemetry matrix" subtitle="Root-zone capacity, STCR flags & twin battery comparison" dense>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#dce4df] text-left text-[11px] font-medium text-ink-soft">
                <th className="py-1.5 pr-3">Plot</th>
                <th className="py-1.5 pr-3">Crop</th>
                <th className="py-1.5 pr-3 text-right">Storage</th>
                <th className="py-1.5 pr-3 text-right">ETc</th>
                <th className="py-1.5 pr-3">STCR soil flags</th>
                <th className="py-1.5 text-right">Battery</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.plots.map((plot) => {
                const decision = snapshot.decisions.find((d) => d.plotId === plot.id);
                const pole = snapshot.poles.find((p) => p.id === plot.poleId || p.plotId === plot.id);
                const reading = pole ? snapshot.latest?.[String(pole.nodeId)] ?? null : null;
                const stored = decision?.storedMm ?? plot.storedMm;
                const taw = decision?.tawMm ?? plot.tawMm;
                const pct = taw > 0 ? Math.min(100, (stored / taw) * 100) : 0;
                const flags: string[] = [];
                if (soilNutrientStatus("organicCarbon", plot.soilCard.organicCarbon) === "low") flags.push("OC low");
                if (soilNutrientStatus("zinc", plot.soilCard.zinc) === "low") flags.push("Zn low");
                if (soilNutrientStatus("pH", plot.soilCard.pH) === "high") flags.push("pH alkaline");

                return (
                  <tr
                    key={plot.id}
                    tabIndex={0}
                    onClick={() => onSelectPlot(plot.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectPlot(plot.id);
                      }
                    }}
                    className="cursor-pointer border-b border-[#edf2ef] last:border-0 hover:bg-paper-2/60 focus-visible:bg-paper-2/80 focus-visible:outline-2 focus-visible:outline-green-700"
                  >
                    <td className="py-1.5 pr-3 font-medium text-ink">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectPlot(plot.id);
                        }}
                        className="text-left font-medium text-ink hover:underline"
                      >
                        {plot.name.split(" · ")[0]}
                      </button>
                    </td>
                    <td className="py-1.5 pr-3 capitalize text-ink-soft">{plot.crop}</td>
                    <td className="tabular py-1.5 pr-3 text-right font-medium text-ink">{fmtNum(pct, 0)}%</td>
                    <td className="tabular py-1.5 pr-3 text-right text-ink-soft">{fmtNum(decision?.etcMm, 1)} mm/d</td>
                    <td className="py-1.5 pr-3">
                      {flags.length === 0 ? (
                        <Chip tone="green">Nominal</Chip>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {flags.map((f) => (
                            <Chip key={f} tone="amber">{f}</Chip>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="tabular py-1.5 text-right text-ink">
                      {reading?.battery != null
                        ? `${fmtNum(reading.battery, 2)} V`
                        : pole?.batteryV != null
                          ? `${fmtNum(pole.batteryV, 2)} V`
                          : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Filterable Gateway Activity Log */}
      <Panel
        title="Gateway activity stream"
        dense
        actions={
          <div className="flex gap-1" role="group" aria-label="Activity filter">
            {(["all", "water", "guard", "radio"] as ActivityFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setActivityFilter(f)}
                className={cx(
                  "rounded-md px-2 py-0.5 text-[11px] font-medium capitalize",
                  activityFilter === f ? "bg-green-800 text-white" : "bg-paper-2 text-ink-soft hover:text-ink",
                )}
              >
                {f}
              </button>
            ))}
          </div>
        }
      >
        <ul className="max-h-[168px] space-y-1.5 overflow-y-auto pr-1">
          {feed.map((event, i) => (
            <li key={`${event.ts}-${i}`} className="flex items-baseline gap-2.5 text-[12px]">
              <span className="tabular shrink-0 font-mono text-[11px] text-ink-faint">{fmtTime(event.ts)}</span>
              <Chip tone={event.kind === "frame" ? "neutral" : event.kind === "guard" ? "rust" : "sky"}>
                {event.kind}
              </Chip>
              <span className="truncate text-ink">{event.message}</span>
            </li>
          ))}
          {feed.length === 0 && (
            <li className="text-[12px] text-ink-soft">No matching gateway events recorded.</li>
          )}
        </ul>
      </Panel>
    </div>
  );
}
