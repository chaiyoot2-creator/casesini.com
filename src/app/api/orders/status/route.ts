import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { safeTokenEqual } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/**
 * Lightweight status polling endpoint for PromptPay QR modal auto-refresh.
 * Verifies `ref` matches `payment_ref` or `orderNumber`.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderNumber = (
    searchParams.get("orderNumber") ??
    searchParams.get("order_number") ??
    ""
  ).trim();
  const ref = (searchParams.get("ref") ?? "").trim();

  if (!orderNumber || !ref) {
    return NextResponse.json(
      { error: "Both orderNumber and ref query parameters are required." },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.order_number, orderNumber))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const refMatches =
    safeTokenEqual(ref, order.payment_ref) ||
    safeTokenEqual(ref, order.order_number);

  if (!refMatches) {
    return NextResponse.json(
      { error: "Order reference verification failed" },
      { status: 403 }
    );
  }

  return NextResponse.json({
    order_number: order.order_number,
    payment_provider: order.payment_provider,
    payment_status: order.payment_status,
    fulfillment_stage: order.fulfillment_stage,
    currency: order.currency,
    total_amount: toNumeric(order.total_amount, 0),
    updated_at: order.updated_at.toISOString(),
  });
}
