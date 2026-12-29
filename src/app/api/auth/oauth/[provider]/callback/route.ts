import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { generateId } from "@/lib/payments/config";
import {
  buildCustomerCookieHeader,
  createCustomerSessionToken,
  getActiveCustomerFromRequest,
  parseCookieFromHeader,
} from "@/lib/customer-auth";
import {
  buildClearOAuthStateCookieHeader,
  exchangeOAuthCodeForProfile,
  getOAuthProviderConfig,
  isValidOAuthProvider,
  OAUTH_STATE_COOKIE,
  verifySignedOAuthState,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

function redirectWithError(
  siteUrl: string,
  locale: "th" | "en",
  code: string,
  provider: string
): NextResponse {
  const dest = new URL(`/${locale}/login`, siteUrl);
  dest.searchParams.set("error", code);
  dest.searchParams.set("provider", provider);
  const res = NextResponse.redirect(dest.toString(), 302);
  res.headers.set("Set-Cookie", buildClearOAuthStateCookieHeader());
  return res;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider: rawProvider } = await context.params;
  const siteUrl = getSiteUrl();

  if (!isValidOAuthProvider(rawProvider)) {
    return redirectWithError(siteUrl, "th", "unsupported_provider", rawProvider);
  }

  const url = new URL(request.url);
  const returnedState = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");

  const cookieHeader = request.headers.get("cookie") ?? "";
  const stateCookie = parseCookieFromHeader(cookieHeader, OAUTH_STATE_COOKIE);
  const verifiedState = verifySignedOAuthState(
    stateCookie,
    returnedState,
    rawProvider
  );

  const locale: "th" | "en" = verifiedState?.locale ?? "th";

  if (oauthError) {
    return redirectWithError(siteUrl, locale, "oauth_cancelled", rawProvider);
  }

  if (!verifiedState || !code) {
    return redirectWithError(siteUrl, locale, "oauth_state_invalid", rawProvider);
  }

  const cfg = getOAuthProviderConfig(rawProvider, siteUrl);
  if (!cfg) {
    return redirectWithError(siteUrl, locale, "oauth_not_configured", rawProvider);
  }

  try {
    const profile = await exchangeOAuthCodeForProfile(cfg, code);
    const db = await ensureDbReady();
    const now = new Date();

    // Check if caller is already signed in (account-linking flow)
    const activeCustomer = await getActiveCustomerFromRequest(request);

    const customer = await db.transaction(async (tx) => {
      // 1. Existing OAuth account link
      const [existingLink] = await tx
        .select()
        .from(schema.customerOauthAccounts)
        .where(
          and(
            eq(schema.customerOauthAccounts.provider, profile.provider),
            eq(
              schema.customerOauthAccounts.provider_account_id,
              profile.providerAccountId
            )
          )
        )
        .limit(1);

      if (existingLink) {
        const [linkedUser] = await tx
          .select()
          .from(schema.customerUsers)
          .where(eq(schema.customerUsers.id, existingLink.customer_id))
          .limit(1);

        if (!linkedUser || !linkedUser.is_active) {
          throw new Error("ACCOUNT_DISABLED");
        }

        const [updated] = await tx
          .update(schema.customerUsers)
          .set({
            avatar_url: linkedUser.avatar_url ?? profile.avatarUrl,
            line_user_id:
              linkedUser.line_user_id ?? profile.lineUserId ?? null,
            email_verified_at:
              linkedUser.email_verified_at ??
              (profile.email && profile.emailVerified ? now : null),
            last_login_at: now,
            updated_at: now,
          })
          .where(eq(schema.customerUsers.id, linkedUser.id))
          .returning();
        return updated ?? linkedUser;
      }

      // 2. Link to currently signed-in customer account
      let targetUser: schema.CustomerUserRow | null = activeCustomer;

      // 3. Or match existing customer by verified Google email (never silently takeover unverified password accounts)
      if (!targetUser && profile.provider === "google" && profile.email && profile.emailVerified) {
        const [byEmail] = await tx
          .select()
          .from(schema.customerUsers)
          .where(eq(schema.customerUsers.email, profile.email))
          .limit(1);
        if (
          byEmail &&
          byEmail.is_active &&
          (byEmail.email_verified_at != null || byEmail.password_hash === null)
        ) {
          targetUser = byEmail;
        }
      }

      // 4. Or match existing customer by LINE user ID
      if (!targetUser && profile.lineUserId) {
        const [byLine] = await tx
          .select()
          .from(schema.customerUsers)
          .where(eq(schema.customerUsers.line_user_id, profile.lineUserId))
          .limit(1);
        if (byLine && byLine.is_active) {
          targetUser = byLine;
        }
      }

      // 5. Create new customer if none matched
      if (!targetUser) {
        const newId = generateId("cus");
        const [created] = await tx
          .insert(schema.customerUsers)
          .values({
            id: newId,
            email: profile.email,
            name: profile.name,
            phone: null,
            avatar_url: profile.avatarUrl,
            password_hash: null,
            email_verified_at: profile.email && profile.emailVerified ? now : null,
            default_shipping_address: null,
            line_user_id: profile.lineUserId ?? null,
            token_version: 1,
            is_active: true,
            last_login_at: now,
            created_at: now,
            updated_at: now,
          })
          .returning();
        targetUser = created;
      } else {
        const [updated] = await tx
          .update(schema.customerUsers)
          .set({
            avatar_url: targetUser.avatar_url ?? profile.avatarUrl,
            email: targetUser.email ?? profile.email,
            line_user_id:
              targetUser.line_user_id ?? profile.lineUserId ?? null,
            last_login_at: now,
            updated_at: now,
          })
          .where(eq(schema.customerUsers.id, targetUser.id))
          .returning();
        targetUser = updated ?? targetUser;
      }

      await tx
        .insert(schema.customerOauthAccounts)
        .values({
          id: generateId("oa"),
          customer_id: targetUser.id,
          provider: profile.provider,
          provider_account_id: profile.providerAccountId,
          provider_email: profile.email,
          provider_name: profile.name,
          provider_avatar_url: profile.avatarUrl,
          created_at: now,
        })
        .onConflictDoNothing();

      return targetUser;
    });

    const sessionToken = createCustomerSessionToken({
      id: customer.id,
      email: customer.email,
      name: customer.name,
      ver: customer.token_version,
    });

    const redirectDest = new URL(verifiedState.next, siteUrl).toString();
    const response = NextResponse.redirect(redirectDest, 302);
    response.headers.append("Set-Cookie", buildCustomerCookieHeader(sessionToken));
    response.headers.append("Set-Cookie", buildClearOAuthStateCookieHeader());
    return response;
  } catch (err) {
    if (err instanceof Error && err.message === "ACCOUNT_DISABLED") {
      return redirectWithError(siteUrl, locale, "account_disabled", rawProvider);
    }
    console.error(`[oauth/${rawProvider}/callback] Error:`, err);
    return redirectWithError(siteUrl, locale, "oauth_exchange_failed", rawProvider);
  }
}
