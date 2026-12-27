import { and, eq, ne } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import { generateId, STAGE_DEFAULT_NOTES } from "./config";
import {
  notifyAdminNewPaidOrder,
  notifyOrderStageChange,
} from "@/lib/notifications/dispatcher";

export interface SettlePaidOrderInput {
  orderId?: string;
  paymentRef?: string;
  gatewayTransactionId: string;
  verifiedAmount: number;
  verifiedCurrency: schema.Currency;
  meta?: Record<string, unknown>;
}

export type SettlePaidOrderResult =
  | {
      ok: true;
      alreadyPaid: boolean;
      order: schema.OrderRow;
    }
  | {
      ok: false;
      reason:
        | "order_not_found"
        | "order_already_refunded"
        | "currency_mismatch"
        | "amount_mismatch"
        | "invalid_input";
      expectedAmount?: number;
      receivedAmount?: number;
      expectedCurrency?: string;
      receivedCurrency?: string;
    };

/**
 * Idempotently settles a verified paid order:
 * - Verifies currency match and amount within 0.01 tolerance
 * - Atomically transitions payment_status -> "paid" and fulfillment_stage -> "pending_procurement"
 * - Appends exactly ONE order_timeline_events row (no duplicates on repeated webhooks/captures)
 */
export async function settlePaidOrder(
  input: SettlePaidOrderInput
): Promise<SettlePaidOrderResult> {
  if (!input.orderId && !input.paymentRef) {
    return { ok: false, reason: "invalid_input" };
  }

  const db = await ensureDbReady();

  const existingRows = await db
    .select()
    .from(schema.orders)
    .where(
      input.orderId
        ? eq(schema.orders.id, input.orderId)
        : eq(schema.orders.payment_ref, input.paymentRef!)
    )
    .limit(1);

  const order = existingRows[0];
  if (!order) {
    return { ok: false, reason: "order_not_found" };
  }

  if (order.currency.toUpperCase() !== input.verifiedCurrency.toUpperCase()) {
    return {
      ok: false,
      reason: "currency_mismatch",
      expectedCurrency: order.currency,
      receivedCurrency: input.verifiedCurrency,
    };
  }

  const expectedAmount = toNumeric(order.total_amount, -1);
  if (
    !Number.isFinite(input.verifiedAmount) ||
    expectedAmount < 0 ||
    Math.abs(input.verifiedAmount - expectedAmount) > 0.01
  ) {
    return {
      ok: false,
      reason: "amount_mismatch",
      expectedAmount,
      receivedAmount: input.verifiedAmount,
    };
  }

  if (order.payment_status === "refunded") {
    return { ok: false, reason: "order_already_refunded" };
  }

  if (order.payment_status === "paid") {
    return { ok: true, alreadyPaid: true, order };
  }

  const now = new Date();
  const mergedMeta: Record<string, unknown> = {
    ...(order.payment_meta ?? {}),
    ...(input.meta ?? {}),
    settled_at: now.toISOString(),
  };

  const nextFulfillmentStage: schema.FulfillmentStage =
    order.fulfillment_stage === "awaiting_payment"
      ? "pending_procurement"
      : order.fulfillment_stage;

  // Atomic transaction: conditional order update + single timeline event
  const txResult = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(schema.orders)
      .set({
        payment_status: "paid",
        fulfillment_stage: nextFulfillmentStage,
        gateway_transaction_id: input.gatewayTransactionId,
        payment_meta: mergedMeta,
        updated_at: now,
      })
      .where(
        and(
          eq(schema.orders.id, order.id),
          ne(schema.orders.payment_status, "paid"),
          ne(schema.orders.payment_status, "refunded")
        )
      )
      .returning();

    if (updatedRows.length === 0) {
      const [reloaded] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, order.id))
        .limit(1);
      if (reloaded?.payment_status === "refunded") {
        return { kind: "refunded" as const };
      }
      return { kind: "already_paid" as const, order: reloaded ?? order };
    }

    const updatedOrder = updatedRows[0];
    const providerLabel =
      updatedOrder.payment_provider === "paysolutions"
        ? "PaySolutions"
        : "PayPal";

    await tx.insert(schema.orderTimelineEvents).values({
      id: generateId("evt"),
      order_id: updatedOrder.id,
      stage: "pending_procurement",
      note_th: `ยืนยันยอดชำระผ่าน ${providerLabel} เรียบร้อยแล้ว ${STAGE_DEFAULT_NOTES.pending_procurement.th}`,
      note_en: `${providerLabel} payment verified. ${STAGE_DEFAULT_NOTES.pending_procurement.en}`,
      created_at: now,
    });

    return { kind: "settled" as const, order: updatedOrder };
  });

  if (txResult.kind === "refunded") {
    return { ok: false, reason: "order_already_refunded" };
  }
  if (txResult.kind === "already_paid") {
    return { ok: true, alreadyPaid: true, order: txResult.order };
  }

  const updatedOrder = txResult.order;

  await notifyOrderStageChange({
    orderId: updatedOrder.id,
    stage: "pending_procurement",
  });

  await notifyAdminNewPaidOrder(updatedOrder.id);

  return { ok: true, alreadyPaid: false, order: updatedOrder };
}

/**
 * Updates an order's payment status for denied/expired/refunded webhook events.
 */
export async function markOrderPaymentStatus(params: {
  orderId?: string;
  paymentRef?: string;
  status: "failed" | "expired" | "refunded";
  gatewayTransactionId?: string;
  meta?: Record<string, unknown>;
}): Promise<{ ok: boolean; order?: schema.OrderRow }> {
  if (!params.orderId && !params.paymentRef) return { ok: false };
  const db = await ensureDbReady();

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(
      params.orderId
        ? eq(schema.orders.id, params.orderId)
        : eq(schema.orders.payment_ref, params.paymentRef!)
    )
    .limit(1);

  if (!order) return { ok: false };

  // Never downgrade an already-paid order to "failed" or "expired"
  if (
    order.payment_status === "paid" &&
    (params.status === "failed" || params.status === "expired")
  ) {
    return { ok: true, order };
  }

  const now = new Date();
  const [updated] = await db
    .update(schema.orders)
    .set({
      payment_status: params.status,
      gateway_transaction_id:
        params.gatewayTransactionId ?? order.gateway_transaction_id,
      payment_meta: {
        ...(order.payment_meta ?? {}),
        ...(params.meta ?? {}),
        [`${params.status}_at`]: now.toISOString(),
      },
      updated_at: now,
    })
    .where(eq(schema.orders.id, order.id))
    .returning();

  return { ok: true, order: updated ?? order };
}
