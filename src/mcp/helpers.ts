import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type {
  ProductCategory,
  ProductStatus,
  SourceCurrency,
  SourcePlatform,
  StockStatus,
} from "@/db/schema";

export const PRODUCT_CATEGORIES = [
  "mini-pc",
  "edge-ai",
  "local-ai",
  "ai-companions",
  "ai-robotics",
  "gadgets",
  "phone-cases",
  "accessories",
] as const satisfies readonly ProductCategory[];

export const PRODUCT_STATUSES = [
  "draft",
  "published",
  "archived",
] as const satisfies readonly ProductStatus[];

export const SOURCE_PLATFORMS = [
  "taobao",
  "tmall",
  "alibaba",
  "1688",
  "manual",
] as const satisfies readonly SourcePlatform[];

export const SOURCE_CURRENCIES = [
  "CNY",
  "USD",
] as const satisfies readonly SourceCurrency[];

export const STOCK_STATUSES = [
  "available",
  "preorder",
  "out_of_stock",
] as const satisfies readonly StockStatus[];

export const PREORDER_STAGES = [
  "ordered",
  "china_warehouse",
  "in_transit",
  "arrived_th",
  "shipped",
  "delivered",
] as const;

export const FULFILLMENT_STAGE_ORDER: Record<string, number> = {
  awaiting_payment: 0,
  pending_procurement: 1,
  ordered: 2,
  china_warehouse: 3,
  in_transit: 4,
  arrived_th: 5,
  shipped: 6,
  delivered: 7,
};

export const productCategorySchema = z.enum(PRODUCT_CATEGORIES);
export const productStatusSchema = z.enum(PRODUCT_STATUSES);
export const sourcePlatformSchema = z.enum(SOURCE_PLATFORMS);
export const sourceCurrencySchema = z.enum(SOURCE_CURRENCIES);
export const stockStatusSchema = z.enum(STOCK_STATUSES);
export const preorderStageSchema = z.enum(PREORDER_STAGES);

export const localizedContentSchema = z.object({
  title: z.string().min(1),
  meta_title: z.string().min(1),
  meta_description: z.string().min(1),
  intro: z.string().min(1),
  bullets: z.array(z.string()).default([]),
  specs: z.record(z.string(), z.string()).default({}),
  target_audience: z.string().min(1),
  keywords: z.array(z.string()).default([]),
});

export const partialLocalizedContentSchema = z.object({
  title: z.string().min(1).optional(),
  meta_title: z.string().min(1).optional(),
  meta_description: z.string().min(1).optional(),
  intro: z.string().min(1).optional(),
  bullets: z.array(z.string()).optional(),
  specs: z.record(z.string(), z.string()).optional(),
  target_audience: z.string().min(1).optional(),
  keywords: z.array(z.string()).optional(),
});

export const tierPriceSchema = z.object({
  min_qty: z.number().int().positive(),
  unit_price: z.number().nonnegative(),
  currency: sourceCurrencySchema.optional(),
});

export const variantInputSchema = z.object({
  sku: z.string().min(1),
  supplier_sku_id: z.string().optional().nullable(),
  source_variant_name: z.string().optional().nullable(),
  name_th: z.string().min(1),
  name_en: z.string().min(1),
  attributes: z.record(z.string(), z.string()).optional().default({}),
  source_price: z.number().nonnegative(),
  source_regular_price: z.number().nonnegative().optional().nullable(),
  source_promo_price: z.number().nonnegative().optional().nullable(),
  source_currency: sourceCurrencySchema.default("CNY"),
  moq: z.number().int().positive().optional().default(1),
  tier_prices: z.array(tierPriceSchema).optional().nullable(),
  weight_g: z.number().int().positive().optional().nullable(),
  weight_estimated: z.boolean().optional(),
  stock_status: stockStatusSchema.optional().default("preorder"),
  source_image_url: z.string().optional().nullable(),
  hosted_image_url: z.string().optional().nullable(),
  override_thb: z.number().positive().optional().nullable(),
  override_usd: z.number().positive().optional().nullable(),
  sort_order: z.number().int().optional(),
});

export const sourceInputSchema = z.object({
  platform: sourcePlatformSchema,
  url: z.string().min(1),
  item_id: z.string().optional().nullable(),
  endpoint_used: z.string().optional().nullable(),
  fetched_at: z.string().optional().nullable(),
  price_range: z.string().optional().nullable(),
});

export const preorderEtaSchema = z.object({
  eta_min_days: z.number().int().positive().default(7),
  eta_max_days: z.number().int().positive().default(15),
});

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function jsonToolResult(data: unknown, isError = false): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
    ...(isError ? { isError: true } : {}),
  };
}

export function errorToolResult(
  message: string,
  details?: Record<string, unknown>
): CallToolResult {
  return jsonToolResult({ error: message, ...(details ?? {}) }, true);
}

/**
 * Safely calls Next.js revalidatePath (ignored outside Next.js request context such as Vitest).
 */
export function safeRevalidatePaths(paths: string[]): void {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      // Ignore outside Next.js static generation/request store (e.g. unit tests)
    }
  }
}
