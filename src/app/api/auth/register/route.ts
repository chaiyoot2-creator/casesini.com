import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { hashPasswordAsync } from "@/lib/auth";
import {
  buildCustomerCookieHeader,
  createCustomerSessionToken,
  getCustomerSessionSecret,
} from "@/lib/customer-auth";
import { generateId } from "@/lib/payments/config";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(256),
  phone: z.string().trim().max(30).optional(),
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please provide a valid name, email, and password (min 8 chars).",
        details: parsed.error.flatten().fieldErrors,
      },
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
    key: `cust-register:${ip}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const db = await ensureDbReady();
  const [existing] = await db
    .select({ id: schema.customerUsers.id })
    .from(schema.customerUsers)
    .where(eq(schema.customerUsers.email, email))
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const now = new Date();
  const id = generateId("cus");
  const passwordHash = await hashPasswordAsync(parsed.data.password);

  await db.insert(schema.customerUsers).values({
    id,
    email,
    name: parsed.data.name,
    phone: parsed.data.phone?.trim() || null,
    avatar_url: null,
    password_hash: passwordHash,
    default_shipping_address: null,
    line_user_id: null,
    token_version: 1,
    is_active: true,
    last_login_at: now,
    created_at: now,
    updated_at: now,
  });

  const token = createCustomerSessionToken({
    id,
    email,
    name: parsed.data.name,
    ver: 1,
  });

  const response = NextResponse.json(
    {
      authenticated: true,
      customer: {
        id,
        email,
        name: parsed.data.name,
        phone: parsed.data.phone?.trim() || null,
        avatar_url: null,
      },
    },
    { status: 201 }
  );
  response.headers.set("Set-Cookie", buildCustomerCookieHeader(token));
  return response;
}
