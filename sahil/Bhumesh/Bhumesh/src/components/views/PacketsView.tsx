"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import type { FieldSnapshot } from "@/lib/types";
import { Badge, Empty, Panel, Stat, cx } from "@/components/ui";
import { frameFields, parseHexFrame } from "@/lib/frame";
import { maxFramesPerHour, toaTable } from "@/lib/agronomy/lora";
import { fmtNum, fmtTime, relative } from "@/lib/format";
import { ChartBox } from "./ChartBox";
import { FrameIngestPanel } from "./FrameIngestPanel";

interface Props {
  snapshot: FieldSnapshot;
  onRefresh?: () => void;
}

export function PacketsView({ snapshot, onRefresh }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const packets = snapshot.packets;
  const packet = packets.find((p) => p.id === selected) ?? packets[0] ?? null;
  let fields: ReturnType<typeof frameFields> = [];
  if (packet) {
    try {
      fields = frameFields(parseHexFrame(packet.frameHex));
    } catch {
      fields = [];
    }
  }
  const table = useMemo(() => toaTable(24), []);
  const table50 = useMemo(() => toaTable(50), []);
  const toaChartData = useMemo(
    () =>
      table.map((row, idx) => ({
        sf: `SF${row.sf}`,
        ms24: Number(row.ms.toFixed(1)),
        ms50: Number(table50[idx].ms.toFixed(1)),
      })),
    [table, table50],
  );

  const pdr =
    snapshot.stats.frames > 0
      ? Math.max(0, 1 - snapshot.stats.crcErrors / snapshot.stats.frames)
      : 1;
  const framesPerHour = maxFramesPerHour(97.5, 0.01);

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel dense title="Frames captured">
          <Stat label="Retained buffer" value={snapshot.stats.frames} hint={`${snapshot.stats.droppedFrames} dropped`} />
        </Panel>
        <Panel dense title="CRC-16 integrity">
          <Stat label="Delivery ratio" value={`${(pdr * 100).toFixed(1)}%`} hint={`${snapshot.stats.crcErrors} CRC errors`} tone={pdr > 0.95 ? "green" : "rust"} />
        </Panel>
        <Panel dense title="IN865 1% duty limit">
          <Stat label="SF7 capacity" value={framesPerHour} unit="frames/h" hint="24-byte compact frame" />
        </Panel>
        <Panel dense title="Frame size">
          <Stat label="Fixed wire payload" value={24} unit="B" hint="1 B class + 1 B confidence" />
        </Panel>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-[1.2fr_1fr]">
        <Panel
          title="Live LoRa packet stream"
          subtitle="Select a frame to inspect hex offsets & CRC"
          badge={<Badge kind="emulated">Emulated LoRa</Badge>}
          bodyClassName="p-0"
        >
          <div className="max-h-[430px] overflow-y-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead className="sticky top-0 border-b border-[#dce4df] bg-paper/95 backdrop-blur">
                <tr className="text-left text-[11px] font-medium text-ink-soft">
                  <th className="px-3 py-2">Time</th>
                  <th className="px-2 py-2">Node</th>
                  <th className="px-2 py-2">Seq</th>
                  <th className="px-2 py-2">Hex prefix</th>
                  <th className="px-2 py-2 text-right">SF</th>
                  <th className="px-2 py-2 text-right">ToA</th>
                  <th className="px-2 py-2 text-right">RSSI</th>
                  <th className="px-3 py-2">CRC</th>
                </tr>
              </thead>
              <tbody>
                {packets.map((p) => (
                  <tr
                    key={p.id}
                    tabIndex={0}
                    onClick={() => setSelected(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(p.id);
                      }
                    }}
                    className={cx(
                      "cursor-pointer border-b border-[#edf2ef] transition focus-visible:outline-2 focus-visible:outline-green-700",
                      packet?.id === p.id ? "bg-green-100/70" : "hover:bg-paper-2/60",
                    )}
                  >
                    <td className="tabular px-3 py-1.5 text-ink-soft">{fmtTime(p.timestamp)}</td>
                    <td className="tabular px-2 py-1.5 font-medium">{p.nodeId}</td>
                    <td className="tabular px-2 py-1.5">{p.seq}</td>
                    <td className="px-2 py-1.5 font-mono text-[10.5px] text-ink-soft">{p.frameHex.split(" ").slice(0, 7).join(" ")}…</td>
                    <td className="tabular px-2 py-1.5 text-right">{p.sf}</td>
                    <td className="tabular px-2 py-1.5 text-right">{fmtNum(p.airtimeMs, 1)} ms</td>
                    <td className="tabular px-2 py-1.5 text-right">{fmtNum(p.rssiDbm, 0)}</td>
                    <td className="px-3 py-1.5">
                      <span className={p.crcOk ? "font-medium text-green-800" : "font-medium text-rust"}>
                        {p.crcOk ? "ok" : "fail"}
                      </span>
                    </td>
                  </tr>
                ))}
                {packets.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[12px] text-ink-soft">
                      No packets received yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="flex flex-col gap-3.5">
          <Panel
            title="Byte anatomy"
            subtitle={packet ? `${fmtTime(packet.timestamp)} · Node ${packet.nodeId} · Seq ${packet.seq}` : "No frame"}
            badge={packet ? <Badge kind={packet.crcOk ? "ok" : "danger"}>{packet.crcOk ? "CRC valid" : "CRC fail"}</Badge> : undefined}
          >
            {packet ? (
              <>
                <div className="mb-3 flex flex-wrap gap-1">
                  {packet.frameHex.split(" ").map((byte, i) => (
                    <span
                      key={i}
                      className="rounded border border-[#dce4df] bg-green-950 px-1.5 py-0.5 font-mono text-[10.5px] text-green-100"
                      title={`Offset +${i}`}
                    >
                      {byte}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-4">
                  {fields.map((f) => (
                    <div key={f.name} className="flex items-baseline justify-between border-b border-[#edf2ef] py-1 text-[11.5px]">
                      <span className="font-mono text-[10px] text-ink-faint">
                        +{f.offset} {f.name}
                      </span>
                      <span className="tabular font-medium text-ink">{f.value}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-[11px] text-ink-soft">
                  {relative(packet.timestamp, snapshot.now)} · {packet.bytes} bytes · {packet.hopCount} hop
                </div>
              </>
            ) : (
              <Empty>Select a packet to decode its payload.</Empty>
            )}
          </Panel>

          <Panel title="Semtech Time-on-Air (125 kHz, CR 4/5)" subtitle="24-byte edge packet vs 50-byte payload" dense>
            <ChartBox height={148} label="LoRa Time-on-Air chart">
              <BarChart data={toaChartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4ece7" />
                <XAxis dataKey="sf" tick={{ fontSize: 10.5, fill: "#6c7f75" }} />
                <YAxis tick={{ fontSize: 10, fill: "#6c7f75" }} unit=" ms" />
                <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "8px" }} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="ms24" name="24 B (ms)" fill="#0b6e4f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="ms50" name="50 B (ms)" fill="#9db0a6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartBox>

            <table className="mt-2.5 w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="text-left text-[10.5px] font-medium text-ink-soft">
                  <th className="py-1">SF</th>
                  <th className="py-1 text-right">24 B ToA</th>
                  <th className="py-1 text-right">Frames/h @1%</th>
                  <th className="py-1 text-right">50 B ToA</th>
                </tr>
              </thead>
              <tbody>
                {table.map((row, idx) => (
                  <tr key={row.sf} className="border-t border-[#edf2ef]">
                    <td className="py-1 font-mono font-medium">SF{row.sf}</td>
                    <td className="tabular py-1 text-right">{fmtNum(row.ms, 1)} ms</td>
                    <td className="tabular py-1 text-right">{row.perHourAt1Pct}</td>
                    <td className="tabular py-1 text-right text-ink-soft">{fmtNum(table50[idx].ms, 0)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      </div>

      <FrameIngestPanel snapshot={snapshot} onRefresh={onRefresh} />
    </div>
  );
}
