import crypto from "node:crypto";
import dns from "node:dns/promises";
import dnsCallback from "node:dns";
import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { getUploadDir } from "@/lib/env";

export type AllowedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/avif";

export type AllowedVideoMime = "video/mp4" | "video/webm";
export type AllowedMediaMime = AllowedImageMime | AllowedVideoMime;

export interface SavedMediaResult {
  url: string;
  filename: string;
  mime: AllowedMediaMime;
  size_bytes: number;
}

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB images
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB videos
const FETCH_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export const MIME_TO_EXT: Record<AllowedMediaMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export const EXT_TO_MIME: Record<string, AllowedMediaMime> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const ALLOWED_IMAGE_MIMES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);
const ALLOWED_MIMES = new Set<string>(Object.keys(MIME_TO_EXT));

export function isAllowedImageMime(mime: string | null | undefined): mime is AllowedImageMime {
  if (!mime) return false;
  return ALLOWED_IMAGE_MIMES.has(mime.split(";")[0].trim().toLowerCase());
}

export function isAllowedMediaMime(mime: string | null | undefined): mime is AllowedMediaMime {
  if (!mime) return false;
  return ALLOWED_MIMES.has(mime.split(";")[0].trim().toLowerCase());
}

/**
 * Inspects leading magic bytes to verify genuine MP4 or WebM video data.
 */
export function detectVideoMimeFromMagicBytes(buf: Buffer): AllowedVideoMime | null {
  if (buf.length < 12) return null;
  // WebM / EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return "video/webm";
  }
  // MP4 / ISO BMFF: "ftyp" at offset 4..8 (excluding avif/avis brands)
  if (buf.toString("ascii", 4, 8) === "ftyp") {
    const brand = buf.toString("ascii", 8, Math.min(buf.length, 64));
    if (!brand.includes("avif") && !brand.includes("avis")) {
      return "video/mp4";
    }
  }
  return null;
}

export function detectMediaMimeFromMagicBytes(buf: Buffer): AllowedMediaMime | null {
  return detectImageMimeFromMagicBytes(buf) ?? detectVideoMimeFromMagicBytes(buf);
}

/**
 * Inspects leading magic bytes to verify genuine JPEG, PNG, WebP, or AVIF image data.
 */
export function detectImageMimeFromMagicBytes(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  // AVIF: ISO BMFF box with "ftyp" at offset 4..8 and avif/avis brand
  if (buf.toString("ascii", 4, 8) === "ftyp") {
    const headerSlice = buf.toString("ascii", 8, Math.min(buf.length, 64));
    if (headerSlice.includes("avif") || headerSlice.includes("avis")) {
      return "image/avif";
    }
  }

  return null;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "::" || normalized === "::1") return true;

  // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIpv4(mapped);
    }
    // Hex form ::ffff:7f00:0001
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      if (Number.isInteger(hi) && Number.isInteger(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIpv4(ipv4);
      }
    }
    return true;
  }

  // Unique local fc00::/7 (fc.. or fd..) and link-local fe80::/10 (fe80..febf)
  const firstSegment = normalized.split(":")[0] ?? "";
  if (firstSegment.startsWith("fc") || firstSegment.startsWith("fd")) return true;
  if (/^fe[89ab]/.test(firstSegment)) return true;
  if (firstSegment.startsWith("ff")) return true; // multicast

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(cleaned);
  if (version === 4) return isPrivateIpv4(cleaned);
  if (version === 6) return isPrivateIpv6(cleaned);
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  if (net.isIP(host) !== 0) {
    return isBlockedIp(host);
  }

  // Reject decimal/octal/hex single-token IP obfuscations (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }

  return false;
}

export async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid media URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol} (only http/https allowed)`);
  }

  if (parsed.username || parsed.password) {
    throw new Error("Credentials in media URLs are not allowed");
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(hostname)) {
    throw new Error(`Blocked SSRF target hostname: ${hostname}`);
  }

  // Resolve DNS to block hostnames pointing to private/loopback IPs
  if (net.isIP(hostname) === 0) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Failed to resolve media host: ${hostname}`);
    }
    if (records.length === 0) {
      throw new Error(`No DNS records found for media host: ${hostname}`);
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new Error(`Blocked SSRF target IP resolved for ${hostname}`);
      }
    }
  }

  return parsed;
}

function buildFetchHeaders(url: URL): Record<string, string> {
  const host = url.hostname.toLowerCase();
  const headers: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5",
  };

  if (
    host.endsWith(".alicdn.com") ||
    host.endsWith(".taobao.com") ||
    host.endsWith(".tmall.com") ||
    host.endsWith(".tbcdn.cn")
  ) {
    headers.Referer = "https://item.taobao.com/";
  } else if (host.endsWith(".1688.com") || host.endsWith(".aliimg.com")) {
    headers.Referer = "https://detail.1688.com/";
  } else if (host.endsWith(".alibaba.com")) {
    headers.Referer = "https://www.alibaba.com/";
  }

  return headers;
}

function sanitizePrefix(prefix?: string): string {
  const cleaned = (prefix ?? "img")
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return cleaned || "img";
}

function isProductsSubdirUploadDir(): boolean {
  const resolved = path.resolve(getUploadDir());
  return path.basename(resolved).toLowerCase() === "products";
}

export function getProductsUploadDir(): string {
  const resolved = path.resolve(getUploadDir());
  return isProductsSubdirUploadDir() ? resolved : path.join(resolved, "products");
}

/**
 * Resolves a relative path segment array inside UPLOAD_DIR and returns the absolute path
 * only if it stays strictly inside UPLOAD_DIR without any path traversal.
 * Supports both UPLOAD_DIR=./uploads and UPLOAD_DIR=/app/uploads/products seamlessly.
 */
export function resolveSafeMediaPath(segments: string[]): string | null {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  for (const rawSeg of segments) {
    if (typeof rawSeg !== "string" || !rawSeg.trim()) return null;
    if (
      rawSeg === "." ||
      rawSeg === ".." ||
      rawSeg.includes("..") ||
      rawSeg.includes("/") ||
      rawSeg.includes("\\") ||
      rawSeg.includes("\0") ||
      rawSeg.includes(":")
    ) {
      return null;
    }
  }

  const baseDir = path.resolve(getUploadDir());
  const effectiveSegments =
    isProductsSubdirUploadDir() &&
    segments[0].toLowerCase() === "products" &&
    segments.length > 1
      ? segments.slice(1)
      : segments;

  const resolved = path.resolve(baseDir, ...effectiveSegments);
  const rel = path.relative(baseDir, resolved);

  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }

  return resolved;
}

async function writeVerifiedImage(
  buffer: Buffer,
  mime: AllowedMediaMime,
  prefix?: string
): Promise<SavedMediaResult> {
  const isVideo = mime.startsWith("video/");
  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_MEDIA_BYTES;
  if (buffer.length === 0) {
    throw new Error("Media payload is empty");
  }
  if (buffer.length > maxBytes) {
    throw new Error(
      `Media exceeds maximum allowed size of ${maxBytes} bytes (${isVideo ? "25MB" : "10MB"})`
    );
  }

  const ext = MIME_TO_EXT[mime];
  const safePrefix = sanitizePrefix(prefix);
  const shortHash = crypto.randomBytes(2).toString("hex");
  const filename = `${safePrefix}-${shortHash}.${ext}`;

  const productsDir = getProductsUploadDir();
  await fs.mkdir(productsDir, { recursive: true });
  const targetPath = path.join(productsDir, filename);
  await fs.writeFile(targetPath, buffer);

  return {
    url: `/api/media/products/${filename}`,
    filename,
    mime,
    size_bytes: buffer.length,
  };
}

interface SafeHttpResult {
  status: number;
  location?: string;
  contentType?: string;
  buffer?: Buffer;
}

/**
 * Performs a single HTTP/HTTPS GET request with a custom DNS lookup hook that
 * validates every resolved IP at socket-connect time, preventing DNS rebinding TOCTOU.
 */
function safeHttpGetOnce(
  url: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<SafeHttpResult> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    let settled = false;
    const finish = (err: Error | null, res?: SafeHttpResult) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(res!);
    };

    const req = mod.request(
      url,
      {
        method: "GET",
        headers,
        timeout: timeoutMs,
        lookup: (hostname, options, cb) => {
          dnsCallback.lookup(hostname, options, (err, address, family) => {
            if (err) {
              cb(err, address, family);
              return;
            }
            if (Array.isArray(address)) {
              for (const rec of address) {
                if (isBlockedIp(rec.address)) {
                  cb(new Error(`Blocked SSRF target IP resolved for ${hostname}`), address, family);
                  return;
                }
              }
            } else if (typeof address === "string" && isBlockedIp(address)) {
              cb(new Error(`Blocked SSRF target IP resolved for ${hostname}`), address, family);
              return;
            }
            cb(null, address, family);
          });
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : undefined;
        const rawCt = res.headers["content-type"];
        const contentType = Array.isArray(rawCt) ? rawCt[0] : rawCt;

        if (status >= 300 && status < 400 && location) {
          res.resume();
          finish(null, { status, location, contentType });
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          finish(null, { status, contentType });
          return;
        }

        const headerMime = contentType?.split(";")[0]?.trim().toLowerCase();
        const limit = headerMime?.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_MEDIA_BYTES;
        const contentLength = Number(res.headers["content-length"]);
        if (Number.isFinite(contentLength) && contentLength > limit) {
          res.destroy();
          finish(new Error(`Remote image exceeds maximum allowed size of ${limit} bytes`));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > limit) {
            res.destroy();
            finish(new Error(`Remote image exceeds maximum allowed size of ${limit} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          finish(null, { status, contentType, buffer: Buffer.concat(chunks) });
        });
        res.on("error", (err) => finish(err));
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error(`Timed out after ${timeoutMs / 1000}s fetching remote image`));
    });
    req.on("error", (err) => finish(err));
    req.end();
  });
}

/**
 * Fetches a remote image safely (SSRF-guarded with socket-level DNS validation,
 * 15s timeout, max 10MB/25MB, magic-byte MIME verified) and persists it under `<UPLOAD_DIR>/products/`.
 */
export async function saveMediaFromUrl(
  url: string,
  prefix?: string
): Promise<SavedMediaResult> {
  let currentUrl = await assertSafeRemoteUrl(url);

  let result: SafeHttpResult | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    result = await safeHttpGetOnce(
      currentUrl,
      buildFetchHeaders(currentUrl),
      FETCH_TIMEOUT_MS
    );

    if (result.status >= 300 && result.status < 400 && result.location) {
      if (hop === MAX_REDIRECTS) {
        throw new Error("Too many redirects while fetching remote image");
      }
      const nextHref = new URL(result.location, currentUrl).toString();
      currentUrl = await assertSafeRemoteUrl(nextHref);
      continue;
    }
    break;
  }

  if (!result) {
    throw new Error("Failed to fetch remote image");
  }

  if (result.status < 200 || result.status >= 300 || !result.buffer) {
    throw new Error(`Remote server returned HTTP ${result.status} while fetching image`);
  }

  const headerMime = result.contentType?.split(";")[0]?.trim().toLowerCase();
  const detectedMime = detectMediaMimeFromMagicBytes(result.buffer);

  if (!detectedMime) {
    throw new Error(
      `Unsupported or unrecognized media format (Content-Type: ${headerMime ?? "unknown"}). Allowed: jpeg, png, webp, avif, mp4, webm`
    );
  }

  if (headerMime && headerMime !== "application/octet-stream" && !isAllowedMediaMime(headerMime)) {
    throw new Error(`Disallowed Content-Type header: ${headerMime}`);
  }

  return await writeVerifiedImage(result.buffer, detectedMime, prefix);
}

/**
 * Validates raw media bytes directly (zero base64 round-trip overhead), checks
 * size limits and magic bytes, and saves under `<UPLOAD_DIR>/products/`.
 */
export async function saveMediaFromBuffer(
  buffer: Buffer,
  filenameHint?: string,
  mime?: string
): Promise<SavedMediaResult> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Media buffer is empty");
  }

  const declaredMime = mime?.split(";")[0]?.trim().toLowerCase();
  if (declaredMime && !isAllowedMediaMime(declaredMime)) {
    throw new Error(
      `Unsupported declared MIME type: ${declaredMime}. Allowed: jpeg, png, webp, avif, mp4, webm`
    );
  }

  const initialMaxBytes = declaredMime?.startsWith("video/")
    ? MAX_VIDEO_BYTES
    : MAX_MEDIA_BYTES;
  if (buffer.length > initialMaxBytes) {
    throw new Error(
      `Media exceeds maximum allowed size of ${initialMaxBytes} bytes`
    );
  }

  const detectedMime = detectMediaMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new Error(
      "Invalid media magic bytes; only JPEG, PNG, WebP, AVIF, MP4, and WebM are supported"
    );
  }

  if (declaredMime && declaredMime !== detectedMime) {
    throw new Error(
      `Declared MIME (${declaredMime}) does not match detected media bytes (${detectedMime})`
    );
  }

  const detectedMaxBytes = detectedMime.startsWith("video/")
    ? MAX_VIDEO_BYTES
    : MAX_MEDIA_BYTES;
  if (buffer.length > detectedMaxBytes) {
    throw new Error(
      `Media exceeds maximum allowed size of ${detectedMaxBytes} bytes`
    );
  }

  return await writeVerifiedImage(buffer, detectedMime, filenameHint);
}

/**
 * Validates base64 image data (with optional data-URI prefix), checks magic bytes and size <= 10MB,
 * and saves it under `<UPLOAD_DIR>/products/`.
 */
export async function saveMediaFromBase64(
  data: string,
  filenameHint?: string,
  mime?: string
): Promise<SavedMediaResult> {
  if (typeof data !== "string" || !data.trim()) {
    throw new Error("Base64 image data is required");
  }

  let raw = data.trim();
  let declaredMime = mime?.split(";")[0]?.trim().toLowerCase();

  const dataUriMatch = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(raw);
  if (dataUriMatch) {
    if (!declaredMime) {
      declaredMime = dataUriMatch[1].trim().toLowerCase();
    }
    raw = dataUriMatch[2];
  }

  if (declaredMime && !isAllowedMediaMime(declaredMime)) {
    throw new Error(`Unsupported declared MIME type: ${declaredMime}. Allowed: jpeg, png, webp, avif, mp4, webm`);
  }

  const maxBytes = declaredMime?.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_MEDIA_BYTES;
  const cleaned = raw.replace(/\s+/g, "");
  if (!cleaned || cleaned.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new Error("Invalid base64 encoding");
  }

  // Quick upper-bound check before allocating full buffer
  const estimatedBytes = Math.floor((cleaned.length * 3) / 4);
  if (estimatedBytes > maxBytes + 4) {
    throw new Error(`Media exceeds maximum allowed size of ${maxBytes} bytes`);
  }

  const buffer = Buffer.from(cleaned, "base64");
  if (buffer.length === 0) {
    throw new Error("Decoded base64 media is empty");
  }
  if (buffer.length > maxBytes) {
    throw new Error(`Media exceeds maximum allowed size of ${maxBytes} bytes`);
  }

  const detectedMime = detectMediaMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new Error("Invalid media magic bytes; only JPEG, PNG, WebP, AVIF, MP4, and WebM are supported");
  }

  if (declaredMime && declaredMime !== detectedMime) {
    throw new Error(
      `Declared MIME (${declaredMime}) does not match detected media bytes (${detectedMime})`
    );
  }

  return await writeVerifiedImage(buffer, detectedMime, filenameHint);
}
