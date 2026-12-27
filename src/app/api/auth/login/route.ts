import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyPasswordAsync } from "@/lib/auth";
import {
  buildCustomerCookieHeader,
  createCustomerSessionToken,
  getCustomerSessionSecret,
} from "@/lib/customer-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email().max(200),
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
      { error: "Valid email and password are required." },
      { status: 400 }
    );
  }

  if (!getCustomerSessionSecret()) {
    return NextResponse.json(
      { error: "Customer session secret is not configured" },
      { status: 503 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `cust-login:${ip}:${email}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const db = await ensureDbReady();
  const [user] = await db
    .select()
    .from(schema.customerUsers)
    .where(eq(schema.customerUsers.email, email))
    .limit(1);

  if (
    !user ||
    !user.is_active ||
    !user.password_hash ||
    !(await verifyPasswordAsync(parsed.data.password, user.password_hash))
  ) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  const now = new Date();
  await db
    .update(schema.customerUsers)
    .set({ last_login_at: now, updated_at: now })
    .where(eq(schema.customerUsers.id, user.id));

  const token = createCustomerSessionToken({
    id: user.id,
    email: user.email,
    name: user.name,
    ver: user.token_version,
  });

  const response = NextResponse.json({
    authenticated: true,
    customer: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      avatar_url: user.avatar_url,
    },
  });
  response.headers.set("Set-Cookie", buildCustomerCookieHeader(token));
  return response;
}
