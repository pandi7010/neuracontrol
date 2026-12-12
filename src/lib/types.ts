export type OperatingStatus = "running" | "idle" | "stopped" | "warning" | "error";
export type OnlineStatus = "online" | "warning" | "offline";
export type GradeCategory = "good" | "undefined" | "rejected";
export type DatePreset = "today" | "yesterday" | "7d" | "30d" | "custom";

export interface MonitoringThresholds {
  heartbeat_interval_seconds: number;
  warning_threshold_seconds: number;
  offline_threshold_seconds: number;
}

export interface MachineRecord {
  id: string;
  machine_id: string;
  name: string;
  factory_name: string | null;
  location: string | null;
  operating_status: OperatingStatus;
  software_version: string | null;
  ai_model_version: string | null;
  last_heartbeat_at: string | null;
  last_telemetry_at: string | null;
  heartbeat_interval_seconds: number;
  offline_threshold_seconds: number;
  is_sample: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface MachineCredentialMetadata {
  id: string;
  machine_id: string;
  key_prefix: string;
  is_active: boolean;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface GradeDefinition {
  id: string;
  code: string;
  name: string;
  category: GradeCategory;
  color: string;
  sort_order: number;
  is_active: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionLogRecord {
  id: string;
  machine_id: string;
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
  fps: number;
  idle_seconds: number;
  downtime_seconds: number;
  is_sample: boolean;
  created_at: string;
}

export interface MachineHeartbeatRecord {
  id: string;
  machine_id: string;
  timestamp: string;
  operating_status: OperatingStatus;
  software_version: string | null;
  ai_model_version: string | null;
  cpu_usage_pct: number | null;
  memory_usage_pct: number | null;
  temperature_c: number | null;
  fps: number | null;
  uptime_seconds: number | null;
  ip_address: string | null;
  payload: Record<string, unknown>;
  is_sample: boolean;
  created_at: string;
}

export interface MachineSessionRecord {
  id: string;
  machine_id: string;
  started_at: string;
  ended_at: string | null;
  status: "active" | "ended" | "interrupted";
  operating_status: OperatingStatus;
  software_version: string | null;
  ai_model_version: string | null;
  total_detected: number;
  total_weight_kg: number | null;
  running_seconds: number;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface MachineEventRecord {
  id: string;
  machine_id: string;
  event_type: string;
  severity: "info" | "warning" | "error" | "critical";
  message: string;
  details: Record<string, unknown>;
  occurred_at: string;
  is_sample: boolean;
}

export interface MachineSummary extends MachineRecord {
  online_status: OnlineStatus;
  heartbeat_age_seconds: number | null;
  active_key_prefix: string | null;
  has_active_key: boolean;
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
  latest_fps: number;
  grade_counts: Record<string, number>;
}

export interface DashboardKPIs {
  total_machines: number;
  online_machines: number;
  warning_machines: number;
  offline_machines: number;
  running_machines: number;
  total_running_hours: number;
  total_detected: number;
  good_count: number;
  undefined_count: number;
  rejected_count: number;
  total_weight_kg: number | null;
  good_weight_kg: number | null;
  undefined_weight_kg: number | null;
  rejected_weight_kg: number | null;
}

export interface DashboardPayload {
  backend: "supabase" | "local-sqlite";
  thresholds: MonitoringThresholds;
  dateRange: {
    preset: DatePreset;
    from: string;
    to: string;
    label: string;
  };
  kpis: DashboardKPIs;
  machines: MachineSummary[];
  grades: GradeDefinition[];
  recentEvents: MachineEventRecord[];
  hourlyTrend: Array<{
    bucket: string;
    label: string;
    total_detected: number;
    good_count: number;
    undefined_count: number;
    rejected_count: number;
    total_weight_kg: number | null;
    running_hours: number;
  }>;
  includeSample: boolean;
  hasSampleData: boolean;
}

export interface MachineDetailPayload {
  backend: "supabase" | "local-sqlite";
  thresholds: MonitoringThresholds;
  dateRange: {
    preset: DatePreset;
    from: string;
    to: string;
    label: string;
  };
  machine: MachineSummary;
  credentials: MachineCredentialMetadata[];
  grades: GradeDefinition[];
  hourlyChart: Array<{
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
    running_hours: number;
  }>;
  dailyChart: Array<{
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
    running_hours: number;
  }>;
  heartbeats: MachineHeartbeatRecord[];
  sessions: MachineSessionRecord[];
  events: MachineEventRecord[];
  recentLogs: ProductionLogRecord[];
}
