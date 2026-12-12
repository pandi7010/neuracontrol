import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMonitoringThresholds, updateMonitoringThresholds } from "@/lib/db/repository";

const ThresholdsSchema = z.object({
  heartbeat_interval_seconds: z.number().int().min(5).max(120),
  warning_threshold_seconds: z.number().int().min(10).max(600),
  offline_threshold_seconds: z.number().int().min(20).max(1800),
});

export async function GET() {
  try {
    const thresholds = await getMonitoringThresholds();
    return NextResponse.json({ thresholds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ThresholdsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid thresholds" },
      { status: 400 }
    );
  }

  if (parsed.data.warning_threshold_seconds >= parsed.data.offline_threshold_seconds) {
    return NextResponse.json(
      { error: "Warning threshold must be strictly less than offline threshold." },
      { status: 400 }
    );
  }

  try {
    const thresholds = await updateMonitoringThresholds(parsed.data);
    return NextResponse.json({ thresholds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
