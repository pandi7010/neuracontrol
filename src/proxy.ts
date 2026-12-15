import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, getClientIp, safeCompareSecret, verifySessionToken } from "@/lib/security";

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

  // Hosting health check: returns only the monitoring thresholds.
  if (request.method === "GET" && pathname === "/api/settings") {
    return NextResponse.next();
  }

  // The login page and its endpoints are always reachable (the password is the protection there).
  if (pathname === "/login" || pathname === "/api/login" || pathname === "/api/logout") {
    return NextResponse.next();
  }

  const allowedIpsRaw = process.env.ADMIN_ALLOWED_IPS?.trim();
  const gatewayHeader = process.env.ADMIN_GATEWAY_HEADER?.trim();
  const gatewaySecret = process.env.ADMIN_GATEWAY_SECRET?.trim();
  const passwordConfigured = Boolean(process.env.ADMIN_PASSWORD?.trim());
  const gatewayConfigured = Boolean(gatewayHeader && gatewaySecret);
  const hasNetworkRules = Boolean(allowedIpsRaw) || gatewayConfigured;

  // Fail closed: a public deployment without any admin protection serves nothing but the machine API.
  if (process.env.NODE_ENV === "production" && !hasNetworkRules && !passwordConfigured) {
    return NextResponse.json(
      {
        error: "Administrator access is not configured. Set ADMIN_PASSWORD (or ADMIN_ALLOWED_IPS / the gateway header variables) on the server.",
        code: "ADMIN_ACCESS_NOT_CONFIGURED",
        your_ip: getClientIp(request.headers),
      },
      { status: 403 }
    );
  }

  if (!hasNetworkRules && !passwordConfigured) {
    return NextResponse.next(); // development without any protection configured
  }

  // 1) Network rules (allowed IP and / or private gateway header): all configured rules must pass.
  let networkOk = hasNetworkRules;
  if (allowedIpsRaw) {
    const allowedSet = new Set(
      allowedIpsRaw
        .split(",")
        .map((ip) => ip.trim())
        .filter(Boolean)
    );
    const clientIp = getClientIp(request.headers);
    const isLocal = clientIp === "127.0.0.1" || clientIp === "::1" || clientIp === "::ffff:127.0.0.1";
    if (!allowedSet.has(clientIp) && !(isLocal && allowedSet.has("localhost"))) networkOk = false;
  }
  if (gatewayConfigured) {
    const provided = request.headers.get(gatewayHeader as string) ?? "";
    if (!provided || !safeCompareSecret(provided, gatewaySecret as string)) networkOk = false;
  }
  if (networkOk) return NextResponse.next();

  // 2) Password session (any network): signed cookie set by /api/login.
  if (passwordConfigured && verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.next();
  }

  // Not allowed.
  if (passwordConfigured) {
    if (request.method === "GET" && !pathname.startsWith("/api/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.json({ error: "Login required.", code: "LOGIN_REQUIRED" }, { status: 401 });
  }
  return NextResponse.json(
    { error: "Access restricted to authorized private gateway / allowlisted network.", code: "NETWORK_ACCESS_DENIED" },
    { status: 403 }
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
