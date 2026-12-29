import crypto from "node:crypto";
import type { OAuthProvider } from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { safeTokenEqual } from "@/lib/auth";
import { getCustomerSessionSecret } from "@/lib/customer-auth";

export const OAUTH_STATE_COOKIE = "casesini_oauth_state";
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes
const OAUTH_TIMEOUT_MS = 12_000;

export const SUPPORTED_OAUTH_PROVIDERS: readonly OAuthProvider[] = [
  "google",
  "line",
  "facebook",
];

export function isValidOAuthProvider(value: string): value is OAuthProvider {
  return (SUPPORTED_OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export interface OAuthProviderConfig {
  provider: OAuthProvider;
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
}

export interface ConfiguredOAuthMap {
  google: boolean;
  line: boolean;
  facebook: boolean;
}

export function getOAuthProviderConfig(
  provider: OAuthProvider,
  siteUrlOverride?: string
): OAuthProviderConfig | null {
  const baseUrl = (siteUrlOverride || getSiteUrl()).replace(/\/+$/, "");
  const callbackUrl = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return { provider, clientId, clientSecret, callbackUrl };
  }

  if (provider === "line") {
    const clientId = process.env.LINE_LOGIN_CHANNEL_ID?.trim();
    const clientSecret = process.env.LINE_LOGIN_CHANNEL_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return { provider, clientId, clientSecret, callbackUrl };
  }

  if (provider === "facebook") {
    const clientId = process.env.FACEBOOK_APP_ID?.trim();
    const clientSecret = process.env.FACEBOOK_APP_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return { provider, clientId, clientSecret, callbackUrl };
  }

  return null;
}

export function getConfiguredOAuthProviders(): ConfiguredOAuthMap {
  return {
    google: Boolean(getOAuthProviderConfig("google")),
    line: Boolean(getOAuthProviderConfig("line")),
    facebook: Boolean(getOAuthProviderConfig("facebook")),
  };
}

export interface OAuthStatePayload {
  nonce: string;
  provider: OAuthProvider;
  locale: "th" | "en";
  next: string;
  exp: number;
}

export function sanitizeRedirectPath(raw: string | null | undefined, locale: "th" | "en"): string {
  const fallback = `/${locale}/account`;
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

export function createSignedOAuthState(params: {
  provider: OAuthProvider;
  locale: "th" | "en";
  next: string;
}): { state: string; cookieValue: string; cookieHeader: string } {
  const secret = getCustomerSessionSecret();
  if (!secret) {
    throw new Error("Customer session secret is not configured");
  }
  const payload: OAuthStatePayload = {
    nonce: crypto.randomBytes(16).toString("hex"),
    provider: params.provider,
    locale: params.locale,
    next: sanitizeRedirectPath(params.next, params.locale),
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`oauth-state:${bodyB64}`, "utf8")
    .digest("base64url");
  const cookieValue = `${bodyB64}.${sig}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const cookieHeader = `${OAUTH_STATE_COOKIE}=${encodeURIComponent(cookieValue)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${OAUTH_STATE_TTL_SECONDS}${secure}`;
  return { state: payload.nonce, cookieValue, cookieHeader };
}

export function verifySignedOAuthState(
  cookieValue: string | null | undefined,
  returnedState: string | null | undefined,
  expectedProvider: OAuthProvider
): OAuthStatePayload | null {
  if (!cookieValue || !returnedState) return null;
  const secret = getCustomerSessionSecret();
  if (!secret) return null;

  const dotIdx = cookieValue.indexOf(".");
  if (dotIdx <= 0 || dotIdx === cookieValue.length - 1) return null;
  const bodyB64 = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`oauth-state:${bodyB64}`, "utf8")
    .digest("base64url");

  if (!safeTokenEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(bodyB64, "base64url").toString("utf8")
    ) as Partial<OAuthStatePayload>;

    if (
      !parsed ||
      typeof parsed.nonce !== "string" ||
      parsed.provider !== expectedProvider ||
      (parsed.locale !== "th" && parsed.locale !== "en") ||
      typeof parsed.next !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    if (!safeTokenEqual(parsed.nonce, returnedState)) return null;

    return {
      nonce: parsed.nonce,
      provider: parsed.provider,
      locale: parsed.locale,
      next: sanitizeRedirectPath(parsed.next, parsed.locale),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildClearOAuthStateCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function buildOAuthAuthorizeUrl(
  cfg: OAuthProviderConfig,
  state: string
): string {
  if (cfg.provider === "google") {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", cfg.clientId);
    u.searchParams.set("redirect_uri", cfg.callbackUrl);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", "openid email profile");
    u.searchParams.set("state", state);
    u.searchParams.set("prompt", "select_account");
    return u.toString();
  }

  if (cfg.provider === "line") {
    const u = new URL("https://access.line.me/oauth2/v2.1/authorize");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", cfg.clientId);
    u.searchParams.set("redirect_uri", cfg.callbackUrl);
    u.searchParams.set("state", state);
    u.searchParams.set("scope", "profile openid email");
    u.searchParams.set("bot_prompt", "normal");
    return u.toString();
  }

  // facebook
  const u = new URL("https://www.facebook.com/v21.0/dialog/oauth");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", cfg.callbackUrl);
  u.searchParams.set("state", state);
  u.searchParams.set("scope", "email,public_profile");
  u.searchParams.set("response_type", "code");
  return u.toString();
}

export interface OAuthUserProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
  lineUserId?: string | null;
}

export async function exchangeOAuthCodeForProfile(
  cfg: OAuthProviderConfig,
  code: string
): Promise<OAuthUserProfile> {
  if (cfg.provider === "google") {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.callbackUrl,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    if (!tokenRes.ok) {
      throw new Error(`Google token exchange failed (${tokenRes.status})`);
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new Error("Google did not return an access_token");
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    if (!userRes.ok) {
      throw new Error(`Google userinfo failed (${userRes.status})`);
    }
    const info = (await userRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!info.sub) throw new Error("Google profile missing sub");

    return {
      provider: "google",
      providerAccountId: info.sub,
      email: info.email?.trim().toLowerCase() ?? null,
      emailVerified: Boolean(info.email && info.email_verified === true),
      name: info.name?.trim() || info.email?.split("@")[0] || "Google Member",
      avatarUrl: info.picture?.trim() || null,
    };
  }

  if (cfg.provider === "line") {
    const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: cfg.callbackUrl,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      }),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    if (!tokenRes.ok) {
      throw new Error(`LINE token exchange failed (${tokenRes.status})`);
    }
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      id_token?: string;
    };
    if (!tokenData.access_token) {
      throw new Error("LINE did not return an access_token");
    }

    const profileRes = await fetch("https://api.line.me/v2/profile", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
    if (!profileRes.ok) {
      throw new Error(`LINE profile request failed (${profileRes.status})`);
    }
    const profile = (await profileRes.json()) as {
      userId?: string;
      displayName?: string;
      pictureUrl?: string;
    };
    if (!profile.userId) throw new Error("LINE profile missing userId");

    // Verify id_token with LINE API to safely extract email if granted
    let email: string | null = null;
    if (tokenData.id_token) {
      const verifyRes = await fetch("https://api.line.me/oauth2/v2.1/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          id_token: tokenData.id_token,
          client_id: cfg.clientId,
        }),
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      }).catch(() => null);
      if (verifyRes?.ok) {
        const claims = (await verifyRes.json().catch(() => ({}))) as {
          email?: string;
        };
        if (typeof claims.email === "string" && claims.email.includes("@")) {
          email = claims.email.trim().toLowerCase();
        }
      }
    }

    return {
      provider: "line",
      providerAccountId: profile.userId,
      email,
      emailVerified: false,
      name: profile.displayName?.trim() || "LINE Member",
      avatarUrl: profile.pictureUrl?.trim() || null,
      lineUserId: profile.userId,
    };
  }

  // facebook
  const tokenUrl = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
  tokenUrl.searchParams.set("client_id", cfg.clientId);
  tokenUrl.searchParams.set("client_secret", cfg.clientSecret);
  tokenUrl.searchParams.set("redirect_uri", cfg.callbackUrl);
  tokenUrl.searchParams.set("code", code);

  const tokenRes = await fetch(tokenUrl.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  });
  if (!tokenRes.ok) {
    throw new Error(`Facebook token exchange failed (${tokenRes.status})`);
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Facebook did not return an access_token");
  }

  const meUrl = new URL("https://graph.facebook.com/v21.0/me");
  meUrl.searchParams.set("fields", "id,name,email,picture.type(large)");
  meUrl.searchParams.set("access_token", tokenData.access_token);

  const meRes = await fetch(meUrl.toString(), {
    method: "GET",
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  });
  if (!meRes.ok) {
    throw new Error(`Facebook profile request failed (${meRes.status})`);
  }
  const me = (await meRes.json()) as {
    id?: string;
    name?: string;
    email?: string;
    picture?: { data?: { url?: string } };
  };
  if (!me.id) throw new Error("Facebook profile missing id");

  return {
    provider: "facebook",
    providerAccountId: me.id,
    email: me.email?.trim().toLowerCase() ?? null,
    emailVerified: false,
    name: me.name?.trim() || me.email?.split("@")[0] || "Facebook Member",
    avatarUrl: me.picture?.data?.url?.trim() || null,
  };
}
