/**
 * Server-side field twin.
 *
 * The same twin the CLI simulator runs, but inside the Next.js process so the
 * demo needs one command instead of two. It is a frame-level twin: it builds the
 * 24-byte frame, encodes it, decodes it again and appends it through the same
 * store path the gateway uses. The radio is emulated; the codec, CRC, storage,
 * decision engine and UI are the production path.
 *
 * `npm run sim` remains available as the out-of-process twin. Do not run both at
 * once against the same node ids: two twins would interleave sequences.
 */

import { decodeFrame, deterrenceFlags, encodeFrame, frameToHex, parseHexFrame } from "./frame";
import { timeOnAir } from "./agronomy/lora";
import { appendReading, getFaults, getSnapshot, latestWaterEventId, waterEventsSince } from "./store";
import {
  FLAG_DISEASE,
  FLAG_LOW_BATTERY,
  FLAG_VALVE_OPEN,
  type FieldSnapshot,
  type Pole,
  type Reading,
} from "./types";

interface NodeSim {
  nodeId: number;
  probe15: number;
  probe45: number;
  target15: number | null;
  target45: number | null;
  battery: number;
  seq: number;
  phase: number;
}

interface Twin {
  sims: Map<number, NodeSim>;
  lastWaterId: number;
  /** Derived net estimate already consumed for each still-running pump run. */
  runWaterApplied: Map<string, number>;
  ticks: number;
  lastTickAt: number | null;
  waterSeeded: boolean;
  timer?: ReturnType<typeof setInterval>;
}

const g = globalThis as typeof globalThis & { __bhumeshTwin?: Twin };

function twin(): Twin {
  if (!g.__bhumeshTwin) {
    g.__bhumeshTwin = { sims: new Map(), lastWaterId: 0, runWaterApplied: new Map(), ticks: 0, lastTickAt: null, waterSeeded: false };
  }
  return g.__bhumeshTwin;
}

export function twinReset(): void {
  if (g.__bhumeshTwin?.timer) clearInterval(g.__bhumeshTwin.timer);
  g.__bhumeshTwin = { sims: new Map(), lastWaterId: 0, runWaterApplied: new Map(), ticks: 0, lastTickAt: null, waterSeeded: false };
}

/**
 * Keep the field alive while the server is up.
 *
 * Started lazily by the first `/api/state` read so the dashboard is never empty
 * during the demo. Set `BHUMESH_TWIN=0` to disable it when the real pole and/or
 * the CLI simulator (`npm run sim`) are supplying frames.
 */
export function startTwinLoop(intervalMs = 3000): void {
  if (process.env.BHUMESH_TWIN === "0") return;
  const t = twin();
  if (t.timer) return;
  t.timer = setInterval(() => {
    try {
      tickOnce();
    } catch {
      // A failed tick must never take the gateway down.
    }
  }, intervalMs);
  t.timer.unref?.();
}

export function twinStatus(): { ticks: number; lastTickAt: number | null; nodes: number } {
  const t = twin();
  return { ticks: t.ticks, lastTickAt: t.lastTickAt, nodes: t.sims.size };
}

function noise(scale: number): number {
  return (Math.random() - 0.5) * 2 * scale;
}

function ensureSims(snapshot: FieldSnapshot): void {
  const t = twin();
  for (const pole of snapshot.poles) {
    if (t.sims.has(pole.nodeId)) continue;
    const plot = snapshot.plots.find((p) => p.id === pole.plotId);
    const probe = plot?.probeFraction ?? 0.4;
    t.sims.set(pole.nodeId, {
      nodeId: pole.nodeId,
      probe15: probe,
      probe45: Math.min(0.95, probe + 0.06),
      target15: null,
      target45: null,
      battery: pole.batteryV ?? 3.8,
      seq: pole.seq ?? 0,
      phase: Math.random() * Math.PI * 2,
    });
  }
}

function applyWater(snapshot: FieldSnapshot): void {
  const t = twin();
  if (!t.waterSeeded) {
    // A restart must not replay water delivered by a previous process.
    t.waterSeeded = true;
    t.lastWaterId = Math.max(t.lastWaterId, latestWaterEventId());
  }
  const events = waterEventsSince(t.lastWaterId, 50);
  const finalizedRuns = new Set<string>();
  for (const event of events) {
    if (event.id <= t.lastWaterId) continue;
    t.lastWaterId = event.id;
    if (event.origin === "emulated-run" && event.runId) {
      // A final row carries the full total. Consume only what was not already
      // derived while the run was active, then discard its temporary accumulator.
      applyDelivery(snapshot, event.nodeId, Math.max(0, event.litres - (t.runWaterApplied.get(event.runId) ?? 0)), true);
      finalizedRuns.add(event.runId);
      t.runWaterApplied.delete(event.runId);
    } else applyDelivery(snapshot, event.nodeId, event.litres, false);
  }
  for (const run of snapshot.waterRuns ?? []) {
    // Expiry may occur between snapshot construction and the event read. The
    // final row wins over an older active projection from that same tick.
    if (finalizedRuns.has(run.id)) continue;
    const consumed = t.runWaterApplied.get(run.id) ?? 0;
    const quantity = Math.max(consumed, run.appliedNetLitres);
    applyDelivery(snapshot, run.nodeId, quantity - consumed, true);
    t.runWaterApplied.set(run.id, quantity);
  }
}

function applyDelivery(snapshot: FieldSnapshot, nodeId: number, litres: number, fieldEstimate: boolean): void {
  const sim = twin().sims.get(nodeId);
  if (!sim || litres <= 0) return;
  // Field-run estimates use area/depth scaling; only explicit pours use the
  // demo lysimeter/cup proxy. No minimum magnification of tiny pump estimates.
  const pole = snapshot.poles.find(p => p.nodeId === nodeId);
  const plot = snapshot.plots.find(p => p.id === pole?.plotId);
  const delta = fieldEstimate
    ? Math.min(0.35, litres / Math.max(1, (plot?.areaHa ?? 1) * 10_000 * (plot?.tawMm ?? 100)))
    : Math.min(0.35, Math.max(0.01, litres * 0.06));
  sim.target15 = Math.min(0.98, (sim.target15 ?? sim.probe15) + delta);
  sim.target45 = Math.min(0.98, (sim.target45 ?? sim.probe45) + delta * 0.35);
}

function faultFor(nodeId: number): string | null {
  const recent = getFaults()
    .filter((f) => f.nodeId === nodeId && Date.now() - f.ts < 30_000)
    .sort((a, b) => b.ts - a.ts)[0];
  return recent?.kind ?? null;
}

function buildReading(
  pole: Pole,
  sim: NodeSim,
  snapshot: FieldSnapshot,
  fault: string | null,
): Reading {
  const weather = snapshot.weather.hourly[new Date().getHours()] ?? snapshot.weather.hourly[0];
  const command = snapshot.commands.find((c) => c.nodeId === pole.nodeId);

  const rate = 0.22;
  if (sim.target15 !== null) {
    sim.probe15 += (sim.target15 - sim.probe15) * rate;
    if (Math.abs(sim.target15 - sim.probe15) < 0.002) {
      sim.probe15 = sim.target15;
      sim.target15 = null;
    }
  } else {
    sim.probe15 = Math.max(0.05, sim.probe15 - 0.00004);
  }
  if (sim.target45 !== null) {
    sim.probe45 += (sim.target45 - sim.probe45) * 0.09;
    if (Math.abs(sim.target45 - sim.probe45) < 0.002) {
      sim.probe45 = sim.target45;
      sim.target45 = null;
    }
  } else {
    sim.probe45 = Math.max(0.05, sim.probe45 - 0.00002);
  }

  const hour = new Date().getHours();
  const daylight = hour >= 7 && hour <= 17;
  const light = daylight
    ? Math.round(9000 + 32000 * Math.sin(((hour - 7) / 10) * Math.PI) + noise(2500))
    : Math.max(0, Math.round(30 + noise(30)));

  const airTemp = (weather?.tempC ?? 14) + noise(0.4);
  const rh = Math.max(18, Math.min(98, (weather?.rh ?? 60) + noise(2.5)));
  const soilTemp = airTemp - 1.6 + noise(0.2);

  sim.battery = Math.max(3.1, sim.battery - 0.000002);
  const battery = fault === "low-battery" ? 3.18 : sim.battery;

  // Code 3 is paddy leaf blast — the class the trained head actually emits.
  const diseaseClass: number = pole.camera ? 3 : 255;
  const confidence = pole.camera ? 91 : 0;

  let flags = 0;
  if (diseaseClass !== 255 && diseaseClass !== 0) flags |= FLAG_DISEASE;
  if (battery < 3.3) flags |= FLAG_LOW_BATTERY;
  if (command?.valve === "open" && (command.valveUntil ?? 0) > Date.now()) flags |= FLAG_VALVE_OPEN;
  flags |= deterrenceFlags({
    siren: Boolean(command?.siren && (command.sirenUntil ?? 0) > Date.now()),
    strobe: Boolean(command?.strobe && (command.strobeUntil ?? 0) > Date.now()),
  });

  sim.seq = (sim.seq + 1) & 0xffff;

  return {
    nodeId: pole.nodeId,
    seq: sim.seq,
    timestamp: Date.now(),
    soil15: Math.round(sim.probe15 * 1000) / 10,
    soil45: fault === "sensor-fail" ? null : Math.round(sim.probe45 * 1000) / 10,
    airTemp: Math.round(airTemp * 100) / 100,
    rh: Math.round(rh * 100) / 100,
    light,
    soilTemp: Math.round(soilTemp * 100) / 100,
    battery: Math.round(battery * 1000) / 1000,
    rssi: null,
    snr: null,
    diseaseClass,
    confidence,
    flags,
    hopCount: pole.nodeId === 1 ? 1 : 2,
    sf: 9,
    airtimeMs: 0,
    rssiDbm: Math.round((-92 - pole.nodeId * 3 + noise(6)) * 10) / 10,
    snrDb: Math.round((7.5 + noise(2.5)) * 10) / 10,
  };
}

export interface TickResult {
  ok: boolean;
  posted: number;
  skipped: number;
  ticks: number;
  lastTickAt: number;
}

/** One twin tick: read state, apply pours, emit one frame per simulated pole. */
export function tickOnce(): TickResult {
  const t = twin();
  const snapshot = getSnapshot();
  ensureSims(snapshot);
  applyWater(snapshot);

  let posted = 0;
  let skipped = 0;

  for (const pole of snapshot.poles) {
    // A live pole owns its own data; the twin must never shadow it.
    if (pole.mode === "live" && pole.lastSeen && Date.now() - pole.lastSeen < 30_000) {
      skipped++;
      continue;
    }

    const fault = faultFor(pole.nodeId);
    if (fault === "gateway-offline") {
      skipped++;
      continue;
    }
    if (fault === "packet-loss" && t.ticks % 2 === 0) {
      skipped++;
      continue;
    }

    const sim = t.sims.get(pole.nodeId);
    if (!sim) continue;

    const reading = buildReading(pole, sim, snapshot, fault);
    const hex = frameToHex(encodeFrame(reading));
    const bytes = parseHexFrame(hex);
    const decoded = decodeFrame(bytes, {
      timestamp: reading.timestamp,
      rssiDbm: reading.rssiDbm ?? -95,
      snrDb: reading.snrDb ?? 6,
      hopCount: reading.hopCount ?? 1,
      sf: reading.sf ?? 9,
    });
    if (!decoded.crcOk) {
      skipped++;
      continue;
    }

    const toa = timeOnAir({ sf: reading.sf ?? 9, bandwidthKhz: 125, payloadBytes: bytes.length });
    appendReading({
      reading: decoded.reading,
      frameHex: hex,
      sf: reading.sf ?? 9,
      airtimeMs: toa.totalMs,
      rssiDbm: reading.rssiDbm ?? -95,
      snrDb: reading.snrDb ?? 6,
      hopCount: reading.hopCount ?? 1,
      crcOk: true,
      simulated: true,
    });
    posted++;
  }

  t.ticks += 1;
  t.lastTickAt = Date.now();
  return { ok: true, posted, skipped, ticks: t.ticks, lastTickAt: t.lastTickAt };
}

/** Several ticks in one request, so the presenter's "pour water" test is one click. */
export function tickMany(steps: number): TickResult {
  const n = Math.max(1, Math.min(40, Math.floor(steps)));
  let last: TickResult = { ok: true, posted: 0, skipped: 0, ticks: twin().ticks, lastTickAt: twin().lastTickAt ?? 0 };
  for (let i = 0; i < n; i++) last = tickOnce();
  return last;
}

/** Accelerated root-zone dry-down for live simulator demonstrations without altering baseline tick rate. */
export function dryMany(steps: number, dryNodeId?: number): TickResult {
  const n = Math.max(1, Math.min(40, Math.floor(steps)));
  const t = twin();
  const snapshot = getSnapshot();
  ensureSims(snapshot);
  let last: TickResult = { ok: true, posted: 0, skipped: 0, ticks: t.ticks, lastTickAt: t.lastTickAt ?? 0 };
  for (let i = 0; i < n; i++) {
    for (const [id, sim] of t.sims) {
      if (dryNodeId !== undefined && id !== dryNodeId) continue;
      sim.target15 = null;
      sim.target45 = null;
      sim.probe15 = Math.max(0.14, sim.probe15 - 0.025);
      sim.probe45 = Math.max(0.16, sim.probe45 - 0.015);
    }
    last = tickOnce();
  }
  return last;
}
