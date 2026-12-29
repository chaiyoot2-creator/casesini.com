import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { generateId } from "@/lib/payments/config";
import { pushPayPalTracking } from "@/lib/payments/paypal";
import { notifyOrderStageChange } from "@/lib/notifications/dispatcher";

export const dynamic = "force-dynamic";

const patchOrderSchema = z.object({
  tracking_number: z.string().trim().min(1).max(120).optional(),
  carrier: z.string().trim().max(80).optional(),
  notify_customer: z.boolean().optional().default(false),
  note_th: z.string().trim().max(500).optional(),
  note_en: z.string().trim().max(500).optional(),
});

/**
 * Allows Admin to edit/correct domestic tracking number & carrier on paid orders
 * in `arrived_th`, `shipped`, or `delivered` stages without violating the forward-only
 * stage state machine.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, id))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (order.payment_status !== "paid") {
    return NextResponse.json(
      { error: "Cannot update tracking on unpaid order" },
      { status: 400 }
    );
  }

  const trackingNumber =
    parsed.data.tracking_number !== undefined
      ? parsed.data.tracking_number
      : order.tracking_number;
  const carrier =
    parsed.data.carrier !== undefined ? parsed.data.carrier : order.carrier;

  const now = new Date();
  await db
    .update(schema.orders)
    .set({
      tracking_number: trackingNumber ?? null,
      carrier: carrier ?? null,
      updated_at: now,
    })
    .where(eq(schema.orders.id, order.id));

  const noteTh =
    parsed.data.note_th ||
    `อัปเดตเลขพัสดุในประเทศ: ${trackingNumber || "—"}${carrier ? ` (${carrier})` : ""}`;
  const noteEn =
    parsed.data.note_en ||
    `Updated domestic tracking: ${trackingNumber || "—"}${carrier ? ` (${carrier})` : ""}`;

  await db.insert(schema.orderTimelineEvents).values({
    id: generateId("evt"),
    order_id: order.id,
    stage: order.fulfillment_stage,
    note_th: noteTh,
    note_en: noteEn,
    tracking_number: trackingNumber ?? null,
    carrier: carrier ?? null,
    created_at: now,
  });

  if (parsed.data.notify_customer) {
    await notifyOrderStageChange({
      orderId: order.id,
      stage: order.fulfillment_stage,
      noteTh,
      noteEn,
    }).catch(() => {});
  }

  let paypalSync: { ok: boolean; error?: string } | null = null;
  if (
    order.payment_provider === "paypal" &&
    order.gateway_transaction_id &&
    trackingNumber &&
    (order.fulfillment_stage === "shipped" || order.fulfillment_stage === "delivered")
  ) {
    try {
      const res = await pushPayPalTracking({
        captureId: order.gateway_transaction_id,
        trackingNumber,
        carrier: carrier ?? "THAILAND_POST",
      });
      paypalSync = { ok: res.ok, error: res.error };
    } catch (err) {
      paypalSync = {
        ok: false,
        error: err instanceof Error ? err.message : "PayPal tracking sync failed",
      };
    }
  }

  return NextResponse.json({
    ok: true,
    order_id: order.id,
    order_number: order.order_number,
    tracking_number: trackingNumber ?? null,
    carrier: carrier ?? null,
    paypal_sync: paypalSync,
  });
}
