import { NextResponse } from "next/server";
import { asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getActiveCustomerFromRequest } from "@/lib/customer-auth";
import { toNumeric } from "@/lib/pricing";
import { buildLineBindUrl } from "@/lib/notifications/templates";

export const dynamic = "force-dynamic";

/**
 * Returns all orders associated with the authenticated member:
 * - Directly placed while signed in (`orders.customer_id = user.id`)
 * - Prior guest orders matching verified email (`LOWER(customer_email) = LOWER(user.email)`)
 * - Orders linked to the member's LINE account (`orders.line_user_id = user.line_user_id`)
 *
 * STRICT PRIVACY: Never returns supplier URLs, supplier SKUs, source prices,
 * margins, or China->Thailand transport details.
 */
export async function GET(request: Request) {
  const user = await getActiveCustomerFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const conditions: SQL[] = [eq(schema.orders.customer_id, user.id)];
  if (user.email && user.email_verified_at) {
    conditions.push(
      sql`LOWER(${schema.orders.customer_email}) = ${user.email.toLowerCase()}`
    );
  }
  if (user.line_user_id) {
    conditions.push(eq(schema.orders.line_user_id, user.line_user_id));
  }

  const whereClause =
    conditions.length === 1 ? conditions[0] : or(...conditions);

  const orders = await db
    .select()
    .from(schema.orders)
    .where(whereClause)
    .orderBy(desc(schema.orders.created_at))
    .limit(100);

  if (orders.length === 0) {
    return NextResponse.json({
      orders: [],
      summary: { total: 0, awaiting_payment: 0, in_progress: 0, delivered: 0 },
    });
  }

  const orderIds = orders.map((o) => o.id);
  const [items, events] = await Promise.all([
    db
      .select()
      .from(schema.orderItems)
      .where(inArray(schema.orderItems.order_id, orderIds)),
    db
      .select()
      .from(schema.orderTimelineEvents)
      .where(inArray(schema.orderTimelineEvents.order_id, orderIds))
      .orderBy(asc(schema.orderTimelineEvents.created_at)),
  ]);

  const productIds = Array.from(new Set(items.map((i) => i.product_id)));
  const productEtas =
    productIds.length > 0
      ? await db
          .select({
            id: schema.products.id,
            slug: schema.products.slug,
            eta_min_days: schema.products.eta_min_days,
            eta_max_days: schema.products.eta_max_days,
          })
          .from(schema.products)
          .where(inArray(schema.products.id, productIds))
      : [];
  const productMap = new Map(productEtas.map((p) => [p.id, p]));

  const itemsByOrder = new Map<string, schema.OrderItemRow[]>();
  for (const item of items) {
    const arr = itemsByOrder.get(item.order_id) ?? [];
    arr.push(item);
    itemsByOrder.set(item.order_id, arr);
  }

  const eventsByOrder = new Map<string, schema.OrderTimelineEventRow[]>();
  for (const evt of events) {
    const arr = eventsByOrder.get(evt.order_id) ?? [];
    arr.push(evt);
    eventsByOrder.set(evt.order_id, arr);
  }

  let awaitingPayment = 0;
  let inProgress = 0;
  let delivered = 0;

  const sanitizedOrders = orders.map((order) => {
    if (order.fulfillment_stage === "awaiting_payment") {
      awaitingPayment += 1;
    } else if (order.fulfillment_stage === "delivered") {
      delivered += 1;
    } else {
      inProgress += 1;
    }

    const orderItems = itemsByOrder.get(order.id) ?? [];
    const orderEvents = eventsByOrder.get(order.id) ?? [];
    const etas = orderItems
      .map((i) => productMap.get(i.product_id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    const etaMin = etas.length > 0 ? Math.min(...etas.map((p) => p.eta_min_days)) : 7;
    const etaMax = etas.length > 0 ? Math.max(...etas.map((p) => p.eta_max_days)) : 15;

    return {
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at.toISOString(),
      updated_at: order.updated_at.toISOString(),
      currency: order.currency,
      subtotal: toNumeric(order.subtotal, 0),
      shipping_fee: toNumeric(order.shipping_fee, 0),
      total_amount: toNumeric(order.total_amount, 0),
      payment_provider: order.payment_provider,
      payment_status: order.payment_status,
      fulfillment_stage: order.fulfillment_stage,
      tracking_number: order.tracking_number,
      carrier: order.carrier,
      line_linked: Boolean(order.line_user_id),
      line_bind_url: buildLineBindUrl(order.order_number),
      eta_min_days: etaMin,
      eta_max_days: etaMax,
      shipping_address: order.shipping_address,
      items: orderItems.map((it) => ({
        sku: it.sku,
        slug: productMap.get(it.product_id)?.slug ?? null,
        title_snapshot: it.title_snapshot,
        qty: it.qty,
        unit_price: toNumeric(it.unit_price, 0),
        currency: it.currency,
      })),
      timeline: orderEvents.map((evt) => ({
        id: evt.id,
        stage: evt.stage,
        note_th: evt.note_th,
        note_en: evt.note_en,
        tracking_number: evt.tracking_number,
        carrier: evt.carrier,
        created_at: evt.created_at.toISOString(),
      })),
    };
  });

  return NextResponse.json({
    orders: sanitizedOrders,
    summary: {
      total: orders.length,
      awaiting_payment: awaitingPayment,
      in_progress: inProgress,
      delivered,
    },
  });
}
