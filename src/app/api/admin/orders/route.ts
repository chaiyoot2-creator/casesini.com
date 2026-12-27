import { NextResponse } from "next/server";
import { asc, desc, inArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const paymentStatus = searchParams.get("payment_status")?.trim();
  const fulfillmentStage = searchParams.get("fulfillment_stage")?.trim();
  const batchId = searchParams.get("batch_id")?.trim();
  const query = searchParams.get("query")?.trim().toLowerCase();
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "100", 10);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), 200)
    : 100;

  const db = await ensureDbReady();
  const allOrders = await db
    .select()
    .from(schema.orders)
    .orderBy(desc(schema.orders.created_at));

  const filtered = allOrders
    .filter((o) => {
      if (paymentStatus && o.payment_status !== paymentStatus) return false;
      if (fulfillmentStage && o.fulfillment_stage !== fulfillmentStage)
        return false;
      if (batchId && o.batch_id !== batchId) return false;
      if (query) {
        const hay = [
          o.order_number,
          o.customer_name,
          o.customer_email,
          o.customer_phone,
          o.payment_ref,
          o.tracking_number ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .slice(0, limit);

  const orderIds = filtered.map((o) => o.id);
  const [items, timeline, batches] = await Promise.all([
    orderIds.length > 0
      ? db
          .select()
          .from(schema.orderItems)
          .where(inArray(schema.orderItems.order_id, orderIds))
      : Promise.resolve([]),
    orderIds.length > 0
      ? db
          .select()
          .from(schema.orderTimelineEvents)
          .where(inArray(schema.orderTimelineEvents.order_id, orderIds))
          .orderBy(asc(schema.orderTimelineEvents.created_at))
      : Promise.resolve([]),
    db
      .select()
      .from(schema.preorderBatches)
      .orderBy(desc(schema.preorderBatches.created_at)),
  ]);

  const itemsByOrder = new Map<string, schema.OrderItemRow[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  const timelineByOrder = new Map<string, schema.OrderTimelineEventRow[]>();
  for (const evt of timeline) {
    const list = timelineByOrder.get(evt.order_id) ?? [];
    list.push(evt);
    timelineByOrder.set(evt.order_id, list);
  }

  const batchMap = new Map(batches.map((b) => [b.id, b]));

  return NextResponse.json({
    orders: filtered.map((o) => ({
      ...o,
      subtotal: toNumeric(o.subtotal, 0),
      shipping_fee: toNumeric(o.shipping_fee, 0),
      total_amount: toNumeric(o.total_amount, 0),
      batch: o.batch_id ? batchMap.get(o.batch_id) ?? null : null,
      items: (itemsByOrder.get(o.id) ?? []).map((i) => ({
        ...i,
        unit_price: toNumeric(i.unit_price, 0),
        source_price_snapshot: toNumeric(i.source_price_snapshot, 0),
      })),
      timeline: timelineByOrder.get(o.id) ?? [],
    })),
    batches,
  });
}
