import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateMachineByApiKey,
  getMonitoringThresholds,
  recordHeartbeat,
} from "@/lib/db/repository";
import { extractMachineApiKey, getClientIp } from "@/lib/security";
import { computeOnlineStatus } from "@/lib/status";

const HeartbeatSchema = z.object({
  machine_id: z.string().trim().min(1, "machine_id is required"),
  timestamp: z
    .string()
    .datetime({ offset: true })
    .optional(),
  operating_status: z.enum(["running", "idle", "stopped", "warning", "error"]),
  software_version: z.string().trim().max(100).optional().nullable(),
  ai_model_version: z.string().trim().max(100).optional().nullable(),
  cpu_usage_pct: z.number().finite().min(0).max(100).optional().nullable(),
  memory_usage_pct: z.number().finite().min(0).max(100).optional().nullable(),
  temperature_c: z.number().finite().min(-50).max(150).optional().nullable(),
  fps: z.number().finite().min(0).max(10000).optional().nullable(),
  uptime_seconds: z.number().finite().min(0).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: NextRequest) {
  const rawApiKey = extractMachineApiKey(request.headers);
  if (!rawApiKey) {
    return NextResponse.json(
      { error: "Missing machine API key (Authorization: Bearer <key> or x-api-key)." },
      { status: 401 }
    );
  }

  const auth = await authenticateMachineByApiKey(rawApiKey);
  if (!auth) {
    return NextResponse.json(
      { error: "Invalid or revoked machine API key." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = HeartbeatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid heartbeat payload structure.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.machine_id !== auth.machine.machine_id) {
    return NextResponse.json(
      {
        error: `Machine identity mismatch: API key belongs to ${auth.machine.machine_id}, cannot submit heartbeat for ${data.machine_id}.`,
        code: "MACHINE_IDENTITY_MISMATCH",
      },
      { status: 403 }
    );
  }

  const timestampIso = data.timestamp ?? new Date().toISOString();
  const { heartbeat, machine } = await recordHeartbeat({
    machine: auth.machine,
    timestamp: timestampIso,
    operating_status: data.operating_status,
    software_version: data.software_version ?? null,
    ai_model_version: data.ai_model_version ?? null,
    cpu_usage_pct: data.cpu_usage_pct ?? null,
    memory_usage_pct: data.memory_usage_pct ?? null,
    temperature_c: data.temperature_c ?? null,
    fps: data.fps ?? null,
    uptime_seconds: data.uptime_seconds ?? null,
    ip_address: getClientIp(request.headers),
    payload: data.metadata ?? {},
  });

  const thresholds = await getMonitoringThresholds();
  const { onlineStatus } = computeOnlineStatus(
    machine.last_heartbeat_at,
    machine.operating_status,
    thresholds,
    machine.offline_threshold_seconds
  );

  return NextResponse.json({
    ok: true,
    heartbeat_id: heartbeat.id,
    machine_id: machine.machine_id,
    online_status: onlineStatus,
    operating_status: machine.operating_status,
    last_heartbeat_at: machine.last_heartbeat_at,
    server_time_utc: new Date().toISOString(),
    heartbeat_interval_seconds: thresholds.heartbeat_interval_seconds,
    offline_threshold_seconds: thresholds.offline_threshold_seconds,
  });
}
