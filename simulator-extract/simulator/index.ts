/**
 * Three-pole field simulator.
 *
 * It is a *frame-level* twin, not a mock UI feed: every tick it builds the same
 * 24-byte frame the ESP32 builds, hex-encodes it, and POSTs it to the real
 * gateway. Everything downstream — CRC check, decode, storage, irrigation
 * decision, packet inspector — is the production code path.
 *
 * Run: `npm run sim`   (optionally BHUMESH_URL, SIM_TICK_MS, SIM_ONCE=1)
 */

import { encodeFrame, frameToHex } from "../src/lib/frame";
import {
  FLAG_DISEASE,
  FLAG_LOW_BATTERY,
  FLAG_SIREN,
  FLAG_VALVE_OPEN,
  type FieldSnapshot,
  type Pole,
  type Reading,
} from "../src/lib/types";

const BASE = process.env.BHUMESH_URL ?? "http://localhost:3000";
const TICK_MS = Number(process.env.SIM_TICK_MS ?? 2000);
const ONCE = process.env.SIM_ONCE === "1";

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

interface PendingResponse {
  ok: boolean;
  now: number;
  water: { id: number; nodeId: number; timestamp: number; litres: number; source: string }[];
  faults: { nodeId: number; kind: string; ts: number }[];
}

const sims = new Map<number, NodeSim>();
let lastWaterId = 0;
let lastSnapshot: FieldSnapshot | null = null;
let stopping = false;

function log(message: string): void {
  const t = new Date().toISOString().slice(11, 19);
  console.log(`[sim ${t}] ${message}`);
}

function noise(scale: number): number {
  return (Math.random() - 0.5) * 2 * scale;
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function ensureSims(snapshot: FieldSnapshot): void {
  for (const pole of snapshot.poles) {
    if (sims.has(pole.nodeId)) continue;
    const plot = snapshot.plots.find((p) => p.id === pole.plotId);
    const probe = plot?.probeFraction ?? 0.4;
    sims.set(pole.nodeId, {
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

function applyWater(events: PendingResponse["water"]): void {
  for (const event of events) {
    if (event.id <= lastWaterId) continue;
    lastWaterId = event.id;
    const sim = sims.get(event.nodeId);
    if (!sim) continue;
    // A 2 L pour on the demo lysimeter is a large relative swing; a field
    // irrigation of 800 L over 0.02 ha is 4 mm and a small one. The demo uses
    // the cup, so scale by litres with a cap and say so in the UI.
    const delta = Math.min(0.35, Math.max(0.01, event.litres * 0.06));
    sim.target15 = Math.min(0.98, sim.probe15 + delta);
    sim.target45 = Math.min(0.98, sim.probe45 + delta * 0.35);
    log(
      `node ${event.nodeId}: ${event.litres} L (${event.source}) → shallow target ${(sim.target15 * 100).toFixed(1)}%`,
    );
  }
}

function faultFor(faults: PendingResponse["faults"], nodeId: number): string | null {
  const recent = faults
    .filter((f) => f.nodeId === nodeId && Date.now() - f.ts < 30_000)
    .sort((a, b) => b.ts - a.ts)[0];
  return recent?.kind ?? null;
}

function hourNow(): number {
  return new Date().getHours();
}

function buildReading(
  pole: Pole,
  sim: NodeSim,
  snapshot: FieldSnapshot,
  fault: string | null,
  tick: number,
): Reading {
  const weather = snapshot.weather.hourly[hourNow()] ?? snapshot.weather.hourly[0];
  const command = snapshot.commands.find((c) => c.nodeId === pole.nodeId);

  // Approach the water target (or drift very slowly downwards).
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

  const hour = hourNow();
  const daylight = hour >= 7 && hour <= 17;
  const light = daylight
    ? Math.round(9000 + 32000 * Math.sin(((hour - 7) / 10) * Math.PI) + noise(2500))
    : Math.max(0, Math.round(30 + noise(30)));

  const airTemp = weather.tempC + noise(0.4);
  const rh = Math.max(18, Math.min(98, weather.rh + noise(2.5)));
  const soilTemp = airTemp - 1.6 + noise(0.2);

  sim.battery = Math.max(3.1, sim.battery - 0.000002);
  const battery = fault === "low-battery" ? 3.18 : sim.battery;

  const cameraPole = pole.camera;
  // Code 3 is paddy leaf blast — the class the trained head actually emits, and
  // the crop Plot C carries, so the camera pole's frame agrees with the model.
  const diseaseClass: number = cameraPole ? 3 : 255;
  const confidence = cameraPole ? 91 : 0;

  let flags = 0;
  if (diseaseClass !== 255 && diseaseClass !== 0) flags |= FLAG_DISEASE;
  if (battery < 3.3) flags |= FLAG_LOW_BATTERY;
  if (command?.valve === "open" && (command.valveUntil ?? 0) > Date.now()) flags |= FLAG_VALVE_OPEN;
  if (command?.siren && (command.sirenUntil ?? 0) > Date.now()) flags |= FLAG_SIREN;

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

async function postFrame(reading: Reading, tick: number): Promise<boolean> {
  const hex = frameToHex(encodeFrame(reading));
  try {
    const res = await fetch(`${BASE}/api/ingest`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-bhumesh-sim": "1",
        "x-sf": "9",
        "x-rssi": String(reading.rssiDbm ?? -95),
        "x-snr": String(reading.snrDb ?? 6),
        "x-hop": String(reading.hopCount ?? 1),
      },
      body: JSON.stringify({ hex }),
    });
    if (res.status === 202) return false;
    return res.ok;
  } catch {
    if (tick % 10 === 0) log(`gateway unreachable at ${BASE} — retrying`);
    return false;
  }
}

async function tick(): Promise<void> {
  const snapshot = await getJson<FieldSnapshot>("/api/state");
  if (!snapshot) return;
  lastSnapshot = snapshot;
  ensureSims(snapshot);

  const pending = await getJson<PendingResponse>(`/api/sim/pending?since=${lastWaterId}`);
  if (pending) {
    applyWater(pending.water);
    const globalTick = Date.now() / TICK_MS;
    for (const pole of snapshot.poles) {
      const fault = faultFor(pending.faults, pole.nodeId);
      if (fault === "gateway-offline") continue;
      if (fault === "packet-loss" && Math.floor(globalTick) % 2 === 0) continue;
      const sim = sims.get(pole.nodeId);
      if (!sim) continue;
      const reading = buildReading(pole, sim, snapshot, fault, Math.floor(globalTick));
      const ok = await postFrame(reading, Math.floor(globalTick));
      if (pole.nodeId === 1 && !ok && Math.floor(globalTick) % 20 === 0) {
        log("node 1 frame not accepted (a real pole may be live)");
      }
    }
    const siren = snapshot.commands.find(
      (c) => c.siren && (c.sirenUntil ?? 0) > Date.now(),
    );
    if (siren) log(`siren commanded on node ${siren.nodeId} (simulated pole: no buzzer)`);
  }
}

async function main(): Promise<void> {
  log(`BHUMESH simulator → ${BASE} every ${TICK_MS} ms`);
  log("frames are real 24-byte frames; the radio is emulated, the codec is not");

  if (ONCE) {
    await tick();
    log("single tick complete");
    return;
  }

  process.on("SIGINT", () => {
    stopping = true;
    log("stopping");
    process.exit(0);
  });

  // First tick immediately so the dashboard has data before the presenter speaks.
  await tick();
  const timer = setInterval(() => {
    if (stopping) return;
    void tick().catch((error) => log(`tick failed: ${error}`));
  }, TICK_MS);
  timer.unref?.();
}

void main();

export { buildReading };
