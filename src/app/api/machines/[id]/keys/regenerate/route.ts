import { publicOrigin } from "@/lib/security";
import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, regenerateMachineApiKey } from "@/lib/db/repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await regenerateMachineApiKey(decodeURIComponent(id));
    const origin = publicOrigin(request.headers, request.nextUrl.origin);

    return NextResponse.json({
      machine: result.machine,
      api_key: result.apiKey,
      key_prefix: result.keyPrefix,
      endpoints: {
        telemetry: `${origin}/api/v1/telemetry`,
        heartbeat: `${origin}/api/v1/heartbeat`,
      },
      note: "Previous API keys for this machine have been revoked. Save this key now; it will not be shown again.",
    });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to regenerate API key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
