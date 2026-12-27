import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getActiveCustomerFromRequest } from "@/lib/customer-auth";
import { getConfiguredOAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const configuredOAuth = getConfiguredOAuthProviders();
  const user = await getActiveCustomerFromRequest(request);

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      customer: null,
      oauth_accounts: [],
      configured_oauth: configuredOAuth,
    });
  }

  const db = await ensureDbReady();
  const oauthRows = await db
    .select({
      provider: schema.customerOauthAccounts.provider,
      provider_email: schema.customerOauthAccounts.provider_email,
      provider_name: schema.customerOauthAccounts.provider_name,
      created_at: schema.customerOauthAccounts.created_at,
    })
    .from(schema.customerOauthAccounts)
    .where(eq(schema.customerOauthAccounts.customer_id, user.id));

  return NextResponse.json({
    authenticated: true,
    customer: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      avatar_url: user.avatar_url,
      has_password: Boolean(user.password_hash),
      line_linked: Boolean(user.line_user_id),
      default_shipping_address: user.default_shipping_address ?? null,
      created_at: user.created_at.toISOString(),
    },
    oauth_accounts: oauthRows.map((r) => ({
      provider: r.provider,
      provider_email: r.provider_email,
      provider_name: r.provider_name,
      created_at: r.created_at.toISOString(),
    })),
    configured_oauth: configuredOAuth,
  });
}
