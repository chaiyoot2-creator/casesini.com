import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import {
  calculateVariantPricing,
  calculateWholesaleTiers,
  toNumeric,
} from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const products = await db.select().from(schema.products);
  const targets = products
    .filter((p) => Boolean(p.source_url) && p.auto_price_sync)
    .sort((a, b) => {
      const ta = a.last_price_synced_at ? a.last_price_synced_at.getTime() : 0;
      const tb = b.last_price_synced_at ? b.last_price_synced_at.getTime() : 0;
      return ta - tb;
    })
    .map((p) => ({
      product_id: p.id,
      slug: p.slug,
      status: p.status,
      source_platform: p.source_platform,
      source_url: p.source_url,
      auto_price_sync: p.auto_price_sync,
      last_price_synced_at: p.last_price_synced_at
        ? p.last_price_synced_at.toISOString()
        : null,
      last_sync_status: p.last_sync_status ?? null,
    }));

  return NextResponse.json({ count: targets.length, targets });
}

const syncBodySchema = z.object({
  product_id: z.string().trim().min(1),
  dry_run: z.boolean().optional().default(true),
  variants: z
    .array(
      z.object({
        sku: z.string().optional(),
        supplier_sku_id: z.string().optional(),
        source_price: z.number().nonnegative(),
        source_regular_price: z.number().nonnegative().nullable().optional(),
        source_promo_price: z.number().nonnegative().nullable().optional(),
        source_currency: z.enum(["CNY", "USD"]).optional(),
        tier_prices: z
          .array(
            z.object({
              min_qty: z.number().int().positive(),
              unit_price: z.number().nonnegative(),
              currency: z.enum(["CNY", "USD"]).optional(),
            })
          )
          .nullable()
          .optional(),
        stock_status: z.enum(["available", "preorder", "out_of_stock"]).optional(),
      })
    )
    .min(1),
});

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

  const parsed = syncBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [product] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, parsed.data.product_id))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const rules = fxRowToInput(await ensureDefaultFxRules(db));
  const existing = await db
    .select()
    .from(schema.productVariants)
    .where(eq(schema.productVariants.product_id, product.id));

  const bySku = new Map(existing.map((v) => [v.sku, v]));
  const bySup = new Map(
    existing.filter((v) => v.supplier_sku_id).map((v) => [v.supplier_sku_id!, v])
  );

  const diffs = [];
  const now = new Date();

  for (const incoming of parsed.data.variants) {
    const target =
      (incoming.sku ? bySku.get(incoming.sku) : undefined) ??
      (incoming.supplier_sku_id ? bySup.get(incoming.supplier_sku_id) : undefined);
    if (!target) continue;

    const cur = incoming.source_currency ?? target.source_currency;
    const regularPrice =
      incoming.source_regular_price != null
        ? incoming.source_regular_price
        : incoming.source_price;
    const promoPrice =
      incoming.source_promo_price != null ? incoming.source_promo_price : null;
    const effective =
      promoPrice != null && promoPrice > 0 && promoPrice < regularPrice
        ? promoPrice
        : incoming.source_price;

    const calc = calculateVariantPricing(
      {
        source_price: effective,
        source_currency: cur,
        category: product.category,
        weight_g: target.weight_g,
        override_thb:
          target.override_thb != null ? toNumeric(target.override_thb, 0) : null,
        override_usd:
          target.override_usd != null ? toNumeric(target.override_usd, 0) : null,
      },
      rules
    );

    let compareAtThb: number | null = null;
    let compareAtUsd: number | null = null;
    if (regularPrice > effective) {
      const regCalc = calculateVariantPricing(
        {
          source_price: regularPrice,
          source_currency: cur,
          category: product.category,
          weight_g: target.weight_g,
        },
        rules
      );
      if (regCalc.price_thb > calc.price_thb) {
        compareAtThb = regCalc.price_thb;
        compareAtUsd = regCalc.price_usd;
      }
    }

    const effectiveTierPrices =
      incoming.tier_prices !== undefined ? incoming.tier_prices : target.tier_prices;
    const tiers = calculateWholesaleTiers(
      effectiveTierPrices,
      { source_currency: cur, category: product.category, weight_g: target.weight_g },
      rules
    );

    diffs.push({
      sku: target.sku,
      old_thb: toNumeric(target.price_thb),
      new_thb: calc.price_thb,
      compare_at_thb: compareAtThb,
      old_usd: toNumeric(target.price_usd),
      new_usd: calc.price_usd,
      compare_at_usd: compareAtUsd,
      wholesale_tiers: tiers,
    });

    if (!parsed.data.dry_run) {
      await db
        .update(schema.productVariants)
        .set({
          source_price: String(effective),
          source_regular_price: String(regularPrice),
          source_promo_price: promoPrice != null ? String(promoPrice) : null,
          source_currency: cur,
          tier_prices: effectiveTierPrices,
          wholesale_tiers_thb: tiers,
          compare_at_thb: compareAtThb != null ? String(compareAtThb) : null,
          compare_at_usd: compareAtUsd != null ? String(compareAtUsd) : null,
          price_thb: String(calc.price_thb),
          price_usd: String(calc.price_usd),
          est_margin_pct: String(calc.est_margin_pct),
          stock_status: incoming.stock_status ?? target.stock_status,
        })
        .where(eq(schema.productVariants.id, target.id));
    }
  }

  if (!parsed.data.dry_run) {
    await db
      .update(schema.products)
      .set({
        last_price_synced_at: now,
        last_sync_status: "ok",
        updated_at: now,
      })
      .where(eq(schema.products.id, product.id));
  }

  return NextResponse.json({
    ok: true,
    applied: !parsed.data.dry_run,
    product_id: product.id,
    diffs,
  });
}
