import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { generateId } from "@/lib/payments/config";
import { toNumeric } from "@/lib/pricing";
import { notifyOrderStageChange } from "@/lib/notifications/dispatcher";

export const dynamic = "force-dynamic";

const createBatchSchema = z.object({
  batch_code: z.string().trim().min(2).max(64).optional(),
  warehouse_code: z.string().trim().max(64).optional(),
  shipping_agent: z.string().trim().max(120).optional(),
  cn_master_tracking: z.string().trim().max(120).optional(),
  transport_mode: z
    .enum(["hand_carry_air", "air_cargo", "sea_freight", "land_freight", "other"])
    .optional()
    .default("hand_carry_air"),
  carrier_person: z.string().trim().max(120).optional(),
  flight_or_round: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(600).optional(),
  supplier_po_refs: z.array(z.string().trim().min(1)).optional().default([]),
  eta_arrival_th: z.string().trim().max(32).optional(),
  order_ids: z.array(z.string().trim().min(1)).optional().default([]),
  order_item_ids: z.array(z.string().trim().min(1)).optional().default([]),
});

function generateBatchCode(now = new Date()): string {
  const year = now.getUTCFullYear();
  const start = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(
    ((now.getTime() - start.getTime()) / 86_400_000 + start.getUTCDay() + 1) / 7
  );
  const suffix = String(Math.floor(Math.random() * 900) + 100);
  return `CSN-CN-${year}W${String(week).padStart(2, "0")}-${suffix}`;
}

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const todayStr = new Date().toISOString().slice(0, 10);

  const batches = await db
    .select()
    .from(schema.preorderBatches)
    .orderBy(desc(schema.preorderBatches.created_at));

  if (batches.length === 0) {
    return NextResponse.json({ batches: [] });
  }

  const batchIds = batches.map((b) => b.id);
  const batchOrders = await db
    .select()
    .from(schema.orders)
    .where(inArray(schema.orders.batch_id, batchIds));

  const orderIds = batchOrders.map((o) => o.id);
  const batchItems =
    orderIds.length > 0
      ? await db
          .select()
          .from(schema.orderItems)
          .where(inArray(schema.orderItems.order_id, orderIds))
      : [];

  const itemsByOrder = new Map<string, typeof batchItems>();
  for (const item of batchItems) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  const ordersByBatch = new Map<string, typeof batchOrders>();
  for (const ord of batchOrders) {
    if (!ord.batch_id) continue;
    const list = ordersByBatch.get(ord.batch_id) ?? [];
    list.push(ord);
    ordersByBatch.set(ord.batch_id, list);
  }

  const enriched = batches.map((b) => {
    const bOrders = ordersByBatch.get(b.id) ?? [];
    let itemCount = 0;
    let qcPassedCount = 0;
    let boughtCount = 0;
    let missingPoCount = 0;
    let issueCount = 0;

    const ordersPayload = bOrders.map((o) => {
      const oItems = itemsByOrder.get(o.id) ?? [];
      for (const it of oItems) {
        itemCount += 1;
        const st = it.procurement_status ?? "pending";
        if (st === "qc_passed") qcPassedCount += 1;
        if (st === "bought" || st === "cn_shipped" || st === "qc_passed") {
          boughtCount += 1;
        }
        if (st === "issue") issueCount += 1;
        if (!it.supplier_po_ref && (!b.supplier_po_refs || b.supplier_po_refs.length === 0)) {
          missingPoCount += 1;
        }
      }
      return {
        id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        fulfillment_stage: o.fulfillment_stage,
        payment_status: o.payment_status,
        payment_provider: o.payment_provider,
        currency: o.currency,
        total_amount: toNumeric(o.total_amount, 0),
        tracking_number: o.tracking_number,
        carrier: o.carrier,
        items: oItems.map((it) => ({
          id: it.id,
          sku: it.sku,
          supplier_sku_id: it.supplier_sku_id,
          source_url: it.source_url,
          source_variant_name: it.source_variant_name,
          title_snapshot: it.title_snapshot,
          qty: it.qty,
          source_price_snapshot: toNumeric(it.source_price_snapshot, 0),
          source_currency_snapshot: it.source_currency_snapshot,
          procurement_status: it.procurement_status ?? "pending",
          supplier_po_ref: it.supplier_po_ref ?? null,
          cn_tracking_number: it.cn_tracking_number ?? null,
          actual_source_cost:
            it.actual_source_cost != null
              ? toNumeric(it.actual_source_cost, 0)
              : null,
          procurement_note: it.procurement_note ?? null,
          bought_at: it.bought_at ? it.bought_at.toISOString() : null,
          qc_passed_at: it.qc_passed_at ? it.qc_passed_at.toISOString() : null,
        })),
      };
    });

    const isEtaOverdue = Boolean(
      b.eta_arrival_th &&
        b.stage !== "arrived_th" &&
        b.stage !== "shipped" &&
        b.stage !== "delivered" &&
        b.eta_arrival_th < todayStr
    );

    return {
      ...b,
      created_at: b.created_at.toISOString(),
      updated_at: b.updated_at.toISOString(),
      order_count: bOrders.length,
      item_count: itemCount,
      qc_passed_count: qcPassedCount,
      bought_count: boughtCount,
      missing_po_count: missingPoCount,
      issue_count: issueCount,
      is_eta_overdue: isEtaOverdue,
      orders: ordersPayload,
    };
  });

  return NextResponse.json({ batches: enriched });
}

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

  const parsed = createBatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const input = parsed.data;

  const orderIdSet = new Set<string>(input.order_ids);

  if (input.order_item_ids.length > 0) {
    const items = await db
      .select({ order_id: schema.orderItems.order_id })
      .from(schema.orderItems)
      .where(inArray(schema.orderItems.id, input.order_item_ids));
    for (const item of items) {
      orderIdSet.add(item.order_id);
    }
  }

  const targetOrderIds = Array.from(orderIdSet);
  if (targetOrderIds.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one order_id or order_item_id for the batch" },
      { status: 400 }
    );
  }

  const targetOrders = await db
    .select()
    .from(schema.orders)
    .where(inArray(schema.orders.id, targetOrderIds));

  if (targetOrders.length !== targetOrderIds.length) {
    return NextResponse.json(
      { error: "One or more target orders were not found" },
      { status: 404 }
    );
  }

  for (const order of targetOrders) {
    if (order.payment_status !== "paid") {
      return NextResponse.json(
        { error: `Order ${order.order_number} is not paid yet` },
        { status: 400 }
      );
    }
    if (order.fulfillment_stage !== "pending_procurement") {
      return NextResponse.json(
        {
          error: `Order ${order.order_number} is already in stage "${order.fulfillment_stage}"`,
        },
        { status: 400 }
      );
    }
  }

  const now = new Date();
  const batchId = generateId("batch");
  const batchCode = input.batch_code || generateBatchCode(now);

  const [existingCode] = await db
    .select({ id: schema.preorderBatches.id })
    .from(schema.preorderBatches)
    .where(eq(schema.preorderBatches.batch_code, batchCode))
    .limit(1);

  if (existingCode) {
    return NextResponse.json(
      { error: `Batch code already exists: ${batchCode}` },
      { status: 409 }
    );
  }

  // Merge unique PO refs from input + attached order items
  const attachedItems = await db
    .select({
      id: schema.orderItems.id,
      supplier_po_ref: schema.orderItems.supplier_po_ref,
      procurement_status: schema.orderItems.procurement_status,
      bought_at: schema.orderItems.bought_at,
    })
    .from(schema.orderItems)
    .where(inArray(schema.orderItems.order_id, targetOrderIds));

  const mergedPoSet = new Set<string>(input.supplier_po_refs);
  for (const it of attachedItems) {
    if (it.supplier_po_ref) mergedPoSet.add(it.supplier_po_ref);
  }
  const mergedPoRefs = Array.from(mergedPoSet);

  const [batch] = await db
    .insert(schema.preorderBatches)
    .values({
      id: batchId,
      batch_code: batchCode,
      supplier_po_refs: mergedPoRefs,
      warehouse_code: input.warehouse_code ?? null,
      shipping_agent: input.shipping_agent ?? null,
      cn_master_tracking: input.cn_master_tracking ?? null,
      transport_mode: input.transport_mode ?? "hand_carry_air",
      carrier_person: input.carrier_person ?? null,
      flight_or_round: input.flight_or_round ?? null,
      notes: input.notes ?? null,
      stage: "ordered",
      eta_arrival_th: input.eta_arrival_th ?? null,
      created_at: now,
      updated_at: now,
    })
    .returning();

  await db
    .update(schema.orders)
    .set({
      batch_id: batchId,
      fulfillment_stage: "ordered",
      updated_at: now,
    })
    .where(inArray(schema.orders.id, targetOrderIds));

  // If PO refs were supplied, mark still-pending items in this batch as `bought`
  if (mergedPoRefs.length > 0) {
    await db
      .update(schema.orderItems)
      .set({
        procurement_status: "bought",
        bought_at: now,
      })
      .where(
        and(
          inArray(schema.orderItems.order_id, targetOrderIds),
          eq(schema.orderItems.procurement_status, "pending")
        )
      );
  }

  await db.insert(schema.orderTimelineEvents).values(
    targetOrders.map((order) => ({
      id: generateId("evt"),
      order_id: order.id,
      stage: "ordered" as const,
      note_th: `สั่งซื้อกับซัพพลายเออร์ต้นทางแล้ว (ล็อต ${batchCode})`,
      note_en: `Supplier order placed under batch ${batchCode}.`,
      created_at: now,
    }))
  );

  for (const order of targetOrders) {
    await notifyOrderStageChange({
      orderId: order.id,
      stage: "ordered",
    });
  }

  return NextResponse.json(
    {
      ok: true,
      batch,
      attached_order_ids: targetOrderIds,
    },
    { status: 201 }
  );
}
