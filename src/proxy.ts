import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getClientIp, safeCompareSecret } from "@/lib/security";

/**
 * Network/Gateway protection layer for NeuraControl (Next.js 16 proxy convention).
 *
 * - Never renders an application login screen.
 * - Machine communication endpoints (/api/v1/*) authenticate per-machine via API keys.
 * - Admin routes & internal APIs enforce optional ADMIN_ALLOWED_IPS / ADMIN_GATEWAY_HEADER
 *   when configured, complementing hosting-level private gateways (VPN / Tailscale / Cloudflare Access).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Machine communication endpoints use per-machine API key authentication.
  if (pathname.startsWith("/api/v1/")) {
    return NextResponse.next();
  }

  const allowedIpsRaw = process.env.ADMIN_ALLOWED_IPS?.trim();
  if (allowedIpsRaw) {
    const allowedSet = new Set(
      allowedIpsRaw
        .split(",")
        .map((ip) => ip.trim())
        .filter(Boolean)
    );
    const clientIp = getClientIp(request.headers);
    const isLocal = clientIp === "127.0.0.1" || clientIp === "::1" || clientIp === "::ffff:127.0.0.1";
    if (!allowedSet.has(clientIp) && !(isLocal && allowedSet.has("localhost"))) {
      return NextResponse.json(
        {
          error: "Access restricted to authorized private gateway / allowlisted network.",
          code: "NETWORK_ACCESS_DENIED",
        },
        { status: 403 }
      );
    }
  }

  const gatewayHeader = process.env.ADMIN_GATEWAY_HEADER?.trim();
  const gatewaySecret = process.env.ADMIN_GATEWAY_SECRET?.trim();
  if (gatewayHeader && gatewaySecret) {
    const provided = request.headers.get(gatewayHeader) ?? "";
    if (!provided || !safeCompareSecret(provided, gatewaySecret)) {
      return NextResponse.json(
        {
          error: "Missing or invalid private access gateway verification header.",
          code: "GATEWAY_VERIFICATION_FAILED",
        },
        { status: 403 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
