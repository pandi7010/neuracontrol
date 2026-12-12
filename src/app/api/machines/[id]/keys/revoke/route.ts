import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, revokeMachineApiKey } from "@/lib/db/repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    let credentialId: string | undefined;
    try {
      const body = (await request.json()) as { credential_id?: string };
      credentialId = body?.credential_id;
    } catch {
      // Optional body
    }
    await revokeMachineApiKey(decodeURIComponent(id), credentialId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to revoke API key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
