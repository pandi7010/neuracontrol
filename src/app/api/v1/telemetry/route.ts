import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateMachineByApiKey,
  ConflictError,
  createGrade,
  DuplicateEventError,
  listGrades,
  recordTelemetry,
} from "@/lib/db/repository";
import { extractMachineApiKey } from "@/lib/security";

const TelemetrySchema = z.object({
  machine_id: z.string().trim().min(1, "machine_id is required"),
  event_id: z.string().trim().min(1, "event_id is required").max(160),
  timestamp: z.string().datetime({ offset: true }),
  interval_seconds: z.number().finite().positive("interval_seconds must be > 0"),
  running_seconds: z.number().finite().min(0, "running_seconds must be >= 0"),
  total_detected: z.number().int().min(0),
  good_count: z.number().int().min(0),
  undefined_count: z.number().int().min(0),
  rejected_count: z.number().int().min(0),
  grade_counts: z.record(z.string().trim().min(1), z.number().int().min(0)),
  // Category of each grade code, so a class that is new to the website can be defined instead of rejected.
  grade_categories: z.record(z.string().trim().min(1).max(60), z.enum(["good", "undefined", "rejected"])).optional(),
  idle_seconds: z.number().finite().min(0).default(0),
  downtime_seconds: z.number().finite().min(0).default(0),
  good_weight_kg: z.number().finite().min(0).nullable(),
  undefined_weight_kg: z.number().finite().min(0).nullable(),
  rejected_weight_kg: z.number().finite().min(0).nullable(),
  total_weight_kg: z.number().finite().min(0).nullable(),
  fps: z.number().finite().min(0).max(10000).default(0),
  operating_status: z.enum(["running", "idle", "stopped", "warning", "error"]).optional(),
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

  const parsed = TelemetrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid telemetry payload structure.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  // Enforce machine identity isolation: a machine may only upload for its own machine_id.
  if (data.machine_id !== auth.machine.machine_id) {
    return NextResponse.json(
      {
        error: `Machine identity mismatch: API key belongs to ${auth.machine.machine_id}, cannot upload telemetry for ${data.machine_id}.`,
        code: "MACHINE_IDENTITY_MISMATCH",
      },
      { status: 403 }
    );
  }

  // Validate running_seconds <= interval_seconds
  if (data.running_seconds > data.interval_seconds) {
    return NextResponse.json(
      {
        error: `running_seconds (${data.running_seconds}) cannot exceed interval_seconds (${data.interval_seconds}).`,
        code: "INVALID_RUNNING_SECONDS",
      },
      { status: 400 }
    );
  }

  if (data.running_seconds + data.idle_seconds + data.downtime_seconds > data.interval_seconds + 2) {
    return NextResponse.json(
      { error: "running + idle + downtime seconds cannot exceed interval_seconds.", code: "INVALID_TIME_SPLIT" },
      { status: 400 }
    );
  }

  // Validate count totals: good + undefined + rejected === total_detected
  const sumCategories = data.good_count + data.undefined_count + data.rejected_count;
  if (sumCategories !== data.total_detected) {
    return NextResponse.json(
      {
        error: `Count mismatch: good_count (${data.good_count}) + undefined_count (${data.undefined_count}) + rejected_count (${data.rejected_count}) = ${sumCategories}, expected total_detected (${data.total_detected}).`,
        code: "COUNT_SUM_MISMATCH",
      },
      { status: 400 }
    );
  }

  // Weights: all four unknown (null), or all four numbers that add up (0.05 kg rounding tolerance).
  const weights = [data.good_weight_kg, data.undefined_weight_kg, data.rejected_weight_kg, data.total_weight_kg];
  if (weights.some((w) => w === null)) {
    if (weights.some((w) => w !== null)) {
      return NextResponse.json(
        { error: "Weights must be either all null or all numbers.", code: "WEIGHT_SUM_MISMATCH" },
        { status: 400 }
      );
    }
  } else {
    const [good, undef, rejected, total] = weights as number[];
    const sumWeights = good + undef + rejected;
    if (Math.abs(sumWeights - total) > 0.05) {
      return NextResponse.json(
        {
          error: `Weight mismatch: good_weight_kg + undefined_weight_kg + rejected_weight_kg (${sumWeights.toFixed(4)}) does not match total_weight_kg (${total.toFixed(4)}).`,
          code: "WEIGHT_SUM_MISMATCH",
        },
        { status: 400 }
      );
    }
  }

  // Validate grade_counts against configured grade_definitions & consistency with counts
  let grades = await listGrades(true);
  const categories = Object.entries(data.grade_categories ?? {}).slice(0, 100);
  const known = new Set(grades.map((g) => g.code));
  let added = false;
  for (const [rawCode, category] of categories) {
    const code = rawCode.trim().toUpperCase();
    if (known.has(code) || !Object.keys(data.grade_counts).some((c) => c.trim().toUpperCase() === code)) continue;
    try {
      await createGrade({
        code,
        name: rawCode.trim(),
        category,
        color: category === "good" ? "#16a34a" : category === "rejected" ? "#dc2626" : "#f59e0b",
        sort_order: 100,
        description: `Added automatically from machine ${auth.machine.machine_id}`,
      });
    } catch (err) {
      if (!(err instanceof ConflictError)) throw err; // another machine added it at the same moment
    }
    known.add(code);
    added = true;
  }
  if (added) grades = await listGrades(true);
  const gradeMap = new Map(grades.filter((g) => g.is_active).map((g) => [g.code, g]));

  const normalizedGrades: Record<string, number> = {};
  let goodGradeSum = 0;
  let undefinedGradeSum = 0;
  let rejectedGradeSum = 0;
  let hasUndefinedGrades = false;
  let hasRejectedGrades = false;

  for (const [rawCode, count] of Object.entries(data.grade_counts)) {
    const code = rawCode.trim().toUpperCase();
    const def = gradeMap.get(code);
    if (!def) {
      return NextResponse.json(
        {
          error: `Unknown or inactive grade code '${rawCode}' in grade_counts. Configure it in Grade Definitions first.`,
          code: "UNKNOWN_GRADE_CODE",
        },
        { status: 400 }
      );
    }
    normalizedGrades[code] = (normalizedGrades[code] ?? 0) + count;
    if (def.category === "good") goodGradeSum += count;
    else if (def.category === "undefined") {
      hasUndefinedGrades = true;
      undefinedGradeSum += count;
    } else if (def.category === "rejected") {
      hasRejectedGrades = true;
      rejectedGradeSum += count;
    }
  }

  if (goodGradeSum !== data.good_count) {
    return NextResponse.json(
      {
        error: `Grade count consistency error: sum of good grade counts (${goodGradeSum}) does not match good_count (${data.good_count}).`,
        code: "GRADE_COUNT_MISMATCH",
      },
      { status: 400 }
    );
  }

  if (hasUndefinedGrades && undefinedGradeSum !== data.undefined_count) {
    return NextResponse.json(
      {
        error: `Grade count consistency error: sum of undefined grade counts (${undefinedGradeSum}) does not match undefined_count (${data.undefined_count}).`,
        code: "GRADE_COUNT_MISMATCH",
      },
      { status: 400 }
    );
  }

  if (hasRejectedGrades && rejectedGradeSum !== data.rejected_count) {
    return NextResponse.json(
      {
        error: `Grade count consistency error: sum of rejected grade counts (${rejectedGradeSum}) does not match rejected_count (${data.rejected_count}).`,
        code: "GRADE_COUNT_MISMATCH",
      },
      { status: 400 }
    );
  }

  try {
    const log = await recordTelemetry({
      machine: auth.machine,
      event_id: data.event_id,
      timestamp: data.timestamp,
      interval_seconds: data.interval_seconds,
      running_seconds: data.running_seconds,
      total_detected: data.total_detected,
      good_count: data.good_count,
      undefined_count: data.undefined_count,
      rejected_count: data.rejected_count,
      grade_counts: normalizedGrades,
      good_weight_kg: data.good_weight_kg,
      undefined_weight_kg: data.undefined_weight_kg,
      rejected_weight_kg: data.rejected_weight_kg,
      total_weight_kg: data.total_weight_kg,
      idle_seconds: data.idle_seconds,
      downtime_seconds: data.downtime_seconds,
      fps: data.fps,
      operating_status: data.operating_status,
    });

    return NextResponse.json(
      {
        ok: true,
        id: log.id,
        machine_id: log.machine_id,
        event_id: log.event_id,
        timestamp: log.timestamp,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DuplicateEventError) {
      return NextResponse.json(
        { error: err.message, code: "DUPLICATE_EVENT_ID" },
        { status: 409 }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to ingest telemetry";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
