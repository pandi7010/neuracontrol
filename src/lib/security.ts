import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Generates a unique, human-readable industrial machine ID.
 * Example: NC-MCH-4A9F21C0
 */
export function generateMachineId(): string {
  const hex = randomBytes(4).toString("hex").toUpperCase();
  return `NC-MCH-${hex}`;
}

/**
 * Generates a cryptographically secure, high-entropy machine API key.
 * Displayed to the administrator exactly once upon creation or regeneration.
 */
export function generateRawApiKey(): string {
  const token = randomBytes(32).toString("base64url");
  return `nc_live_${token}`;
}

/**
 * Computes a deterministic cryptographic hash of a machine API key.
 * Uses HMAC-SHA256 when API_KEY_PEPPER is configured, or SHA-256 otherwise.
 * Only the resulting hex digest is ever persisted in machine_credentials.
 */
export function hashApiKey(rawKey: string): string {
  const pepper = process.env.API_KEY_PEPPER?.trim();
  if (pepper) {
    return createHmac("sha256", pepper).update(rawKey, "utf8").digest("hex");
  }
  return createHash("sha256").update(rawKey, "utf8").digest("hex");
}

/**
 * Extracts a safe display prefix (first 14 characters) for administrator identification.
 */
export function extractKeyPrefix(rawKey: string): string {
  return rawKey.slice(0, 14);
}

/**
 * Extracts machine API key from Authorization Bearer or x-api-key header.
 */
export function extractMachineApiKey(headers: Headers): string | null {
  const authHeader = headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  const apiKeyHeader = headers.get("x-api-key")?.trim();
  if (apiKeyHeader && apiKeyHeader.length > 0) {
    return apiKeyHeader;
  }
  return null;
}

/**
 * Constant-time string equality check for shared gateway secrets.
 */
export function safeCompareSecret(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Extracts client IP from reverse-proxy headers.
 */
export function getClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const xRealIp = headers.get("x-real-ip")?.trim();
  if (xRealIp) return xRealIp;
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return "127.0.0.1";
}

/**
 * Public address of this site. Behind a reverse proxy (Render) the request origin is http://localhost:<port>.
 */
export function publicOrigin(headers: Headers, fallback: string): string {
  const configured = (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL)?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (host) return `${headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https"}://${host}`;
  return fallback;
}

/**
 * Admin session cookie (password login, for devices whose IP changes, e.g. a phone on mobile data).
 * Token = "<expiry unix seconds>.<HMAC-SHA256 of the expiry>"; nothing secret is stored in it, and it is checked in constant time.
 */
export const SESSION_COOKIE = "nc_admin";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

function sessionSecret(): string {
  return (process.env.ADMIN_SESSION_SECRET || process.env.API_KEY_PEPPER || "").trim();
}

export function createSessionToken(nowSeconds = Math.floor(Date.now() / 1000)): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiry = String(nowSeconds + SESSION_TTL_SECONDS);
  const mac = createHmac("sha256", secret).update(`session:${expiry}`, "utf8").digest("hex");
  return `${expiry}.${mac}`;
}

export function verifySessionToken(token: string | undefined, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const secret = sessionSecret();
  if (!secret || !token) return false;
  const [expiry, mac] = token.split(".");
  if (!expiry || !mac || !/^\d+$/.test(expiry) || Number(expiry) < nowSeconds) return false;
  const expected = createHmac("sha256", secret).update(`session:${expiry}`, "utf8").digest("hex");
  return safeCompareSecret(mac, expected);
}
