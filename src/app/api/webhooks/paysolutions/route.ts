import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import { generateId } from "@/lib/payments/config";
import { verifyPaySolutionsOrder } from "@/lib/payments/paysolutions";
import { settlePaidOrder } from "@/lib/payments/settlement";

export const dynamic = "force-dynamic";

function extractRefno(
  rawBody: string,
  contentType: string,
  searchParams: URLSearchParams
): string | null {
  const keys = ["refno", "referenceNo", "ref_no", "RefNo", "ReferenceNo"];

  // 1. Try JSON body
  if (contentType.includes("application/json") && rawBody.trim()) {
    try {
      const obj = JSON.parse(rawBody) as Record<string, unknown>;
      for (const key of keys) {
        const val = obj[key];
        if (typeof val === "string" && val.trim()) return val.trim();
        if (typeof val === "number") return String(val);
      }
    } catch {
      // fall through
    }
  }

  // 2. Try x-www-form-urlencoded body
  if (rawBody.trim()) {
    const formParams = new URLSearchParams(rawBody);
    for (const key of keys) {
      const val = formParams.get(key);
      if (val && val.trim()) return val.trim();
    }
  }

  // 3. Try query params
  for (const key of keys) {
    const val = searchParams.get(key);
    if (val && val.trim()) return val.trim();
  }

  return null;
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const rawBody = await request.text();

  const rawPayloadForLog = rawBody.trim()
    ? rawBody
    : url.searchParams.toString() || "{}";

  const db = await ensureDbReady();
  const logId = generateId("wh_ps");

  await db.insert(schema.paymentWebhookLogs).values({
    id: logId,
    provider: "paysolutions",
    event_id: null,
    raw_payload: rawPayloadForLog.slice(0, 10_000),
    verified: false,
    processed: false,
  });

  // Treat incoming postback strictly as a trigger — NEVER trust its status or total
  const refno = extractRefno(rawBody, contentType, url.searchParams);
  if (!refno) {
    return NextResponse.json({
      ok: false,
      verified: false,
      reason: "missing_refno",
    });
  }

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.payment_ref, refno))
    .limit(1);

  if (!order || order.payment_provider !== "paysolutions") {
    return NextResponse.json({
      ok: true,
      verified: false,
      ignored: "order_not_found",
    });
  }

  // MANDATORY Server-to-Server verification against PaySolutions API
  const expectedTotalThb = toNumeric(order.total_amount, 0);
  const verification = await verifyPaySolutionsOrder({
    refno,
    expectedTotalThb,
  });

  if (!verification.verified || verification.total === undefined) {
    await db
      .update(schema.paymentWebhookLogs)
      .set({ verified: false, processed: false })
      .where(eq(schema.paymentWebhookLogs.id, logId));

    const reason = verification.reason ?? "s2s_verification_failed";
    const isTransient =
      reason === "gateway_network_error" ||
      reason === "gateway_http_429" ||
      /^gateway_http_5\d\d$/.test(reason);

    return NextResponse.json(
      {
        ok: false,
        verified: false,
        reason,
      },
      { status: isTransient ? 503 : 200 }
    );
  }

  const settlement = await settlePaidOrder({
    orderId: order.id,
    paymentRef: refno,
    gatewayTransactionId: verification.transactionId ?? refno,
    verifiedAmount: verification.total,
    verifiedCurrency: "THB",
    meta: {
      paysolutions_s2s_status: verification.status,
      paysolutions_s2s_verified_total: verification.total,
    },
  });

  if (!settlement.ok) {
    await db
      .update(schema.paymentWebhookLogs)
      .set({ verified: false, processed: false })
      .where(eq(schema.paymentWebhookLogs.id, logId));

    return NextResponse.json({
      ok: false,
      verified: false,
      reason: settlement.reason,
    });
  }

  await db
    .update(schema.paymentWebhookLogs)
    .set({ verified: true, processed: true })
    .where(eq(schema.paymentWebhookLogs.id, logId));

  return NextResponse.json({
    ok: true,
    verified: true,
    already_paid: settlement.alreadyPaid,
    order_number: settlement.order.order_number,
  });
}
