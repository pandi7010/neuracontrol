import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ConflictError, createGrade, listGrades } from "@/lib/db/repository";

const CreateGradeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Grade code is required")
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  name: z.string().trim().min(1, "Grade name is required").max(80),
  category: z.enum(["good", "undefined", "rejected"]).default("good"),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Invalid hex color").default("#2563eb"),
  sort_order: z.number().int().min(0).max(999).default(100),
  description: z.string().trim().max(240).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const includeInactive = request.nextUrl.searchParams.get("includeInactive") !== "false";
    const grades = await listGrades(includeInactive);
    return NextResponse.json({ grades });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load grade definitions";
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

  const parsed = CreateGradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid grade payload" },
      { status: 400 }
    );
  }

  try {
    const grade = await createGrade(parsed.data);
    return NextResponse.json({ grade }, { status: 201 });
  } catch (err) {
    if (err instanceof ConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Failed to create grade";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
