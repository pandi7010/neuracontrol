import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, createSessionToken, getClientIp, safeCompareSecret } from "@/lib/security";

// Failed attempts per client IP (in memory: enough to stop guessing on a single instance).
const failures = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 5;

export async function POST(request: NextRequest) {
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!password) {
    return NextResponse.json({ error: "Password login is not configured on the server." }, { status: 404 });
  }
  const ip = getClientIp(request.headers);
  const now = Date.now();
  const record = failures.get(ip);
  if (record && now - record.first > WINDOW_MS) failures.delete(ip);
  const current = failures.get(ip);
  if (current && current.count >= MAX_FAILURES) {
    return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
  }

  let body: { password?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const given = typeof body.password === "string" ? body.password : "";
  if (!given || !safeCompareSecret(given, password)) {
    const entry = failures.get(ip) ?? { count: 0, first: now };
    entry.count += 1;
    failures.set(ip, entry);
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }
  failures.delete(ip);

  const token = createSessionToken();
  if (!token) {
    return NextResponse.json({ error: "Server has no session secret (set API_KEY_PEPPER or ADMIN_SESSION_SECRET)." }, { status: 500 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
