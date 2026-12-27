import { NextResponse } from "next/server";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";
import { roundMoney2 } from "@/lib/payments/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();

  const [allProducts, allOrders, allBatches] = await Promise.all([
    db.select({ status: schema.products.status }).from(schema.products),
    db
      .select({
        payment_status: schema.orders.payment_status,
        fulfillment_stage: schema.orders.fulfillment_stage,
        currency: schema.orders.currency,
        total_amount: schema.orders.total_amount,
      })
      .from(schema.orders),
    db.select({ stage: schema.preorderBatches.stage }).from(schema.preorderBatches),
  ]);

  const productsByStatus = {
    total: allProducts.length,
    draft: 0,
    published: 0,
    archived: 0,
  };
  for (const p of allProducts) {
    if (p.status === "draft") productsByStatus.draft += 1;
    else if (p.status === "published") productsByStatus.published += 1;
    else if (p.status === "archived") productsByStatus.archived += 1;
  }

  const byPaymentStatus: Record<string, number> = {
    pending: 0,
    paid: 0,
    failed: 0,
    expired: 0,
    refunded: 0,
  };
  const byFulfillmentStage: Record<string, number> = {
    awaiting_payment: 0,
    pending_procurement: 0,
    ordered: 0,
    china_warehouse: 0,
    in_transit: 0,
    arrived_th: 0,
    shipped: 0,
    delivered: 0,
  };

  let paidThb = 0;
  let paidUsd = 0;
  let paidOrdersCount = 0;

  for (const o of allOrders) {
    byPaymentStatus[o.payment_status] =
      (byPaymentStatus[o.payment_status] ?? 0) + 1;
    byFulfillmentStage[o.fulfillment_stage] =
      (byFulfillmentStage[o.fulfillment_stage] ?? 0) + 1;

    if (o.payment_status === "paid") {
      paidOrdersCount += 1;
      const amt = toNumeric(o.total_amount, 0);
      if (o.currency === "USD") paidUsd += amt;
      else paidThb += amt;
    }
  }

  const activeBatches = allBatches.filter(
    (b) => b.stage !== "shipped" && b.stage !== "delivered"
  ).length;

  return NextResponse.json({
    products: productsByStatus,
    orders: {
      total: allOrders.length,
      by_payment_status: byPaymentStatus,
      by_fulfillment_stage: byFulfillmentStage,
    },
    batches: {
      total: allBatches.length,
      active: activeBatches,
    },
    revenue: {
      paid_thb: roundMoney2(paidThb),
      paid_usd: roundMoney2(paidUsd),
      paid_orders_count: paidOrdersCount,
    },
  });
}
