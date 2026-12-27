import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getAdminSession, hashPassword, verifyPassword } from "@/lib/auth";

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

  if (!verifyPassword(parsed.data.current_password, admin.password_hash)) {
    return NextResponse.json(
      { error: "Current password is incorrect" },
      { status: 401 }
    );
  }

  await db
    .update(schema.adminUsers)
    .set({
      password_hash: hashPassword(parsed.data.new_password),
      updated_at: new Date(),
    })
    .where(eq(schema.adminUsers.id, admin.id));

  return NextResponse.json({ ok: true });
}
