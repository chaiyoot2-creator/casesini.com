import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import { CUSTOMER_WORKFLOW_STAGES } from "@/lib/payments/config";
import {
  errorToolResult,
  FULFILLMENT_STAGE_ORDER,
  jsonToolResult,
  productCategorySchema,
} from "@/mcp/helpers";

/**
 * Strictly allowlisted public serializer — NEVER includes supplier URLs, source item IDs,
 * source prices, source currency, estimated margins, supplier SKU IDs, or Chinese variant names.
 */
function serializePublicVariant(v: schema.ProductVariantRow) {
  return {
    id: v.id,
    sku: v.sku,
    name_th: v.name_th,
    name_en: v.name_en,
    attributes: v.attributes,
    stock_status: v.stock_status,
    image_url: v.hosted_image_url,
    price_thb: toNumeric(v.price_thb),
    price_usd: toNumeric(v.price_usd),
    compare_at_thb:
      v.compare_at_thb != null ? toNumeric(v.compare_at_thb) : null,
    compare_at_usd:
      v.compare_at_usd != null ? toNumeric(v.compare_at_usd) : null,
  };
}

function serializePublicProduct(
  p: schema.ProductRow,
  variants: schema.ProductVariantRow[]
) {
  const sorted = variants
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(serializePublicVariant);

  const thbPrices = sorted.map((v) => v.price_thb);
  const usdPrices = sorted.map((v) => v.price_usd);

  return {
    id: p.id,
    slug: p.slug,
    category: p.category,
    preorder: {
      eta_min_days: p.eta_min_days,
      eta_max_days: p.eta_max_days,
      eta_label_th: `พรีออเดอร์นำเข้าถึงไทย ${p.eta_min_days}–${p.eta_max_days} วัน`,
      eta_label_en: `International pre-order to Thailand (${p.eta_min_days}–${p.eta_max_days} days)`,
    },
    th: {
      title: p.th_content.title,
      meta_title: p.th_content.meta_title,
      meta_description: p.th_content.meta_description,
      intro: p.th_content.intro,
      bullets: p.th_content.bullets,
      specs: p.th_content.specs,
      target_audience: p.th_content.target_audience,
      keywords: p.th_content.keywords,
      ...(p.th_content.benchmarks ? { benchmarks: p.th_content.benchmarks } : {}),
      ...(p.th_content.ai_profile ? { ai_profile: p.th_content.ai_profile } : {}),
    },
    en: {
      title: p.en_content.title,
      meta_title: p.en_content.meta_title,
      meta_description: p.en_content.meta_description,
      intro: p.en_content.intro,
      bullets: p.en_content.bullets,
      specs: p.en_content.specs,
      target_audience: p.en_content.target_audience,
      keywords: p.en_content.keywords,
      ...(p.en_content.benchmarks ? { benchmarks: p.en_content.benchmarks } : {}),
      ...(p.en_content.ai_profile ? { ai_profile: p.en_content.ai_profile } : {}),
    },
    images: p.images,
    video_url: p.video_url ?? null,
    video_subtitles: p.video_subtitles ?? null,
    price_range: {
      min_thb: thbPrices.length > 0 ? Math.min(...thbPrices) : null,
      max_thb: thbPrices.length > 0 ? Math.max(...thbPrices) : null,
      min_usd: usdPrices.length > 0 ? Math.min(...usdPrices) : null,
      max_usd: usdPrices.length > 0 ? Math.max(...usdPrices) : null,
    },
    variants: sorted,
  };
}

function verifyPublicOrderContact(
  order: schema.OrderRow,
  providedContact: string
): boolean {
  const contact = providedContact.trim();
  if (!contact) return false;

  // Exact email match (case-insensitive)
  if (contact.includes("@")) {
    return contact.toLowerCase() === order.customer_email.trim().toLowerCase();
  }

  // Last 4 digits of customer phone
  const digitsOnly = contact.replace(/\D/g, "");
  const phoneDigits = order.customer_phone.replace(/\D/g, "");
  if (/^\d{4}$/.test(digitsOnly) && phoneDigits.length >= 4) {
    return phoneDigits.slice(-4) === digitsOnly;
  }

  return false;
}

export function registerPublicTools(server: McpServer): void {
  // 1. store_search_catalog
  server.registerTool(
    "store_search_catalog",
    {
      title: "Search Published Store Catalog",
      description:
        "Search published CASESINI products (Mini PCs, Edge AI, Local AI hardware, phone cases, gadgets, accessories) with public THB/USD prices and pre-order ETA.",
      inputSchema: {
        query: z.string().optional(),
        category: productCategorySchema.optional(),
        limit: z.number().int().min(1).max(50).optional().default(20),
      },
    },
    async ({ query, category, limit }) => {
      try {
        const db = await ensureDbReady();
        const published = await db
          .select()
          .from(schema.products)
          .where(eq(schema.products.status, "published"))
          .orderBy(desc(schema.products.updated_at));

        const q = query?.trim().toLowerCase();
        const filtered = published.filter((p) => {
          if (category && p.category !== category) return false;
          if (q) {
            const haystack = [
              p.slug,
              p.category,
              p.th_content?.title ?? "",
              p.en_content?.title ?? "",
              ...(p.th_content?.keywords ?? []),
              ...(p.en_content?.keywords ?? []),
            ]
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });

        const page = filtered.slice(0, limit);
        const ids = page.map((p) => p.id);
        const variants =
          ids.length > 0
            ? await db
                .select()
                .from(schema.productVariants)
                .where(inArray(schema.productVariants.product_id, ids))
            : [];

        const variantsByProduct = new Map<string, schema.ProductVariantRow[]>();
        for (const v of variants) {
          const list = variantsByProduct.get(v.product_id) ?? [];
          list.push(v);
          variantsByProduct.set(v.product_id, list);
        }

        return jsonToolResult({
          total: filtered.length,
          returned: page.length,
          products: page.map((p) =>
            serializePublicProduct(p, variantsByProduct.get(p.id) ?? [])
          ),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to search public catalog"
        );
      }
    }
  );

  // 2. store_get_product
  server.registerTool(
    "store_get_product",
    {
      title: "Get Published Product Detail",
      description:
        "Retrieve full public details, specs, bilingual descriptions, THB/USD variant pricing, and 7–15 day pre-order ETA for a published product by slug.",
      inputSchema: {
        slug: z.string().min(1),
      },
    },
    async ({ slug }) => {
      try {
        const db = await ensureDbReady();
        const [product] = await db
          .select()
          .from(schema.products)
          .where(
            and(
              eq(schema.products.slug, slug.trim()),
              eq(schema.products.status, "published")
            )
          )
          .limit(1);

        if (!product) {
          return errorToolResult("Product not found");
        }

        const variants = await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.product_id, product.id));

        return jsonToolResult({
          product: serializePublicProduct(product, variants),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to fetch product detail"
        );
      }
    }
  );

  // 3. store_track_preorder
  server.registerTool(
    "store_track_preorder",
    {
      title: "Track Pre-Order Status",
      description:
        "Track a CASESINI pre-order by order_number + contact verification (exact customer email case-insensitive OR last 4 digits of phone). Returns sanitized 6-stage progress, ETA, and domestic tracking number without exposing personal address/contact details.",
      inputSchema: {
        order_number: z.string().min(1),
        contact: z
          .string()
          .min(1)
          .describe("Exact customer email (case-insensitive) OR last 4 digits of phone"),
      },
    },
    async ({ order_number, contact }) => {
      try {
        const normalizedOrderNo = order_number.trim().toUpperCase();
        const rl = checkRateLimit({
          key: `mcp-track:${normalizedOrderNo}`,
          limit: 15,
          windowMs: 10 * 60 * 1000,
        });
        if (!rl.allowed) {
          return errorToolResult(
            `Too many tracking attempts for this order. Please retry in ${rl.retryAfterSeconds}s.`
          );
        }

        const db = await ensureDbReady();
        const [order] = await db
          .select()
          .from(schema.orders)
          .where(sql`UPPER(${schema.orders.order_number}) = ${normalizedOrderNo}`)
          .limit(1);

        if (!order || !verifyPublicOrderContact(order, contact)) {
          return errorToolResult(
            "Order not found or contact verification failed"
          );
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
        const currentOrderIdx =
          FULFILLMENT_STAGE_ORDER[order.fulfillment_stage] ?? 0;

        const latestEventByStage = new Map<
          string,
          schema.OrderTimelineEventRow
        >();
        for (const ev of timeline) {
          latestEventByStage.set(ev.stage, ev);
        }

        const stages = CUSTOMER_WORKFLOW_STAGES.map((stage) => {
          const idx = FULFILLMENT_STAGE_ORDER[stage];
          const ev = latestEventByStage.get(stage);
          return {
            stage,
            completed: currentOrderIdx >= idx,
            current: order.fulfillment_stage === stage,
            timestamp: ev ? ev.created_at.toISOString() : null,
            note_th: ev?.note_th ?? null,
            note_en: ev?.note_en ?? null,
          };
        });

        return jsonToolResult({
          order_number: order.order_number,
          payment_status: order.payment_status,
          fulfillment_stage: order.fulfillment_stage,
          eta: {
            estimated_arrival_th: batch?.eta_arrival_th ?? null,
            window_days: "7-15",
          },
          tracking_number: order.tracking_number,
          carrier: order.carrier,
          currency: order.currency,
          total_amount: toNumeric(order.total_amount),
          items: items.map((i) => ({
            sku: i.sku,
            title: i.title_snapshot,
            qty: i.qty,
            unit_price: toNumeric(i.unit_price),
            currency: i.currency,
          })),
          stages,
          timeline: timeline.map((ev) => ({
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
          err instanceof Error ? err.message : "Failed to track pre-order"
        );
      }
    }
  );
}
