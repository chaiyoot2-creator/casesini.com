export const NEWOAKS_EXCLUDED_SEGMENTS = [
  "admin",
  "account",
  "checkout",
  "login",
  "register",
  "reset-password",
  "track",
  "api",
] as const;

export const DEFAULT_NEWOAKS_SCRIPT_URL = "https://www.newoaks.ai/embed.min.js";

const NEWOAKS_LOCALE_SEGMENTS = new Set(["th", "en"]);
const NEWOAKS_EXCLUDED_SET = new Set<string>(NEWOAKS_EXCLUDED_SEGMENTS);
const CHATBOT_ID_PATTERN = /^[a-zA-Z0-9_-]{6,128}$/;

/**
 * Returns true when the NewOaks AI chat widget must NOT be loaded on the pathname.
 * Fails closed on empty/missing paths so third-party chat scripts never mount on
 * sensitive transactional or admin pages (/checkout, /account, /admin, /track, /login).
 */
export function isNewOaksExcludedPath(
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

  const firstContentSegment = NEWOAKS_LOCALE_SEGMENTS.has(segments[0])
    ? segments[1]
    : segments[0];

  if (!firstContentSegment) return false;
  return NEWOAKS_EXCLUDED_SET.has(firstContentSegment);
}

/**
 * Validates the NewOaks chatbot ID against a strict safe identifier pattern.
 */
export function isValidNewOaksChatbotId(
  raw: string | null | undefined
): boolean {
  if (!raw) return false;
  return CHATBOT_ID_PATTERN.test(raw.trim());
}

/**
 * Allows only HTTPS embed script URLs served from newoaks.ai (*.newoaks.ai)
 * or a white-label CNAME subdomain of the configured site domain (e.g. chat.casesini.com).
 */
export function sanitizeNewOaksScriptUrl(
  rawUrl?: string | null,
  siteUrl?: string
): string | null {
  const candidate = rawUrl?.trim() || DEFAULT_NEWOAKS_SCRIPT_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (host === "newoaks.ai" || host.endsWith(".newoaks.ai")) {
    return parsed.toString();
  }

  let siteHost = "casesini.com";
  if (siteUrl?.trim()) {
    try {
      siteHost = new URL(siteUrl.trim()).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      siteHost = "casesini.com";
    }
  }

  if (siteHost && host.endsWith(`.${siteHost}`)) {
    return parsed.toString();
  }

  return null;
}

/**
 * Builds a validated HTTPS iframe URL for embedding the NewOaks AI chat directly
 * inside the unified CASESINI FloatingChatWidget without injecting third-party JS.
 */
export function buildNewOaksIframeUrl(
  chatbotId: string | null | undefined,
  domainOrScriptUrl?: string | null,
  siteUrl?: string
): string | null {
  if (!isValidNewOaksChatbotId(chatbotId)) return null;
  const safeUrl = sanitizeNewOaksScriptUrl(domainOrScriptUrl, siteUrl);
  if (!safeUrl) return null;
  const origin = new URL(safeUrl).origin;
  return `${origin}/chatbot-iframe/${encodeURIComponent(chatbotId!.trim())}`;
}

/**
 * Builds a validated HTTPS embed.iframe.js URL matching the NewOaks origin
 * so the parent page completes the init-chatbot-iframe postMessage handshake.
 */
export function buildNewOaksIframeScriptUrl(
  domainOrScriptUrl?: string | null,
  siteUrl?: string
): string | null {
  const safeUrl = sanitizeNewOaksScriptUrl(domainOrScriptUrl, siteUrl);
  if (!safeUrl) return null;
  const origin = new URL(safeUrl).origin;
  return `${origin}/embed.iframe.js`;
}

export interface NewOaksRuntimeConfig {
  enabled: boolean;
  chatbotId: string;
  scriptUrl: string;
  domain: string;
  iframeUrl: string | null;
  iframeScriptUrl: string | null;
  chatModeOnly: boolean;
}

/**
 * Reads NewOaks AI configuration at runtime on the server (no rebuild required
 * when setting NEWOAKS_CHATBOT_ID / NEWOAKS_SCRIPT_URL in VPS .env).
 */
export function resolveNewOaksConfig(siteUrl?: string): NewOaksRuntimeConfig {
  const flag = process.env.NEWOAKS_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0") {
    return {
      enabled: false,
      chatbotId: "",
      scriptUrl: DEFAULT_NEWOAKS_SCRIPT_URL,
      domain: "https://www.newoaks.ai",
      iframeUrl: null,
      iframeScriptUrl: null,
      chatModeOnly: true,
    };
  }

  const chatbotId = (
    process.env.NEWOAKS_CHATBOT_ID ||
    process.env.NEXT_PUBLIC_NEWOAKS_CHATBOT_ID ||
    ""
  ).trim();

  const rawScriptUrl = (
    process.env.NEWOAKS_SCRIPT_URL ||
    process.env.NEXT_PUBLIC_NEWOAKS_SCRIPT_URL ||
    DEFAULT_NEWOAKS_SCRIPT_URL
  ).trim();

  const safeScriptUrl = sanitizeNewOaksScriptUrl(rawScriptUrl, siteUrl);
  const iframeUrl = buildNewOaksIframeUrl(chatbotId, safeScriptUrl, siteUrl);
  const iframeScriptUrl = buildNewOaksIframeScriptUrl(safeScriptUrl, siteUrl);

  if (
    !isValidNewOaksChatbotId(chatbotId) ||
    !safeScriptUrl ||
    !iframeUrl ||
    !iframeScriptUrl
  ) {
    return {
      enabled: false,
      chatbotId: "",
      scriptUrl: DEFAULT_NEWOAKS_SCRIPT_URL,
      domain: "https://www.newoaks.ai",
      iframeUrl: null,
      iframeScriptUrl: null,
      chatModeOnly: true,
    };
  }

  const chatModeFlag = process.env.NEWOAKS_CHAT_MODE_ONLY?.trim().toLowerCase();
  const chatModeOnly = chatModeFlag !== "false" && chatModeFlag !== "0";

  return {
    enabled: true,
    chatbotId,
    scriptUrl: safeScriptUrl,
    domain: new URL(safeScriptUrl).origin,
    iframeUrl,
    iframeScriptUrl,
    chatModeOnly,
  };
}
