import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { hashPasswordAsync } from "@/lib/auth";
import {
  invalidateCustomerSessionsBefore,
  verifyPasswordResetToken,
} from "@/lib/customer-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const resetSchema = z.object({
  token: z.string().trim().min(10),
  password: z.string().min(8).max(256),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `reset-pw-ip:${ip}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = resetSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters" },
      { status: 400 }
    );
  }

  const payload = verifyPasswordResetToken(parsed.data.token);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid or expired reset link", code: "INVALID_RESET_TOKEN" },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [user] = await db
    .select()
    .from(schema.customerUsers)
    .where(eq(schema.customerUsers.id, payload.id))
    .limit(1);

  if (
    !user ||
    !user.is_active ||
    (user.token_version ?? 1) !== payload.ver ||
    !user.email ||
    user.email.toLowerCase() !== payload.email.toLowerCase()
  ) {
    return NextResponse.json(
      { error: "Invalid or expired reset link", code: "INVALID_RESET_TOKEN" },
      { status: 400 }
    );
  }

  const now = new Date();
  const nextVersion = (user.token_version ?? 1) + 1;
  const newHash = await hashPasswordAsync(parsed.data.password);

  await db
    .update(schema.customerUsers)
    .set({
      password_hash: newHash,
      email_verified_at: user.email_verified_at ?? now,
      token_version: nextVersion,
      updated_at: now,
    })
    .where(eq(schema.customerUsers.id, user.id));

  invalidateCustomerSessionsBefore(user.id, nextVersion);

  return NextResponse.json({ ok: true });
}
