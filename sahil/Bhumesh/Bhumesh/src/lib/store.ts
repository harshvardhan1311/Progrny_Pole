/**
 * SQLite persistence.
 *
 * One file, `.data/bhumesh.db`, using Node's built-in `node:sqlite` — no native
 * addon to compile, no service to start. The store is deliberately boring: it
 * records frames, diagnoses and commands, and hands back a consistent snapshot.
 * All interpretation lives in `engine.ts`.
 */

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { encodeFrame, frameToHex } from "./frame";
import {
  defaultDeterrenceState,
  applyDeterrence,
  MAX_DETERRENCE_EVENTS,
  resolveExpiry,
  type DeterrenceCommand,
} from "./deterrence";
import { advanceWaterRun } from "./water-run";
import { MAX_START_INPUT_AGE_MS, FUTURE_TOLERANCE_MS } from "./freshness";
import { RequestError, commandSchema, deterrenceSchema } from "./validation";
import {
  buildCommands,
  buildDiagnoses,
  buildFarms,
  buildPlots,
  buildPoles,
  buildSeasons,
  buildWeather,
  buildAdvice,
  normalizePlotVillage,
} from "./seed";
import { buildSnapshot } from "./engine";
import { broadcast } from "./events";
import type {
  Advice,
  CommandState,
  DeterrenceEvent,
  DeterrenceState,
  Diagnosis,
  FieldSnapshot,
  PacketRecord,
  Plot,
  Pole,
  Reading,
  Season,
  StoreEvent,
  VillageFarm,
  WaterEvent,
  WaterRun,
  MutationEnvelope,
  WeatherBundle,
} from "./types";

const DB_DIR = path.join(process.cwd(), ".data");
const DB_FILE = process.env.BHUMESH_DB ?? path.join(DB_DIR, "bhumesh.db");
const MAX_READINGS = 3000;
const MAX_PACKETS = 500;

type GlobalState = typeof globalThis & {
  __bhumeshDb?: DatabaseSync;
  __bhumeshBootAt?: number;
  __bhumeshWeather?: WeatherBundle;
  __bhumeshDropped?: number;
};
const g = globalThis as GlobalState;

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS plots (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS poles (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS farms (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS seasons (id TEXT PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS advice (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS diagnoses (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS packets (
      id TEXT PRIMARY KEY, ts INTEGER NOT NULL, node INTEGER NOT NULL, seq INTEGER NOT NULL,
      hex TEXT NOT NULL, sf INTEGER, airtime REAL, rssi REAL, snr REAL, crc_ok INTEGER,
      simulated INTEGER NOT NULL DEFAULT 0, json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT, node INTEGER NOT NULL, ts INTEGER NOT NULL,
      json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS commands (node INTEGER PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS water_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, node INTEGER NOT NULL, ts INTEGER NOT NULL,
      litres REAL NOT NULL, source TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL,
      message TEXT NOT NULL, node INTEGER, plot TEXT
    );
    CREATE TABLE IF NOT EXISTS deterrence_state (node INTEGER PRIMARY KEY, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS deterrence_events (
      id TEXT PRIMARY KEY, node INTEGER NOT NULL, ts INTEGER NOT NULL, json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS water_runs (
      id TEXT PRIMARY KEY, node INTEGER NOT NULL, ts INTEGER NOT NULL,
      active INTEGER NOT NULL, json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS output_requests (
      node INTEGER NOT NULL, request_id TEXT NOT NULL, client TEXT NOT NULL,
      sequence INTEGER NOT NULL, PRIMARY KEY(node, request_id)
    );
    CREATE TABLE IF NOT EXISTS output_sequences (
      node INTEGER NOT NULL, client TEXT NOT NULL, sequence INTEGER NOT NULL,
      PRIMARY KEY(node, client)
    );
    CREATE INDEX IF NOT EXISTS idx_readings_node_ts ON readings(node, ts DESC);
    CREATE INDEX IF NOT EXISTS idx_packets_ts ON packets(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_diagnoses_ts ON diagnoses(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_deterrence_events_node_ts ON deterrence_events(node, ts DESC);
    CREATE INDEX IF NOT EXISTS idx_water_runs_node ON water_runs(node, ts DESC);
    CREATE INDEX IF NOT EXISTS idx_water_events_node ON water_events(node, id DESC);
  `);
  // Additive migration: old pours/command credits stay visible with an unknown
  // basis instead of retroactively pretending they were measured applications.
  const columns = db.prepare("PRAGMA table_info(water_events)").all() as { name: string }[];
  for (const name of ["origin", "run_id", "basis"]) {
    if (!columns.some(column => column.name === name)) db.exec(`ALTER TABLE water_events ADD COLUMN ${name} TEXT`);
  }
  for (const name of ["gross_litres", "net_litres"]) {
    if (!columns.some(column => column.name === name)) db.exec(`ALTER TABLE water_events ADD COLUMN ${name} REAL`);
  }
}

function kvGet(db: DatabaseSync, key: string): string | null {
  const row = db.prepare("SELECT v FROM kv WHERE k = ?").get(key) as { v?: string } | undefined;
  return row?.v ?? null;
}

function kvSet(db: DatabaseSync, key: string, value: string): void {
  db.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(key, value);
}

function seedIfEmpty(db: DatabaseSync): void {
  if (kvGet(db, "seeded") === "1") return;
  const seed = buildWeather(new Date());
  const plots = buildPlots();
  const poles = buildPoles();
  const farms = buildFarms();
  const seasons = buildSeasons();
  const advice = buildAdvice();
  const diagnoses = buildDiagnoses();
  const commands = buildCommands();

  db.exec("BEGIN");
  try {
    for (const p of plots) {
      db.prepare("INSERT OR REPLACE INTO plots (id, json) VALUES (?, ?)").run(p.id, JSON.stringify(p));
    }
    for (const p of poles) {
      db.prepare("INSERT OR REPLACE INTO poles (id, json) VALUES (?, ?)").run(p.id, JSON.stringify(p));
    }
    for (const f of farms) {
      db.prepare("INSERT OR REPLACE INTO farms (id, json) VALUES (?, ?)").run(f.id, JSON.stringify(f));
    }
    for (const s of seasons) {
      db.prepare("INSERT OR REPLACE INTO seasons (id, json) VALUES (?, ?)").run(s.id, JSON.stringify(s));
    }
    for (const a of advice) {
      db.prepare("INSERT OR REPLACE INTO advice (id, ts, json) VALUES (?, ?, ?)").run(a.id, a.timestamp, JSON.stringify(a));
    }
    for (const d of diagnoses) {
      db.prepare("INSERT OR REPLACE INTO diagnoses (id, ts, json) VALUES (?, ?, ?)").run(d.id, d.timestamp, JSON.stringify(d));
    }
    for (const c of commands) {
      db.prepare("INSERT OR REPLACE INTO commands (node, json) VALUES (?, ?)").run(c.nodeId, JSON.stringify(c));
    }
    kvSet(db, "seeded", "1");
    kvSet(db, "bootAt", String(Date.now()));
    kvSet(db, "seedInputAt", String(Date.now()));
    kvSet(db, "dropped", "0");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  void seed;
}

export function getDb(): DatabaseSync {
  if (g.__bhumeshDb) return g.__bhumeshDb;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  seedIfEmpty(db);
  g.__bhumeshDb = db;
  // One-time compatibility migration for the previously disconnected guard
  // table. Afterwards it stores metadata only; commands owns every output.
  if (kvGet(db, "canonicalOutputs") !== "1") {
    transaction(db, () => {
      const states = parseRows<DeterrenceState>(db.prepare("SELECT json FROM deterrence_state").all());
      for (const state of states) {
        const current = rawCommand(db, state.nodeId);
        if (state.updatedAt >= current.updatedAt) saveCommand(db, {
          ...current, siren: state.siren, strobe: state.strobe,
          sirenUntil: state.siren ? state.until : null,
          strobeUntil: state.strobe ? state.until : null,
          updatedAt: state.updatedAt,
        });
      }
      kvSet(db, "canonicalOutputs", "1");
    });
  }
  if (kvGet(db, "waterLedgerFinalOnly") !== "1") migrateWaterRunLedger(db);
  g.__bhumeshBootAt = Number(kvGet(db, "bootAt") ?? Date.now());
  return db;
}

function parseRows<T>(rows: unknown[]): T[] {
  return rows.map((r) => JSON.parse((r as { json: string }).json) as T);
}

type Notify = (kind: string, value: unknown) => void;
/** GET reconciliation must never create a bus -> fetch -> bus feedback loop. */
const NO_NOTIFY: Notify = () => {};
/** Synchronous SQLite coordinator: no await and no recursive read transactions.
 * IMMEDIATE serializes competing gateway processes; notifications follow commit. */
function transaction<T>(db: DatabaseSync, work: (notify: Notify) => T): T {
  const notifications: [string, unknown][] = [];
  db.exec("BEGIN IMMEDIATE");
  let result: T;
  try {
    result = work((kind, value) => notifications.push([kind, value]));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  for (const [kind, value] of notifications) broadcast(kind, value);
  return result;
}

function rawCommand(db: DatabaseSync, nodeId: number): CommandState {
  const row = db.prepare("SELECT json FROM commands WHERE node = ?").get(nodeId) as { json: string } | undefined;
  return row ? JSON.parse(row.json) as CommandState : {
    nodeId, siren: false, strobe: false, valve: null, water: false, updatedAt: 0,
  };
}

function saveCommand(db: DatabaseSync, command: CommandState, notify?: Notify): void {
  db.prepare("INSERT INTO commands(node,json) VALUES (?,?) ON CONFLICT(node) DO UPDATE SET json=excluded.json")
    .run(command.nodeId, JSON.stringify(command));
  const row = db.prepare("SELECT id,json FROM poles WHERE json_extract(json, '$.nodeId') = ?").get(command.nodeId) as { id: string; json: string } | undefined;
  if (row) {
    const pole = JSON.parse(row.json) as Pole;
    db.prepare("UPDATE poles SET json=? WHERE id=?").run(JSON.stringify({
      ...pole, siren: command.siren, valve: command.valve === "open" ? "open" : "closed", valveUntil: command.valveUntil ?? null,
    }), row.id);
  }
  notify?.("command", command);
}

/** commands is authoritative; deterrence_state provides pattern/mode/arm metadata. */
function guardView(db: DatabaseSync, nodeId: number): DeterrenceState {
  const row = db.prepare("SELECT json FROM deterrence_state WHERE node=?").get(nodeId) as { json: string } | undefined;
  const metadata = row ? JSON.parse(row.json) as DeterrenceState : defaultDeterrenceState(nodeId);
  const command = rawCommand(db, nodeId);
  const siren = command.siren;
  const strobe = command.strobe === true;
  const until = siren || strobe ? Math.max(siren ? command.sirenUntil ?? 0 : 0, strobe ? command.strobeUntil ?? 0 : 0) : null;
  return { ...metadata, nodeId, siren, strobe, until, pattern: siren || strobe ? metadata.pattern : null, updatedAt: Math.max(metadata.updatedAt, command.updatedAt) };
}

function persistGuard(db: DatabaseSync, nodeId: number, state: DeterrenceState, events: DeterrenceEvent[], notify?: Notify): void {
  db.prepare("INSERT INTO deterrence_state(node,json) VALUES (?,?) ON CONFLICT(node) DO UPDATE SET json=excluded.json")
    .run(nodeId, JSON.stringify({ ...state, nodeId }));
  const upsert = db.prepare("INSERT INTO deterrence_events(id,node,ts,json) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json");
  // The pure layer returns newest first. Insert oldest first to give genuinely
  // new records stable ordering; updates never change the original rowid.
  for (const event of [...events].reverse()) upsert.run(event.id, nodeId, event.timestamp, JSON.stringify(event));
  db.prepare(`DELETE FROM deterrence_events WHERE node=? AND id NOT IN (
    SELECT id FROM deterrence_events WHERE node=? ORDER BY ts DESC,rowid DESC LIMIT ${MAX_DETERRENCE_EVENTS}
  )`).run(nodeId, nodeId);
  const current = rawCommand(db, nodeId);
  saveCommand(db, { ...current, siren: state.siren, strobe: state.strobe,
    sirenUntil: state.siren ? state.until : null, strobeUntil: state.strobe ? state.until : null,
    updatedAt: state.updatedAt }, notify);
}

type WaterRow = { id: number; node: number; ts: number; litres: number; source: string; origin: WaterEvent["origin"] | null; run_id: string | null; basis: WaterEvent["basis"] | null; gross_litres: number | null; net_litres: number | null };
function waterFromRow(row: WaterRow): WaterEvent {
  return { id: row.id, nodeId: row.node, timestamp: row.ts, litres: row.litres,
    source: row.source === "real" ? "real" : "virtual", origin: row.origin ?? "legacy-record",
    basis: row.basis ?? "legacy-unknown", ...(row.run_id ? { runId: row.run_id } : {}),
    ...(row.gross_litres !== null ? { grossLitres: row.gross_litres } : {}),
    ...(row.net_litres !== null ? { netLitres: row.net_litres } : {}) };
}

function recordWater(db: DatabaseSync, nodeId: number, litres: number, source: WaterEvent["source"],
  metadata: Pick<WaterEvent, "origin" | "basis" | "runId" | "grossLitres" | "netLitres">, now: number, notify?: Notify): WaterEvent {
  const result = db.prepare("INSERT INTO water_events(node,ts,litres,source,origin,run_id,basis,gross_litres,net_litres) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(nodeId, now, litres, source, metadata.origin ?? null, metadata.runId ?? null, metadata.basis ?? null, metadata.grossLitres ?? null, metadata.netLitres ?? null);
  const event: WaterEvent = { id: Number(result.lastInsertRowid), nodeId, timestamp: now, litres, source, ...metadata };
  notify?.("water", event);
  return event;
}

function saveRun(db: DatabaseSync, run: WaterRun): void {
  db.prepare("INSERT INTO water_runs(id,node,ts,active,json) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active,json=excluded.json")
    .run(run.id, run.nodeId, run.startedAt, run.status === "running" || run.status === "scheduled" ? 1 : 0, JSON.stringify(run));
}

function advanceRuns(db: DatabaseSync, nodeId: number, now: number, stop: boolean, notify: Notify): void {
  const runs = parseRows<WaterRun>(db.prepare("SELECT json FROM water_runs WHERE node=? AND active=1 ORDER BY rowid").all(nodeId));
  for (const run of runs) {
    const next = advanceWaterRun(run, now, stop);
    if (next.status === "stopped" || next.status === "expired") {
      // One real lifecycle transition, one complete final record. Running reads
      // neither save the projection nor insert/notify tiny incremental rows.
      recordWater(db, nodeId, next.appliedNetLitres, "virtual", { origin: "emulated-run", basis: "net-estimate", runId: run.id,
        grossLitres: next.appliedGrossLitres, netLitres: next.appliedNetLitres }, next.updatedAt, notify);
      saveRun(db, next);
    }
  }
}

/** Repair the previous incremental ledger without losing estimates. Active
 * fragments become derived contributions; finalized fragments become one row
 * retaining the oldest record identity. Migration is silent and transactional. */
function migrateWaterRunLedger(db: DatabaseSync): void {
  transaction(db, () => {
    const runs = parseRows<WaterRun>(db.prepare("SELECT json FROM water_runs").all());
    for (const run of runs) {
      const row = db.prepare("SELECT MIN(id) AS id FROM water_events WHERE origin='emulated-run' AND run_id=?").get(run.id) as { id: number | null };
      if (run.status === "running" || run.status === "scheduled") {
        db.prepare("DELETE FROM water_events WHERE origin='emulated-run' AND run_id=?").run(run.id);
      } else if (row.id !== null) {
        db.prepare("UPDATE water_events SET ts=?,litres=?,gross_litres=?,net_litres=? WHERE id=?")
          .run(run.updatedAt, run.appliedNetLitres, run.appliedGrossLitres, run.appliedNetLitres, row.id);
        db.prepare("DELETE FROM water_events WHERE origin='emulated-run' AND run_id=? AND id<>?").run(run.id, row.id);
      } else {
        recordWater(db, run.nodeId, run.appliedNetLitres, "virtual", { origin: "emulated-run", basis: "net-estimate", runId: run.id,
          grossLitres: run.appliedGrossLitres, netLitres: run.appliedNetLitres }, run.updatedAt);
      }
    }
    // Retain orphaned legacy estimates too, if a run was externally removed.
    const orphaned = db.prepare("SELECT run_id,MIN(id) AS id,SUM(litres) AS litres FROM water_events WHERE origin='emulated-run' AND run_id IS NOT NULL GROUP BY run_id HAVING COUNT(*)>1").all() as { run_id: string; id: number; litres: number }[];
    for (const row of orphaned) {
      db.prepare("UPDATE water_events SET litres=?,net_litres=? WHERE id=?").run(row.litres, row.litres, row.id);
      db.prepare("DELETE FROM water_events WHERE origin='emulated-run' AND run_id=? AND id<>?").run(row.run_id, row.id);
    }
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_water_event_final_run ON water_events(run_id) WHERE origin='emulated-run' AND run_id IS NOT NULL");
    kvSet(db, "waterLedgerFinalOnly", "1");
  });
}

/** Called within an existing transaction only. Public read paths own the outer
 * transaction; deriving decisions never calls getSnapshot/getCommands here. */
function reconcileNode(db: DatabaseSync, nodeId: number, now: number, notify: Notify): void {
  advanceRuns(db, nodeId, now, false, notify);
  const current = rawCommand(db, nodeId);
  const state = guardView(db, nodeId);
  const events = listDeterrenceEvents(nodeId);
  const resolved = resolveExpiry(state, events, now);
  if (resolved.state !== state) persistGuard(db, nodeId, resolved.state, resolved.events, notify);
  else if (!state.siren && !state.strobe && events.some(event => event.outcome === "pending")) {
    const stopped = applyDeterrence(state, events, { nodeId, action: "stop" }, now);
    persistGuard(db, nodeId, stopped.state, stopped.events, notify);
  }
  if (current.valve === "open" && (current.valveUntil ?? 0) <= now) {
    saveCommand(db, { ...rawCommand(db, nodeId), valve: "close", valveUntil: null, updatedAt: now }, notify);
  }
}

/* ------------------------------------------------------------------ reads */

export function listPlots(): Plot[] {
  const db = getDb();
  return parseRows<Plot>(db.prepare("SELECT json FROM plots ORDER BY id").all()).map(normalizePlotVillage);
}

export function listPoles(): Pole[] {
  const db = getDb();
  return parseRows<Pole>(db.prepare("SELECT json FROM poles ORDER BY id").all());
}

export function listFarms(): VillageFarm[] {
  const db = getDb();
  return parseRows<VillageFarm>(db.prepare("SELECT json FROM farms ORDER BY id").all());
}

export function listSeasons(): Season[] {
  const db = getDb();
  return parseRows<Season>(db.prepare("SELECT json FROM seasons ORDER BY id").all());
}

export function listAdvice(limit = 12): Advice[] {
  const db = getDb();
  return parseRows<Advice>(db.prepare("SELECT json FROM advice ORDER BY ts DESC LIMIT ?").all(limit));
}

export function listDiagnoses(limit = 24): Diagnosis[] {
  const db = getDb();
  return parseRows<Diagnosis>(db.prepare("SELECT json FROM diagnoses ORDER BY ts DESC LIMIT ?").all(limit)).map((d) => {
    // Narrow correction for the known old synthetic seed only; never rewrite user verdicts.
    if (d.id === "diag-seed-1" && d.source === "pole" && d.latencyMs === 74 && d.expertVerdict === "confirmed" && d.expertNote === "Confirmed blast lesions on the lower canopy.") {
      const corrected = { ...d, source: "demo" as const, expertNote: "Synthetic legacy seed evidence; no human verdict or measured benchmark." };
      delete corrected.latencyMs; delete corrected.expertVerdict;
      return corrected;
    }
    return d;
  });
}

export function listPackets(limit = 40): PacketRecord[] {
  const db = getDb();
  return parseRows<PacketRecord>(db.prepare("SELECT json FROM packets ORDER BY ts DESC LIMIT ?").all(limit));
}

export function latestReadings(): Record<string, Reading | null> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.node, r.json FROM readings r
       JOIN (SELECT node, MAX(id) AS max_id FROM readings GROUP BY node) m ON r.id = m.max_id`,
    )
    .all() as { node: number; json: string }[];
  const out: Record<string, Reading | null> = {};
  for (const row of rows) out[String(row.node)] = JSON.parse(row.json) as Reading;
  return out;
}

export function listEvents(limit = 60): StoreEvent[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, ts, kind, message, node, plot FROM events ORDER BY id DESC LIMIT ?")
    .all(limit) as { id: number; ts: number; kind: string; message: string; node: number | null; plot: string | null }[];
  return rows.map((r) => ({
    id: r.id,
    timestamp: r.ts,
    kind: r.kind,
    message: r.message,
    nodeId: r.node ?? undefined,
    plotId: r.plot ?? undefined,
  }));
}

export function getCommands(): CommandState[] {
  const db = getDb();
  return transaction(db, () => {
    const nodes = db.prepare("SELECT node FROM commands UNION SELECT node FROM water_runs WHERE active=1 UNION SELECT node FROM deterrence_state").all() as { node: number }[];
    for (const { node } of nodes) reconcileNode(db, node, Date.now(), NO_NOTIFY);
    return parseRows<CommandState>(db.prepare("SELECT json FROM commands ORDER BY node").all());
  });
}

export function getDeterrenceState(nodeId: number): DeterrenceState {
  return readDeterrence(nodeId).state;
}

export function listDeterrenceEvents(
  nodeId: number,
  limit = MAX_DETERRENCE_EVENTS,
): DeterrenceEvent[] {
  const db = getDb();
  return parseRows<DeterrenceEvent>(
    db
      .prepare(
        "SELECT json FROM deterrence_events WHERE node = ? ORDER BY ts DESC, rowid DESC LIMIT ?",
      )
      .all(nodeId, limit),
  );
}

/**
 * Read path used by both GET and POST. Expiry is resolved and persisted here so
 * a client that never polls cannot leave an emulated output logically on.
 */
export function readDeterrence(
  nodeId: number,
  now = Date.now(),
): { state: DeterrenceState; events: DeterrenceEvent[] } {
  const db = getDb();
  return transaction(db, () => {
    reconcileNode(db, nodeId, now, NO_NOTIFY);
    return { state: guardView(db, nodeId), events: listDeterrenceEvents(nodeId) };
  });
}

export function getWeather(): WeatherBundle {
  if (!g.__bhumeshWeather) g.__bhumeshWeather = buildWeather(new Date());
  return g.__bhumeshWeather;
}

/**
 * Highest recorded water-event id. A restarted twin uses this so it does not
 * replay water delivered by a previous process against a persisted database.
 * Read-only: no reconciliation, no notification.
 */
export function latestWaterEventId(): number {
  const row = getDb().prepare("SELECT MAX(id) AS id FROM water_events").get() as { id: number | null } | undefined;
  return row?.id ?? 0;
}

export function waterEventsSince(id: number, limit = 20): WaterEvent[] {
  const db = getDb();
  getCommands();
  const rows = db
    .prepare("SELECT * FROM water_events WHERE id > ? ORDER BY id LIMIT ?")
    .all(id, limit) as WaterRow[];
  return rows.map(waterFromRow);
}

function activeWaterRuns(db: DatabaseSync, now: number, nodeId?: number): WaterRun[] {
  const rows = nodeId === undefined
    ? db.prepare("SELECT json FROM water_runs WHERE active=1 ORDER BY rowid").all()
    : db.prepare("SELECT json FROM water_runs WHERE active=1 AND node=? ORDER BY rowid").all(nodeId);
  return parseRows<WaterRun>(rows).map(run => advanceWaterRun(run, now));
}

/** Raw final/pour sum plus each active run's derived net estimate exactly once.
 * Count is logical applications: pours/final rows + accruing active runs, never
 * read-time fragments. No LIMIT or global cap, and no scheduled-volume credit. */
function waterTotalsInTransaction(db: DatabaseSync, nodeId: number, now: number): { count: number; litres: number } {
  const row = db.prepare("SELECT COUNT(*) AS count,COALESCE(SUM(litres),0) AS litres FROM water_events WHERE node=?")
    .get(nodeId) as { count: number; litres: number };
  const total = { count: row.count, litres: row.litres };
  for (const run of activeWaterRuns(db, now, nodeId)) {
    if (run.appliedNetLitres > 0) { total.count++; total.litres += run.appliedNetLitres; }
  }
  return total;
}

/** Mixed pour-volume records and derived/final net estimates, never measurement.
 * Quiet expiry finalization and aggregation share one transaction, so the
 * active contribution and final row cannot overlap or leave a quantity gap. */
export function waterTotalsForNode(nodeId: number): { count: number; litres: number } {
  const db = getDb();
  return transaction(db, () => {
    const now = Date.now();
    reconcileNode(db, nodeId, now, NO_NOTIFY);
    return waterTotalsInTransaction(db, nodeId, now);
  });
}

/** Runs and final/pour records have separate identities. nextBefore is
 * an opaque dual cursor (r<insertion-id>-w<event-id>); pass it unchanged. A run
 * UUID also works as an initial before cursor, never as a mutable timestamp. */
export function waterHistory(nodeId: number, limit = 20, before?: string): {
  ok: true; nodeId: number; runs: WaterRun[]; water: WaterEvent[]; nextBefore: string | null;
  totals: { count: number; litres: number; source: "recorded-pours-and-emulated-runs" };
} {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50 || (before?.length ?? 0) > 256) throw new RequestError("invalid history limit/cursor", 400);
  const db = getDb();
  return transaction(db, () => {
    if (!listPoles().some(pole => pole.nodeId === nodeId)) throw new RequestError("unknown node", 404);
    let runBefore = Number.MAX_SAFE_INTEGER;
    let waterBefore = Number.MAX_SAFE_INTEGER;
    if (before) {
      const cursor = /^r(\d+)-w(\d+)$/.exec(before);
      if (cursor) {
        runBefore = Number(cursor[1]); waterBefore = Number(cursor[2]);
        if (![runBefore, waterBefore].every(n => Number.isSafeInteger(n) && n > 0)) throw new RequestError("invalid history cursor", 400);
      } else {
        const run = db.prepare("SELECT rowid,ts FROM water_runs WHERE node=? AND id=?").get(nodeId, before) as { rowid: number; ts: number } | undefined;
        if (!run) throw new RequestError("invalid history cursor", 400);
        runBefore = run.rowid;
        const water = db.prepare("SELECT MIN(id) AS id FROM water_events WHERE node=? AND ts>=?").get(nodeId, run.ts) as { id: number | null };
        waterBefore = water.id ?? Number.MAX_SAFE_INTEGER;
      }
    }
    const now = Date.now();
    reconcileNode(db, nodeId, now, NO_NOTIFY);
    const runRows = db.prepare("SELECT rowid,json FROM water_runs WHERE node=? AND rowid<? ORDER BY rowid DESC LIMIT ?").all(nodeId, runBefore, limit + 1) as { rowid: number; json: string }[];
    const waterRows = db.prepare("SELECT * FROM water_events WHERE node=? AND id<? ORDER BY id DESC LIMIT ?").all(nodeId, waterBefore, limit + 1) as WaterRow[];
    const runs = runRows.slice(0, limit);
    const water = waterRows.slice(0, limit);
    const nextBefore = runRows.length > limit || waterRows.length > limit ? `r${runs.at(-1)?.rowid ?? runBefore}-w${water.at(-1)?.id ?? waterBefore}` : null;
    return { ok: true, nodeId, runs: parseRows<WaterRun>(runs).map(run => advanceWaterRun(run, now)), water: water.map(waterFromRow), nextBefore,
      totals: { ...waterTotalsInTransaction(db, nodeId, now), source: "recorded-pours-and-emulated-runs" } };
  });
}

/* ----------------------------------------------------------------- writes */

export function updatePlot(id: string, patch: Partial<Plot>): Plot | null {
  const db = getDb();
  const row = db.prepare("SELECT json FROM plots WHERE id = ?").get(id) as { json: string } | undefined;
  if (!row) return null;
  const next = { ...(JSON.parse(row.json) as Plot), ...patch };
  db.prepare("UPDATE plots SET json = ? WHERE id = ?").run(JSON.stringify(next), id);
  return next;
}

export function updatePole(id: string, patch: Partial<Pole>): Pole | null {
  const db = getDb();
  const row = db.prepare("SELECT json FROM poles WHERE id = ?").get(id) as { json: string } | undefined;
  if (!row) return null;
  const next = { ...(JSON.parse(row.json) as Pole), ...patch };
  db.prepare("UPDATE poles SET json = ? WHERE id = ?").run(JSON.stringify(next), id);
  return next;
}

export function saveDiagnosis(diagnosis: Diagnosis): Diagnosis {
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO diagnoses (id, ts, json) VALUES (?, ?, ?)").run(
    diagnosis.id,
    diagnosis.timestamp,
    JSON.stringify(diagnosis),
  );
  broadcast("diagnosis", diagnosis);
  return diagnosis;
}

export function saveAdvice(advice: Advice): Advice {
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO advice (id, ts, json) VALUES (?, ?, ?)").run(
    advice.id,
    advice.timestamp,
    JSON.stringify(advice),
  );
  broadcast("advice", advice);
  return advice;
}

export interface AppendReadingInput {
  reading: Reading;
  /** Exact bytes received, so the inspector shows what the radio carried. */
  frameHex?: string;
  sf?: number;
  airtimeMs?: number;
  rssiDbm?: number;
  snrDb?: number;
  hopCount?: number;
  crcOk?: boolean;
  simulated?: boolean;
}

export function appendReading(input: AppendReadingInput): PacketRecord {
  const db = getDb();
  const reading = input.reading;
  const hex = input.frameHex ?? frameToHex(encodeFrame(reading));
  const packet: PacketRecord = {
    id: `${reading.nodeId}-${reading.seq}-${reading.timestamp}`,
    nodeId: reading.nodeId,
    seq: reading.seq,
    timestamp: reading.timestamp,
    bytes: 24,
    frameHex: hex,
    sf: input.sf ?? 9,
    airtimeMs: input.airtimeMs ?? 0,
    rssiDbm: input.rssiDbm ?? reading.rssiDbm ?? reading.rssi ?? -95,
    snrDb: input.snrDb ?? reading.snrDb ?? reading.snr ?? 6,
    hopCount: input.hopCount ?? reading.hopCount ?? 1,
    crcOk: input.crcOk ?? true,
    decoded: reading,
  };

  db.prepare(
    `INSERT OR REPLACE INTO packets (id, ts, node, seq, hex, sf, airtime, rssi, snr, crc_ok, simulated, json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    packet.id,
    packet.timestamp,
    packet.nodeId,
    packet.seq,
    packet.frameHex,
    packet.sf,
    packet.airtimeMs,
    packet.rssiDbm,
    packet.snrDb,
    packet.crcOk ? 1 : 0,
    input.simulated ? 1 : 0,
    JSON.stringify(packet),
  );

  db.prepare("INSERT INTO readings (node, ts, json) VALUES (?, ?, ?)").run(
    reading.nodeId,
    reading.timestamp,
    JSON.stringify(reading),
  );

  // Keep the tables bounded: this is a demo, not a data lake.
  db.exec(`DELETE FROM readings WHERE id NOT IN (SELECT id FROM readings ORDER BY id DESC LIMIT ${MAX_READINGS})`);
  db.exec(`DELETE FROM packets WHERE id NOT IN (SELECT id FROM packets ORDER BY ts DESC LIMIT ${MAX_PACKETS})`);

  const pole = listPoles().find((p) => p.nodeId === reading.nodeId);
  if (pole) {
    updatePole(pole.id, {
      seq: reading.seq,
      lastSeen: reading.timestamp,
      status: "online",
      batteryV: reading.battery ?? pole.batteryV,
      rssi: packet.rssiDbm,
      snr: packet.snrDb,
      mode: input.simulated ? pole.mode : "live",
    });
    const plot = listPlots().find((p) => p.id === pole.plotId);
    if (plot && reading.soil15 !== null) {
      updatePlot(plot.id, { probeFraction: reading.soil15 / 100 });
    }
  }

  broadcast("reading", {
    nodeId: reading.nodeId,
    seq: reading.seq,
    crcOk: packet.crcOk,
    simulated: Boolean(input.simulated),
  });
  return packet;
}

export function setCommand(nodeId: number, patch: Partial<CommandState>): CommandState {
  const db = getDb();
  return transaction(db, notify => {
    reconcileNode(db, nodeId, Date.now(), notify);
    if (patch.valve === "close") advanceRuns(db, nodeId, Date.now(), true, notify);
    const next = { ...rawCommand(db, nodeId), ...patch, nodeId, updatedAt: Date.now() };
    if (patch.siren === false) { next.strobe = false; next.sirenUntil = null; next.strobeUntil = null; }
    saveCommand(db, next, notify);
    reconcileNode(db, nodeId, Date.now(), notify);
    return rawCommand(db, nodeId);
  });
}

export function writeDeterrence(
  nodeId: number,
  state: DeterrenceState,
  events: DeterrenceEvent[],
): void {
  const db = getDb();
  transaction(db, notify => persistGuard(db, nodeId, state, events, notify));
}

export function addWaterEvent(
  nodeId: number,
  litres: number,
  source: "real" | "virtual",
): WaterEvent {
  const db = getDb();
  const event = transaction(db, notify => recordWater(db, nodeId, litres, source, { origin: "manual-pour", basis: "pour-volume" }, Date.now(), notify));
  logEvent("water", `${litres} L applied to node ${nodeId} (${source})`, { nodeId });
  return event;
}

export interface OutputMutationResult {
  ok: true;
  accepted: boolean;
  code?: "obsolete-command" | "duplicate-request";
  command: CommandState;
  state: DeterrenceState;
  events: DeterrenceEvent[];
  run: WaterRun | null;
  /** Compatibility field: current run's estimated net delivery, zero at START. */
  appliedLitres: number;
  inputSource?: "fresh-simulated-twin" | "fresh-simulated-seed" | "recent-gateway-input";
}

/** Starts need an actual input timestamp no older than `MAX_START_INPUT_AGE_MS`
 * (shared with the UI gate in `freshness.ts`). Only the original three known
 * seeded simulated poles can use the persisted seed time before their first
 * twin frame; new/unknown poles cannot inherit that grace. */
function requireFreshInput(db: DatabaseSync, pole: Pole, now: number): NonNullable<OutputMutationResult["inputSource"]> {
  const reading = latestReadings()[String(pole.nodeId)];
  const seed = !reading && pole.lastSeen === null && pole.mode === "simulated" &&
    [1, 2, 3].includes(pole.nodeId) && pole.id === `pole-${pole.nodeId}`;
  const timestamp = reading?.timestamp ?? pole.lastSeen ?? (seed ? Number(kvGet(db, "seedInputAt")) : 0);
  if (!timestamp || !Number.isFinite(timestamp) || timestamp > now + FUTURE_TOLERANCE_MS || now - timestamp > MAX_START_INPUT_AGE_MS) {
    throw new RequestError("latest pole input is missing or stale; refresh simulated/gateway input before START", 409, undefined, "stale-input");
  }
  return seed ? "fresh-simulated-seed" : pole.mode === "simulated" ? "fresh-simulated-twin" : "recent-gateway-input";
}

function outputResult(db: DatabaseSync, nodeId: number, accepted: boolean, code?: OutputMutationResult["code"], now = Date.now()): OutputMutationResult {
  const row = db.prepare("SELECT json FROM water_runs WHERE node=? ORDER BY ts DESC,rowid DESC LIMIT 1").get(nodeId) as { json: string } | undefined;
  const run = row ? advanceWaterRun(JSON.parse(row.json) as WaterRun, now) : null;
  return { ok: true, accepted, ...(code ? { code } : {}), command: rawCommand(db, nodeId),
    state: guardView(db, nodeId), events: listDeterrenceEvents(nodeId), run, appliedLitres: run?.appliedNetLitres ?? 0 };
}

// 256 remembered request IDs per node. Sequence high-water is retained for up
// to 128 registered clients per node: refuse new registrations instead of
// evicting Stop protection. Clients should reuse a stable clientId.
function mutationDisposition(db: DatabaseSync, nodeId: number, envelope: MutationEnvelope): OutputMutationResult["code"] | undefined {
  if (!envelope.requestId) return;
  const previous = db.prepare("SELECT client FROM output_requests WHERE node=? AND request_id=?").get(nodeId, envelope.requestId) as { client: string } | undefined;
  if (previous) {
    if (previous.client !== envelope.clientId) throw new RequestError("requestId belongs to another client", 409, undefined, "request-id-conflict");
    return "duplicate-request";
  }
  const high = db.prepare("SELECT sequence FROM output_sequences WHERE node=? AND client=?").get(nodeId, envelope.clientId!) as { sequence: number } | undefined;
  if (high && envelope.sequence! <= high.sequence) return "obsolete-command";
  const clients = db.prepare("SELECT COUNT(*) AS n FROM output_sequences WHERE node=?").get(nodeId) as { n: number };
  if (!high && clients.n >= 128) throw new RequestError("too many output clients for this node; reuse a registered clientId", 409, undefined, "client-limit");
}

function rememberMutation(db: DatabaseSync, nodeId: number, envelope: MutationEnvelope): void {
  if (!envelope.requestId) return;
  db.prepare("INSERT INTO output_requests(node,request_id,client,sequence) VALUES (?,?,?,?)")
    .run(nodeId, envelope.requestId, envelope.clientId!, envelope.sequence!);
  db.prepare("INSERT INTO output_sequences(node,client,sequence) VALUES (?,?,?) ON CONFLICT(node,client) DO UPDATE SET sequence=excluded.sequence")
    .run(nodeId, envelope.clientId!, envelope.sequence!);
  db.prepare("DELETE FROM output_requests WHERE node=? AND rowid NOT IN (SELECT rowid FROM output_requests WHERE node=? ORDER BY rowid DESC LIMIT 256)").run(nodeId, nodeId);
}

function coordinateMutation(nodeId: number, envelope: MutationEnvelope,
  apply: (db: DatabaseSync, pole: Pole, now: number, notify: Notify) => OutputMutationResult["inputSource"]): OutputMutationResult {
  const db = getDb();
  return transaction(db, notify => {
    const pole = listPoles().find(p => p.nodeId === nodeId);
    if (!pole) throw new RequestError("unknown node", 404);
    const now = Date.now();
    reconcileNode(db, nodeId, now, notify);
    const disposition = mutationDisposition(db, nodeId, envelope);
    if (disposition) return outputResult(db, nodeId, false, disposition, now);
    const inputSource = apply(db, pole, now, notify);
    rememberMutation(db, nodeId, envelope);
    const result = outputResult(db, nodeId, true, undefined, now);
    if (inputSource) result.inputSource = inputSource;
    const message = `${pole.name}: emulated output mutation (no connected actuator)`;
    const row = db.prepare("INSERT INTO events(ts,kind,message,node,plot) VALUES (?,?,?,?,?)").run(now, "command", message, nodeId, pole.plotId);
    notify("log", { id: Number(row.lastInsertRowid), timestamp: now, kind: "command", message, nodeId, plotId: pole.plotId });
    return result;
  });
}

export function mutateCommand(input: unknown): OutputMutationResult {
  const body = commandSchema.parse(input);
  return coordinateMutation(body.nodeId, body, (db, pole, now, notify) => {
    const inputSource = body.siren === true || body.valve === "open" || body.water === true ? requireFreshInput(db, pole, now) : undefined;
    if (body.siren !== undefined) {
      const state = guardView(db, body.nodeId);
      const next = applyDeterrence(state, listDeterrenceEvents(body.nodeId), body.siren ? {
        nodeId: body.nodeId, action: "start", siren: true, strobe: false, seconds: Math.ceil(body.seconds ?? 4),
      } : { nodeId: body.nodeId, action: "stop" }, now);
      persistGuard(db, body.nodeId, next.state, next.events, notify);
    }
    if (body.valve) {
      advanceRuns(db, body.nodeId, now, true, notify);
      const current = rawCommand(db, body.nodeId);
      const until = body.valve === "open" ? now + (body.minutes ?? 1) * 60_000 : null;
      if (body.valve === "open" && pole.mode === "simulated") {
        // Derive using raw store reads only; getSnapshot would recursively open
        // the coordinator transaction. Quantity is pump minutes * start flow.
        const derived = buildSnapshot({ plots: listPlots(), poles: listPoles(), farms: listFarms(), weather: getWeather(), diagnoses: listDiagnoses(), latest: latestReadings() });
        const decision = derived.decisions.find(d => d.plotId === pole.plotId);
        if (!decision || !Number.isFinite(decision.flowLpm) || decision.flowLpm <= 0 || !Number.isFinite(decision.efficiency) || decision.efficiency <= 0 || decision.efficiency > 1) {
          throw new RequestError("flow/efficiency assumption unavailable", 409, undefined, "water-input-unavailable");
        }
        const scheduledGrossLitres = decision.flowLpm * (body.minutes ?? 1);
        saveRun(db, { id: `water-${randomUUID()}`, nodeId: body.nodeId, startedAt: now, until: until!, status: "running", flowLpm: decision.flowLpm, efficiency: decision.efficiency,
          scheduledGrossLitres, scheduledNetLitres: scheduledGrossLitres * decision.efficiency,
          appliedGrossLitres: 0, appliedNetLitres: 0, updatedAt: now, source: "emulated-estimate" });
      }
      saveCommand(db, { ...current, valve: body.valve, valveUntil: until, updatedAt: now }, notify);
    }
    if (body.water !== undefined) saveCommand(db, { ...rawCommand(db, body.nodeId), water: body.water, updatedAt: now }, notify);
    return inputSource;
  });
}

export function mutateDeterrence(input: unknown): OutputMutationResult {
  const body: DeterrenceCommand = deterrenceSchema.parse(input);
  return coordinateMutation(body.nodeId, body, (db, pole, now, notify) => {
    const state = guardView(db, body.nodeId);
    if (body.action === "detect-sim" && !state.autoArmed) throw new RequestError("auto-arm is off", 409, undefined, "auto-disarmed");
    const inputSource = body.action === "start" || body.action === "detect-sim" ? requireFreshInput(db, pole, now) : undefined;
    const next = applyDeterrence(state, listDeterrenceEvents(body.nodeId), body, now);
    persistGuard(db, body.nodeId, next.state, next.events, notify);
    return inputSource;
  });
}

export function logEvent(
  kind: string,
  message: string,
  opts: { nodeId?: number; plotId?: string } = {},
): StoreEvent {
  const db = getDb();
  const ts = Date.now();
  const result = db
    .prepare("INSERT INTO events (ts, kind, message, node, plot) VALUES (?, ?, ?, ?, ?)")
    .run(ts, kind, message, opts.nodeId ?? null, opts.plotId ?? null);
  const event: StoreEvent = {
    id: Number(result.lastInsertRowid),
    timestamp: ts,
    kind,
    message,
    nodeId: opts.nodeId,
    plotId: opts.plotId,
  };
  broadcast("log", event);
  return event;
}

export function noteDroppedFrame(): void {
  const db = getDb();
  const current = Number(kvGet(db, "dropped") ?? 0) + 1;
  kvSet(db, "dropped", String(current));
  g.__bhumeshDropped = current;
}

export interface InjectedFault {
  nodeId: number;
  kind: "packet-loss" | "low-battery" | "sensor-fail" | "gateway-offline" | "none";
  ts: number;
}

export function setFault(nodeId: number, kind: InjectedFault["kind"]): InjectedFault {
  const db = getDb();
  const fault: InjectedFault = { nodeId, kind, ts: Date.now() };
  if (kind === "none") {
    db.prepare("DELETE FROM kv WHERE k = ?").run(`fault:${nodeId}`);
  } else {
    kvSet(db, `fault:${nodeId}`, JSON.stringify(fault));
  }
  logEvent("fault", `Fault injected on node ${nodeId}: ${kind}`, { nodeId });
  broadcast("fault", fault);
  return fault;
}

export function getFaults(): InjectedFault[] {
  const db = getDb();
  const rows = db.prepare("SELECT v FROM kv WHERE k LIKE 'fault:%'").all() as { v: string }[];
  return rows.map((r) => JSON.parse(r.v) as InjectedFault);
}

export function stats(): FieldSnapshot["stats"] {
  const db = getDb();
  const frames = (db.prepare("SELECT COUNT(*) AS c FROM packets").get() as { c: number }).c;
  const crcErrors = (
    db.prepare("SELECT COUNT(*) AS c FROM packets WHERE crc_ok = 0").get() as { c: number }
  ).c;
  const last = db.prepare("SELECT MAX(ts) AS t FROM packets").get() as { t: number | null };
  return {
    frames,
    crcErrors,
    droppedFrames: Number(kvGet(db, "dropped") ?? 0),
    startedAt: g.__bhumeshBootAt ?? Date.now(),
    lastFrameAt: last.t,
  };
}

export function getSnapshot(): FieldSnapshot {
  const commands = getCommands();
  const plots = listPlots();
  const poles = listPoles();
  const weather = getWeather();
  const latest = latestReadings();
  const diagnoses = listDiagnoses();
  const farms = listFarms();
  const derived = buildSnapshot({ plots, poles, farms, weather, diagnoses, latest });

  return {
    now: Date.now(),
    plots,
    poles,
    latest,
    decisions: derived.decisions,
    alerts: derived.alerts,
    diagnoses,
    packets: listPackets(),
    weather,
    spray: derived.spray,
    farms,
    seasons: listSeasons(),
    advice: listAdvice(),
    commands,
    waterRuns: activeWaterRuns(getDb(), Date.now()),
    events: listEvents(),
    stats: stats(),
  };
}

export function resetDemo(): void {
  const db = getDb();
  db.exec(`
    DELETE FROM readings; DELETE FROM packets; DELETE FROM diagnoses; DELETE FROM events;
    DELETE FROM water_events; DELETE FROM advice; DELETE FROM seasons; DELETE FROM commands;
    DELETE FROM deterrence_events; DELETE FROM deterrence_state;
    DELETE FROM water_runs; DELETE FROM output_requests; DELETE FROM output_sequences;
    DELETE FROM plots; DELETE FROM poles; DELETE FROM farms; DELETE FROM kv;
  `);
  g.__bhumeshWeather = undefined;
  g.__bhumeshDropped = 0;
  seedIfEmpty(db);
  g.__bhumeshBootAt = Date.now();
  logEvent("reset", "Demo state reset to the seeded baseline");
  broadcast("reset", { at: Date.now() });
}
