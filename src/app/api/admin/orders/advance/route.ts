import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import {
  canAdvanceStage,
  FULFILLMENT_STAGE_ORDER,
  generateId,
  STAGE_DEFAULT_NOTES,
} from "@/lib/payments/config";
import { pushPayPalTracking } from "@/lib/payments/paypal";
import { notifyOrderStageChange } from "@/lib/notifications/dispatcher";

export const dynamic = "force-dynamic";

const advanceSchema = z
  .object({
    batch_id: z.string().trim().min(1).optional(),
    order_id: z.string().trim().min(1).optional(),
    next_stage: z.enum([
      "ordered",
      "china_warehouse",
      "in_transit",
      "arrived_th",
      "shipped",
      "delivered",
    ]),
    tracking_number: z.string().trim().max(120).optional(),
    carrier: z.string().trim().max(80).optional(),
    note_th: z.string().trim().max(500).optional(),
    note_en: z.string().trim().max(500).optional(),
  })
  .refine((data) => Boolean(data.batch_id || data.order_id), {
    message: "Either batch_id or order_id is required",
  });

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = advanceSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const db = await ensureDbReady();

  let targetOrders: schema.OrderRow[] = [];

  if (input.order_id) {
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, input.order_id))
      .limit(1);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    targetOrders = [order];
  } else if (input.batch_id) {
    const [batch] = await db
      .select()
      .from(schema.preorderBatches)
      .where(eq(schema.preorderBatches.id, input.batch_id))
      .limit(1);
    if (!batch) {
      return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    }
    if (
      FULFILLMENT_STAGE_ORDER[input.next_stage] <=
      FULFILLMENT_STAGE_ORDER[batch.stage]
    ) {
      return NextResponse.json(
        {
          error: `Cannot move batch ${batch.batch_code} backwards or to same stage (${batch.stage} -> ${input.next_stage})`,
        },
        { status: 400 }
      );
    }
    targetOrders = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.batch_id, batch.id));
  }

  // Enforce forward-only 5-stage state machine on every affected order
  for (const order of targetOrders) {
    if (order.payment_status !== "paid") {
      return NextResponse.json(
        {
          error: `Order ${order.order_number} is not paid (status: ${order.payment_status})`,
        },
        { status: 400 }
      );
    }
    if (!canAdvanceStage(order.fulfillment_stage, input.next_stage)) {
      return NextResponse.json(
        {
          error: `Invalid forward transition for ${order.order_number}: ${order.fulfillment_stage} -> ${input.next_stage}`,
        },
        { status: 400 }
      );
    }
  }

  const now = new Date();
  const defaultNotes = STAGE_DEFAULT_NOTES[input.next_stage];
  const noteTh = input.note_th || defaultNotes.th;
  const noteEn = input.note_en || defaultNotes.en;

  if (input.batch_id) {
    await db
      .update(schema.preorderBatches)
      .set({
        stage: input.next_stage,
        updated_at: now,
      })
      .where(eq(schema.preorderBatches.id, input.batch_id));
  }

  const paypalTrackingResults: Array<{
    order_number: string;
    ok: boolean;
    mock?: boolean;
    error?: string;
  }> = [];

  for (const order of targetOrders) {
    const trackingNumber = input.tracking_number ?? order.tracking_number;
    const carrier = input.carrier ?? order.carrier;

    await db
      .update(schema.orders)
      .set({
        fulfillment_stage: input.next_stage,
        tracking_number: trackingNumber ?? null,
        carrier: carrier ?? null,
        updated_at: now,
      })
      .where(eq(schema.orders.id, order.id));

    await db.insert(schema.orderTimelineEvents).values({
      id: generateId("evt"),
      order_id: order.id,
      stage: input.next_stage,
      note_th: noteTh,
      note_en: noteEn,
      tracking_number: trackingNumber ?? null,
      carrier: carrier ?? null,
      created_at: now,
    });

    await notifyOrderStageChange({
      orderId: order.id,
      stage: input.next_stage,
      noteTh: input.note_th,
      noteEn: input.note_en,
    });

    // Push tracking to PayPal automatically on `shipped` for PayPal-paid orders
    if (
      input.next_stage === "shipped" &&
      order.payment_provider === "paypal" &&
      order.gateway_transaction_id &&
      trackingNumber
    ) {
      try {
        const res = await pushPayPalTracking({
          captureId: order.gateway_transaction_id,
          trackingNumber,
          carrier: carrier ?? "THAILAND_POST",
        });
        paypalTrackingResults.push({
          order_number: order.order_number,
          ok: res.ok,
          mock: res.mock,
          error: res.error,
        });
      } catch (err) {
        paypalTrackingResults.push({
          order_number: order.order_number,
          ok: false,
          error:
            err instanceof Error ? err.message : "PayPal tracking push failed",
        });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    next_stage: input.next_stage,
    updated_count: targetOrders.length,
    updated_order_numbers: targetOrders.map((o) => o.order_number),
    paypal_tracking_results: paypalTrackingResults,
  });
}
