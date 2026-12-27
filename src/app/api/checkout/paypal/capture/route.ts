import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { capturePayPalOrder } from "@/lib/payments/paypal";
import { settlePaidOrder } from "@/lib/payments/settlement";

export const dynamic = "force-dynamic";

const captureBodySchema = z.object({
  paypal_order_id: z.string().trim().min(1),
  order_number: z.string().trim().optional(),
});

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const normalized =
    raw && typeof raw === "object"
      ? {
          paypal_order_id:
            (raw as Record<string, unknown>).paypal_order_id ??
            (raw as Record<string, unknown>).paypalOrderId ??
            (raw as Record<string, unknown>).orderId,
          order_number:
            (raw as Record<string, unknown>).order_number ??
            (raw as Record<string, unknown>).orderNumber,
        }
      : {};

  const parsed = captureBodySchema.safeParse(normalized);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "paypal_order_id is required" },
      { status: 400 }
    );
  }

  const { paypal_order_id, order_number } = parsed.data;

  try {
    const db = await ensureDbReady();
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.payment_ref, paypal_order_id))
      .limit(1);

    if (!order || order.payment_provider !== "paypal") {
      return NextResponse.json(
        { error: "PayPal order not found" },
        { status: 404 }
      );
    }

    if (order_number && order.order_number !== order_number) {
      return NextResponse.json(
        { error: "Order number mismatch" },
        { status: 400 }
      );
    }

    if (order.payment_status === "paid") {
      return NextResponse.json({
        ok: true,
        already_paid: true,
        order: {
          id: order.id,
          order_number: order.order_number,
          payment_status: order.payment_status,
          fulfillment_stage: order.fulfillment_stage,
          currency: order.currency,
          total_amount: order.total_amount,
          gateway_transaction_id: order.gateway_transaction_id,
        },
      });
    }

    let capture: Awaited<ReturnType<typeof capturePayPalOrder>>;
    try {
      capture = await capturePayPalOrder(paypal_order_id);
    } catch (err) {
      if (err instanceof Error && err.name === "PayPalOrderAlreadyCapturedError") {
        const [reloaded] = await db
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.id, order.id))
          .limit(1);
        if (reloaded && reloaded.payment_status === "paid") {
          return NextResponse.json({
            ok: true,
            already_paid: true,
            order: {
              id: reloaded.id,
              order_number: reloaded.order_number,
              payment_status: reloaded.payment_status,
              fulfillment_stage: reloaded.fulfillment_stage,
              currency: reloaded.currency,
              total_amount: reloaded.total_amount,
              gateway_transaction_id: reloaded.gateway_transaction_id,
            },
          });
        }
      }
      throw err;
    }
    if (capture.status.toUpperCase() !== "COMPLETED") {
      return NextResponse.json(
        {
          error: `PayPal capture status is ${capture.status}`,
          status: capture.status,
        },
        { status: 409 }
      );
    }

    const settlement = await settlePaidOrder({
      orderId: order.id,
      paymentRef: paypal_order_id,
      gatewayTransactionId: capture.captureId,
      verifiedAmount: capture.amount,
      verifiedCurrency: capture.currency,
      meta: {
        paypal_capture_id: capture.captureId,
        paypal_capture_status: capture.status,
      },
    });

    if (!settlement.ok) {
      return NextResponse.json(
        {
          error: "Payment verification mismatch",
          reason: settlement.reason,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      already_paid: settlement.alreadyPaid,
      capture_id: capture.captureId,
      order: {
        id: settlement.order.id,
        order_number: settlement.order.order_number,
        payment_status: settlement.order.payment_status,
        fulfillment_stage: settlement.order.fulfillment_stage,
        currency: settlement.order.currency,
        total_amount: settlement.order.total_amount,
        gateway_transaction_id: settlement.order.gateway_transaction_id,
      },
    });
  } catch (error) {
    console.error("[checkout/paypal/capture] Error capturing payment:", error);
    return NextResponse.json(
      { error: "Unable to capture PayPal payment." },
      { status: 502 }
    );
  }
}
