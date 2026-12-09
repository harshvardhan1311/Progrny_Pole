"use client";

import { useEffect, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { FieldSnapshot, Reading } from "@/lib/types";
import {
  DISEASE_BY_CODE,
  FLAG_ABSTAIN,
  FLAG_DISEASE,
  FLAG_LOW_BATTERY,
  FLAG_SIREN,
  FLAG_VALVE_OPEN,
} from "@/lib/types";
import { frameFields, parseHexFrame } from "@/lib/frame";
import { Badge, Button, Chip, Empty, Meter, Panel, Stat, cx } from "@/components/ui";
import { fmtNum, fmtTime, relative } from "@/lib/format";
import { ChartBox } from "./ChartBox";
import { PoleModel3D } from "@/components/three/PoleModel3D";
import { buildPacketSeries } from "./dashboardModel";
import { activeFaultForNode, resolveBenchValveMinutes, type FaultKind } from "./dashboardActions";
import { useGatewayActions } from "./useGatewayActions";

interface Props {
  snapshot: FieldSnapshot;
  poleId: string;
  onPoleChange: (id: string) => void;
  onRefresh?: () => void;
}

const FAULTS: FaultKind[] = ["packet-loss", "low-battery", "sensor-fail", "gateway-offline", "none"];

export function PoleView({ snapshot, poleId, onPoleChange, onRefresh }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const actions = useGatewayActions(snapshot, onRefresh);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const pole = snapshot.poles.find((p) => p.id === poleId) ?? snapshot.poles[0];
  const plot = pole ? snapshot.plots.find((p) => p.id === pole.plotId) ?? null : null;
  const decision = plot ? snapshot.decisions.find((d) => d.plotId === plot.id) : undefined;
  const reading: Reading | null = pole ? snapshot.latest?.[String(pole.nodeId)] ?? null : null;
  const command = pole ? snapshot.commands.find((c) => c.nodeId === pole.nodeId) : undefined;

  const packets = useMemo(
    () => (pole ? snapshot.packets.filter((p) => p.nodeId === pole.nodeId).slice(0, 18).reverse() : []),
    [snapshot.packets, pole],
  );
  const series = useMemo(
    () => (pole ? buildPacketSeries(snapshot.packets, pole.nodeId, 18) : []),
    [snapshot.packets, pole],
  );

  const latestPacket = packets[packets.length - 1];
  const sirenOn = Boolean(command?.siren);
  const valveOpen = command?.valve === "open";
  const activeFault = pole ? activeFaultForNode(actions.faults, pole.nodeId, now) : null;

  if (!pole) {
    return <Empty>No pole selected.</Empty>;
  }

  let fields: ReturnType<typeof frameFields> = [];
  if (latestPacket) {
    try {
      fields = frameFields(parseHexFrame(latestPacket.frameHex));
    } catch {
      fields = [];
    }
  }
  const valvePlan = resolveBenchValveMinutes(decision, pole.mode);
  const sensorLabel = (pole.sensors ?? []).join(", ");

  return (
    <div className="flex flex-col gap-3.5">
      {/* Pole selector strip */}
      <div className="flex flex-wrap items-center gap-2">
        {snapshot.poles.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPoleChange(p.id)}
            className={cx(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition",
              p.id === pole.id
                ? "border-green-800 bg-green-800 text-white shadow-xs"
                : "border-[#dce4df] bg-white text-ink-soft hover:bg-paper-2",
            )}
          >
            <span className={cx("h-2 w-2 rounded-full", p.mode === "live" ? "bg-green-400" : "bg-amber")} />
            <span>{p.name}</span>
            <span className={cx("font-mono text-[11px]", p.id === pole.id ? "text-green-100" : "text-ink-faint")}>
              node {p.nodeId}
            </span>
          </button>
        ))}
        {activeFault && <Badge kind="danger">Active fault: {activeFault}</Badge>}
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

      {/* Node Telemetry + Soil Probes + Interactive Actuators */}
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Panel
          title={`${pole.name} · ${plot ? plot.name.split(" · ")[0] : "Unassigned plot"}`}
          subtitle={`${pole.firmware}${sensorLabel ? ` · ${sensorLabel}` : ""}`}
          badge={<Badge kind={pole.mode === "live" ? "real" : "sim"}>{pole.mode === "live" ? "Real ESP32" : "Simulated twin"}</Badge>}
        >
          <div className="grid grid-cols-2 gap-3.5">
            <Stat
              label="Status"
              value={pole.status}
              hint={`Seen ${relative(pole.lastSeen, now)}`}
              tone={pole.status === "online" ? "green" : "rust"}
            />
            <Stat label="Frame seq" value={pole.seq} hint="16-bit counter" />
            <Stat
              label={pole.mode === "simulated" ? "Twin battery" : "Battery"}
              value={fmtNum(reading?.battery ?? pole.batteryV, 2)}
              unit="V"
              hint="3.1–4.2 V rail (12 V pack)"
              tone={(reading?.battery ?? 3.8) < 3.3 ? "rust" : "green"}
            />
            <Stat
              label="Radio link"
              value={fmtNum(pole.rssi, 0)}
              unit="dBm"
              hint={`SNR ${fmtNum(pole.snr, 1)} dB · ${latestPacket?.hopCount ?? 1} hop`}
            />
          </div>
          {reading?.flags !== undefined && (
            <div className="mt-3.5 flex flex-wrap gap-1.5">
              <Chip tone={(reading.flags & FLAG_VALVE_OPEN) || valveOpen ? "sky" : "neutral"}>
                Valve {(reading.flags & FLAG_VALVE_OPEN) || valveOpen ? "open" : "closed"}
              </Chip>
              <Chip tone={(reading.flags & FLAG_SIREN) || sirenOn ? "rust" : "neutral"}>
                Siren {(reading.flags & FLAG_SIREN) || sirenOn ? "on" : "off"}
              </Chip>
              <Chip tone={reading.flags & FLAG_LOW_BATTERY ? "amber" : "neutral"}>
                {reading.flags & FLAG_LOW_BATTERY ? "Low battery" : "Battery ok"}
              </Chip>
              <Chip tone={reading.flags & FLAG_DISEASE ? "rust" : "neutral"}>
                {reading.flags & FLAG_DISEASE ? "Disease flag" : "No leaf flag"}
              </Chip>
              {Boolean(reading.flags & FLAG_ABSTAIN) && <Chip tone="amber">Abstained</Chip>}
            </div>
          )}
        </Panel>

        <Panel
          title="Capacitive soil probes"
          subtitle="15 cm & 45 cm root-zone wetness"
          badge={<Badge kind="emulated">{fmtNum(decision?.storedMm, 1)} mm</Badge>}
        >
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-baseline justify-between text-[12px]">
                <span className="text-ink-soft">Shallow · 15 cm</span>
                <span className="tabular font-semibold text-ink">{fmtNum(reading?.soil15, 1)}%</span>
              </div>
              <Meter value={reading?.soil15 ?? 0} max={100} tone="sky" height={8} />
            </div>
            <div>
              <div className="mb-1 flex items-baseline justify-between text-[12px]">
                <span className="text-ink-soft">Deep · 45 cm</span>
                <span className="tabular font-semibold text-ink">{fmtNum(reading?.soil45, 1)}%</span>
              </div>
              <Meter value={reading?.soil45 ?? 0} max={100} tone="green" height={8} />
            </div>
            <ChartBox height={106} label="Probe moisture history chart">
              <AreaChart data={series} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#6c7f75" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#6c7f75" }} />
                <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px", borderColor: "#dce4df" }} />
                <Area type="monotone" dataKey="soil15" name="15 cm (%)" stroke="#0284c7" fill="#0284c7" fillOpacity={0.14} strokeWidth={2} isAnimationActive={false} />
                <Area type="monotone" dataKey="soil45" name="45 cm (%)" stroke="#0b6e4f" fill="#0b6e4f" fillOpacity={0.1} strokeWidth={1.8} isAnimationActive={false} />
              </AreaChart>
            </ChartBox>
          </div>
        </Panel>

        <Panel
          title="Actuators & fault sandbox"
          subtitle={pole.mode === "live" ? "Routes commands to ESP32" : "Drives simulated gateway twin"}
          badge={sirenOn || valveOpen ? <Badge kind="danger">Active output</Badge> : <Badge kind="neutral">Idle</Badge>}
        >
          <div className="grid grid-cols-2 gap-2">
            <Button
              tone="primary"
              disabled={actions.busy !== null || !valvePlan.ok || valveOpen}
              onClick={() => actions.openValve(pole, decision)}
              title={decision?.shouldIrrigate ? "Schedule recommended duration" : "Run 2-minute manual bench test (simulated pole)"}
            >
              {decision?.shouldIrrigate ? `Open valve · ${fmtNum(decision.netMinutes, 0)}m` : "Bench valve · 2m"}
            </Button>
            <Button
              size="sm"
              tone={valveOpen ? "danger" : "default"}
              onClick={() => actions.closeValve(pole.nodeId)}
            >
              Close valve
            </Button>
            <Button
              size="sm"
              tone={sirenOn ? "danger" : "default"}
              disabled={actions.busy !== null}
              onClick={() => actions.triggerSiren(pole, 4)}
            >
              {sirenOn ? "Siren sounding" : "Test siren (4s)"}
            </Button>
            <Button
              size="sm"
              disabled={actions.busy !== null || pole.mode === "live"}
              onClick={() => actions.pourWater(pole, 2)}
            >
              Pour +2 L
            </Button>
            <Button
              size="sm"
              disabled={actions.busy !== null || pole.mode === "live"}
              onClick={() => actions.drySoil(pole, 12)}
            >
              Dry soil
            </Button>
            <Button
              size="sm"
              disabled={actions.busy !== null}
              onClick={() => actions.runTick(2)}
            >
              Step 2 ticks
            </Button>
          </div>

          <div className="mt-3.5 border-t border-[#e6ece8] pt-3">
            <div className="mb-1.5 text-[11.5px] font-medium text-ink-soft">Fault injection (30 s window)</div>
            <div className="flex flex-wrap gap-1.5">
              {FAULTS.map((kind) => {
                const isActive = activeFault === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    disabled={actions.busy !== null}
                    onClick={() => actions.injectFault(pole.nodeId, kind)}
                    className={cx(
                      "rounded-md border px-2 py-1 font-mono text-[11px] transition",
                      isActive
                        ? "border-rust bg-rust text-white"
                        : "border-[#dce4df] bg-paper-2 text-ink-soft hover:bg-paper-3",
                    )}
                  >
                    {kind}
                  </button>
                );
              })}
            </div>
          </div>
        </Panel>
      </div>

      {/* 3D CAD Hardware Twin */}
      <Panel title="3D hardware twin" subtitle={`${pole.name} CAD mast, solar wafer, valve ring & active fault telemetry`} dense>
        <PoleModel3D
          pole={pole}
          plot={plot}
          reading={reading}
          command={command}
          fault={activeFault}
          compact
          height={240}
        />
      </Panel>

      {/* Radio Battery Trend + Latest 24-Byte Frame */}
      <div className="grid gap-3.5 lg:grid-cols-[0.9fr_1fr_1.1fr]">
        <Panel title="Battery voltage trend" subtitle="Recent packet telemetry" dense>
          <ChartBox height={138} label="Pole battery trend">
            <LineChart data={series} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#6c7f75" }} />
              <YAxis domain={[3.0, 4.4]} tick={{ fontSize: 10, fill: "#6c7f75" }} />
              <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px" }} />
              <Line type="monotone" dataKey="battery" name="Battery (V)" stroke="#d97706" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
            </LineChart>
          </ChartBox>
        </Panel>

        <Panel
          title="Latest LoRa payload"
          subtitle={latestPacket ? `${fmtTime(latestPacket.timestamp)} · SF${latestPacket.sf} · ${fmtNum(latestPacket.airtimeMs, 1)} ms` : "Awaiting frame"}
          badge={<Badge kind={latestPacket?.crcOk ? "ok" : "neutral"}>{latestPacket?.crcOk ? "CRC ok" : "24 B"}</Badge>}
          dense
        >
          {latestPacket ? (
            <>
              <div className="grid grid-cols-8 gap-1">
                {latestPacket.frameHex.split(" ").map((byte, i) => (
                  <div
                    key={i}
                    className="rounded border border-[#dce4df] bg-green-950 px-1 py-1 text-center font-mono text-[10.5px] text-green-100"
                    title={`Offset +${i}`}
                  >
                    {byte}
                  </div>
                ))}
              </div>
              <div className="mt-2 text-[11px] text-ink-faint">
                RSSI {fmtNum(latestPacket.rssiDbm, 0)} dBm · SNR {fmtNum(latestPacket.snrDb, 1)} dB · {relative(latestPacket.timestamp, now)}
              </div>
            </>
          ) : (
            <Empty>No frames recorded for this node.</Empty>
          )}
        </Panel>

        <Panel title="Decoded frame offsets" subtitle="Little-endian 24-byte layout" dense>
          {fields.length > 0 ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11.5px] sm:grid-cols-3">
              {fields.map((f) => (
                <div key={f.name} className="flex items-baseline justify-between gap-2 border-b border-[#eef2ef] py-0.5">
                  <span className="font-mono text-[10px] text-ink-faint">
                    +{f.offset} {f.name}
                  </span>
                  <span className="tabular font-medium text-ink">{f.value}</span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Nothing decoded yet.</Empty>
          )}
        </Panel>
      </div>

      {/* Live FAO-56 Evaluation */}
      <Panel title="Water & leaf status for this plot" dense>
        <div className="grid gap-3.5 sm:grid-cols-4">
          <Stat label="Root-zone water" value={fmtNum(decision?.storedMm, 1)} unit="mm" hint={`TAW ${fmtNum(decision?.tawMm, 0)} mm`} />
          <Stat label="Action threshold" value={fmtNum(decision?.madMm, 1)} unit="mm" hint="50% MAD depletion" />
          <Stat label="Deficit" value={fmtNum(decision?.deficitMm, 1)} unit="mm" tone={decision?.shouldIrrigate ? "amber" : "green"} />
          <Stat label="Scheduled set" value={fmtNum(decision?.netLitres, 0)} unit="L" hint={`${fmtNum(decision?.netMinutes, 0)} min @ ${decision?.flowLpm ?? 20} L/min`} />
        </div>
        {decision?.reason && <p className="mt-2.5 text-[12.5px] text-ink-soft">{decision.reason}</p>}
        {reading && reading.diseaseClass !== 255 && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-md border border-[#dce4df] bg-paper-2 px-2.5 py-1 text-[11.5px] text-ink">
            Pole classifier: {DISEASE_BY_CODE.get(reading.diseaseClass)?.label ?? "Unknown"} ({reading.confidence}%)
          </div>
        )}
      </Panel>
    </div>
  );
}
