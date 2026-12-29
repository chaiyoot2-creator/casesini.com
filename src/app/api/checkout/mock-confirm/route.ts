import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";
import { isPaymentMockMode } from "@/lib/payments/config";
import {
  mockApprovePaySolutions,
  verifyPaySolutionsOrder,
} from "@/lib/payments/paysolutions";
import { settlePaidOrder } from "@/lib/payments/settlement";

export const dynamic = "force-dynamic";

const mockConfirmSchema = z
  .object({
    order_number: z.string().trim().min(1).optional(),
    refno: z.string().trim().min(1).optional(),
  })
  .refine((data) => Boolean(data.order_number || data.refno), {
    message: "Either order_number or refno is required",
  });

export async function POST(request: Request) {
  if (!isPaymentMockMode()) {
    return NextResponse.json(
      { error: "Mock payment confirmation is disabled in this environment." },
      { status: 403 }
    );
  }
  if (process.env.NODE_ENV === "production" && !verifyAdminRequest(request)) {
    return NextResponse.json(
      { error: "Admin authentication required in production." },
      { status: 401 }
    );
  }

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
          order_number:
            (raw as Record<string, unknown>).order_number ??
            (raw as Record<string, unknown>).orderNumber,
          refno:
            (raw as Record<string, unknown>).refno ??
            (raw as Record<string, unknown>).payment_ref ??
            (raw as Record<string, unknown>).referenceNo,
        }
      : {};

  const parsed = mockConfirmSchema.safeParse(normalized);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Either order_number or refno is required" },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(
      parsed.data.refno
        ? eq(schema.orders.payment_ref, parsed.data.refno)
        : eq(schema.orders.order_number, parsed.data.order_number!)
    )
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (order.payment_provider !== "paysolutions") {
    return NextResponse.json(
      { error: "mock-confirm only simulates PaySolutions orders" },
      { status: 400 }
    );
  }

  const expectedTotal = toNumeric(order.total_amount, 0);

  // Use the exact same mockApprove -> S2S verify -> idempotent settle pipeline
  mockApprovePaySolutions(order.payment_ref, {
    total: expectedTotal,
    orderNo: order.order_number,
  });

  const verification = await verifyPaySolutionsOrder({
    refno: order.payment_ref,
    expectedTotalThb: expectedTotal,
  });

  if (!verification.verified || verification.total === undefined) {
    return NextResponse.json(
      {
        error: "Mock S2S verification failed",
        reason: verification.reason,
      },
      { status: 409 }
    );
  }

  const settlement = await settlePaidOrder({
    orderId: order.id,
    paymentRef: order.payment_ref,
    gatewayTransactionId: verification.transactionId ?? order.payment_ref,
    verifiedAmount: verification.total,
    verifiedCurrency: "THB",
    meta: {
      paysolutions_status: verification.status,
      simulated_mock_confirm: true,
    },
  });

  if (!settlement.ok) {
    return NextResponse.json(
      { error: "Settlement rejected", reason: settlement.reason },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    already_paid: settlement.alreadyPaid,
    verification: {
      verified: verification.verified,
      status: verification.status,
      total: verification.total,
    },
    order: {
      id: settlement.order.id,
      order_number: settlement.order.order_number,
      payment_status: settlement.order.payment_status,
      fulfillment_stage: settlement.order.fulfillment_stage,
      currency: settlement.order.currency,
      total_amount: settlement.order.total_amount,
    },
  });
}
