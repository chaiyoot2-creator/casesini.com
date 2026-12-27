import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  buildAdminCookieHeader,
  createAdminSessionToken,
  getAdminSession,
  hashPasswordAsync,
  invalidateAdminSessionsBefore,
  verifyPasswordAsync,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(256),
  new_password: z.string().min(8).max(256),
});

export async function POST(request: Request) {
  const session = getAdminSession(request);
  if (!session.authenticated || !session.admin) {
    return NextResponse.json(
      { error: "Admin session required" },
      { status: 401 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = changePasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "New password must be at least 8 characters" },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [admin] = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.id, session.admin.id))
    .limit(1);

  if (!admin || !admin.is_active) {
    return NextResponse.json({ error: "Admin account not found" }, { status: 404 });
  }

  if (!(await verifyPasswordAsync(parsed.data.current_password, admin.password_hash))) {
    return NextResponse.json(
      { error: "Current password is incorrect" },
      { status: 401 }
    );
  }

  const nextVersion = (admin.token_version ?? 1) + 1;
  const newHash = await hashPasswordAsync(parsed.data.new_password);

  await db
    .update(schema.adminUsers)
    .set({
      password_hash: newHash,
      token_version: nextVersion,
      updated_at: new Date(),
    })
    .where(eq(schema.adminUsers.id, admin.id));

  // Immediately revoke all prior cookies for this admin account
  invalidateAdminSessionsBefore(admin.id, nextVersion);

  // Issue a fresh cookie for the caller so their active session stays signed in
  const freshToken = createAdminSessionToken({
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    ver: nextVersion,
  });

  const response = NextResponse.json({ ok: true });
  response.headers.set("Set-Cookie", buildAdminCookieHeader(freshToken));
  return response;
}
