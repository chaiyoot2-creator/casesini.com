import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { calculateVariantPricing, calculateWholesaleTiers, toNumeric } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const recalculateSchema = z.object({
  category: z
    .enum([
      "mini-pc",
      "edge-ai",
      "local-ai",
      "lab-outlet",
      "ai-companions",
      "ai-robotics",
      "gadgets",
      "phone-cases",
      "accessories",
    ])
    .optional(),
  product_ids: z.array(z.string().min(1)).optional(),
  dry_run: z.boolean().default(true),
  respect_overrides: z.boolean().default(true),
});

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = recalculateSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { category, product_ids, dry_run, respect_overrides } = parsed.data;
  const db = await ensureDbReady();
  const fxRow = await ensureDefaultFxRules(db);
  const rules = fxRowToInput(fxRow);

  const allProducts = product_ids?.length
    ? await db
        .select()
        .from(schema.products)
        .where(inArray(schema.products.id, product_ids))
    : await db.select().from(schema.products);

  const targetProducts = category
    ? allProducts.filter((p) => p.category === category)
    : allProducts;

  if (targetProducts.length === 0) {
    return NextResponse.json({
      dry_run,
      respect_overrides,
      applied: !dry_run,
      affected_variants: 0,
      diffs: [],
    });
  }

  const productMap = new Map(targetProducts.map((p) => [p.id, p]));
  const variants = await db
    .select()
    .from(schema.productVariants)
    .where(
      inArray(
        schema.productVariants.product_id,
        targetProducts.map((p) => p.id)
      )
    );

  const diffs: Array<{
    variant_id: string;
    product_id: string;
    sku: string;
    category: string;
    old_price_thb: number;
    new_price_thb: number;
    old_price_usd: number;
    new_price_usd: number;
    old_est_margin_pct: number;
    new_est_margin_pct: number;
    override_preserved: boolean;
    changed: boolean;
  }> = [];

  for (const variant of variants) {
    const product = productMap.get(variant.product_id);
    if (!product) continue;

    const overrideThb =
      respect_overrides && variant.override_thb != null
        ? toNumeric(variant.override_thb, 0)
        : null;
    const overrideUsd =
      respect_overrides && variant.override_usd != null
        ? toNumeric(variant.override_usd, 0)
        : null;

    const calc = calculateVariantPricing(
      {
        source_price: toNumeric(variant.source_price, 0),
        source_currency: variant.source_currency,
        category: product.category,
        weight_g: variant.weight_g,
        override_thb: overrideThb,
        override_usd: overrideUsd,
      },
      rules
    );

    const oldThb = toNumeric(variant.price_thb, 0);
    const oldUsd = toNumeric(variant.price_usd, 0);
    const oldMargin = toNumeric(variant.est_margin_pct, 0);

    const changed =
      Math.abs(oldThb - calc.price_thb) > 0.001 ||
      Math.abs(oldUsd - calc.price_usd) > 0.001 ||
      Math.abs(oldMargin - calc.est_margin_pct) > 0.01;

    const sourcePrice = toNumeric(variant.source_price, 0);
    const sourceRegular =
      variant.source_regular_price != null
        ? toNumeric(variant.source_regular_price, 0)
        : null;

    let compareAtThb: number | null = null;
    let compareAtUsd: number | null = null;
    if (sourceRegular != null && sourceRegular > sourcePrice) {
      const regCalc = calculateVariantPricing(
        {
          source_price: sourceRegular,
          source_currency: variant.source_currency,
          category: product.category,
          weight_g: variant.weight_g,
        },
        rules
      );
      if (regCalc.price_thb > calc.price_thb) {
        compareAtThb = regCalc.price_thb;
        compareAtUsd = regCalc.price_usd;
      }
    }

    const wholesaleTiers = calculateWholesaleTiers(
      variant.tier_prices,
      {
        source_currency: variant.source_currency,
        category: product.category,
        weight_g: variant.weight_g,
      },
      rules
    );

    if (!dry_run) {
      await db
        .update(schema.productVariants)
        .set({
          price_thb: String(calc.price_thb),
          price_usd: String(calc.price_usd),
          compare_at_thb: compareAtThb != null ? String(compareAtThb) : null,
          compare_at_usd: compareAtUsd != null ? String(compareAtUsd) : null,
          wholesale_tiers_thb: wholesaleTiers,
          est_margin_pct: String(calc.est_margin_pct),
          weight_estimated: calc.weight_estimated,
          ...(respect_overrides
            ? {}
            : { override_thb: null, override_usd: null }),
        })
        .where(eq(schema.productVariants.id, variant.id));
    }

    diffs.push({
      variant_id: variant.id,
      product_id: variant.product_id,
      sku: variant.sku,
      category: product.category,
      old_price_thb: oldThb,
      new_price_thb: calc.price_thb,
      old_price_usd: oldUsd,
      new_price_usd: calc.price_usd,
      old_est_margin_pct: oldMargin,
      new_est_margin_pct: calc.est_margin_pct,
      override_preserved:
        calc.override_thb_applied || calc.override_usd_applied,
      changed,
    });
  }

  return NextResponse.json({
    dry_run,
    respect_overrides,
    applied: !dry_run,
    affected_variants: diffs.length,
    changed_variants: diffs.filter((d) => d.changed).length,
    diffs,
  });
}
