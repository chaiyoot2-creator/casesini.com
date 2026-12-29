export const PLERDY_EXCLUDED_SEGMENTS = [
  "admin",
  "account",
  "checkout",
  "login",
  "register",
  "track",
  "api",
] as const;

export const ALLOWED_PLERDY_SCRIPT_HOSTS = [
  "d.plerdy.com",
  "a.plerdy.com",
] as const;

export type PlerdyScriptHost = (typeof ALLOWED_PLERDY_SCRIPT_HOSTS)[number];

const PLERDY_LOCALE_SEGMENTS = new Set(["th", "en"]);
const PLERDY_EXCLUDED_SET = new Set<string>(PLERDY_EXCLUDED_SEGMENTS);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

/**
 * Returns true when Plerdy must NOT be loaded on the given pathname.
 * Fails closed (returns true) for empty/missing paths and blocks sensitive
 * routes regardless of locale prefix (/th, /en).
 */
export function isPlerdyExcludedPath(
  pathname: string | null | undefined
): boolean {
  if (!pathname) return true;
  const trimmed = pathname.trim();
  if (!trimmed) return true;

  const withoutQueryOrHash = trimmed.split(/[?#]/, 1)[0] ?? "";
  const segments = withoutQueryOrHash
    .split("/")
    .map((segment) => segment.trim().toLowerCase())
    .filter(Boolean);

  if (segments.length === 0) return false;

  const firstContentSegment = PLERDY_LOCALE_SEGMENTS.has(segments[0])
    ? segments[1]
    : segments[0];

  if (!firstContentSegment) return false;
  return PLERDY_EXCLUDED_SET.has(firstContentSegment);
}

/**
 * Allows Plerdy only on the configured production storefront hostname.
 */
export function isAllowedPlerdyHost(
  hostname: string,
  siteUrl?: string
): boolean {
  const normalizedHost = hostname.trim().toLowerCase();
  if (!normalizedHost) return false;
  if (LOCAL_HOSTS.has(normalizedHost) || normalizedHost.endsWith(".local")) {
    return false;
  }

  let expectedHostname = "casesini.com";
  const candidateUrl = siteUrl?.trim() || "https://casesini.com";
  try {
    expectedHostname = new URL(candidateUrl).hostname.toLowerCase();
  } catch {
    expectedHostname = "casesini.com";
  }

  if (
    !expectedHostname ||
    LOCAL_HOSTS.has(expectedHostname) ||
    expectedHostname.endsWith(".local")
  ) {
    return false;
  }

  return normalizedHost === expectedHostname;
}

/**
 * Parses a positive integer Plerdy site ID (_suid).
 */
export function parsePlerdySuid(
  raw: string | undefined | null
): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Restricts the Plerdy loader script host to known Plerdy CDN hosts.
 */
export function sanitizePlerdyScriptHost(
  host?: string | null
): PlerdyScriptHost {
  const normalized = host?.trim().toLowerCase();
  if (normalized === "a.plerdy.com") return "a.plerdy.com";
  return "d.plerdy.com";
}

/**
 * Builds the 5-minute cache-busted Plerdy main tracker script URL.
 */
export function buildPlerdyScriptUrl(
  scriptHost?: string | null,
  nowMs: number = Date.now()
): string {
  const host = sanitizePlerdyScriptHost(scriptHost);
  const bucket = Math.floor(nowMs / 300000);
  return `https://${host}/public/js/click/main.js?v=${bucket}`;
}

export interface PlerdyAdminLinks {
  dashboard: string;
  trafficValue: string;
  heatmaps: string;
  sessionReplay: string;
  seoAudit: string;
  ipExclusions: string;
}

/**
 * Builds verified Plerdy admin deep-links for a given site ID (_suid).
 */
export function buildPlerdyAdminLinks(suid: number): PlerdyAdminLinks {
  const id = Math.trunc(suid);
  return {
    dashboard: `https://app.plerdy.com/admin/dashboard/${id}`,
    trafficValue: `https://app.plerdy.com/admin/lost-revenue-finder/${id}`,
    heatmaps: `https://app.plerdy.com/admin/heatmaps?id=${id}`,
    sessionReplay: `https://app.plerdy.com/admin/session-replay?id=${id}`,
    seoAudit: `https://app.plerdy.com/admin/seo?id=${id}`,
    ipExclusions: `https://app.plerdy.com/admin/data_collection/${id}?user_id=${id}&tab=ip`,
  };
}
