import { and, asc, eq, inArray } from "drizzle-orm";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import { notifyOrderStageChange } from "@/lib/notifications/dispatcher";
import {
  errorToolResult,
  FULFILLMENT_STAGE_ORDER,
  generateId,
  jsonToolResult,
  preorderStageSchema,
} from "@/mcp/helpers";

const DEFAULT_STAGE_NOTES: Record<
  schema.PreorderStage,
  { th: string; en: string }
> = {
  ordered: {
    th: "ดำเนินการสั่งซื้อสินค้ากับซัพพลายเออร์ต้นทางแล้ว",
    en: "Supplier order has been placed.",
  },
  china_warehouse: {
    th: "สินค้าถึงคลังสินค้าในประเทศจีนและอยู่ระหว่างตรวจสอบ QC",
    en: "Arrived at China consolidation warehouse for initial QC.",
  },
  in_transit: {
    th: "สินค้าอยู่ระหว่างขนส่งระหว่างประเทศมายังประเทศไทย",
    en: "Shipment is in international transit to Thailand.",
  },
  arrived_th: {
    th: "สินค้ามาถึงคลังสินค้าในประเทศไทยเรียบร้อยแล้ว กำลังตรวจสอบและเตรียมจัดส่งในประเทศ",
    en: "Arrived at our Thailand hub and passed inspection. Preparing domestic dispatch.",
  },
  shipped: {
    th: "จัดส่งพัสดุในประเทศเรียบร้อยแล้ว",
    en: "Dispatched via domestic courier.",
  },
  delivered: {
    th: "ลูกค้ารับสินค้าเรียบร้อยแล้ว ขอบคุณที่สั่งซื้อกับ CASESINI",
    en: "Package delivered. Thank you for shopping with CASESINI!",
  },
};

async function tryPushPayPalTracking(order: schema.OrderRow): Promise<{
  attempted: boolean;
  pushed: boolean;
  reason?: string;
}> {
  if (order.payment_provider !== "paypal") {
    return { attempted: false, pushed: false };
  }
  if (!order.tracking_number) {
    return {
      attempted: false,
      pushed: false,
      reason: "No tracking_number provided for PayPal tracking sync",
    };
  }

  const captureId =
    order.gateway_transaction_id ??
    (typeof order.payment_meta?.capture_id === "string"
      ? order.payment_meta.capture_id
      : null);

  if (!captureId) {
    return {
      attempted: false,
      pushed: false,
      reason: "No PayPal captureId available on order",
    };
  }

  try {
    // Dynamic runtime specifier so missing/unconfigured payment modules never block fulfillment
    const modulePath = ["..", "..", "lib", "payments", "paypal"].join("/");
    const paypalMod = (await import(/* webpackIgnore: true */ modulePath)) as {
      pushPayPalTracking?: (input: {
        captureId: string;
        trackingNumber: string;
        carrier: string;
      }) => Promise<{ ok?: boolean; error?: string }>;
    };

    if (typeof paypalMod.pushPayPalTracking !== "function") {
      return {
        attempted: true,
        pushed: false,
        reason: "pushPayPalTracking export not available",
      };
    }

    const res = await paypalMod.pushPayPalTracking({
      captureId,
      trackingNumber: order.tracking_number,
      carrier: order.carrier ?? "THAILAND_POST",
    });

    if (res && res.ok === false) {
      return {
        attempted: true,
        pushed: false,
        reason: res.error ?? "PayPal tracking API rejected request",
      };
    }

    return { attempted: true, pushed: true };
  } catch (err) {
    return {
      attempted: true,
      pushed: false,
      reason:
        err instanceof Error
          ? err.message
          : "PayPal tracking push skipped/failed",
    };
  }
}

export function registerPreorderTools(server: McpServer): void {
  // 10. orders_list_pending_procurement
  server.registerTool(
    "orders_list_pending_procurement",
    {
      title: "List Paid Orders Pending Procurement",
      description:
        "Group all paid orders in pending_procurement stage by source_url + supplier_sku_id + source_variant_name so you can place consolidated supplier POs.",
      inputSchema: {},
    },
    async () => {
      try {
        const db = await ensureDbReady();
        const pendingOrders = await db
          .select()
          .from(schema.orders)
          .where(
            and(
              eq(schema.orders.payment_status, "paid"),
              eq(schema.orders.fulfillment_stage, "pending_procurement")
            )
          );

        if (pendingOrders.length === 0) {
          return jsonToolResult({
            total_orders: 0,
            total_items: 0,
            groups: [],
          });
        }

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

        interface ProcurementGroup {
          source_url: string | null;
          supplier_sku_id: string | null;
          source_variant_name: string | null;
          sku: string;
          title_snapshot: string;
          qty_needed: number;
          order_item_ids: string[];
          order_ids: string[];
          order_numbers: string[];
          unit_source_price: number;
          est_source_total: number;
          source_currency: schema.SourceCurrency;
          items: Array<{
            id: string;
            order_id: string;
            qty: number;
            procurement_status: schema.ProcurementStatus;
            supplier_po_ref: string | null;
            cn_tracking_number: string | null;
          }>;
        }

        const groupsMap = new Map<string, ProcurementGroup>();

        for (const item of items) {
          const order = orderMap.get(item.order_id);
          const key = [
            item.source_url ?? "",
            item.supplier_sku_id ?? "",
            item.source_variant_name ?? "",
            item.source_currency_snapshot,
          ].join("||");

          const unitSourcePrice = toNumeric(item.source_price_snapshot);
          const lineSourceTotal =
            Math.round(unitSourcePrice * item.qty * 100) / 100;

          const existing = groupsMap.get(key);
          if (existing) {
            existing.qty_needed += item.qty;
            existing.order_item_ids.push(item.id);
            if (!existing.order_ids.includes(item.order_id)) {
              existing.order_ids.push(item.order_id);
            }
            if (
              order &&
              !existing.order_numbers.includes(order.order_number)
            ) {
              existing.order_numbers.push(order.order_number);
            }
            existing.est_source_total =
              Math.round((existing.est_source_total + lineSourceTotal) * 100) /
              100;
            existing.items.push({
              id: item.id,
              order_id: item.order_id,
              qty: item.qty,
              procurement_status: item.procurement_status ?? "pending",
              supplier_po_ref: item.supplier_po_ref ?? null,
              cn_tracking_number: item.cn_tracking_number ?? null,
            });
          } else {
            groupsMap.set(key, {
              source_url: item.source_url,
              supplier_sku_id: item.supplier_sku_id,
              source_variant_name: item.source_variant_name,
              sku: item.sku,
              title_snapshot: item.title_snapshot,
              qty_needed: item.qty,
              order_item_ids: [item.id],
              order_ids: [item.order_id],
              order_numbers: order ? [order.order_number] : [],
              unit_source_price: unitSourcePrice,
              est_source_total: lineSourceTotal,
              source_currency: item.source_currency_snapshot,
              items: [
                {
                  id: item.id,
                  order_id: item.order_id,
                  qty: item.qty,
                  procurement_status: item.procurement_status ?? "pending",
                  supplier_po_ref: item.supplier_po_ref ?? null,
                  cn_tracking_number: item.cn_tracking_number ?? null,
                },
              ],
            });
          }
        }

        return jsonToolResult({
          total_orders: pendingOrders.length,
          total_items: items.length,
          groups: Array.from(groupsMap.values()),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error
            ? err.message
            : "Failed to list pending procurement orders"
        );
      }
    }
  );

  // 11. preorder_create_batch
  server.registerTool(
    "preorder_create_batch",
    {
      title: "Create Pre-Order Procurement Batch",
      description:
        "Create a preorder_batches record, attach paid pending_procurement orders (by order_ids or order_item_ids), advance them to 'ordered', and insert bilingual timeline events.",
      inputSchema: {
        batch_code: z.string().min(1).optional(),
        supplier_po_refs: z.array(z.string()).optional().default([]),
        warehouse_code: z.string().optional().nullable(),
        shipping_agent: z.string().optional().nullable(),
        cn_master_tracking: z.string().optional().nullable(),
        transport_mode: z
          .enum(["hand_carry_air", "air_cargo", "sea_freight", "land_freight", "other"])
          .optional()
          .default("hand_carry_air"),
        carrier_person: z.string().optional().nullable(),
        flight_or_round: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        eta_arrival_th: z.string().optional().nullable(),
        order_item_ids: z.array(z.string().min(1)).optional().default([]),
        order_ids: z.array(z.string().min(1)).optional().default([]),
        note_th: z.string().optional(),
        note_en: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const db = await ensureDbReady();
        const targetOrderIds = new Set<string>(args.order_ids);

        if (args.order_item_ids.length > 0) {
          const matchedItems = await db
            .select({
              id: schema.orderItems.id,
              order_id: schema.orderItems.order_id,
            })
            .from(schema.orderItems)
            .where(inArray(schema.orderItems.id, args.order_item_ids));

          for (const mi of matchedItems) {
            targetOrderIds.add(mi.order_id);
          }
        }

        if (targetOrderIds.size === 0) {
          return errorToolResult(
            "Provide at least one valid order_id or order_item_id to create a batch"
          );
        }

        const orderIdArray = Array.from(targetOrderIds);
        const foundOrders = await db
          .select()
          .from(schema.orders)
          .where(inArray(schema.orders.id, orderIdArray));

        if (foundOrders.length !== orderIdArray.length) {
          const foundSet = new Set(foundOrders.map((o) => o.id));
          const missing = orderIdArray.filter((id) => !foundSet.has(id));
          return errorToolResult(`Order(s) not found: ${missing.join(", ")}`);
        }

        for (const order of foundOrders) {
          if (order.payment_status !== "paid") {
            return errorToolResult(
              `Order ${order.order_number} is not paid (payment_status=${order.payment_status})`
            );
          }
          const currentIdx = FULFILLMENT_STAGE_ORDER[order.fulfillment_stage] ?? 0;
          const orderedIdx = FULFILLMENT_STAGE_ORDER.ordered;
          if (currentIdx >= orderedIdx) {
            return errorToolResult(
              `Order ${order.order_number} is already at stage "${order.fulfillment_stage}" and cannot be batched into "ordered"`
            );
          }
        }

        const now = new Date();
        const batchId = generateId("batch");
        const dateTag = now.toISOString().slice(0, 10).replace(/-/g, "");
        const batchCode =
          args.batch_code?.trim() ||
          `CSN-CN-${dateTag}-${batchId.slice(-4).toUpperCase()}`;

        const [existingCode] = await db
          .select({ id: schema.preorderBatches.id })
          .from(schema.preorderBatches)
          .where(eq(schema.preorderBatches.batch_code, batchCode))
          .limit(1);

        if (existingCode) {
          return errorToolResult(`Batch code "${batchCode}" already exists`);
        }

        await db.insert(schema.preorderBatches).values({
          id: batchId,
          batch_code: batchCode,
          supplier_po_refs: args.supplier_po_refs,
          warehouse_code: args.warehouse_code ?? null,
          shipping_agent: args.shipping_agent ?? null,
          cn_master_tracking: args.cn_master_tracking ?? null,
          transport_mode: args.transport_mode ?? "hand_carry_air",
          carrier_person: args.carrier_person ?? null,
          flight_or_round: args.flight_or_round ?? null,
          notes: args.notes ?? null,
          stage: "ordered",
          eta_arrival_th: args.eta_arrival_th ?? null,
          created_at: now,
          updated_at: now,
        });

        await db
          .update(schema.orders)
          .set({
            batch_id: batchId,
            fulfillment_stage: "ordered",
            updated_at: now,
          })
          .where(inArray(schema.orders.id, orderIdArray));

        const noteTh =
          args.note_th?.trim() ||
          `สั่งซื้อกับซัพพลายเออร์ต้นทางแล้ว (ล็อต ${batchCode})`;
        const noteEn =
          args.note_en?.trim() ||
          `Supplier order placed under batch ${batchCode}.`;

        await db.insert(schema.orderTimelineEvents).values(
          foundOrders.map((o) => ({
            id: generateId("evt"),
            order_id: o.id,
            stage: "ordered" as const,
            note_th: noteTh,
            note_en: noteEn,
            tracking_number: null,
            carrier: null,
            created_at: now,
          }))
        );

        for (const o of foundOrders) {
          await notifyOrderStageChange({
            orderId: o.id,
            stage: "ordered",
            noteTh: args.note_th,
            noteEn: args.note_en,
          });
        }

        const [savedBatch] = await db
          .select()
          .from(schema.preorderBatches)
          .where(eq(schema.preorderBatches.id, batchId))
          .limit(1);

        return jsonToolResult({
          batch: {
            ...savedBatch,
            created_at: savedBatch.created_at.toISOString(),
            updated_at: savedBatch.updated_at.toISOString(),
          },
          attached_order_ids: foundOrders.map((o) => o.id),
          attached_order_numbers: foundOrders.map((o) => o.order_number),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error
            ? err.message
            : "Failed to create pre-order batch"
        );
      }
    }
  );

  // 12. preorder_advance_stage
  server.registerTool(
    "preorder_advance_stage",
    {
      title: "Advance Pre-Order Fulfillment Stage",
      description:
        "Strictly advance a pre-order batch or individual order forward through ordered -> china_warehouse -> in_transit -> arrived_th -> shipped. Rejects backward or no-op transitions.",
      inputSchema: {
        batch_id: z.string().optional(),
        order_id: z.string().optional(),
        next_stage: preorderStageSchema,
        tracking_number: z.string().optional(),
        carrier: z.string().optional(),
        note_th: z.string().optional(),
        note_en: z.string().optional(),
      },
    },
    async ({
      batch_id,
      order_id,
      next_stage,
      tracking_number,
      carrier,
      note_th,
      note_en,
    }) => {
      try {
        if (!batch_id && !order_id) {
          return errorToolResult("Either batch_id or order_id is required");
        }

        const db = await ensureDbReady();
        const targetIdx = FULFILLMENT_STAGE_ORDER[next_stage];
        let targetOrders: schema.OrderRow[] = [];

        if (batch_id) {
          const [batch] = await db
            .select()
            .from(schema.preorderBatches)
            .where(eq(schema.preorderBatches.id, batch_id))
            .limit(1);

          if (!batch) {
            return errorToolResult(`Batch not found: ${batch_id}`);
          }

          const batchCurrentIdx = FULFILLMENT_STAGE_ORDER[batch.stage] ?? 0;
          if (targetIdx <= batchCurrentIdx) {
            return errorToolResult(
              `Invalid backward/duplicate stage transition for batch ${batch.batch_code}: cannot move from "${batch.stage}" to "${next_stage}"`
            );
          }

          targetOrders = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.batch_id, batch_id));
        } else if (order_id) {
          const [order] = await db
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.id, order_id))
            .limit(1);

          if (!order) {
            return errorToolResult(`Order not found: ${order_id}`);
          }
          targetOrders = [order];
        }

        // Validate every target order strictly moves forward and is paid
        for (const order of targetOrders) {
          if (order.payment_status !== "paid") {
            return errorToolResult(
              `Order ${order.order_number} cannot advance while payment_status is "${order.payment_status}"`
            );
          }
          const currentIdx = FULFILLMENT_STAGE_ORDER[order.fulfillment_stage] ?? 0;
          if (targetIdx <= currentIdx) {
            return errorToolResult(
              `Invalid backward/duplicate stage transition for order ${order.order_number}: cannot move from "${order.fulfillment_stage}" to "${next_stage}"`
            );
          }
        }

        const now = new Date();
        if (batch_id) {
          await db
            .update(schema.preorderBatches)
            .set({ stage: next_stage, updated_at: now })
            .where(eq(schema.preorderBatches.id, batch_id));
        }

        const defaultNote = DEFAULT_STAGE_NOTES[next_stage];
        const finalNoteTh = note_th?.trim() || defaultNote.th;
        const finalNoteEn = note_en?.trim() || defaultNote.en;

        const paypalTrackingResults: Array<{
          order_id: string;
          order_number: string;
          attempted: boolean;
          pushed: boolean;
          reason?: string;
        }> = [];

        for (const order of targetOrders) {
          const nextTracking = tracking_number?.trim() || order.tracking_number;
          const nextCarrier = carrier?.trim() || order.carrier;

          await db
            .update(schema.orders)
            .set({
              fulfillment_stage: next_stage,
              tracking_number: nextTracking,
              carrier: nextCarrier,
              updated_at: now,
            })
            .where(eq(schema.orders.id, order.id));

          await db.insert(schema.orderTimelineEvents).values({
            id: generateId("evt"),
            order_id: order.id,
            stage: next_stage,
            note_th: finalNoteTh,
            note_en: finalNoteEn,
            tracking_number: tracking_number?.trim() || null,
            carrier: carrier?.trim() || null,
            created_at: now,
          });

          await notifyOrderStageChange({
            orderId: order.id,
            stage: next_stage,
            noteTh: note_th,
            noteEn: note_en,
          });

          if (next_stage === "shipped" && order.payment_provider === "paypal") {
            const syncRes = await tryPushPayPalTracking({
              ...order,
              fulfillment_stage: next_stage,
              tracking_number: nextTracking,
              carrier: nextCarrier,
            });
            paypalTrackingResults.push({
              order_id: order.id,
              order_number: order.order_number,
              ...syncRes,
            });
          }
        }

        return jsonToolResult({
          advanced: true,
          batch_id: batch_id ?? null,
          next_stage,
          updated_orders: targetOrders.map((o) => ({
            id: o.id,
            order_number: o.order_number,
            previous_stage: o.fulfillment_stage,
            fulfillment_stage: next_stage,
            tracking_number: tracking_number?.trim() || o.tracking_number,
            carrier: carrier?.trim() || o.carrier,
          })),
          paypal_tracking_results: paypalTrackingResults,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error
            ? err.message
            : "Failed to advance pre-order stage"
        );
      }
    }
  );

  // 13. orders_get_status
  server.registerTool(
    "orders_get_status",
    {
      title: "Get Full Order Status (Admin)",
      description:
        "Look up an order by order_id, order_number, or payment_ref and return full order details, payment state, items, batch info, and timeline.",
      inputSchema: {
        order_id: z.string().optional(),
        order_number: z.string().optional(),
        payment_ref: z.string().optional(),
      },
    },
    async ({ order_id, order_number, payment_ref }) => {
      try {
        if (!order_id && !order_number && !payment_ref) {
          return errorToolResult(
            "Provide one of order_id, order_number, or payment_ref"
          );
        }

        const db = await ensureDbReady();
        const condition = order_id
          ? eq(schema.orders.id, order_id)
          : order_number
            ? eq(schema.orders.order_number, order_number)
            : eq(schema.orders.payment_ref, payment_ref!);

        const [order] = await db
          .select()
          .from(schema.orders)
          .where(condition)
          .limit(1);

        if (!order) {
          return errorToolResult("Order not found");
        }

        const [items, timeline, batchRows] = await Promise.all([
          db
            .select()
            .from(schema.orderItems)
            .where(eq(schema.orderItems.order_id, order.id)),
          db
            .select()
            .from(schema.orderTimelineEvents)
            .where(eq(schema.orderTimelineEvents.order_id, order.id))
            .orderBy(asc(schema.orderTimelineEvents.created_at)),
          order.batch_id
            ? db
                .select()
                .from(schema.preorderBatches)
                .where(eq(schema.preorderBatches.id, order.batch_id))
                .limit(1)
            : Promise.resolve([]),
        ]);

        const batch = batchRows[0] ?? null;

        return jsonToolResult({
          order: {
            id: order.id,
            order_number: order.order_number,
            customer_name: order.customer_name,
            customer_email: order.customer_email,
            customer_phone: order.customer_phone,
            shipping_address: order.shipping_address,
            locale: order.locale,
            currency: order.currency,
            subtotal: toNumeric(order.subtotal),
            shipping_fee: toNumeric(order.shipping_fee),
            total_amount: toNumeric(order.total_amount),
            fulfillment_stage: order.fulfillment_stage,
            tracking_number: order.tracking_number,
            carrier: order.carrier,
            batch_id: order.batch_id,
            preorder_consent_at: order.preorder_consent_at.toISOString(),
            created_at: order.created_at.toISOString(),
            updated_at: order.updated_at.toISOString(),
          },
          payment: {
            provider: order.payment_provider,
            status: order.payment_status,
            payment_ref: order.payment_ref,
            gateway_transaction_id: order.gateway_transaction_id,
            meta: order.payment_meta,
          },
          batch: batch
            ? {
                id: batch.id,
                batch_code: batch.batch_code,
                supplier_po_refs: batch.supplier_po_refs,
                warehouse_code: batch.warehouse_code,
                stage: batch.stage,
                eta_arrival_th: batch.eta_arrival_th,
              }
            : null,
          items: items.map((i) => ({
            id: i.id,
            product_id: i.product_id,
            variant_id: i.variant_id,
            sku: i.sku,
            supplier_sku_id: i.supplier_sku_id,
            source_url: i.source_url,
            source_variant_name: i.source_variant_name,
            title_snapshot: i.title_snapshot,
            qty: i.qty,
            unit_price: toNumeric(i.unit_price),
            currency: i.currency,
            source_price_snapshot: toNumeric(i.source_price_snapshot),
            source_currency_snapshot: i.source_currency_snapshot,
          })),
          timeline: timeline.map((ev) => ({
            id: ev.id,
            stage: ev.stage,
            note_th: ev.note_th,
            note_en: ev.note_en,
            tracking_number: ev.tracking_number,
            carrier: ev.carrier,
            created_at: ev.created_at.toISOString(),
          })),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to get order status"
        );
      }
    }
  );

  // 14. procurement_update_item
  server.registerTool(
    "procurement_update_item",
    {
      title: "Update Order Item Procurement Status",
      description:
        "Record Taobao/Alibaba/1688 PO reference, domestic China tracking number, actual cost, QC status (pending|bought|cn_shipped|qc_passed|issue), and notes on an order_item.",
      inputSchema: {
        order_item_id: z.string().min(1),
        procurement_status: z
          .enum(["pending", "bought", "cn_shipped", "qc_passed", "issue"])
          .optional(),
        supplier_po_ref: z.string().optional().nullable(),
        cn_tracking_number: z.string().optional().nullable(),
        actual_source_cost: z.number().nonnegative().optional().nullable(),
        procurement_note: z.string().optional().nullable(),
      },
    },
    async (args) => {
      try {
        const db = await ensureDbReady();
        const [existing] = await db
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.id, args.order_item_id))
          .limit(1);

        if (!existing) {
          return errorToolResult(`Order item not found: ${args.order_item_id}`);
        }

        const now = new Date();
        const updates: Partial<typeof schema.orderItems.$inferInsert> = {};

        if (args.procurement_status !== undefined) {
          updates.procurement_status = args.procurement_status;
          if (
            (args.procurement_status === "bought" ||
              args.procurement_status === "cn_shipped" ||
              args.procurement_status === "qc_passed") &&
            !existing.bought_at
          ) {
            updates.bought_at = now;
          }
          if (
            args.procurement_status === "qc_passed" &&
            !existing.qc_passed_at
          ) {
            updates.qc_passed_at = now;
          }
        }
        if (args.supplier_po_ref !== undefined) {
          updates.supplier_po_ref = args.supplier_po_ref || null;
        }
        if (args.cn_tracking_number !== undefined) {
          updates.cn_tracking_number = args.cn_tracking_number || null;
        }
        if (args.actual_source_cost !== undefined) {
          updates.actual_source_cost =
            args.actual_source_cost != null
              ? String(args.actual_source_cost)
              : null;
        }
        if (args.procurement_note !== undefined) {
          updates.procurement_note = args.procurement_note || null;
        }

        const [updated] =
          Object.keys(updates).length > 0
            ? await db
                .update(schema.orderItems)
                .set(updates)
                .where(eq(schema.orderItems.id, args.order_item_id))
                .returning()
            : [existing];

        return jsonToolResult({
          item: {
            id: updated.id,
            order_id: updated.order_id,
            sku: updated.sku,
            procurement_status: updated.procurement_status,
            supplier_po_ref: updated.supplier_po_ref,
            cn_tracking_number: updated.cn_tracking_number,
            actual_source_cost:
              updated.actual_source_cost != null
                ? toNumeric(updated.actual_source_cost)
                : null,
            procurement_note: updated.procurement_note,
            bought_at: updated.bought_at ? updated.bought_at.toISOString() : null,
            qc_passed_at: updated.qc_passed_at
              ? updated.qc_passed_at.toISOString()
              : null,
          },
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error
            ? err.message
            : "Failed to update procurement item"
        );
      }
    }
  );
}
