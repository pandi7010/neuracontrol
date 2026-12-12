import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteGrade, NotFoundError, updateGrade } from "@/lib/db/repository";

const UpdateGradeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  category: z.enum(["good", "undefined", "rejected"]).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  sort_order: z.number().int().min(0).max(999).optional(),
  is_active: z.boolean().optional(),
  description: z.string().trim().max(240).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = UpdateGradeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid grade update" },
      { status: 400 }
    );
  }

  try {
    const { id } = await context.params;
    const grade = await updateGrade(id, parsed.data);
    return NextResponse.json({ grade });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to update grade";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteGrade(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to delete grade";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
