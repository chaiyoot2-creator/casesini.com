import { NextResponse } from "next/server";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";
import { roundMoney2 } from "@/lib/payments/config";

export const dynamic = "force-dynamic";

type SlaLevel = "normal" | "warn_24h" | "urgent_48h";

function computeSla(oldestPaidIso: string, nowMs: number): {
  hours_waiting: number;
  sla_level: SlaLevel;
} {
  const diffMs = Math.max(0, nowMs - new Date(oldestPaidIso).getTime());
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 48) return { hours_waiting: hours, sla_level: "urgent_48h" };
  if (hours >= 24) return { hours_waiting: hours, sla_level: "warn_24h" };
  return { hours_waiting: hours, sla_level: "normal" };
}

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const now = new Date();
  const nowMs = now.getTime();
  const todayStr = now.toISOString().slice(0, 10);

  const [pendingOrders, arrivedThOrders, activeBatches, issueItemRows] =
    await Promise.all([
      db
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.payment_status, "paid"),
            eq(schema.orders.fulfillment_stage, "pending_procurement")
          )
        )
        .orderBy(asc(schema.orders.created_at)),
      db
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.payment_status, "paid"),
            eq(schema.orders.fulfillment_stage, "arrived_th")
          )
        )
        .orderBy(asc(schema.orders.updated_at)),
      db
        .select()
        .from(schema.preorderBatches)
        .where(notInArray(schema.preorderBatches.stage, ["shipped", "delivered"])),
      db
        .select({ id: schema.orderItems.id })
        .from(schema.orderItems)
        .where(eq(schema.orderItems.procurement_status, "issue")),
    ]);

  const overdueEtaBatches = activeBatches.filter(
    (b) =>
      b.eta_arrival_th &&
      b.stage !== "arrived_th" &&
      b.eta_arrival_th < todayStr
  ).length;

  let unpurchasedItems = 0;
  let boughtUnbatchedItems = 0;
  let overdue24hOrders = 0;
  let overdue48hOrders = 0;

  for (const ord of pendingOrders) {
    const { sla_level } = computeSla(ord.created_at.toISOString(), nowMs);
    if (sla_level === "urgent_48h") {
      overdue48hOrders += 1;
      overdue24hOrders += 1;
    } else if (sla_level === "warn_24h") {
      overdue24hOrders += 1;
    }
  }

  interface DetailedProcurementItem {
    id: string;
    order_id: string;
    order_number: string;
    customer_name: string;
    qty: number;
    unit_source_price: number;
    source_currency: schema.SourceCurrency;
    procurement_status: schema.ProcurementStatus;
    supplier_po_ref: string | null;
    cn_tracking_number: string | null;
    actual_source_cost: number | null;
    procurement_note: string | null;
    bought_at: string | null;
    qc_passed_at: string | null;
    paid_at: string;
  }

  interface ProcurementGroup {
    key: string;
    source_url: string | null;
    supplier_sku_id: string | null;
    source_variant_name: string | null;
    sku: string;
    title_snapshot: string;
    qty_needed: number;
    unit_source_price: number;
    source_currency: schema.SourceCurrency;
    est_source_total: number;
    oldest_paid_at: string;
    hours_waiting: number;
    sla_level: SlaLevel;
    bought_count: number;
    issue_count: number;
    order_ids: string[];
    order_numbers: string[];
    order_item_ids: string[];
    items: DetailedProcurementItem[];
  }

  const groups = new Map<string, ProcurementGroup>();

  if (pendingOrders.length > 0) {
    const orderMap = new Map(pendingOrders.map((o) => [o.id, o]));
    const items = await db
      .select()
      .from(schema.orderItems)
      .where(
        inArray(
          schema.orderItems.order_id,
          pendingOrders.map((o) => o.id)
        )
      );

    for (const item of items) {
      const order = orderMap.get(item.order_id);
      const paidAtIso = (order?.created_at ?? now).toISOString();
      const unitSourcePrice = toNumeric(item.source_price_snapshot, 0);
      const procStatus = item.procurement_status ?? "pending";

      if (procStatus === "pending") unpurchasedItems += 1;
      if (procStatus === "bought" || procStatus === "cn_shipped" || procStatus === "qc_passed") {
        boughtUnbatchedItems += 1;
      }

      const detail: DetailedProcurementItem = {
        id: item.id,
        order_id: item.order_id,
        order_number: order?.order_number ?? item.order_id,
        customer_name: order?.customer_name ?? "",
        qty: item.qty,
        unit_source_price: unitSourcePrice,
        source_currency: item.source_currency_snapshot,
        procurement_status: procStatus,
        supplier_po_ref: item.supplier_po_ref ?? null,
        cn_tracking_number: item.cn_tracking_number ?? null,
        actual_source_cost:
          item.actual_source_cost != null
            ? toNumeric(item.actual_source_cost, 0)
            : null,
        procurement_note: item.procurement_note ?? null,
        bought_at: item.bought_at ? item.bought_at.toISOString() : null,
        qc_passed_at: item.qc_passed_at ? item.qc_passed_at.toISOString() : null,
        paid_at: paidAtIso,
      };

      const key = `${item.source_url ?? item.product_id}::${item.supplier_sku_id ?? item.sku}`;
      const existing = groups.get(key);

      if (existing) {
        existing.qty_needed += item.qty;
        existing.est_source_total = roundMoney2(
          existing.est_source_total + unitSourcePrice * item.qty
        );
        if (paidAtIso < existing.oldest_paid_at) {
          existing.oldest_paid_at = paidAtIso;
        }
        if (procStatus === "bought" || procStatus === "cn_shipped" || procStatus === "qc_passed") {
          existing.bought_count += 1;
        }
        if (procStatus === "issue") existing.issue_count += 1;
        if (!existing.order_ids.includes(item.order_id)) {
          existing.order_ids.push(item.order_id);
        }
        if (order && !existing.order_numbers.includes(order.order_number)) {
          existing.order_numbers.push(order.order_number);
        }
        existing.order_item_ids.push(item.id);
        existing.items.push(detail);
      } else {
        const sla = computeSla(paidAtIso, nowMs);
        groups.set(key, {
          key,
          source_url: item.source_url,
          supplier_sku_id: item.supplier_sku_id,
          source_variant_name: item.source_variant_name,
          sku: item.sku,
          title_snapshot: item.title_snapshot,
          qty_needed: item.qty,
          unit_source_price: unitSourcePrice,
          source_currency: item.source_currency_snapshot,
          est_source_total: roundMoney2(unitSourcePrice * item.qty),
          oldest_paid_at: paidAtIso,
          hours_waiting: sla.hours_waiting,
          sla_level: sla.sla_level,
          bought_count:
            procStatus === "bought" || procStatus === "cn_shipped" || procStatus === "qc_passed"
              ? 1
              : 0,
          issue_count: procStatus === "issue" ? 1 : 0,
          order_ids: [item.order_id],
          order_numbers: order ? [order.order_number] : [],
          order_item_ids: [item.id],
          items: [detail],
        });
      }
    }
  }

  // Finalize SLA on merged groups & sort FIFO (oldest customer first)
  const sortedGroups = Array.from(groups.values())
    .map((g) => {
      const sla = computeSla(g.oldest_paid_at, nowMs);
      g.hours_waiting = sla.hours_waiting;
      g.sla_level = sla.sla_level;
      g.items.sort((a, b) => a.paid_at.localeCompare(b.paid_at));
      return g;
    })
    .sort((a, b) => a.oldest_paid_at.localeCompare(b.oldest_paid_at));

  const arrivedItemsByOrder = new Map<
    string,
    Array<{ id: string; sku: string; title_snapshot: string; qty: number }>
  >();
  if (arrivedThOrders.length > 0) {
    const arrivedItems = await db
      .select({
        id: schema.orderItems.id,
        order_id: schema.orderItems.order_id,
        sku: schema.orderItems.sku,
        title_snapshot: schema.orderItems.title_snapshot,
        qty: schema.orderItems.qty,
      })
      .from(schema.orderItems)
      .where(
        inArray(
          schema.orderItems.order_id,
          arrivedThOrders.map((o) => o.id)
        )
      );
    for (const it of arrivedItems) {
      const list = arrivedItemsByOrder.get(it.order_id) ?? [];
      list.push({ id: it.id, sku: it.sku, title_snapshot: it.title_snapshot, qty: it.qty });
      arrivedItemsByOrder.set(it.order_id, list);
    }
  }

  return NextResponse.json({
    pending_order_count: pendingOrders.length,
    summary: {
      unpurchased_items: unpurchasedItems,
      bought_unbatched_items: boughtUnbatchedItems,
      overdue_24h_orders: overdue24hOrders,
      overdue_48h_orders: overdue48hOrders,
      active_batches: activeBatches.length,
      overdue_eta_batches: overdueEtaBatches,
      issue_items: issueItemRows.length,
      arrived_th_orders: arrivedThOrders.length,
    },
    groups: sortedGroups,
    arrived_th_list: arrivedThOrders.map((o) => ({
      id: o.id,
      order_number: o.order_number,
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      customer_email: o.customer_email,
      shipping_address: o.shipping_address,
      items: arrivedItemsByOrder.get(o.id) ?? [],
      payment_provider: o.payment_provider,
      payment_status: o.payment_status,
      fulfillment_stage: o.fulfillment_stage,
      currency: o.currency,
      total_amount: o.total_amount,
      tracking_number: o.tracking_number,
      carrier: o.carrier,
      batch_id: o.batch_id,
      created_at: o.created_at.toISOString(),
    })),
  });
}
