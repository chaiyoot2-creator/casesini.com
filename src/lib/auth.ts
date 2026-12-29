import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_SESSION_COOKIE = "casesini_admin_session";
const SESSION_DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AdminSessionPayload {
  id: string;
  email: string;
  name: string;
  role: "owner" | "staff";
  ver?: number;
  exp: number; // unix epoch seconds
}

const revokedAdminMinVersions = new Map<string, number>();
const deactivatedAdminIds = new Set<string>();

export function invalidateAdminSessionsBefore(adminId: string, minValidVersion: number): void {
  const prev = revokedAdminMinVersions.get(adminId) ?? 0;
  if (minValidVersion > prev) {
    revokedAdminMinVersions.set(adminId, minValidVersion);
  }
}

export function markAdminDeactivated(adminId: string): void {
  deactivatedAdminIds.add(adminId);
}

export function syncAdminSessionStates(
  admins: Array<{ id: string; token_version: number; is_active: boolean }>
): void {
  deactivatedAdminIds.clear();
  for (const admin of admins) {
    if (!admin.is_active) {
      deactivatedAdminIds.add(admin.id);
    }
    invalidateAdminSessionsBefore(admin.id, admin.token_version ?? 1);
  }
}

export function clearRevokedAdminCache(): void {
  revokedAdminMinVersions.clear();
  deactivatedAdminIds.clear();
}

export interface AdminSessionResult {
  authenticated: boolean;
  via?: "bearer" | "cookie";
  admin?: Omit<AdminSessionPayload, "exp">;
}

/**
 * Constant-time string comparison using SHA-256 digests so lengths never leak
 * via timing or throw RangeError from timingSafeEqual.
 */
export function safeTokenEqual(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash("sha256").update(provided, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Hash a plaintext password with Node scrypt + 16-byte random salt.
 * Stored format: `scrypt$<saltHex>$<hashHex>`
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export async function hashPasswordAsync(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

/**
 * Constant-time password verification against a stored `scrypt$...` hash.
 */
export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function verifyPasswordAsync(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function getAdminToken(): string | undefined {
  const token = process.env.CASESINI_MCP_ADMIN_TOKEN?.trim();
  return token ? token : undefined;
}

export function getAdminSessionSecret(): string | undefined {
  const explicit = process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  // Require dedicated ADMIN_SESSION_SECRET in production (key separation from MCP bearer token)
  if (process.env.NODE_ENV === "production") {
    return undefined;
  }
  const fallbackToken = getAdminToken();
  return fallbackToken ? fallbackToken : undefined;
}

export function extractBearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match ? match[1].trim() : null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signSessionBody(bodyB64: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(bodyB64, "utf8")
    .digest("base64url");
}

/**
 * Creates a stateless HMAC-SHA256 signed session token (`<payloadB64>.<sigB64>`).
 * Throws if neither ADMIN_SESSION_SECRET nor CASESINI_MCP_ADMIN_TOKEN is configured.
 */
export function createAdminSessionToken(
  admin: Omit<AdminSessionPayload, "exp">,
  ttlSeconds = SESSION_DEFAULT_TTL_SECONDS
): string {
  const secret = getAdminSessionSecret();
  if (!secret) {
    throw new Error("Admin session secret is not configured");
  }
  const payload: AdminSessionPayload = {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    ver: admin.ver ?? 1,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const bodyB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = signSessionBody(bodyB64, secret);
  return `${bodyB64}.${sig}`;
}

/**
 * Verifies signature & expiry of a signed admin session token.
 * Fails closed when secret is unset or signature/payload is invalid.
 */
export function verifyAdminSessionToken(
  token: string | null | undefined
): AdminSessionPayload | null {
  if (!token) return null;
  const secret = getAdminSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const bodyB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);

  const expectedSig = signSessionBody(bodyB64, secret);
  if (!safeTokenEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(bodyB64, "base64url").toString("utf8")
    ) as Partial<AdminSessionPayload>;
    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.name !== "string" ||
      (parsed.role !== "owner" && parsed.role !== "staff") ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (deactivatedAdminIds.has(parsed.id)) {
      return null;
    }
    const ver = typeof parsed.ver === "number" ? parsed.ver : 1;
    const minValid = revokedAdminMinVersions.get(parsed.id);
    if (minValid !== undefined && ver < minValid) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      ver,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies a Bearer token against CASESINI_MCP_ADMIN_TOKEN.
 * Fails closed when CASESINI_MCP_ADMIN_TOKEN is unset. Used by /api/mcp.
 */
export function verifyAdminBearer(request: Request): boolean {
  const expected = getAdminToken();
  if (!expected) return false;
  const provided = extractBearerToken(request.headers.get("authorization"));
  return safeTokenEqual(provided, expected);
}

/**
 * Defense-in-depth CSRF check for cookie-authenticated mutating requests.
 * Rejects cross-site Origin or Sec-Fetch-Site headers; allows same-origin
 * and non-browser requests where neither header is sent.
 */
export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  const origin = request.headers.get("origin")?.trim();
  if (!origin) return true;

  try {
    const originHost = new URL(origin).origin;
    const reqUrl = new URL(request.url);
    if (originHost === reqUrl.origin) return true;

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (siteUrl && originHost === new URL(siteUrl).origin) return true;
  } catch {
    return false;
  }

  return false;
}

/**
 * Returns full authentication state for a Request (accepts either
 * Bearer CASESINI_MCP_ADMIN_TOKEN or a signed HttpOnly session cookie).
 */
export function getAdminSession(request: Request): AdminSessionResult {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookieToken = parseCookieValue(cookieHeader, ADMIN_SESSION_COOKIE);
  const payload = verifyAdminSessionToken(cookieToken);
  if (payload) {
    if (!verifySameOrigin(request)) {
      return { authenticated: false };
    }
    return {
      authenticated: true,
      via: "cookie",
      admin: {
        id: payload.id,
        email: payload.email,
        name: payload.name,
        role: payload.role,
        ver: payload.ver,
      },
    };
  }

  if (verifyAdminBearer(request)) {
    return {
      authenticated: true,
      via: "bearer",
    };
  }

  return { authenticated: false };
}

/**
 * Verifies either Authorization: Bearer <token> or a valid signed admin session cookie.
 */
export function verifyAdminRequest(request: Request): boolean {
  return getAdminSession(request).authenticated;
}

/**
 * Verifies signed admin session cookie in Next.js Server Components / Server Actions.
 */
export async function verifyAdminCookie(): Promise<boolean> {
  const store = await cookies();
  const cookieToken = store.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(cookieToken) !== null;
}

function parseCookieValue(cookieHeader: string, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function buildAdminCookieHeader(
  sessionToken: string,
  maxAgeSeconds = SESSION_DEFAULT_TTL_SECONDS
): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function buildClearAdminCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
