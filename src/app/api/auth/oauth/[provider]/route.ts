import { NextResponse } from "next/server";
import { getSiteUrl } from "@/lib/env";
import { getCustomerSessionSecret } from "@/lib/customer-auth";
import {
  buildOAuthAuthorizeUrl,
  createSignedOAuthState,
  getOAuthProviderConfig,
  isValidOAuthProvider,
  sanitizeRedirectPath,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider: rawProvider } = await context.params;
  const url = new URL(request.url);
  const locale: "th" | "en" = url.searchParams.get("locale") === "en" ? "en" : "th";
  const next = sanitizeRedirectPath(url.searchParams.get("next"), locale);
  const siteUrl = getSiteUrl();

  if (!isValidOAuthProvider(rawProvider)) {
    return NextResponse.json({ error: "Unsupported OAuth provider" }, { status: 400 });
  }

  const cfg = getOAuthProviderConfig(rawProvider, siteUrl);
  if (!cfg || !getCustomerSessionSecret()) {
    const failUrl = new URL(`/${locale}/login`, siteUrl);
    failUrl.searchParams.set("error", "oauth_not_configured");
    failUrl.searchParams.set("provider", rawProvider);
    return NextResponse.redirect(failUrl.toString(), 302);
  }

  const signed = createSignedOAuthState({
    provider: rawProvider,
    locale,
    next,
  });
  const authorizeUrl = buildOAuthAuthorizeUrl(cfg, signed.state);

  const response = NextResponse.redirect(authorizeUrl, 302);
  response.headers.set("Set-Cookie", signed.cookieHeader);
  return response;
}
