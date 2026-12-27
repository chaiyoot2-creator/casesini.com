import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { hashPasswordAsync, verifyPasswordAsync } from "@/lib/auth";
import {
  buildCustomerCookieHeader,
  createCustomerSessionToken,
  getActiveCustomerFromRequest,
  invalidateCustomerSessionsBefore,
} from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

const addressSchema = z.object({
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  district: z.string().trim().max(100).optional().default(""),
  province: z.string().trim().min(1).max(100),
  postal_code: z.string().trim().min(3).max(20),
  country_code: z
    .string()
    .trim()
    .length(2)
    .transform((s) => s.toUpperCase()),
});

const profilePatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  default_shipping_address: addressSchema.nullable().optional(),
  current_password: z.string().min(1).max(256).optional(),
  new_password: z.string().min(8).max(256).optional(),
});

export async function PATCH(request: Request) {
  const user = await getActiveCustomerFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = profilePatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile fields", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const now = new Date();
  let newPasswordHash: string | undefined;
  let nextTokenVersion = user.token_version;

  if (data.new_password) {
    // If user already has a password, verify current_password before changing it
    if (user.password_hash) {
      if (
        !data.current_password ||
        !(await verifyPasswordAsync(data.current_password, user.password_hash))
      ) {
        return NextResponse.json(
          { error: "Current password is incorrect" },
          { status: 401 }
        );
      }
    }
    newPasswordHash = await hashPasswordAsync(data.new_password);
    nextTokenVersion = (user.token_version ?? 1) + 1;
  }

  const db = await ensureDbReady();
  const [updated] = await db
    .update(schema.customerUsers)
    .set({
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.phone !== undefined ? { phone: data.phone?.trim() || null } : {}),
      ...(data.default_shipping_address !== undefined
        ? { default_shipping_address: data.default_shipping_address }
        : {}),
      ...(newPasswordHash
        ? { password_hash: newPasswordHash, token_version: nextTokenVersion }
        : {}),
      updated_at: now,
    })
    .where(eq(schema.customerUsers.id, user.id))
    .returning();

  const row = updated ?? user;
  const response = NextResponse.json({
    ok: true,
    customer: {
      id: row.id,
      email: row.email,
      name: row.name,
      phone: row.phone,
      avatar_url: row.avatar_url,
      has_password: Boolean(row.password_hash),
      line_linked: Boolean(row.line_user_id),
      default_shipping_address: row.default_shipping_address ?? null,
    },
  });

  if (newPasswordHash) {
    invalidateCustomerSessionsBefore(row.id, nextTokenVersion);
    const freshToken = createCustomerSessionToken({
      id: row.id,
      email: row.email,
      name: row.name,
      ver: nextTokenVersion,
    });
    response.headers.set("Set-Cookie", buildCustomerCookieHeader(freshToken));
  }

  return response;
}
