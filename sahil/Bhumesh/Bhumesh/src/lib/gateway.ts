/**
 * Gateway ingest.
 *
 * Two paths, one contract:
 *   - `application/octet-stream`: the real ESP32 posts the raw 24-byte frame.
 *   - `application/json`: the simulator posts the same frame as hex, or the
 *     decoded fields directly. It is tagged with `x-bhumesh-sim: 1`.
 *
 * A real frame always wins: if Pole 1 is live, simulated frames for node 1 are
 * dropped and counted, so the dashboard can never quietly mix the two.
 */

import {
  decodeFrame,
  encodeFrame,
  frameToHex,
  parseHexFrame,
  FRAME_SIZE,
} from "./frame";
import { timeOnAir } from "./agronomy/lora";
import {
  appendReading,
  getCommands,
  listPoles,
  logEvent,
  noteDroppedFrame,
} from "./store";
import type { CommandState, Reading } from "./types";
import { ingestSchema, readingSchema, parseBody, finite } from "./validation";

const DEFAULT_SF = 9;

function num(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeReading(input: Partial<Reading>): Reading {
  return {
    nodeId: Number(input.nodeId ?? 1),
    seq: Number(input.seq ?? 0),
    timestamp: Number(input.timestamp ?? Date.now()),
    soil15: input.soil15 ?? null,
    soil45: input.soil45 ?? null,
    airTemp: input.airTemp ?? null,
    rh: input.rh ?? null,
    light: input.light ?? null,
    soilTemp: input.soilTemp ?? null,
    battery: input.battery ?? null,
    rssi: input.rssi ?? null,
    snr: input.snr ?? null,
    diseaseClass: Number(input.diseaseClass ?? 255),
    confidence: Number(input.confidence ?? 0),
    flags: Number(input.flags ?? 0),
    hopCount: input.hopCount ?? 1,
    sf: input.sf ?? DEFAULT_SF,
    airtimeMs: input.airtimeMs ?? 0,
    rssiDbm: input.rssiDbm ?? input.rssi ?? undefined,
    snrDb: input.snrDb ?? input.snr ?? undefined,
  };
}

export async function handleIngest(request: Request): Promise<Response> {
  const simulated = request.headers.get("x-bhumesh-sim") === "1";
  const contentType = request.headers.get("content-type") ?? "";
  const sf = num(request.headers.get("x-sf"), DEFAULT_SF);
  const rssiDbm = num(request.headers.get("x-rssi"), simulated ? -101 : -93);
  const snrDb = num(request.headers.get("x-snr"), simulated ? 5.4 : 8.1);
  const hopCount = num(request.headers.get("x-hop"), 1);
  for (const [header, schema] of [["x-sf", finite(7, 12).int()], ["x-rssi", finite(-150, 0)], ["x-snr", finite(-30, 30)], ["x-hop", finite(1, 15).int()]] as const) {
    const raw = request.headers.get(header);
    if (raw !== null && (!raw.trim() || !schema.safeParse(Number(raw)).success)) return Response.json({ ok: false, error: `invalid ${header}` }, { status: 400 });
  }
  if (request.headers.has("x-bhumesh-sim") && !["0", "1"].includes(request.headers.get("x-bhumesh-sim")!)) return Response.json({ ok: false, error: "invalid simulation flag" }, { status: 400 });

  let reading: Reading | null = null;
  let frameHex: string | undefined;

  try {
    if (contentType.includes("application/octet-stream") || contentType.includes("application/udp")) {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length !== FRAME_SIZE) {
        return Response.json({ ok: false, error: `expected ${FRAME_SIZE} bytes` }, { status: 400 });
      }
      const decoded = decodeFrame(bytes, {
        timestamp: Date.now(),
        rssiDbm,
        snrDb,
        hopCount,
        sf,
      });
      if (!decoded.crcOk) {
        noteDroppedFrame();
        logEvent("crc", `CRC mismatch on node ${bytes[2]} seq ${decoded.reading.seq}`);
        return Response.json({ ok: false, error: "crc" }, { status: 422 });
      }
      reading = decoded.reading;
      frameHex = frameToHex(bytes);
    } else {
      const body = await parseBody(request, ingestSchema);
      if ("hex" in body) {
        const bytes = parseHexFrame(body.hex);
        const decoded = decodeFrame(bytes, {
          timestamp: Date.now(),
          rssiDbm,
          snrDb,
          hopCount,
          sf,
        });
        if (!decoded.crcOk) {
          noteDroppedFrame();
          logEvent("crc", `CRC mismatch on simulated node ${decoded.reading.nodeId}`);
          return Response.json({ ok: false, error: "crc" }, { status: 422 });
        }
        reading = decoded.reading;
        frameHex = frameToHex(bytes);
      } else if ("reading" in body) {
        reading = normalizeReading({ ...body.reading, timestamp: Date.now() });
        frameHex = frameToHex(encodeFrame(reading));
      } else {
        return Response.json({ ok: false, error: "no frame or reading" }, { status: 400 });
      }
    }
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "bad request" },
      { status: 400 },
    );
  }

  if (!reading) {
    return Response.json({ ok: false, error: "no reading" }, { status: 400 });
  }
  if (!readingSchema.safeParse(reading).success) return Response.json({ ok: false, error: "invalid decoded reading" }, { status: 400 });
  if (!listPoles().some((p) => p.nodeId === reading.nodeId)) return Response.json({ ok: false, error: "unknown node" }, { status: 404 });

  if (simulated) {
    const pole = listPoles().find((p) => p.nodeId === reading.nodeId);
    if (pole?.mode === "live" && pole.lastSeen && Date.now() - pole.lastSeen < 30_000) {
      noteDroppedFrame();
      return Response.json(
        { ok: true, dropped: true, reason: "a real frame is arriving for this node" },
        { status: 202 },
      );
    }
  }

  const toa = timeOnAir({ sf, bandwidthKhz: 125, payloadBytes: FRAME_SIZE });
  appendReading({
    reading,
    frameHex,
    sf,
    airtimeMs: toa.totalMs,
    rssiDbm,
    snrDb,
    hopCount,
    crcOk: true,
    simulated,
  });

  const ack: CommandState | null =
    getCommands().find((c) => c.nodeId === reading.nodeId) ?? null;

  return Response.json({
    ok: true,
    ack,
    seq: reading.seq,
    bytes: FRAME_SIZE,
    airtimeMs: toa.totalMs,
    simulated,
  });
}
