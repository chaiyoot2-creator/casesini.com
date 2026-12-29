import { cache } from "react";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import {
  sanitizeTierPricesForPublic,
  type PublicProduct,
  type PublicVariant,
} from "@/components/types";

function mapPublicVariant(v: schema.ProductVariantRow): PublicVariant {
  const priceThb = toNumeric(v.price_thb, 0);
  const priceUsd = toNumeric(v.price_usd, 0);
  const sourcePrice = toNumeric(v.source_price, 0);

  return {
    id: v.id,
    sku: v.sku,
    name_th: v.name_th,
    name_en: v.name_en,
    attributes: v.attributes ?? {},
    moq: v.moq ?? 1,
    tier_prices:
      v.wholesale_tiers_thb && v.wholesale_tiers_thb.length > 0
        ? v.wholesale_tiers_thb.map((t) => ({
            min_qty: t.min_qty,
            unit_price_thb: t.unit_price_thb,
            unit_price_usd: t.unit_price_usd,
          }))
        : sanitizeTierPricesForPublic(
            v.tier_prices,
            sourcePrice,
            priceThb,
            priceUsd
          ),
    weight_g: v.weight_g,
    weight_estimated: Boolean(v.weight_estimated),
    stock_status: v.stock_status,
    hosted_image_url: v.hosted_image_url,
    price_thb: priceThb,
    price_usd: priceUsd,
    compare_at_thb:
      v.compare_at_thb != null ? toNumeric(v.compare_at_thb, 0) : null,
    compare_at_usd:
      v.compare_at_usd != null ? toNumeric(v.compare_at_usd, 0) : null,
    sort_order: v.sort_order,
  };
}

function mapPublicProduct(
  p: schema.ProductRow,
  variants: schema.ProductVariantRow[]
): PublicProduct {
  return {
    id: p.id,
    slug: p.slug,
    category: p.category,
    eta_min_days: p.eta_min_days,
    eta_max_days: p.eta_max_days,
    th_content: p.th_content,
    en_content: p.en_content,
    images: p.images ?? [],
    video_url: p.video_url ?? null,
    video_subtitles: p.video_subtitles ?? null,
    created_at: p.created_at.toISOString(),
    variants: variants
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(mapPublicVariant),
  };
}

export const getPublishedProducts = cache(async (): Promise<PublicProduct[]> => {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.status, "published"))
    .orderBy(desc(schema.products.created_at));

  if (rows.length === 0) return [];

  const productIds = rows.map((p) => p.id);
  const variantRows = await db
    .select()
    .from(schema.productVariants)
    .where(inArray(schema.productVariants.product_id, productIds))
    .orderBy(asc(schema.productVariants.sort_order));

  const byProduct = new Map<string, schema.ProductVariantRow[]>();
  for (const v of variantRows) {
    const list = byProduct.get(v.product_id) ?? [];
    list.push(v);
    byProduct.set(v.product_id, list);
  }

  return rows.map((p) => mapPublicProduct(p, byProduct.get(p.id) ?? []));
});

export const getPublishedProductsByCategory = cache(
  async (category: schema.ProductCategory): Promise<PublicProduct[]> => {
    const db = await ensureDbReady();
    const rows = await db
      .select()
      .from(schema.products)
      .where(
        and(
          eq(schema.products.status, "published"),
          eq(schema.products.category, category)
        )
      )
      .orderBy(desc(schema.products.created_at));

    if (rows.length === 0) return [];

    const productIds = rows.map((p) => p.id);
    const variantRows = await db
      .select()
      .from(schema.productVariants)
      .where(inArray(schema.productVariants.product_id, productIds))
      .orderBy(asc(schema.productVariants.sort_order));

    const byProduct = new Map<string, schema.ProductVariantRow[]>();
    for (const v of variantRows) {
      const list = byProduct.get(v.product_id) ?? [];
      list.push(v);
      byProduct.set(v.product_id, list);
    }

    return rows.map((p) => mapPublicProduct(p, byProduct.get(p.id) ?? []));
  }
);

export const getPublishedProductBySlug = cache(
  async (slug: string): Promise<PublicProduct | null> => {
    const db = await ensureDbReady();
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, slug))
      .limit(1);

    if (!product || product.status !== "published") {
      return null;
    }

    const variants = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.product_id, product.id))
      .orderBy(asc(schema.productVariants.sort_order));

    return mapPublicProduct(product, variants);
  }
);
