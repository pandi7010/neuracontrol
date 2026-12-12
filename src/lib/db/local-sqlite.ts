import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Use dynamic require for built-in node:sqlite so Next.js Turbopack/Webpack never tries to bundle it.
type SqliteStatement = {
  run: (...params: unknown[]) => { changes: number; lastInsertRowid: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
};

type SqliteDb = {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
};

const globalForDb = globalThis as unknown as {
  __neuracontrolSqlite?: SqliteDb;
};

const DEFAULT_GRADES = [
  { code: "W180", name: "White Whole 180 (King)", category: "good", color: "#1d4ed8", sort_order: 1, description: "Premium extra-large white whole kernels (~180/lb)" },
  { code: "W210", name: "White Whole 210 (Jumbo)", category: "good", color: "#2563eb", sort_order: 2, description: "Large white whole kernels (~210/lb)" },
  { code: "W240", name: "White Whole 240", category: "good", color: "#3b82f6", sort_order: 3, description: "Standard large white whole kernels (~240/lb)" },
  { code: "W320", name: "White Whole 320", category: "good", color: "#0ea5e9", sort_order: 4, description: "Most common commercial white whole grade (~320/lb)" },
  { code: "W450", name: "White Whole 450", category: "good", color: "#06b6d4", sort_order: 5, description: "Smaller white whole kernels (~450/lb)" },
  { code: "SW240", name: "Scorched Whole 240", category: "good", color: "#14b8a6", sort_order: 6, description: "Lightly scorched whole kernels (~240/lb)" },
  { code: "SPLITS", name: "White Splits (S)", category: "good", color: "#10b981", sort_order: 7, description: "Cleanly split half kernels" },
  { code: "LWP", name: "Large White Pieces", category: "good", color: "#6366f1", sort_order: 8, description: "Broken pieces larger than 4.75 mm" },
  { code: "SWP", name: "Small White Pieces", category: "good", color: "#8b5cf6", sort_order: 9, description: "Broken pieces 2.36–4.75 mm" },
  { code: "BB", name: "Baby Bits", category: "good", color: "#64748b", sort_order: 10, description: "Small uniform kernel fragments" },
];

export function getSqliteDb(): SqliteDb {
  if (globalForDb.__neuracontrolSqlite) {
    return globalForDb.__neuracontrolSqlite;
  }

  const dataDir = path.join(process.cwd(), ".data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "neuracontrol.db");
  const req = eval("require") as NodeRequire;
  const { DatabaseSync } = req("node:sqlite") as {
    DatabaseSync: new (filename: string) => SqliteDb;
  };

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS machines (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      factory_name TEXT,
      location TEXT,
      operating_status TEXT NOT NULL DEFAULT 'stopped',
      software_version TEXT,
      ai_model_version TEXT,
      last_heartbeat_at TEXT,
      last_telemetry_at TEXT,
      heartbeat_interval_seconds INTEGER NOT NULL DEFAULT 20,
      offline_threshold_seconds INTEGER NOT NULL DEFAULT 90,
      is_sample INTEGER NOT NULL DEFAULT 0,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS machine_credentials (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grade_definitions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'good',
      color TEXT NOT NULL DEFAULT '#2563eb',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS production_logs (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
      event_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      interval_seconds REAL NOT NULL,
      running_seconds REAL NOT NULL,
      total_detected INTEGER NOT NULL,
      good_count INTEGER NOT NULL,
      undefined_count INTEGER NOT NULL,
      rejected_count INTEGER NOT NULL,
      grade_counts TEXT NOT NULL DEFAULT '{}',
      good_weight_kg REAL,
      undefined_weight_kg REAL,
      rejected_weight_kg REAL,
      total_weight_kg REAL,
      fps REAL NOT NULL DEFAULT 0,
      idle_seconds REAL NOT NULL DEFAULT 0,
      downtime_seconds REAL NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (machine_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS machine_heartbeats (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
      timestamp TEXT NOT NULL,
      operating_status TEXT NOT NULL,
      software_version TEXT,
      ai_model_version TEXT,
      cpu_usage_pct REAL,
      memory_usage_pct REAL,
      temperature_c REAL,
      fps REAL,
      uptime_seconds REAL,
      ip_address TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS machine_sessions (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      operating_status TEXT NOT NULL DEFAULT 'running',
      software_version TEXT,
      ai_model_version TEXT,
      total_detected INTEGER NOT NULL DEFAULT 0,
      total_weight_kg REAL NOT NULL DEFAULT 0,
      running_seconds REAL NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS machine_events (
      id TEXT PRIMARY KEY,
      machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      message TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '{}',
      occurred_at TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_pl_machine_ts ON production_logs(machine_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_pl_ts ON production_logs(timestamp);
    CREATE INDEX IF NOT EXISTS idx_hb_machine_ts ON machine_heartbeats(machine_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_ev_machine_ts ON machine_events(machine_id, occurred_at);
  `);

  const nowIso = new Date().toISOString();

  const existingThreshold = db
    .prepare("SELECT key FROM system_settings WHERE key = ?")
    .get("monitoring_thresholds");
  if (!existingThreshold) {
    db.prepare(
      "INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)"
    ).run(
      "monitoring_thresholds",
      JSON.stringify({
        heartbeat_interval_seconds: Number(process.env.HEARTBEAT_INTERVAL_SECONDS || 20),
        warning_threshold_seconds: Number(process.env.WARNING_THRESHOLD_SECONDS || 45),
        offline_threshold_seconds: Number(process.env.OFFLINE_THRESHOLD_SECONDS || 90),
      }),
      nowIso
    );
  }

  const gradeCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM grade_definitions")
    .get();
  if (Number(gradeCountRow?.cnt || 0) === 0) {
    const stmt = db.prepare(
      `INSERT INTO grade_definitions (id, code, name, category, color, sort_order, is_active, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    );
    for (const g of DEFAULT_GRADES) {
      stmt.run(
        randomUUID(),
        g.code,
        g.name,
        g.category,
        g.color,
        g.sort_order,
        g.description,
        nowIso,
        nowIso
      );
    }
  }

  globalForDb.__neuracontrolSqlite = db;
  return db;
}
