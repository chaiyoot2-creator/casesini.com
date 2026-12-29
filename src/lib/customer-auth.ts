import crypto from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  getAdminSessionSecret,
  safeTokenEqual,
  verifySameOrigin,
} from "@/lib/auth";

export const CUSTOMER_SESSION_COOKIE = "casesini_customer_session";
const CUSTOMER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const HMAC_NAMESPACE = "casesini-customer-v1:";

export interface CustomerSessionPayload {
  id: string;
  email: string | null;
  name: string;
  ver: number;
  exp: number;
}

export interface CustomerSessionResult {
  authenticated: boolean;
  customer?: Omit<CustomerSessionPayload, "exp">;
}

const revokedCustomerMinVersions = new Map<string, number>();

export function invalidateCustomerSessionsBefore(
  customerId: string,
  minValidVersion: number
): void {
  const prev = revokedCustomerMinVersions.get(customerId) ?? 0;
  if (minValidVersion > prev) {
    revokedCustomerMinVersions.set(customerId, minValidVersion);
  }
}

export function clearRevokedCustomerCache(): void {
  revokedCustomerMinVersions.clear();
}

export function getCustomerSessionSecret(): string | undefined {
  const explicit = process.env.CUSTOMER_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  return getAdminSessionSecret();
}

function signBody(bodyB64: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${HMAC_NAMESPACE}${bodyB64}`, "utf8")
    .digest("base64url");
}

export function createCustomerSessionToken(
  customer: { id: string; email: string | null; name: string; ver?: number },
  ttlSeconds = CUSTOMER_SESSION_TTL_SECONDS
): string {
  const secret = getCustomerSessionSecret();
  if (!secret) {
    throw new Error("Customer session secret is not configured");
  }
  const payload: CustomerSessionPayload = {
    id: customer.id,
    email: customer.email ?? null,
    name: customer.name,
    ver: customer.ver ?? 1,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signBody(bodyB64, secret);
  return `${bodyB64}.${sig}`;
}

export function verifyCustomerSessionToken(
  token: string | null | undefined
): CustomerSessionPayload | null {
  if (!token) return null;
  const secret = getCustomerSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const bodyB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);

  const expectedSig = signBody(bodyB64, secret);
  if (!safeTokenEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(bodyB64, "base64url").toString("utf8")
    ) as Partial<CustomerSessionPayload>;

    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      typeof parsed.name !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    const ver = typeof parsed.ver === "number" ? parsed.ver : 1;
    const minValid = revokedCustomerMinVersions.get(parsed.id);
    if (minValid !== undefined && ver < minValid) {
      return null;
    }

    return {
      id: parsed.id,
      email: typeof parsed.email === "string" ? parsed.email : null,
      name: parsed.name,
      ver,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieFromHeader(
  cookieHeader: string,
  name: string
): string | null {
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
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function getCustomerSession(request: Request): CustomerSessionResult {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const token = parseCookieFromHeader(cookieHeader, CUSTOMER_SESSION_COOKIE);
  const payload = verifyCustomerSessionToken(token);
  if (!payload) return { authenticated: false };

  if (!verifySameOrigin(request)) {
    return { authenticated: false };
  }

  return {
    authenticated: true,
    customer: {
      id: payload.id,
      email: payload.email,
      name: payload.name,
      ver: payload.ver,
    },
  };
}

/**
 * Verifies the customer session against the database (`is_active` and `token_version`)
 * so deactivated or logged-out accounts fail closed even across server restarts.
 */
export async function getActiveCustomerFromRequest(
  request: Request
): Promise<schema.CustomerUserRow | null> {
  const session = getCustomerSession(request);
  if (!session.authenticated || !session.customer) return null;

  const db = await ensureDbReady();
  const [user] = await db
    .select()
    .from(schema.customerUsers)
    .where(eq(schema.customerUsers.id, session.customer.id))
    .limit(1);

  if (!user || !user.is_active) return null;
  if ((session.customer.ver ?? 1) < (user.token_version ?? 1)) {
    invalidateCustomerSessionsBefore(user.id, user.token_version);
    return null;
  }

  return user;
}

export async function getCustomerFromServerCookies(): Promise<CustomerSessionPayload | null> {
  const store = await cookies();
  const token = store.get(CUSTOMER_SESSION_COOKIE)?.value;
  return verifyCustomerSessionToken(token);
}

export function buildCustomerCookieHeader(
  sessionToken: string,
  maxAgeSeconds = CUSTOMER_SESSION_TTL_SECONDS
): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${CUSTOMER_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export function buildClearCustomerCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${CUSTOMER_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export interface PasswordResetPayload {
  id: string;
  email: string;
  ver: number;
  exp: number;
}

const RESET_NAMESPACE = "casesini-pwreset-v1:";

export function createPasswordResetToken(
  customer: { id: string; email: string; ver: number },
  ttlSeconds = 1800
): string {
  const secret = getCustomerSessionSecret();
  if (!secret) {
    throw new Error("Customer session secret is not configured");
  }
  const payload: PasswordResetPayload = {
    id: customer.id,
    email: customer.email.trim().toLowerCase(),
    ver: customer.ver,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${RESET_NAMESPACE}${bodyB64}`, "utf8")
    .digest("base64url");
  return `${bodyB64}.${sig}`;
}

export function verifyPasswordResetToken(
  token: string | null | undefined
): PasswordResetPayload | null {
  if (!token) return null;
  const secret = getCustomerSessionSecret();
  if (!secret) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const bodyB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${RESET_NAMESPACE}${bodyB64}`, "utf8")
    .digest("base64url");
  if (!safeTokenEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(bodyB64, "base64url").toString("utf8")
    ) as Partial<PasswordResetPayload>;
    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.ver !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      ver: parsed.ver,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
