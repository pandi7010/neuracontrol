import { publicOrigin } from "@/lib/security";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDashboardData, registerMachine } from "@/lib/db/repository";

const RegisterMachineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "PC / Machine Name must be at least 2 characters")
    .max(100, "PC / Machine Name must be at most 100 characters"),
  factory_name: z.string().trim().max(100).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await getDashboardData({
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      includeSample: sp.get("includeSample") === "true",
    });
    return NextResponse.json({ machines: data.machines, thresholds: data.thresholds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load machines";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = RegisterMachineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid machine details",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const result = await registerMachine({
      name: parsed.data.name,
      factory_name: parsed.data.factory_name ?? null,
      location: parsed.data.location ?? null,
    });

    const origin = publicOrigin(request.headers, request.nextUrl.origin);

    return NextResponse.json(
      {
        machine: result.machine,
        api_key: result.apiKey,
        key_prefix: result.keyPrefix,
        endpoints: {
          telemetry: `${origin}/api/v1/telemetry`,
          heartbeat: `${origin}/api/v1/heartbeat`,
        },
        note: "Store this API key securely now. It will never be displayed again.",
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to register machine";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
