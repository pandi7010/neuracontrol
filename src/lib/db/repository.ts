import { randomUUID } from "node:crypto";
import { resolveDateRange } from "@/lib/date-range";
import { emitRealtimeChange } from "@/lib/realtime-bus";
import {
  extractKeyPrefix,
  generateMachineId,
  generateRawApiKey,
  hashApiKey,
} from "@/lib/security";
import { DEFAULT_THRESHOLDS } from "@/lib/status";
import type {
  DashboardPayload,
  DatePreset,
  GradeCategory,
  GradeDefinition,
  MachineCredentialMetadata,
  MachineDetailPayload,
  MachineEventRecord,
  MachineHeartbeatRecord,
  MachineRecord,
  MachineSessionRecord,
  MonitoringThresholds,
  OperatingStatus,
  ProductionLogRecord,
} from "@/lib/types";
import {
  aggregateGradeBreakdown,
  aggregateLogsByGranularity,
  buildDashboardKpis,
  buildMachineSummaries,
  round4,
  type BucketGranularity,
  type TimeBucketRow,
} from "./aggregation";
import { getSqliteDb } from "./local-sqlite";
import { getSupabaseAdminClient, isSupabaseServerConfigured } from "./supabase";

export class DuplicateEventError extends Error {
  constructor(message = "Duplicate event_id for this machine") {
    super(message);
    this.name = "DuplicateEventError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "Resource not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message = "Conflict") {
    super(message);
    this.name = "ConflictError";
  }
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function toKg(val: unknown): number | null {
  return val === null || val === undefined ? null : Number(val);
}

function normalizeMachineRow(row: Record<string, unknown>): MachineRecord {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    name: String(row.name),
    factory_name: row.factory_name ? String(row.factory_name) : null,
    location: row.location ? String(row.location) : null,
    operating_status: String(row.operating_status || "stopped") as OperatingStatus,
    software_version: row.software_version ? String(row.software_version) : null,
    ai_model_version: row.ai_model_version ? String(row.ai_model_version) : null,
    last_heartbeat_at: row.last_heartbeat_at ? String(row.last_heartbeat_at) : null,
    last_telemetry_at: row.last_telemetry_at ? String(row.last_telemetry_at) : null,
    heartbeat_interval_seconds: Number(row.heartbeat_interval_seconds || 20),
    offline_threshold_seconds: Number(row.offline_threshold_seconds || 90),
    is_sample: Boolean(row.is_sample),
    metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function normalizeCredentialRow(row: Record<string, unknown>): MachineCredentialMetadata {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    key_prefix: String(row.key_prefix),
    is_active: Boolean(row.is_active),
    last_used_at: row.last_used_at ? String(row.last_used_at) : null,
    revoked_at: row.revoked_at ? String(row.revoked_at) : null,
    created_at: String(row.created_at),
  };
}

function normalizeGradeRow(row: Record<string, unknown>): GradeDefinition {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    category: String(row.category || "good") as GradeCategory,
    color: String(row.color || "#2563eb"),
    sort_order: Number(row.sort_order ?? 0),
    is_active: Boolean(row.is_active),
    description: row.description ? String(row.description) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function normalizeLogRow(row: Record<string, unknown>): ProductionLogRecord {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    event_id: String(row.event_id),
    timestamp: String(row.timestamp),
    interval_seconds: Number(row.interval_seconds),
    running_seconds: Number(row.running_seconds),
    total_detected: Number(row.total_detected),
    good_count: Number(row.good_count),
    undefined_count: Number(row.undefined_count),
    rejected_count: Number(row.rejected_count),
    grade_counts: parseJson<Record<string, number>>(row.grade_counts, {}),
    good_weight_kg: toKg(row.good_weight_kg),
    undefined_weight_kg: toKg(row.undefined_weight_kg),
    rejected_weight_kg: toKg(row.rejected_weight_kg),
    total_weight_kg: toKg(row.total_weight_kg),
    fps: Number(row.fps || 0),
    idle_seconds: Number(row.idle_seconds || 0),
    downtime_seconds: Number(row.downtime_seconds || 0),
    is_sample: Boolean(row.is_sample),
    created_at: String(row.created_at),
  };
}

function normalizeHeartbeatRow(row: Record<string, unknown>): MachineHeartbeatRecord {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    timestamp: String(row.timestamp),
    operating_status: String(row.operating_status) as OperatingStatus,
    software_version: row.software_version ? String(row.software_version) : null,
    ai_model_version: row.ai_model_version ? String(row.ai_model_version) : null,
    cpu_usage_pct: row.cpu_usage_pct !== null && row.cpu_usage_pct !== undefined ? Number(row.cpu_usage_pct) : null,
    memory_usage_pct:
      row.memory_usage_pct !== null && row.memory_usage_pct !== undefined ? Number(row.memory_usage_pct) : null,
    temperature_c: row.temperature_c !== null && row.temperature_c !== undefined ? Number(row.temperature_c) : null,
    fps: row.fps !== null && row.fps !== undefined ? Number(row.fps) : null,
    uptime_seconds:
      row.uptime_seconds !== null && row.uptime_seconds !== undefined ? Number(row.uptime_seconds) : null,
    ip_address: row.ip_address ? String(row.ip_address) : null,
    payload: parseJson<Record<string, unknown>>(row.payload, {}),
    is_sample: Boolean(row.is_sample),
    created_at: String(row.created_at),
  };
}

function normalizeSessionRow(row: Record<string, unknown>): MachineSessionRecord {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    started_at: String(row.started_at),
    ended_at: row.ended_at ? String(row.ended_at) : null,
    status: String(row.status) as "active" | "ended" | "interrupted",
    operating_status: String(row.operating_status) as OperatingStatus,
    software_version: row.software_version ? String(row.software_version) : null,
    ai_model_version: row.ai_model_version ? String(row.ai_model_version) : null,
    total_detected: Number(row.total_detected || 0),
    total_weight_kg: Number(row.total_weight_kg || 0),
    running_seconds: Number(row.running_seconds || 0),
    is_sample: Boolean(row.is_sample),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function normalizeEventRow(row: Record<string, unknown>): MachineEventRecord {
  return {
    id: String(row.id),
    machine_id: String(row.machine_id),
    event_type: String(row.event_type),
    severity: String(row.severity || "info") as "info" | "warning" | "error" | "critical",
    message: String(row.message),
    details: parseJson<Record<string, unknown>>(row.details, {}),
    occurred_at: String(row.occurred_at),
    is_sample: Boolean(row.is_sample),
  };
}

export function getActiveBackendName(): "supabase" | "local-sqlite" {
  return isSupabaseServerConfigured() ? "supabase" : "local-sqlite";
}

export async function getMonitoringThresholds(): Promise<MonitoringThresholds> {
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", "monitoring_thresholds")
      .maybeSingle();
    if (data?.value) {
      const val = parseJson<Partial<MonitoringThresholds>>(data.value, {});
      return {
        heartbeat_interval_seconds: val.heartbeat_interval_seconds ?? DEFAULT_THRESHOLDS.heartbeat_interval_seconds,
        warning_threshold_seconds: val.warning_threshold_seconds ?? DEFAULT_THRESHOLDS.warning_threshold_seconds,
        offline_threshold_seconds: val.offline_threshold_seconds ?? DEFAULT_THRESHOLDS.offline_threshold_seconds,
      };
    }
    return DEFAULT_THRESHOLDS;
  }

  const db = getSqliteDb();
  const row = db
    .prepare("SELECT value FROM system_settings WHERE key = ?")
    .get("monitoring_thresholds");
  if (row?.value) {
    const val = parseJson<Partial<MonitoringThresholds>>(row.value, {});
    return {
      heartbeat_interval_seconds: val.heartbeat_interval_seconds ?? DEFAULT_THRESHOLDS.heartbeat_interval_seconds,
      warning_threshold_seconds: val.warning_threshold_seconds ?? DEFAULT_THRESHOLDS.warning_threshold_seconds,
      offline_threshold_seconds: val.offline_threshold_seconds ?? DEFAULT_THRESHOLDS.offline_threshold_seconds,
    };
  }
  return DEFAULT_THRESHOLDS;
}

export async function updateMonitoringThresholds(
  input: MonitoringThresholds
): Promise<MonitoringThresholds> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { error } = await supabase
      .from("system_settings")
      .upsert({ key: "monitoring_thresholds", value: input, updated_at: nowIso });
    if (error) throw new Error(error.message);
  } else {
    const db = getSqliteDb();
    db.prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run("monitoring_thresholds", JSON.stringify(input), nowIso);
  }
  emitRealtimeChange({ type: "settings", timestamp: nowIso });
  return input;
}

export async function listGrades(includeInactive = true): Promise<GradeDefinition[]> {
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    let q = supabase
      .from("grade_definitions")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true });
    if (!includeInactive) {
      q = q.eq("is_active", true);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => normalizeGradeRow(r as Record<string, unknown>));
  }

  const db = getSqliteDb();
  const sql = includeInactive
    ? "SELECT * FROM grade_definitions ORDER BY sort_order ASC, code ASC"
    : "SELECT * FROM grade_definitions WHERE is_active = 1 ORDER BY sort_order ASC, code ASC";
  return db.prepare(sql).all().map(normalizeGradeRow);
}

export async function createGrade(input: {
  code: string;
  name: string;
  category: GradeCategory;
  color: string;
  sort_order: number;
  description?: string | null;
}): Promise<GradeDefinition> {
  const code = input.code.trim().toUpperCase();
  const nowIso = new Date().toISOString();

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("grade_definitions")
      .insert({
        code,
        name: input.name.trim(),
        category: input.category,
        color: input.color,
        sort_order: input.sort_order,
        is_active: true,
        description: input.description?.trim() || null,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "23505") throw new ConflictError(`Grade code ${code} already exists`);
      throw new Error(error.message);
    }
    emitRealtimeChange({ type: "grade", timestamp: nowIso });
    return normalizeGradeRow(data as Record<string, unknown>);
  }

  const db = getSqliteDb();
  const existing = db.prepare("SELECT id FROM grade_definitions WHERE code = ?").get(code);
  if (existing) throw new ConflictError(`Grade code ${code} already exists`);

  const id = randomUUID();
  db.prepare(
    `INSERT INTO grade_definitions (id, code, name, category, color, sort_order, is_active, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(
    id,
    code,
    input.name.trim(),
    input.category,
    input.color,
    input.sort_order,
    input.description?.trim() || null,
    nowIso,
    nowIso
  );

  emitRealtimeChange({ type: "grade", timestamp: nowIso });
  const row = db.prepare("SELECT * FROM grade_definitions WHERE id = ?").get(id)!;
  return normalizeGradeRow(row);
}

export async function updateGrade(
  id: string,
  patch: Partial<{
    name: string;
    category: GradeCategory;
    color: string;
    sort_order: number;
    is_active: boolean;
    description: string | null;
  }>
): Promise<GradeDefinition> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("grade_definitions")
      .update({ ...patch, updated_at: nowIso })
      .eq("id", id)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new NotFoundError("Grade not found");
    emitRealtimeChange({ type: "grade", timestamp: nowIso });
    return normalizeGradeRow(data as Record<string, unknown>);
  }

  const db = getSqliteDb();
  const existing = db.prepare("SELECT * FROM grade_definitions WHERE id = ?").get(id);
  if (!existing) throw new NotFoundError("Grade not found");

  db.prepare(
    `UPDATE grade_definitions
     SET name = ?, category = ?, color = ?, sort_order = ?, is_active = ?, description = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    patch.name !== undefined ? patch.name.trim() : existing.name,
    patch.category !== undefined ? patch.category : existing.category,
    patch.color !== undefined ? patch.color : existing.color,
    patch.sort_order !== undefined ? patch.sort_order : existing.sort_order,
    patch.is_active !== undefined ? (patch.is_active ? 1 : 0) : existing.is_active,
    patch.description !== undefined ? patch.description : existing.description,
    nowIso,
    id
  );
  emitRealtimeChange({ type: "grade", timestamp: nowIso });
  return normalizeGradeRow(db.prepare("SELECT * FROM grade_definitions WHERE id = ?").get(id)!);
}

export async function deleteGrade(id: string): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.from("grade_definitions").delete().eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const db = getSqliteDb();
    const res = db.prepare("DELETE FROM grade_definitions WHERE id = ?").run(id);
    if (res.changes === 0) throw new NotFoundError("Grade not found");
  }
  emitRealtimeChange({ type: "grade", timestamp: nowIso });
}

async function logMachineEvent(
  machineId: string,
  eventType: string,
  severity: "info" | "warning" | "error" | "critical",
  message: string,
  details: Record<string, unknown> = {},
  isSample = false
): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    await supabase.from("machine_events").insert({
      machine_id: machineId,
      event_type: eventType,
      severity,
      message,
      details,
      occurred_at: nowIso,
      is_sample: isSample,
    });
  } else {
    const db = getSqliteDb();
    db.prepare(
      `INSERT INTO machine_events (id, machine_id, event_type, severity, message, details, occurred_at, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomUUID(),
      machineId,
      eventType,
      severity,
      message,
      JSON.stringify(details),
      nowIso,
      isSample ? 1 : 0
    );
  }
}

export async function registerMachine(input: {
  name: string;
  factory_name?: string | null;
  location?: string | null;
}): Promise<{
  machine: MachineRecord;
  apiKey: string;
  keyPrefix: string;
}> {
  const nowIso = new Date().toISOString();
  const thresholds = await getMonitoringThresholds();
  const machineId = generateMachineId();
  const rawApiKey = generateRawApiKey();
  const keyHash = hashApiKey(rawApiKey);
  const keyPrefix = extractKeyPrefix(rawApiKey);

  let machine: MachineRecord;

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data: mData, error: mErr } = await supabase
      .from("machines")
      .insert({
        machine_id: machineId,
        name: input.name.trim(),
        factory_name: input.factory_name?.trim() || null,
        location: input.location?.trim() || null,
        operating_status: "stopped",
        heartbeat_interval_seconds: thresholds.heartbeat_interval_seconds,
        offline_threshold_seconds: thresholds.offline_threshold_seconds,
        is_sample: false,
      })
      .select()
      .single();

    if (mErr) throw new Error(mErr.message);

    const { error: cErr } = await supabase.from("machine_credentials").insert({
      machine_id: machineId,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      is_active: true,
    });

    if (cErr) {
      await supabase.from("machines").delete().eq("machine_id", machineId);
      throw new Error(cErr.message);
    }

    machine = normalizeMachineRow(mData as Record<string, unknown>);
  } else {
    const db = getSqliteDb();
    const id = randomUUID();
    db.prepare(
      `INSERT INTO machines (
        id, machine_id, name, factory_name, location, operating_status,
        heartbeat_interval_seconds, offline_threshold_seconds, is_sample, metadata, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'stopped', ?, ?, 0, '{}', ?, ?)`
    ).run(
      id,
      machineId,
      input.name.trim(),
      input.factory_name?.trim() || null,
      input.location?.trim() || null,
      thresholds.heartbeat_interval_seconds,
      thresholds.offline_threshold_seconds,
      nowIso,
      nowIso
    );

    db.prepare(
      `INSERT INTO machine_credentials (id, machine_id, key_prefix, key_hash, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    ).run(randomUUID(), machineId, keyPrefix, keyHash, nowIso);

    machine = normalizeMachineRow(db.prepare("SELECT * FROM machines WHERE id = ?").get(id)!);
  }

  await logMachineEvent(
    machineId,
    "machine_registered",
    "info",
    `Machine ${machine.name} (${machineId}) registered and initial API key issued (${keyPrefix}...).`,
    { factory_name: machine.factory_name, location: machine.location, key_prefix: keyPrefix }
  );

  emitRealtimeChange({ type: "machine", machine_id: machineId, timestamp: nowIso });
  return { machine, apiKey: rawApiKey, keyPrefix };
}

export async function regenerateMachineApiKey(machineId: string): Promise<{
  machine: MachineRecord;
  apiKey: string;
  keyPrefix: string;
}> {
  const nowIso = new Date().toISOString();
  const rawApiKey = generateRawApiKey();
  const keyHash = hashApiKey(rawApiKey);
  const keyPrefix = extractKeyPrefix(rawApiKey);

  let machine: MachineRecord;

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data: mData, error: mErr } = await supabase
      .from("machines")
      .select("*")
      .eq("machine_id", machineId)
      .maybeSingle();
    if (mErr) throw new Error(mErr.message);
    if (!mData) throw new NotFoundError(`Machine ${machineId} not found`);

    await supabase
      .from("machine_credentials")
      .update({ is_active: false, revoked_at: nowIso })
      .eq("machine_id", machineId)
      .eq("is_active", true);

    const { error: insErr } = await supabase.from("machine_credentials").insert({
      machine_id: machineId,
      key_prefix: keyPrefix,
      key_hash: keyHash,
      is_active: true,
    });
    if (insErr) throw new Error(insErr.message);

    machine = normalizeMachineRow(mData as Record<string, unknown>);
  } else {
    const db = getSqliteDb();
    const mRow = db.prepare("SELECT * FROM machines WHERE machine_id = ?").get(machineId);
    if (!mRow) throw new NotFoundError(`Machine ${machineId} not found`);

    db.prepare(
      `UPDATE machine_credentials SET is_active = 0, revoked_at = ? WHERE machine_id = ? AND is_active = 1`
    ).run(nowIso, machineId);

    db.prepare(
      `INSERT INTO machine_credentials (id, machine_id, key_prefix, key_hash, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    ).run(randomUUID(), machineId, keyPrefix, keyHash, nowIso);

    machine = normalizeMachineRow(mRow);
  }

  await logMachineEvent(
    machineId,
    "api_key_regenerated",
    "warning",
    `API key regenerated for ${machine.name}; previous active keys revoked. New prefix: ${keyPrefix}...`,
    { key_prefix: keyPrefix },
    machine.is_sample
  );

  emitRealtimeChange({ type: "machine", machine_id: machineId, timestamp: nowIso });
  return { machine, apiKey: rawApiKey, keyPrefix };
}

export async function revokeMachineApiKey(machineId: string, credentialId?: string): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data: mData } = await supabase
      .from("machines")
      .select("machine_id, name, is_sample")
      .eq("machine_id", machineId)
      .maybeSingle();
    if (!mData) throw new NotFoundError(`Machine ${machineId} not found`);

    let q = supabase
      .from("machine_credentials")
      .update({ is_active: false, revoked_at: nowIso })
      .eq("machine_id", machineId)
      .eq("is_active", true);
    if (credentialId) q = q.eq("id", credentialId);
    const { error } = await q;
    if (error) throw new Error(error.message);

    await logMachineEvent(
      machineId,
      "api_key_revoked",
      "warning",
      `API key revoked for ${mData.name}.`,
      { credential_id: credentialId ?? "all_active" },
      Boolean(mData.is_sample)
    );
  } else {
    const db = getSqliteDb();
    const mRow = db.prepare("SELECT * FROM machines WHERE machine_id = ?").get(machineId);
    if (!mRow) throw new NotFoundError(`Machine ${machineId} not found`);

    if (credentialId) {
      db.prepare(
        `UPDATE machine_credentials SET is_active = 0, revoked_at = ? WHERE machine_id = ? AND id = ?`
      ).run(nowIso, machineId, credentialId);
    } else {
      db.prepare(
        `UPDATE machine_credentials SET is_active = 0, revoked_at = ? WHERE machine_id = ? AND is_active = 1`
      ).run(nowIso, machineId);
    }

    await logMachineEvent(
      machineId,
      "api_key_revoked",
      "warning",
      `API key revoked for ${String(mRow.name)}.`,
      { credential_id: credentialId ?? "all_active" },
      Boolean(mRow.is_sample)
    );
  }

  emitRealtimeChange({ type: "machine", machine_id: machineId, timestamp: nowIso });
}

export async function authenticateMachineByApiKey(rawApiKey: string): Promise<{
  machine: MachineRecord;
  credential: MachineCredentialMetadata;
} | null> {
  const keyHash = hashApiKey(rawApiKey);
  const nowIso = new Date().toISOString();

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data: credData, error } = await supabase
      .from("machine_credentials")
      .select("*")
      .eq("key_hash", keyHash)
      .eq("is_active", true)
      .is("revoked_at", null)
      .maybeSingle();

    if (error || !credData) return null;

    const { data: mData } = await supabase
      .from("machines")
      .select("*")
      .eq("machine_id", credData.machine_id)
      .maybeSingle();
    if (!mData) return null;

    await supabase
      .from("machine_credentials")
      .update({ last_used_at: nowIso })
      .eq("id", credData.id);

    return {
      machine: normalizeMachineRow(mData as Record<string, unknown>),
      credential: normalizeCredentialRow(credData as Record<string, unknown>),
    };
  }

  const db = getSqliteDb();
  const credRow = db
    .prepare(
      `SELECT * FROM machine_credentials WHERE key_hash = ? AND is_active = 1 AND revoked_at IS NULL`
    )
    .get(keyHash);
  if (!credRow) return null;

  const mRow = db
    .prepare("SELECT * FROM machines WHERE machine_id = ?")
    .get(String(credRow.machine_id));
  if (!mRow) return null;

  db.prepare("UPDATE machine_credentials SET last_used_at = ? WHERE id = ?").run(
    nowIso,
    String(credRow.id)
  );

  return {
    machine: normalizeMachineRow(mRow),
    credential: normalizeCredentialRow(credRow),
  };
}

export async function recordHeartbeat(input: {
  machine: MachineRecord;
  timestamp: string;
  operating_status: OperatingStatus;
  software_version?: string | null;
  ai_model_version?: string | null;
  cpu_usage_pct?: number | null;
  memory_usage_pct?: number | null;
  temperature_c?: number | null;
  fps?: number | null;
  uptime_seconds?: number | null;
  ip_address?: string | null;
  payload?: Record<string, unknown>;
}): Promise<{ heartbeat: MachineHeartbeatRecord; machine: MachineRecord }> {
  const nowIso = new Date().toISOString();
  const tsIso = new Date(input.timestamp).toISOString();
  const { machine } = input;
  const previousStatus = machine.operating_status;
  const swVer = input.software_version ?? machine.software_version;
  const aiVer = input.ai_model_version ?? machine.ai_model_version;

  let heartbeat: MachineHeartbeatRecord;
  let updatedMachine: MachineRecord;

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data: hbData, error: hbErr } = await supabase
      .from("machine_heartbeats")
      .insert({
        machine_id: machine.machine_id,
        timestamp: tsIso,
        operating_status: input.operating_status,
        software_version: swVer,
        ai_model_version: aiVer,
        cpu_usage_pct: input.cpu_usage_pct ?? null,
        memory_usage_pct: input.memory_usage_pct ?? null,
        temperature_c: input.temperature_c ?? null,
        fps: input.fps ?? null,
        uptime_seconds: input.uptime_seconds ?? null,
        ip_address: input.ip_address ?? null,
        payload: input.payload ?? {},
        is_sample: machine.is_sample,
      })
      .select()
      .single();
    if (hbErr) throw new Error(hbErr.message);

    const { data: mData, error: mErr } = await supabase
      .from("machines")
      .update({
        operating_status: input.operating_status,
        software_version: swVer,
        ai_model_version: aiVer,
        last_heartbeat_at: tsIso,
        updated_at: nowIso,
      })
      .eq("machine_id", machine.machine_id)
      .select()
      .single();
    if (mErr) throw new Error(mErr.message);

    // Session lifecycle tracking
    const { data: activeSession } = await supabase
      .from("machine_sessions")
      .select("*")
      .eq("machine_id", machine.machine_id)
      .eq("status", "active")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (input.operating_status === "running") {
      if (!activeSession) {
        await supabase.from("machine_sessions").insert({
          machine_id: machine.machine_id,
          started_at: tsIso,
          status: "active",
          operating_status: "running",
          software_version: swVer,
          ai_model_version: aiVer,
          is_sample: machine.is_sample,
        });
      }
    } else if (activeSession && input.operating_status === "stopped") {
      await supabase
        .from("machine_sessions")
        .update({ status: "ended", ended_at: tsIso, operating_status: "stopped" })
        .eq("id", activeSession.id);
    }

    heartbeat = normalizeHeartbeatRow(hbData as Record<string, unknown>);
    updatedMachine = normalizeMachineRow(mData as Record<string, unknown>);
  } else {
    const db = getSqliteDb();
    const hbId = randomUUID();
    db.prepare(
      `INSERT INTO machine_heartbeats (
        id, machine_id, timestamp, operating_status, software_version, ai_model_version,
        cpu_usage_pct, memory_usage_pct, temperature_c, fps, uptime_seconds, ip_address, payload, is_sample, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      hbId,
      machine.machine_id,
      tsIso,
      input.operating_status,
      swVer,
      aiVer,
      input.cpu_usage_pct ?? null,
      input.memory_usage_pct ?? null,
      input.temperature_c ?? null,
      input.fps ?? null,
      input.uptime_seconds ?? null,
      input.ip_address ?? null,
      JSON.stringify(input.payload ?? {}),
      machine.is_sample ? 1 : 0,
      nowIso
    );

    db.prepare(
      `UPDATE machines
       SET operating_status = ?, software_version = ?, ai_model_version = ?, last_heartbeat_at = ?, updated_at = ?
       WHERE machine_id = ?`
    ).run(input.operating_status, swVer, aiVer, tsIso, nowIso, machine.machine_id);

    const activeSession = db
      .prepare(
        `SELECT * FROM machine_sessions WHERE machine_id = ? AND status = 'active' ORDER BY started_at DESC LIMIT 1`
      )
      .get(machine.machine_id);

    if (input.operating_status === "running") {
      if (!activeSession) {
        db.prepare(
          `INSERT INTO machine_sessions (
            id, machine_id, started_at, status, operating_status, software_version, ai_model_version, is_sample, created_at, updated_at
          ) VALUES (?, ?, ?, 'active', 'running', ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(),
          machine.machine_id,
          tsIso,
          swVer,
          aiVer,
          machine.is_sample ? 1 : 0,
          nowIso,
          nowIso
        );
      }
    } else if (activeSession && input.operating_status === "stopped") {
      db.prepare(
        `UPDATE machine_sessions SET status = 'ended', ended_at = ?, operating_status = 'stopped', updated_at = ? WHERE id = ?`
      ).run(tsIso, nowIso, String(activeSession.id));
    }

    heartbeat = normalizeHeartbeatRow(
      db.prepare("SELECT * FROM machine_heartbeats WHERE id = ?").get(hbId)!
    );
    updatedMachine = normalizeMachineRow(
      db.prepare("SELECT * FROM machines WHERE machine_id = ?").get(machine.machine_id)!
    );
  }

  if (previousStatus !== input.operating_status) {
    const severity =
      input.operating_status === "error"
        ? "error"
        : input.operating_status === "warning"
          ? "warning"
          : "info";
    await logMachineEvent(
      machine.machine_id,
      "status_changed",
      severity,
      `Operating status changed from ${previousStatus} to ${input.operating_status}.`,
      { from: previousStatus, to: input.operating_status },
      machine.is_sample
    );
  }

  emitRealtimeChange({
    type: "heartbeat",
    machine_id: machine.machine_id,
    timestamp: nowIso,
  });

  return { heartbeat, machine: updatedMachine };
}

export async function recordTelemetry(input: {
  machine: MachineRecord;
  event_id: string;
  timestamp: string;
  interval_seconds: number;
  running_seconds: number;
  total_detected: number;
  good_count: number;
  undefined_count: number;
  rejected_count: number;
  grade_counts: Record<string, number>;
  good_weight_kg: number | null;
  undefined_weight_kg: number | null;
  rejected_weight_kg: number | null;
  total_weight_kg: number | null;
  idle_seconds: number;
  downtime_seconds: number;
  fps: number;
  operating_status?: OperatingStatus;
}): Promise<ProductionLogRecord> {
  const nowIso = new Date().toISOString();
  const tsIso = new Date(input.timestamp).toISOString();
  const { machine } = input;

  let logRecord: ProductionLogRecord;
  // A queued report that arrives after an outage must not overwrite the machine's newer status.
  const isCurrent = !machine.last_heartbeat_at || Date.parse(tsIso) >= Date.parse(machine.last_heartbeat_at);
  const newStatus = isCurrent ? input.operating_status : undefined;

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("production_logs")
      .insert({
        machine_id: machine.machine_id,
        event_id: input.event_id,
        timestamp: tsIso,
        interval_seconds: input.interval_seconds,
        running_seconds: input.running_seconds,
        total_detected: input.total_detected,
        good_count: input.good_count,
        undefined_count: input.undefined_count,
        rejected_count: input.rejected_count,
        grade_counts: input.grade_counts,
        good_weight_kg: input.good_weight_kg,
        undefined_weight_kg: input.undefined_weight_kg,
        rejected_weight_kg: input.rejected_weight_kg,
        total_weight_kg: input.total_weight_kg,
        fps: input.fps,
        idle_seconds: input.idle_seconds,
        downtime_seconds: input.downtime_seconds,
        is_sample: machine.is_sample,
      })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new DuplicateEventError(
          `Duplicate event_id '${input.event_id}' for machine ${machine.machine_id}`
        );
      }
      throw new Error(error.message);
    }

    const machinePatch: Record<string, unknown> = {
      last_telemetry_at: tsIso,
      updated_at: nowIso,
    };
    if (newStatus) {
      machinePatch.operating_status = newStatus;
    }
    await supabase
      .from("machines")
      .update(machinePatch)
      .eq("machine_id", machine.machine_id);

    const { data: activeSession } = await supabase
      .from("machine_sessions")
      .select("*")
      .eq("machine_id", machine.machine_id)
      .eq("status", "active")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeSession) {
      await supabase
        .from("machine_sessions")
        .update({
          total_detected: Number(activeSession.total_detected || 0) + input.total_detected,
          total_weight_kg: round4(Number(activeSession.total_weight_kg || 0) + (input.total_weight_kg ?? 0)),
          running_seconds: Number(activeSession.running_seconds || 0) + input.running_seconds,
          updated_at: nowIso,
        })
        .eq("id", activeSession.id);
    }

    logRecord = normalizeLogRow(data as Record<string, unknown>);
  } else {
    const db = getSqliteDb();
    const existing = db
      .prepare("SELECT id FROM production_logs WHERE machine_id = ? AND event_id = ?")
      .get(machine.machine_id, input.event_id);
    if (existing) {
      throw new DuplicateEventError(
        `Duplicate event_id '${input.event_id}' for machine ${machine.machine_id}`
      );
    }

    const logId = randomUUID();
    db.prepare(
      `INSERT INTO production_logs (
        id, machine_id, event_id, timestamp, interval_seconds, running_seconds,
        total_detected, good_count, undefined_count, rejected_count, grade_counts,
        good_weight_kg, undefined_weight_kg, rejected_weight_kg, total_weight_kg, fps, is_sample, created_at, idle_seconds, downtime_seconds
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      logId,
      machine.machine_id,
      input.event_id,
      tsIso,
      input.interval_seconds,
      input.running_seconds,
      input.total_detected,
      input.good_count,
      input.undefined_count,
      input.rejected_count,
      JSON.stringify(input.grade_counts),
      input.good_weight_kg,
      input.undefined_weight_kg,
      input.rejected_weight_kg,
      input.total_weight_kg,
      input.fps,
      machine.is_sample ? 1 : 0,
      nowIso,
      input.idle_seconds,
      input.downtime_seconds
    );

    if (newStatus) {
      db.prepare(
        `UPDATE machines SET last_telemetry_at = ?, operating_status = ?, updated_at = ? WHERE machine_id = ?`
      ).run(tsIso, newStatus, nowIso, machine.machine_id);
    } else {
      db.prepare(
        `UPDATE machines SET last_telemetry_at = ?, updated_at = ? WHERE machine_id = ?`
      ).run(tsIso, nowIso, machine.machine_id);
    }

    const activeSession = db
      .prepare(
        `SELECT * FROM machine_sessions WHERE machine_id = ? AND status = 'active' ORDER BY started_at DESC LIMIT 1`
      )
      .get(machine.machine_id);

    if (activeSession) {
      db.prepare(
        `UPDATE machine_sessions
         SET total_detected = total_detected + ?, total_weight_kg = total_weight_kg + ?, running_seconds = running_seconds + ?, updated_at = ?
         WHERE id = ?`
      ).run(
        input.total_detected,
        input.total_weight_kg ?? 0,
        input.running_seconds,
        nowIso,
        String(activeSession.id)
      );
    }

    logRecord = normalizeLogRow(
      db.prepare("SELECT * FROM production_logs WHERE id = ?").get(logId)!
    );
  }

  emitRealtimeChange({
    type: "telemetry",
    machine_id: machine.machine_id,
    timestamp: nowIso,
  });

  return logRecord;
}

async function fetchMachinesAndCredentials(includeSample: boolean, machineId?: string) {
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    let mQ = supabase.from("machines").select("*").order("created_at", { ascending: false });
    if (machineId) mQ = mQ.eq("machine_id", machineId);
    else if (!includeSample) mQ = mQ.eq("is_sample", false);

    let cQ = supabase
      .from("machine_credentials")
      .select("id, machine_id, key_prefix, is_active, last_used_at, revoked_at, created_at")
      .order("created_at", { ascending: false });
    if (machineId) cQ = cQ.eq("machine_id", machineId);

    const { data: sampleCheck } = await supabase
      .from("machines")
      .select("id")
      .eq("is_sample", true)
      .limit(1);

    const [mRes, cRes] = await Promise.all([mQ, cQ]);
    if (mRes.error) throw new Error(mRes.error.message);
    if (cRes.error) throw new Error(cRes.error.message);

    return {
      machines: (mRes.data ?? []).map((r) => normalizeMachineRow(r as Record<string, unknown>)),
      credentials: (cRes.data ?? []).map((r) => normalizeCredentialRow(r as Record<string, unknown>)),
      hasSampleData: (sampleCheck ?? []).length > 0,
    };
  }

  const db = getSqliteDb();
  const machinesRows = machineId
    ? db.prepare("SELECT * FROM machines WHERE machine_id = ?").all(machineId)
    : includeSample
      ? db.prepare("SELECT * FROM machines ORDER BY created_at DESC").all()
      : db.prepare("SELECT * FROM machines WHERE is_sample = 0 ORDER BY created_at DESC").all();

  const credRows = machineId
    ? db
        .prepare(
          "SELECT id, machine_id, key_prefix, is_active, last_used_at, revoked_at, created_at FROM machine_credentials WHERE machine_id = ? ORDER BY created_at DESC"
        )
        .all(machineId)
    : db
        .prepare(
          "SELECT id, machine_id, key_prefix, is_active, last_used_at, revoked_at, created_at FROM machine_credentials ORDER BY created_at DESC"
        )
        .all();

  const sampleRow = db.prepare("SELECT id FROM machines WHERE is_sample = 1 LIMIT 1").get();

  return {
    machines: machinesRows.map(normalizeMachineRow),
    credentials: credRows.map(normalizeCredentialRow),
    hasSampleData: Boolean(sampleRow),
  };
}

async function fetchLogsInRange(
  fromIso: string,
  toIso: string,
  includeSample: boolean,
  machineId?: string
): Promise<ProductionLogRecord[]> {
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    // Supabase returns at most 1000 rows per request: read page by page.
    const PAGE = 1000;
    const rows: Record<string, unknown>[] = [];
    for (let start = 0; ; start += PAGE) {
      let q = supabase
        .from("production_logs")
        .select("*")
        .gte("timestamp", fromIso)
        .lte("timestamp", toIso)
        .order("timestamp", { ascending: true })
        .order("id", { ascending: true })
        .range(start, start + PAGE - 1);
      if (machineId) q = q.eq("machine_id", machineId);
      else if (!includeSample) q = q.eq("is_sample", false);

      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const page = (data ?? []) as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows.map(normalizeLogRow);
  }

  const db = getSqliteDb();
  let sql = "SELECT * FROM production_logs WHERE timestamp >= ? AND timestamp <= ?";
  const params: unknown[] = [fromIso, toIso];
  if (machineId) {
    sql += " AND machine_id = ?";
    params.push(machineId);
  } else if (!includeSample) {
    sql += " AND is_sample = 0";
  }
  sql += " ORDER BY timestamp ASC";
  return db.prepare(sql).all(...params).map(normalizeLogRow);
}

export async function getDashboardData(params: {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  includeSample?: boolean;
}): Promise<DashboardPayload> {
  const includeSample = Boolean(params.includeSample);
  const range = resolveDateRange(params.preset, params.from, params.to);
  const [thresholds, grades, { machines, credentials, hasSampleData }, logs] = await Promise.all([
    getMonitoringThresholds(),
    listGrades(true),
    fetchMachinesAndCredentials(includeSample),
    fetchLogsInRange(range.from, range.to, includeSample),
  ]);

  const summaries = buildMachineSummaries(
    machines,
    logs,
    credentials,
    thresholds
  );
  const kpis = buildDashboardKpis(summaries);
  const hourlyTrend = aggregateLogsByGranularity(logs, "hourly").map((b) => ({
    bucket: b.bucket,
    label: b.label,
    total_detected: b.total_detected,
    good_count: b.good_count,
    undefined_count: b.undefined_count,
    rejected_count: b.rejected_count,
    total_weight_kg: b.total_weight_kg,
    running_hours: b.running_hours,
  }));

  let recentEvents: MachineEventRecord[] = [];
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    let eQ = supabase
      .from("machine_events")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(25);
    if (!includeSample) eQ = eQ.eq("is_sample", false);
    const { data } = await eQ;
    recentEvents = (data ?? []).map((r) => normalizeEventRow(r as Record<string, unknown>));
  } else {
    const db = getSqliteDb();
    const sql = includeSample
      ? "SELECT * FROM machine_events ORDER BY occurred_at DESC LIMIT 25"
      : "SELECT * FROM machine_events WHERE is_sample = 0 ORDER BY occurred_at DESC LIMIT 25";
    recentEvents = db.prepare(sql).all().map(normalizeEventRow);
  }

  return {
    backend: getActiveBackendName(),
    thresholds,
    dateRange: {
      preset: range.preset as DatePreset,
      from: range.from,
      to: range.to,
      label: range.label,
    },
    kpis,
    machines: summaries,
    grades,
    recentEvents,
    hourlyTrend,
    includeSample,
    hasSampleData,
  };
}

export async function getMachineDetailData(
  machineId: string,
  params: { preset?: string | null; from?: string | null; to?: string | null }
): Promise<MachineDetailPayload> {
  const range = resolveDateRange(params.preset, params.from, params.to);
  const [thresholds, grades, { machines, credentials }, logs] = await Promise.all([
    getMonitoringThresholds(),
    listGrades(true),
    fetchMachinesAndCredentials(true, machineId),
    fetchLogsInRange(range.from, range.to, true, machineId),
  ]);

  if (machines.length === 0) {
    throw new NotFoundError(`Machine ${machineId} not found`);
  }

  const summaries = buildMachineSummaries(
    machines,
    logs,
    credentials,
    thresholds
  );
  const machine = summaries[0];

  const hourlyChart = aggregateLogsByGranularity(logs, "hourly");
  const dailyChart = aggregateLogsByGranularity(logs, "daily");

  let heartbeats: MachineHeartbeatRecord[] = [];
  let sessions: MachineSessionRecord[] = [];
  let events: MachineEventRecord[] = [];

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const [hbRes, sRes, evRes] = await Promise.all([
      supabase
        .from("machine_heartbeats")
        .select("*")
        .eq("machine_id", machineId)
        .order("timestamp", { ascending: false })
        .limit(30),
      supabase
        .from("machine_sessions")
        .select("*")
        .eq("machine_id", machineId)
        .order("started_at", { ascending: false })
        .limit(20),
      supabase
        .from("machine_events")
        .select("*")
        .eq("machine_id", machineId)
        .order("occurred_at", { ascending: false })
        .limit(30),
    ]);
    heartbeats = (hbRes.data ?? []).map((r) => normalizeHeartbeatRow(r as Record<string, unknown>));
    sessions = (sRes.data ?? []).map((r) => normalizeSessionRow(r as Record<string, unknown>));
    events = (evRes.data ?? []).map((r) => normalizeEventRow(r as Record<string, unknown>));
  } else {
    const db = getSqliteDb();
    heartbeats = db
      .prepare("SELECT * FROM machine_heartbeats WHERE machine_id = ? ORDER BY timestamp DESC LIMIT 30")
      .all(machineId)
      .map(normalizeHeartbeatRow);
    sessions = db
      .prepare("SELECT * FROM machine_sessions WHERE machine_id = ? ORDER BY started_at DESC LIMIT 20")
      .all(machineId)
      .map(normalizeSessionRow);
    events = db
      .prepare("SELECT * FROM machine_events WHERE machine_id = ? ORDER BY occurred_at DESC LIMIT 30")
      .all(machineId)
      .map(normalizeEventRow);
  }

  return {
    backend: getActiveBackendName(),
    thresholds,
    dateRange: {
      preset: range.preset as DatePreset,
      from: range.from,
      to: range.to,
      label: range.label,
    },
    machine,
    credentials,
    grades,
    hourlyChart,
    dailyChart,
    heartbeats,
    sessions,
    events,
    recentLogs: [...logs].reverse().slice(0, 50),
  };
}

export type ReportType =
  | "daily"
  | "hourly"
  | "weekly"
  | "monthly"
  | "custom"
  | "grade"
  | "machine"
  | "weight"
  | "running_hours";

export interface ReportPayload {
  backend: "supabase" | "local-sqlite";
  reportType: ReportType;
  machineName: string;
  machineId: string | "all";
  reportingPeriod: string;
  from: string;
  to: string;
  generatedAt: string;
  includeSample: boolean;
  summary: {
    total_detected: number;
    good_count: number;
    undefined_count: number;
    rejected_count: number;
    good_weight_kg: number | null;
    undefined_weight_kg: number | null;
    rejected_weight_kg: number | null;
    total_weight_kg: number | null;
    running_hours: number;
    downtime_hours: number;
    idle_hours: number;
  };
  grades: GradeDefinition[];
  timeSeries: TimeBucketRow[];
  gradeBreakdown: Array<{
    code: string;
    name: string;
    category: string;
    color: string;
    count: number;
    percentage: number;
  }>;
  machineBreakdown: Array<{
    machine_id: string;
    name: string;
    factory_name: string | null;
    online_status: string;
    operating_status: string;
    running_hours: number;
    downtime_hours: number;
    total_detected: number;
    good_count: number;
    undefined_count: number;
    rejected_count: number;
    good_weight_kg: number | null;
    undefined_weight_kg: number | null;
    rejected_weight_kg: number | null;
    total_weight_kg: number | null;
  }>;
}

export async function getReportData(params: {
  reportType?: string | null;
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  machineId?: string | null;
  includeSample?: boolean;
}): Promise<ReportPayload> {
  const reportType = (
    [
      "daily",
      "hourly",
      "weekly",
      "monthly",
      "custom",
      "grade",
      "machine",
      "weight",
      "running_hours",
    ].includes(params.reportType || "")
      ? params.reportType
      : "daily"
  ) as ReportType;

  const includeSample = Boolean(params.includeSample);
  const machineFilter = params.machineId && params.machineId !== "all" ? params.machineId : undefined;
  const range = resolveDateRange(params.preset, params.from, params.to);

  const [thresholds, grades, { machines, credentials }, logs] = await Promise.all([
    getMonitoringThresholds(),
    listGrades(true),
    fetchMachinesAndCredentials(includeSample, machineFilter),
    fetchLogsInRange(range.from, range.to, includeSample, machineFilter),
  ]);

  const summaries = buildMachineSummaries(
    machines,
    logs,
    credentials,
    thresholds
  );
  const kpis = buildDashboardKpis(summaries);

  const granularity: BucketGranularity =
    reportType === "hourly"
      ? "hourly"
      : reportType === "weekly"
        ? "weekly"
        : reportType === "monthly"
          ? "monthly"
          : "daily";

  const timeSeries = aggregateLogsByGranularity(logs, granularity);
  const gradeBreakdown = aggregateGradeBreakdown(logs, grades);

  const machineName = machineFilter
    ? machines[0]?.name ?? machineFilter
    : "All Registered Machines";

  const totalDowntimeHours = round4(
    summaries.reduce((acc, m) => acc + m.downtime_hours, 0)
  );

  return {
    backend: getActiveBackendName(),
    reportType,
    machineName,
    machineId: machineFilter ?? "all",
    reportingPeriod: range.label,
    from: range.from,
    to: range.to,
    generatedAt: new Date().toISOString(),
    includeSample,
    summary: {
      total_detected: kpis.total_detected,
      good_count: kpis.good_count,
      undefined_count: kpis.undefined_count,
      rejected_count: kpis.rejected_count,
      good_weight_kg: kpis.good_weight_kg,
      undefined_weight_kg: kpis.undefined_weight_kg,
      rejected_weight_kg: kpis.rejected_weight_kg,
      total_weight_kg: kpis.total_weight_kg,
      running_hours: kpis.total_running_hours,
      downtime_hours: totalDowntimeHours,
      idle_hours: round4(logs.reduce((acc, l) => acc + l.idle_seconds, 0) / 3600),
    },
    grades,
    timeSeries,
    gradeBreakdown,
    machineBreakdown: summaries.map((m) => ({
      machine_id: m.machine_id,
      name: m.name,
      factory_name: m.factory_name,
      online_status: m.online_status,
      operating_status: m.operating_status,
      running_hours: m.running_hours,
      downtime_hours: m.downtime_hours,
      total_detected: m.total_detected,
      good_count: m.good_count,
      undefined_count: m.undefined_count,
      rejected_count: m.rejected_count,
      good_weight_kg: m.good_weight_kg,
      undefined_weight_kg: m.undefined_weight_kg,
      rejected_weight_kg: m.rejected_weight_kg,
      total_weight_kg: m.total_weight_kg,
    })),
  };
}

export async function deleteMachine(machineId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.from("machines").delete().eq("machine_id", machineId);
    if (error) throw new Error(error.message);
  } else {
    const db = getSqliteDb();
    const res = db.prepare("DELETE FROM machines WHERE machine_id = ?").run(machineId);
    if (res.changes === 0) throw new NotFoundError(`Machine ${machineId} not found`);
  }
  emitRealtimeChange({ type: "machine", machine_id: machineId, timestamp: nowIso });
}

/**
 * Explicitly separated development sample sandbox data (is_sample = true).
 * Never inserted automatically and never mixed with production records unless
 * explicitly toggled in dev preview.
 */
export async function seedSampleSandbox(): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const sampleMachines = [
    {
      machine_id: "NC-SAMPLE-001",
      name: "SAMPLE-SORTER-A1",
      factory_name: "Demo Plant North (Sample)",
      location: "Line 1 — Bay A",
      operating_status: "running" as OperatingStatus,
      software_version: "v2.4.1-demo",
      ai_model_version: "cashew-vision-v4.2",
      last_heartbeat_at: new Date(now.getTime() - 12_000).toISOString(),
      last_telemetry_at: new Date(now.getTime() - 18_000).toISOString(),
    },
    {
      machine_id: "NC-SAMPLE-002",
      name: "SAMPLE-SORTER-B2",
      factory_name: "Demo Plant South (Sample)",
      location: "Line 2 — Bay C",
      operating_status: "idle" as OperatingStatus,
      software_version: "v2.4.0-demo",
      ai_model_version: "cashew-vision-v4.1",
      last_heartbeat_at: new Date(now.getTime() - 62_000).toISOString(),
      last_telemetry_at: new Date(now.getTime() - 180_000).toISOString(),
    },
    {
      machine_id: "NC-SAMPLE-003",
      name: "SAMPLE-SORTER-C3",
      factory_name: "Demo Plant South (Sample)",
      location: "Line 3 — Bay B",
      operating_status: "stopped" as OperatingStatus,
      software_version: "v2.3.8-demo",
      ai_model_version: "cashew-vision-v4.0",
      last_heartbeat_at: new Date(now.getTime() - 420_000).toISOString(),
      last_telemetry_at: new Date(now.getTime() - 600_000).toISOString(),
    },
  ];

  await clearSampleSandbox();

  const sampleLogs: Array<Omit<ProductionLogRecord, "id" | "created_at">> = [];
  for (let h = 0; h < 12; h++) {
    const ts = new Date(now.getTime() - h * 3_600_000).toISOString();
    for (let idx = 0; idx < sampleMachines.length; idx++) {
      const m = sampleMachines[idx];
      if (idx === 2 && h < 4) continue;
      const w180 = 420 + ((h * 17 + idx * 31) % 90);
      const w240 = 980 + ((h * 29 + idx * 43) % 140);
      const w320 = 1450 + ((h * 37 + idx * 53) % 210);
      const splits = 310 + ((h * 13 + idx * 19) % 70);
      const lwp = 180 + ((h * 11 + idx * 7) % 45);
      const good = w180 + w240 + w320 + splits + lwp;
      const undef = 35 + ((h + idx) % 18);
      const rej = 110 + ((h * 7 + idx * 13) % 45);
      const total = good + undef + rej;
      const goodWt = round4(good * 0.00215);
      const undefWt = round4(undef * 0.0019);
      const rejWt = round4(rej * 0.0018);

      sampleLogs.push({
        machine_id: m.machine_id,
        event_id: `sample-${m.machine_id}-h${h}`,
        timestamp: ts,
        interval_seconds: 3600,
        running_seconds: idx === 0 ? 3420 : idx === 1 ? 2400 : 1800,
        idle_seconds: 0,
        downtime_seconds: 0,
        total_detected: total,
        good_count: good,
        undefined_count: undef,
        rejected_count: rej,
        grade_counts: { W180: w180, W240: w240, W320: w320, SPLITS: splits, LWP: lwp },
        good_weight_kg: goodWt,
        undefined_weight_kg: undefWt,
        rejected_weight_kg: rejWt,
        total_weight_kg: round4(goodWt + undefWt + rejWt),
        fps: idx === 0 ? 58.4 : idx === 1 ? 42.1 : 0,
        is_sample: true,
      });
    }
  }

  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    for (const m of sampleMachines) {
      await supabase.from("machines").insert({
        ...m,
        heartbeat_interval_seconds: 20,
        offline_threshold_seconds: 90,
        is_sample: true,
      });
      await supabase.from("machine_heartbeats").insert({
        machine_id: m.machine_id,
        timestamp: m.last_heartbeat_at,
        operating_status: m.operating_status,
        software_version: m.software_version,
        ai_model_version: m.ai_model_version,
        fps: m.operating_status === "running" ? 58.4 : 0,
        is_sample: true,
      });
      await supabase.from("machine_events").insert({
        machine_id: m.machine_id,
        event_type: "sample_seed",
        severity: "info",
        message: `Sample sandbox machine ${m.name} initialized for preview.`,
        occurred_at: nowIso,
        is_sample: true,
      });
    }
    await supabase.from("production_logs").insert(sampleLogs);
  } else {
    const db = getSqliteDb();
    for (const m of sampleMachines) {
      db.prepare(
        `INSERT INTO machines (
          id, machine_id, name, factory_name, location, operating_status, software_version, ai_model_version,
          last_heartbeat_at, last_telemetry_at, heartbeat_interval_seconds, offline_threshold_seconds, is_sample, metadata, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, 90, 1, '{}', ?, ?)`
      ).run(
        randomUUID(),
        m.machine_id,
        m.name,
        m.factory_name,
        m.location,
        m.operating_status,
        m.software_version,
        m.ai_model_version,
        m.last_heartbeat_at,
        m.last_telemetry_at,
        nowIso,
        nowIso
      );

      db.prepare(
        `INSERT INTO machine_heartbeats (
          id, machine_id, timestamp, operating_status, software_version, ai_model_version, fps, payload, is_sample, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '{}', 1, ?)`
      ).run(
        randomUUID(),
        m.machine_id,
        m.last_heartbeat_at,
        m.operating_status,
        m.software_version,
        m.ai_model_version,
        m.operating_status === "running" ? 58.4 : 0,
        nowIso
      );

      db.prepare(
        `INSERT INTO machine_events (id, machine_id, event_type, severity, message, details, occurred_at, is_sample)
         VALUES (?, ?, 'sample_seed', 'info', ?, '{}', ?, 1)`
      ).run(
        randomUUID(),
        m.machine_id,
        `Sample sandbox machine ${m.name} initialized for preview.`,
        nowIso
      );
    }

    const stmt = db.prepare(
      `INSERT INTO production_logs (
        id, machine_id, event_id, timestamp, interval_seconds, running_seconds,
        total_detected, good_count, undefined_count, rejected_count, grade_counts,
        good_weight_kg, undefined_weight_kg, rejected_weight_kg, total_weight_kg, fps, is_sample, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    for (const l of sampleLogs) {
      stmt.run(
        randomUUID(),
        l.machine_id,
        l.event_id,
        l.timestamp,
        l.interval_seconds,
        l.running_seconds,
        l.total_detected,
        l.good_count,
        l.undefined_count,
        l.rejected_count,
        JSON.stringify(l.grade_counts),
        l.good_weight_kg,
        l.undefined_weight_kg,
        l.rejected_weight_kg,
        l.total_weight_kg,
        l.fps,
        nowIso
      );
    }
  }

  emitRealtimeChange({ type: "machine", timestamp: nowIso });
}

export async function clearSampleSandbox(): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isSupabaseServerConfigured()) {
    const supabase = getSupabaseAdminClient();
    await supabase.from("machines").delete().eq("is_sample", true);
    await supabase.from("production_logs").delete().eq("is_sample", true);
    await supabase.from("machine_events").delete().eq("is_sample", true);
  } else {
    const db = getSqliteDb();
    db.prepare("DELETE FROM machines WHERE is_sample = 1").run();
    db.prepare("DELETE FROM production_logs WHERE is_sample = 1").run();
    db.prepare("DELETE FROM machine_events WHERE is_sample = 1").run();
  }
  emitRealtimeChange({ type: "machine", timestamp: nowIso });
}
