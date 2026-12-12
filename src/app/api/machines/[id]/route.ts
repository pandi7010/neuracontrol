import { NextRequest, NextResponse } from "next/server";
import { deleteMachine, getMachineDetailData, NotFoundError } from "@/lib/db/repository";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const sp = request.nextUrl.searchParams;
    const data = await getMachineDetailData(decodeURIComponent(id), {
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
    });
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to load machine details";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteMachine(decodeURIComponent(id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to delete machine";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
