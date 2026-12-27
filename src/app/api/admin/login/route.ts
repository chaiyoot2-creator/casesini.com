import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  buildAdminCookieHeader,
  createAdminSessionToken,
  getAdminSessionSecret,
  verifyPasswordAsync,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid email and password are required" },
      { status: 400 }
    );
  }

  if (!getAdminSessionSecret()) {
    return NextResponse.json(
      { error: "Admin session secret is not configured" },
      { status: 503 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `admin-login:${ip}:${email}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const db = await ensureDbReady();

  const [admin] = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.email, email))
    .limit(1);

  if (
    !admin ||
    !admin.is_active ||
    !(await verifyPasswordAsync(parsed.data.password, admin.password_hash))
  ) {
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 }
    );
  }

  const now = new Date();
  await db
    .update(schema.adminUsers)
    .set({ last_login_at: now, updated_at: now })
    .where(eq(schema.adminUsers.id, admin.id));

  const sessionToken = createAdminSessionToken({
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    ver: admin.token_version,
  });

  const response = NextResponse.json({
    authenticated: true,
    admin: {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    },
  });
  response.headers.set("Set-Cookie", buildAdminCookieHeader(sessionToken));
  return response;
}
