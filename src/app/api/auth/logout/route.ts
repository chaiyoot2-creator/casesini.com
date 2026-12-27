import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifySameOrigin } from "@/lib/auth";
import {
  buildClearCustomerCookieHeader,
  getCustomerSession,
  invalidateCustomerSessionsBefore,
} from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

export async function POST(request?: Request) {
  if (request && !verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin logout blocked" }, { status: 403 });
  }

  const session = request ? getCustomerSession(request) : { authenticated: false };
  if (session.authenticated && session.customer) {
    const db = await ensureDbReady();
    const [user] = await db
      .select({
        id: schema.customerUsers.id,
        token_version: schema.customerUsers.token_version,
      })
      .from(schema.customerUsers)
      .where(eq(schema.customerUsers.id, session.customer.id))
      .limit(1);
    if (user) {
      const nextVersion = (user.token_version ?? 1) + 1;
      await db
        .update(schema.customerUsers)
        .set({ token_version: nextVersion, updated_at: new Date() })
        .where(eq(schema.customerUsers.id, user.id));
      invalidateCustomerSessionsBefore(user.id, nextVersion);
    }
  }

  const response = NextResponse.json({ authenticated: false });
  response.headers.set("Set-Cookie", buildClearCustomerCookieHeader());
  return response;
}
