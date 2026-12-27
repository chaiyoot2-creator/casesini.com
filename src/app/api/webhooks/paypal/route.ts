import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { generateId } from "@/lib/payments/config";
import { verifyPayPalWebhookSignature } from "@/lib/payments/paypal";
import {
  markOrderPaymentStatus,
  settlePaidOrder,
} from "@/lib/payments/settlement";

export const dynamic = "force-dynamic";

interface PayPalWebhookEvent {
  id?: string;
  event_type?: string;
  resource?: {
    id?: string;
    status?: string;
    custom_id?: string;
    invoice_id?: string;
    amount?: {
      value?: string;
      currency_code?: string;
    };
    supplementary_data?: {
      related_ids?: {
        order_id?: string;
        capture_id?: string;
      };
    };
  };
}

async function resolvePayPalWebhookOrder(
  db: Awaited<ReturnType<typeof ensureDbReady>>,
  resource: PayPalWebhookEvent["resource"]
): Promise<schema.OrderRow | null> {
  if (!resource) return null;

  const relatedOrderId = resource.supplementary_data?.related_ids?.order_id;
  if (relatedOrderId) {
    const [byRef] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.payment_ref, relatedOrderId))
      .limit(1);
    if (byRef && byRef.payment_provider === "paypal") return byRef;
  }

  const orderNumber = resource.custom_id ?? resource.invoice_id;
  if (orderNumber) {
    const [byNum] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.order_number, orderNumber))
      .limit(1);
    if (byNum && byNum.payment_provider === "paypal") return byNum;
  }

  const captureId =
    resource.supplementary_data?.related_ids?.capture_id ?? resource.id;
  if (captureId) {
    const [byTxn] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.gateway_transaction_id, captureId))
      .limit(1);
    if (byTxn && byTxn.payment_provider === "paypal") return byTxn;
  }

  return null;
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const db = await ensureDbReady();

  // Strictly verify PayPal cryptographic webhook signature before trusting any payload
  const sig = await verifyPayPalWebhookSignature(rawBody, request.headers);
  if (!sig.verified) {
    await db.insert(schema.paymentWebhookLogs).values({
      id: generateId("wh_pp"),
      provider: "paypal",
      event_id: null,
      raw_payload: rawBody.slice(0, 10_000),
      verified: false,
      processed: false,
    });
    return NextResponse.json(
      { error: "Invalid PayPal webhook signature", reason: sig.reason },
      { status: 401 }
    );
  }

  let event: PayPalWebhookEvent;
  try {
    event = JSON.parse(rawBody) as PayPalWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const eventId = event.id?.trim() || null;
  let logId = generateId("wh_pp");

  // Deduplicate verified events by PayPal event_id ONLY when already processed=true
  if (eventId) {
    const inserted = await db
      .insert(schema.paymentWebhookLogs)
      .values({
        id: logId,
        provider: "paypal",
        event_id: eventId,
        raw_payload: rawBody.slice(0, 10_000),
        verified: true,
        processed: false,
      })
      .onConflictDoNothing({ target: schema.paymentWebhookLogs.event_id })
      .returning();

    if (inserted.length === 0) {
      const [existingLog] = await db
        .select()
        .from(schema.paymentWebhookLogs)
        .where(eq(schema.paymentWebhookLogs.event_id, eventId))
        .limit(1);

      if (existingLog?.processed) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          event_id: eventId,
        });
      }
      if (existingLog) {
        logId = existingLog.id;
      }
    }
  } else {
    await db.insert(schema.paymentWebhookLogs).values({
      id: logId,
      provider: "paypal",
      event_id: null,
      raw_payload: rawBody.slice(0, 10_000),
      verified: true,
      processed: false,
    });
  }

  const eventType = (event.event_type ?? "").toUpperCase();
  const resource = event.resource;
  const order = await resolvePayPalWebhookOrder(db, resource);

  if (!order) {
    await db
      .update(schema.paymentWebhookLogs)
      .set({ processed: true })
      .where(eq(schema.paymentWebhookLogs.id, logId));
    return NextResponse.json({
      ok: true,
      ignored: "order_not_found",
      event_type: eventType,
    });
  }

  if (eventType === "PAYMENT.CAPTURE.COMPLETED") {
    const amount = Number.parseFloat(resource?.amount?.value ?? "NaN");
    const currencyRaw = (resource?.amount?.currency_code ?? "").toUpperCase();
    const captureId = resource?.id ?? order.payment_ref;

    if (
      !Number.isFinite(amount) ||
      (currencyRaw !== "THB" && currencyRaw !== "USD")
    ) {
      return NextResponse.json({
        ok: false,
        reason: "invalid_capture_amount_or_currency",
      });
    }

    const settlement = await settlePaidOrder({
      orderId: order.id,
      paymentRef: order.payment_ref,
      gatewayTransactionId: captureId,
      verifiedAmount: amount,
      verifiedCurrency: currencyRaw as schema.Currency,
      meta: {
        paypal_webhook_event_id: eventId,
        paypal_capture_id: captureId,
      },
    });

    if (!settlement.ok) {
      if (settlement.reason === "order_already_refunded") {
        await db
          .update(schema.paymentWebhookLogs)
          .set({ processed: true })
          .where(eq(schema.paymentWebhookLogs.id, logId));
      }
      const isDeterministic =
        settlement.reason === "amount_mismatch" ||
        settlement.reason === "currency_mismatch" ||
        settlement.reason === "order_already_refunded" ||
        settlement.reason === "invalid_input";
      return NextResponse.json(
        {
          ok: false,
          reason: settlement.reason,
        },
        { status: isDeterministic ? 200 : 503 }
      );
    }

    await db
      .update(schema.paymentWebhookLogs)
      .set({ processed: true })
      .where(eq(schema.paymentWebhookLogs.id, logId));

    return NextResponse.json({
      ok: true,
      event_type: eventType,
      already_paid: settlement.alreadyPaid,
      order_number: settlement.order.order_number,
    });
  }

  if (eventType === "PAYMENT.CAPTURE.DENIED") {
    await markOrderPaymentStatus({
      orderId: order.id,
      status: "failed",
      gatewayTransactionId: resource?.id,
      meta: { paypal_webhook_event_id: eventId, event_type: eventType },
    });
  } else if (eventType === "PAYMENT.CAPTURE.REFUNDED") {
    await markOrderPaymentStatus({
      orderId: order.id,
      status: "refunded",
      gatewayTransactionId: resource?.id,
      meta: { paypal_webhook_event_id: eventId, event_type: eventType },
    });
  }

  await db
    .update(schema.paymentWebhookLogs)
    .set({ processed: true })
    .where(eq(schema.paymentWebhookLogs.id, logId));

  return NextResponse.json({
    ok: true,
    event_type: eventType,
    order_number: order.order_number,
  });
}
