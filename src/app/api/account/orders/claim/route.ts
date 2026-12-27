import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getActiveCustomerFromRequest } from "@/lib/customer-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const claimSchema = z.object({
  order_number: z.string().trim().min(4).max(40),
  contact: z.string().trim().min(4).max(200),
});

function matchesContact(order: schema.OrderRow, contactRaw: string): boolean {
  const contact = contactRaw.trim();
  if (!contact) return false;
  if (contact.toLowerCase() === order.customer_email.trim().toLowerCase()) {
    return true;
  }
  const contactDigits = contact.replace(/\D/g, "");
  const phoneDigits = order.customer_phone.replace(/\D/g, "");
  if (contactDigits.length === 4 && phoneDigits.length >= 4) {
    return phoneDigits.endsWith(contactDigits);
  }
  if (contactDigits.length >= 6 && phoneDigits.length >= 6) {
    return contactDigits === phoneDigits;
  }
  return false;
}

/**
 * Allows a logged-in customer to claim an earlier guest order into their dashboard
 * after verifying ownership via email or last 4 phone digits.
 */
export async function POST(request: Request) {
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

  const parsed = claimSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Order number and verification contact (email or last 4 phone digits) are required." },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `cust-claim:${ip}:${user.id}`,
    limit: 12,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.order_number, parsed.data.order_number.toUpperCase()))
    .limit(1);

  if (!order || !matchesContact(order, parsed.data.contact)) {
    return NextResponse.json(
      { error: "Order not found or contact verification failed." },
      { status: 404 }
    );
  }

  if (order.customer_id && order.customer_id !== user.id) {
    return NextResponse.json(
      { error: "This order is already linked to another member account." },
      { status: 409 }
    );
  }

  await db
    .update(schema.orders)
    .set({
      customer_id: user.id,
      ...(user.line_user_id && !order.line_user_id
        ? { line_user_id: user.line_user_id, line_linked_at: new Date() }
        : {}),
      updated_at: new Date(),
    })
    .where(eq(schema.orders.id, order.id));

  return NextResponse.json({
    ok: true,
    order_number: order.order_number,
  });
}
