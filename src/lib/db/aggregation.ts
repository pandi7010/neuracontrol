import { computeOnlineStatus } from "@/lib/status";
import type {
  DashboardKPIs,
  GradeDefinition,
  MachineCredentialMetadata,
  MachineRecord,
  MachineSummary,
  MonitoringThresholds,
  ProductionLogRecord,
} from "@/lib/types";

export interface TimeBucketRow {
  bucket: string;
  label: string;
  total_detected: number;
  good_count: number;
  undefined_count: number;
  rejected_count: number;
  good_weight_kg: number | null;
  undefined_weight_kg: number | null;
  rejected_weight_kg: number | null;
  total_weight_kg: number | null;
  running_seconds: number;
  running_hours: number;
  interval_seconds: number;
  downtime_seconds: number;
  downtime_hours: number;
  grade_counts: Record<string, number>;
  logs_count: number;
}

export function buildMachineSummaries(
  machines: MachineRecord[],
  logs: ProductionLogRecord[],
  credentials: MachineCredentialMetadata[],
  thresholds: MonitoringThresholds,
  nowMs: number = Date.now()
): MachineSummary[] {
  const logsByMachine = new Map<string, ProductionLogRecord[]>();
  for (const log of logs) {
    const arr = logsByMachine.get(log.machine_id);
    if (arr) {
      arr.push(log);
    } else {
      logsByMachine.set(log.machine_id, [log]);
    }
  }

  const activeCredByMachine = new Map<string, MachineCredentialMetadata>();
  for (const cred of credentials) {
    if (cred.is_active && !cred.revoked_at && !activeCredByMachine.has(cred.machine_id)) {
      activeCredByMachine.set(cred.machine_id, cred);
    }
  }

  return machines.map((m) => {
    const machineLogs = logsByMachine.get(m.machine_id) ?? [];
    const { onlineStatus, heartbeatAgeSeconds } = computeOnlineStatus(
      m.last_heartbeat_at,
      m.operating_status,
      thresholds,
      m.offline_threshold_seconds,
      nowMs
    );

    let runningSeconds = 0;
    let downtimeSeconds = 0;
    let totalDetected = 0;
    let goodCount = 0;
    let undefinedCount = 0;
    let rejectedCount = 0;
    let goodWeightKg: number | null = null;
    let undefinedWeightKg: number | null = null;
    let rejectedWeightKg: number | null = null;
    let totalWeightKg: number | null = null;
    let latestFps = 0;
    let latestTs = 0;
    const gradeCounts: Record<string, number> = {};

    for (const log of machineLogs) {
      runningSeconds += Number(log.running_seconds || 0);
      downtimeSeconds += Number(log.downtime_seconds || 0);
      totalDetected += Number(log.total_detected || 0);
      goodCount += Number(log.good_count || 0);
      undefinedCount += Number(log.undefined_count || 0);
      rejectedCount += Number(log.rejected_count || 0);
      goodWeightKg = addKg(goodWeightKg, log.good_weight_kg);
      undefinedWeightKg = addKg(undefinedWeightKg, log.undefined_weight_kg);
      rejectedWeightKg = addKg(rejectedWeightKg, log.rejected_weight_kg);
      totalWeightKg = addKg(totalWeightKg, log.total_weight_kg);

      const tsMs = Date.parse(log.timestamp);
      if (!Number.isNaN(tsMs) && tsMs >= latestTs) {
        latestTs = tsMs;
        latestFps = Number(log.fps || 0);
      }

      if (log.grade_counts && typeof log.grade_counts === "object") {
        for (const [grade, count] of Object.entries(log.grade_counts)) {
          gradeCounts[grade] = (gradeCounts[grade] ?? 0) + Number(count || 0);
        }
      }
    }

    const runningHours = round4(runningSeconds / 3600);
    const downtimeHours = round4(downtimeSeconds / 3600);
    const activeCred = activeCredByMachine.get(m.machine_id);

    return {
      ...m,
      online_status: onlineStatus,
      heartbeat_age_seconds: heartbeatAgeSeconds,
      active_key_prefix: activeCred?.key_prefix ?? null,
      has_active_key: Boolean(activeCred),
      running_hours: runningHours,
      downtime_hours: downtimeHours,
      total_detected: totalDetected,
      good_count: goodCount,
      undefined_count: undefinedCount,
      rejected_count: rejectedCount,
      good_weight_kg: roundKg(goodWeightKg),
      undefined_weight_kg: roundKg(undefinedWeightKg),
      rejected_weight_kg: roundKg(rejectedWeightKg),
      total_weight_kg: roundKg(totalWeightKg),
      latest_fps: round2(latestFps),
      grade_counts: gradeCounts,
    };
  });
}

export function buildDashboardKpis(summaries: MachineSummary[]): DashboardKPIs {
  let onlineMachines = 0;
  let warningMachines = 0;
  let offlineMachines = 0;
  let runningMachines = 0;
  let totalRunningHours = 0;
  let totalDetected = 0;
  let goodCount = 0;
  let undefinedCount = 0;
  let rejectedCount = 0;
  let totalWeightKg: number | null = null;
  let goodWeightKg: number | null = null;
  let undefinedWeightKg: number | null = null;
  let rejectedWeightKg: number | null = null;

  for (const m of summaries) {
    if (m.online_status === "online") onlineMachines += 1;
    else if (m.online_status === "warning") warningMachines += 1;
    else offlineMachines += 1;

    if (m.online_status !== "offline" && m.operating_status === "running") {
      runningMachines += 1;
    }

    totalRunningHours += m.running_hours;
    totalDetected += m.total_detected;
    goodCount += m.good_count;
    undefinedCount += m.undefined_count;
    rejectedCount += m.rejected_count;
    totalWeightKg = addKg(totalWeightKg, m.total_weight_kg);
    goodWeightKg = addKg(goodWeightKg, m.good_weight_kg);
    undefinedWeightKg = addKg(undefinedWeightKg, m.undefined_weight_kg);
    rejectedWeightKg = addKg(rejectedWeightKg, m.rejected_weight_kg);
  }

  return {
    total_machines: summaries.length,
    online_machines: onlineMachines,
    warning_machines: warningMachines,
    offline_machines: offlineMachines,
    running_machines: runningMachines,
    total_running_hours: round4(totalRunningHours),
    total_detected: totalDetected,
    good_count: goodCount,
    undefined_count: undefinedCount,
    rejected_count: rejectedCount,
    total_weight_kg: roundKg(totalWeightKg),
    good_weight_kg: roundKg(goodWeightKg),
    undefined_weight_kg: roundKg(undefinedWeightKg),
    rejected_weight_kg: roundKg(rejectedWeightKg),
  };
}

export type BucketGranularity = "hourly" | "daily" | "weekly" | "monthly";

function getIsoWeekKey(date: Date): { key: string; label: string } {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  const key = `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  return { key, label: key };
}

export function aggregateLogsByGranularity(
  logs: ProductionLogRecord[],
  granularity: BucketGranularity
): TimeBucketRow[] {
  const map = new Map<string, TimeBucketRow>();

  for (const log of logs) {
    const dt = new Date(log.timestamp);
    if (Number.isNaN(dt.getTime())) continue;

    let key: string;
    let label: string;

    if (granularity === "hourly") {
      const iso = dt.toISOString();
      key = iso.slice(0, 13) + ":00:00Z";
      label = `${iso.slice(5, 10)} ${iso.slice(11, 13)}:00`;
    } else if (granularity === "daily") {
      key = dt.toISOString().slice(0, 10);
      label = key;
    } else if (granularity === "weekly") {
      const w = getIsoWeekKey(dt);
      key = w.key;
      label = w.label;
    } else {
      key = dt.toISOString().slice(0, 7);
      label = key;
    }

    let row = map.get(key);
    if (!row) {
      row = {
        bucket: key,
        label,
        total_detected: 0,
        good_count: 0,
        undefined_count: 0,
        rejected_count: 0,
        good_weight_kg: null,
        undefined_weight_kg: null,
        rejected_weight_kg: null,
        total_weight_kg: null,
        running_seconds: 0,
        running_hours: 0,
        interval_seconds: 0,
        downtime_seconds: 0,
        downtime_hours: 0,
        grade_counts: {},
        logs_count: 0,
      };
      map.set(key, row);
    }

    row.total_detected += Number(log.total_detected || 0);
    row.good_count += Number(log.good_count || 0);
    row.undefined_count += Number(log.undefined_count || 0);
    row.rejected_count += Number(log.rejected_count || 0);
    row.good_weight_kg = addKg(row.good_weight_kg, log.good_weight_kg);
    row.undefined_weight_kg = addKg(row.undefined_weight_kg, log.undefined_weight_kg);
    row.rejected_weight_kg = addKg(row.rejected_weight_kg, log.rejected_weight_kg);
    row.total_weight_kg = addKg(row.total_weight_kg, log.total_weight_kg);
    row.running_seconds += Number(log.running_seconds || 0);
    row.interval_seconds += Number(log.interval_seconds || 0);
    row.downtime_seconds += Number(log.downtime_seconds || 0);
    row.logs_count += 1;

    if (log.grade_counts) {
      for (const [g, count] of Object.entries(log.grade_counts)) {
        row.grade_counts[g] = (row.grade_counts[g] ?? 0) + Number(count || 0);
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((r) => {
      const runningHours = round4(r.running_seconds / 3600);
      const downtimeHours = round4(r.downtime_seconds / 3600);
      return {
        ...r,
        good_weight_kg: roundKg(r.good_weight_kg),
        undefined_weight_kg: roundKg(r.undefined_weight_kg),
        rejected_weight_kg: roundKg(r.rejected_weight_kg),
        total_weight_kg: roundKg(r.total_weight_kg),
        running_hours: runningHours,
        downtime_hours: downtimeHours,
      };
    });
}

export function aggregateGradeBreakdown(
  logs: ProductionLogRecord[],
  grades: GradeDefinition[]
): Array<{
  code: string;
  name: string;
  category: string;
  color: string;
  count: number;
  percentage: number;
}> {
  const counts: Record<string, number> = {};
  let grandTotal = 0;

  for (const log of logs) {
    if (!log.grade_counts) continue;
    for (const [code, val] of Object.entries(log.grade_counts)) {
      const n = Number(val || 0);
      counts[code] = (counts[code] ?? 0) + n;
      grandTotal += n;
    }
  }

  const gradeMap = new Map(grades.map((g) => [g.code, g]));
  const result: Array<{
    code: string;
    name: string;
    category: string;
    color: string;
    count: number;
    percentage: number;
  }> = [];

  for (const g of grades) {
    if (!g.is_active && !(g.code in counts)) continue;
    const c = counts[g.code] ?? 0;
    result.push({
      code: g.code,
      name: g.name,
      category: g.category,
      color: g.color,
      count: c,
      percentage: grandTotal > 0 ? round2((c / grandTotal) * 100) : 0,
    });
  }

  // Include any historical grade keys present in logs even if removed from definitions
  for (const [code, c] of Object.entries(counts)) {
    if (!gradeMap.has(code)) {
      result.push({
        code,
        name: code,
        category: "good",
        color: "#64748b",
        count: c,
        percentage: grandTotal > 0 ? round2((c / grandTotal) * 100) : 0,
      });
    }
  }

  return result;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

/** Sum of weights where null means "not measured": the sum stays null until something was measured. */
export function addKg(sum: number | null, value: number | null): number | null {
  return value === null || value === undefined ? sum : (sum ?? 0) + Number(value);
}

export function roundKg(value: number | null): number | null {
  return value === null ? null : round4(value);
}
