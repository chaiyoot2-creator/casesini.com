import crypto from "node:crypto";

const ENC_PREFIX = "enc:v1:";
const KEY_SALT = "casesini-content-studio-aes256gcm-v1";

function getEncryptionSecret(): string {
  const dedicated = process.env.CONTENT_ENCRYPTION_KEY?.trim();
  if (dedicated && dedicated.length >= 16) return dedicated;
  const session = process.env.ADMIN_SESSION_SECRET?.trim();
  if (session && session.length >= 16) return session;
  const mcp = process.env.CASESINI_MCP_ADMIN_TOKEN?.trim();
  if (mcp && mcp.length >= 12) return mcp;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "CONTENT_ENCRYPTION_KEY or ADMIN_SESSION_SECRET must be set in production"
    );
  }
  return "casesini-dev-content-encryption-key-local-only";
}

function deriveAesKey(): Buffer {
  return crypto.scryptSync(getEncryptionSecret(), KEY_SALT, 32);
}

export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveAesKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(ciphertext: string): string {
  const trimmed = ciphertext.trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith(ENC_PREFIX)) {
    return trimmed;
  }
  const body = trimmed.slice(ENC_PREFIX.length);
  const parts = body.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted secret payload");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", deriveAesKey(), iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

export function maskSecret(secret: string | null | undefined): string | null {
  if (!secret || !secret.trim()) return null;
  const clean = secret.trim();
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}

/**
 * Blocks SSRF targets (non-HTTP(S), localhost, RFC1918, link-local, metadata IPs, IPv6 private).
 */
export function assertSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are allowed");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("169.254.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host)
  ) {
    throw new Error("Private, loopback, or link-local hosts are not allowed");
  }
  return parsed;
}

const INTERNAL_LEAK_PATTERNS: RegExp[] = [
  /\b(?:taobao|tmall|1688|alibaba)\.com\b/i,
  /\bhand_carry_air\b/i,
  /\bcarrier_person\b/i,
  /\bflight_or_round\b/i,
  /\best_margin_pct\b/i,
  /\bsource_price\b/i,
  /\bsupplier_sku_id\b/i,
  /คนหิ้ว(?:ทางเครื่องบิน)?/i,
];

export function findInternalLeak(payload: unknown): string | null {
  const serialized =
    typeof payload === "string" ? payload : JSON.stringify(payload ?? "");
  for (const pattern of INTERNAL_LEAK_PATTERNS) {
    const match = serialized.match(pattern);
    if (match) {
      return match[0];
    }
  }
  return null;
}

export function assertNoInternalLeak(payload: unknown): void {
  const hit = findInternalLeak(payload);
  if (hit) {
    throw new Error(
      `Public content blocked: contains restricted internal sourcing or logistics term ("${hit}")`
    );
  }
}
