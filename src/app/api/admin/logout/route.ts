import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  buildClearAdminCookieHeader,
  getAdminSession,
  invalidateAdminSessionsBefore,
  verifySameOrigin,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request?: Request) {
  if (request && !verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin logout blocked" }, { status: 403 });
  }

  const session = request ? getAdminSession(request) : { authenticated: false };
  if (session.authenticated && session.via === "cookie" && session.admin) {
    const db = await ensureDbReady();
    const [admin] = await db
      .select({ id: schema.adminUsers.id, token_version: schema.adminUsers.token_version })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, session.admin.id))
      .limit(1);
    if (admin) {
      const nextVersion = (admin.token_version ?? 1) + 1;
      await db
        .update(schema.adminUsers)
        .set({ token_version: nextVersion, updated_at: new Date() })
        .where(eq(schema.adminUsers.id, admin.id));
      invalidateAdminSessionsBefore(admin.id, nextVersion);
    }
  }

  const response = NextResponse.json({ authenticated: false });
  response.headers.set("Set-Cookie", buildClearAdminCookieHeader());
  return response;
}
