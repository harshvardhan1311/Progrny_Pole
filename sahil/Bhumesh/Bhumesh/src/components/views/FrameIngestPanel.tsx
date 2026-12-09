"use client";

import { useMemo, useState } from "react";
import { Download, Radio, ShieldAlert } from "lucide-react";
import type { FieldSnapshot, PacketRecord } from "@/lib/types";
import { crc16Ccitt, decodeFrame, encodeFrame, frameToHex } from "@/lib/frame";
import { timeOnAir } from "@/lib/agronomy/lora";
import { Badge, Button, Panel, cx } from "@/components/ui";
import { fmtNum } from "@/lib/format";

export function formatPacketsCsv(packets: PacketRecord[]): string {
  const header = "timestamp,nodeId,seq,sf,airtimeMs,rssiDbm,snrDb,crcOk,frameHex";
  const rows = packets.map((p) => {
    const safeHex = `"${String(p.frameHex ?? "").replaceAll('"', '""')}"`;
    return [
      p.timestamp,
      p.nodeId,
      p.seq,
      p.sf,
      p.airtimeMs,
      p.rssiDbm,
      p.snrDb,
      p.crcOk,
      safeHex,
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

interface Props {
  snapshot: FieldSnapshot;
  onRefresh?: () => void;
}

export function FrameIngestPanel({ snapshot, onRefresh }: Props) {
  const [nodeId, setNodeId] = useState(() => snapshot.poles[0]?.nodeId ?? 1);
  const [soil15, setSoil15] = useState(42);
  const [soil45, setSoil45] = useState(48);
  const [airTemp, setAirTemp] = useState(22.5);
  const [battery, setBattery] = useState(3.85);
  const [diseaseClass, setDiseaseClass] = useState(255);
  const [corruptCrc, setCorruptCrc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "warn" | "danger"; text: string } | null>(null);

  const clampNum = (v: number, lo: number, hi: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

  const preview = useMemo(() => {
    const pole = snapshot.poles.find((p) => p.nodeId === nodeId) ?? snapshot.poles[0];
    const effectiveNode = pole?.nodeId ?? nodeId;
    const seq = (pole?.seq ?? 500) + 1;
    const raw = encodeFrame({
      nodeId: effectiveNode,
      seq,
      timestamp: snapshot.now,
      rssi: null,
      snr: null,
      flags: diseaseClass !== 255 && diseaseClass !== 0 ? 1 : 0,
      soil15: clampNum(soil15, 0, 100),
      soil45: clampNum(soil45, 0, 100),
      airTemp: clampNum(airTemp, -5, 55),
      rh: 68,
      light: 18500,
      soilTemp: 19.2,
      battery: clampNum(battery, 2.5, 4.5),
      diseaseClass,
      confidence: diseaseClass === 255 ? 0 : 88,
    });
    const payload = new Uint8Array(raw);
    if (corruptCrc) payload[23] ^= 0xff;
    const decoded = decodeFrame(payload);
    const computedCrc = crc16Ccitt(payload, 0, 22);
    const airtime = timeOnAir({ sf: 9, bandwidthKhz: 125, payloadBytes: 24 }).totalMs;
    return {
      hex: frameToHex(payload),
      decoded,
      computedCrc,
      airtime,
    };
  }, [snapshot.poles, snapshot.now, nodeId, soil15, soil45, airTemp, battery, diseaseClass, corruptCrc]);

  const submitFrame = async (expectRejection: boolean) => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-bhumesh-sim": "1",
        },
        body: JSON.stringify({ hex: preview.hex }),
      });
      if (res.status === 422 && expectRejection) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setStatus({
          tone: "ok",
          text: `Gateway rejected malformed frame with HTTP 422 (${body.error ?? "crc"}) as expected.`,
        });
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setStatus({
        tone: "ok",
        text: `Ingested simulated 24B twin packet for node ${nodeId} (${fmtNum(preview.airtime, 1)} ms IN865 ToA).`,
      });
      onRefresh?.();
    } catch (err) {
      setStatus({
        tone: "danger",
        text: err instanceof Error ? err.message : "Test ingest failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const downloadCsv = () => {
    const csv = formatPacketsCsv(snapshot.packets);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bhumesh-packets.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Panel
      title="24-byte LoRa frame builder & simulated gateway test"
      subtitle="Construct valid or CRC-corrupted frames using the shared wire encoder (`x-bhumesh-sim: 1`)"
      badge={
        <Badge kind={preview.decoded.crcOk ? "emulated" : "danger"}>
          {preview.decoded.crcOk
            ? `CRC-16 OK (0x${preview.computedCrc.toString(16).padStart(4, "0")})`
            : `CRC mismatch (0x${preview.decoded.crcFound.toString(16).padStart(4, "0")} vs 0x${preview.decoded.crcExpected.toString(16).padStart(4, "0")})`}
        </Badge>
      }
      actions={
        <Button size="sm" onClick={downloadCsv}>
          <Download size={13} />
          <span>Download CSV Log</span>
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="text-[11.5px] font-medium text-ink-soft">
          Node
          <select
            value={nodeId}
            onChange={(e) => setNodeId(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          >
            {snapshot.poles.map((p) => (
              <option key={p.id} value={p.nodeId}>
                Node {p.nodeId} ({p.name})
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11.5px] font-medium text-ink-soft">
          15 cm (%)
          <input
            type="number"
            min={0}
            max={100}
            value={soil15}
            onChange={(e) => setSoil15(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          />
        </label>
        <label className="text-[11.5px] font-medium text-ink-soft">
          45 cm (%)
          <input
            type="number"
            min={0}
            max={100}
            value={soil45}
            onChange={(e) => setSoil45(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          />
        </label>
        <label className="text-[11.5px] font-medium text-ink-soft">
          Battery (V)
          <input
            type="number"
            min={2.5}
            max={4.5}
            step={0.05}
            value={battery}
            onChange={(e) => setBattery(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          />
        </label>
        <label className="text-[11.5px] font-medium text-ink-soft">
          Air temp (°C)
          <input
            type="number"
            min={-5}
            max={55}
            step={0.5}
            value={airTemp}
            onChange={(e) => setAirTemp(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          />
        </label>
        <label className="text-[11.5px] font-medium text-ink-soft">
          Disease code
          <select
            value={diseaseClass}
            onChange={(e) => setDiseaseClass(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-[#ced9d2] bg-paper px-2.5 py-1.5 text-[12px] text-ink"
          >
            <option value={255}>255 · None</option>
            <option value={0}>0 · Healthy</option>
            <option value={1}>1 · Wheat yellow rust</option>
            <option value={3}>3 · Paddy leaf blast</option>
          </select>
        </label>
      </div>

      <div className="mt-3 rounded-lg border border-[#dce4df] bg-green-950 px-3 py-2 font-mono text-[11px] text-green-100">
        {preview.hex}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-ink">
          <input
            type="checkbox"
            checked={corruptCrc}
            onChange={(e) => setCorruptCrc(e.target.checked)}
            className="h-4 w-4 rounded accent-[#c83e2b]"
          />
          <span>Corrupt CRC byte (local + 422 check)</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            tone="primary"
            size="sm"
            disabled={busy || corruptCrc}
            onClick={() => void submitFrame(false)}
          >
            <Radio size={13} />
            <span>Send test twin frame</span>
          </Button>
          <Button
            tone={corruptCrc ? "danger" : "default"}
            size="sm"
            disabled={busy || !corruptCrc}
            onClick={() => void submitFrame(true)}
          >
            <ShieldAlert size={13} />
            <span>Verify gateway CRC rejection (422)</span>
          </Button>
        </div>
      </div>

      {status && (
        <div
          role="status"
          className={cx(
            "mt-3 rounded-lg border px-3 py-2 text-[12px] font-medium",
            status.tone === "ok"
              ? "border-green-600/25 bg-green-100 text-green-900"
              : "border-rust/30 bg-rust-soft text-rust",
          )}
        >
          {status.text}
        </div>
      )}
    </Panel>
  );
}
