import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import {
  calculateVariantPricing,
  toNumeric,
  type SourceCurrency,
} from "@/lib/pricing";
import { triggerIndexNowForProduct } from "@/lib/seo/indexnow";
import { buildAdminProductWhere } from "@/lib/admin/product-query";
import {
  recomputeVariantThMarketCompare,
  summarizeProductThMarket,
} from "@/lib/th-market";

export const dynamic = "force-dynamic";

const categoryEnum = z.enum([
  "mini-pc",
  "edge-ai",
  "local-ai",
  "lab-outlet",
  "ai-companions",
  "ai-robotics",
  "gadgets",
  "phone-cases",
  "accessories",
]);

const bulkFilterSchema = z.object({
  status: z.enum(["draft", "published", "archived"]).optional().nullable(),
  category: categoryEnum.optional().nullable(),
  auto_price_sync: z.boolean().optional().nullable(),
  platform: z
    .enum(["1688", "taobao", "tmall", "alibaba", "manual"])
    .optional()
    .nullable(),
  th_market_status: z
    .enum([
      "cheaper",
      "competitive",
      "more_expensive",
      "no_comparable",
      "unchecked",
    ])
    .optional()
    .nullable(),
  query: z.string().max(200).optional().nullable(),
});

const bulkBodySchema = z.object({
  dry_run: z.boolean().optional().default(true),
  selection: z.discriminatedUnion("mode", [
    z.object({
      mode: z.literal("ids"),
      product_ids: z.array(z.string().min(1)).min(1).max(500),
    }),
    z.object({
      mode: z.literal("filter"),
      filter: bulkFilterSchema.optional().default({}),
      exclude_ids: z.array(z.string().min(1)).max(500).optional().default([]),
    }),
  ]),
  operations: z
    .object({
      status: z.enum(["draft", "published", "archived"]).optional(),
      category: categoryEnum.optional(),
      recalculate_pricing: z.boolean().optional().default(false),
      auto_price_sync: z.boolean().optional(),
      eta_min_days: z.number().int().min(1).max(90).optional(),
      eta_max_days: z.number().int().min(1).max(120).optional(),
    })
    .refine(
      (ops) =>
        ops.status !== undefined ||
        ops.category !== undefined ||
        ops.auto_price_sync !== undefined ||
        ops.eta_min_days !== undefined ||
        ops.eta_max_days !== undefined,
      { message: "At least one bulk operation field is required" }
    ),
});

interface VariantRecalcUpdate {
  variant_id: string;
  price_thb: number;
  price_usd: number;
  est_margin_pct: number;
}

interface BulkPreviewRow {
  product_id: string;
  slug: string;
  title_th: string;
  title_en: string;
  old_status: schema.ProductStatus;
  new_status: schema.ProductStatus;
  old_category: schema.ProductCategory;
  new_category: schema.ProductCategory;
  old_auto_price_sync: boolean;
  new_auto_price_sync: boolean;
  old_eta: string;
  new_eta: string;
  old_min_thb: number;
  new_min_thb: number;
  old_avg_margin_pct: number;
  new_avg_margin_pct: number;
  changed_fields: string[];
}

interface BulkSkippedRow {
  product_id: string;
  slug: string;
  reason: string;
}

function safeRevalidateCatalog(slugs: string[], categories: Set<string>): void {
  try {
    revalidatePath("/");
    revalidatePath("/th");
    revalidatePath("/en");
    revalidatePath("/th/products");
    revalidatePath("/en/products");
    for (const cat of categories) {
      revalidatePath(`/th/category/${cat}`);
      revalidatePath(`/en/category/${cat}`);
    }
    for (const slug of slugs.slice(0, 50)) {
      revalidatePath(`/th/products/${slug}`);
      revalidatePath(`/en/products/${slug}`);
    }
    revalidatePath("/sitemap.xml");
    revalidatePath("/llms.txt");
    revalidatePath("/llms-full.txt");
    revalidatePath("/feed/products.xml");
  } catch {
    // No Next.js static generation store during Vitest / standalone script execution
  }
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

  const parsed = bulkBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { dry_run, selection, operations } = parsed.data;

  if (
    operations.eta_min_days !== undefined &&
    operations.eta_max_days !== undefined &&
    operations.eta_min_days > operations.eta_max_days
  ) {
    return NextResponse.json(
      { error: "eta_min_days cannot exceed eta_max_days" },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();

  // Resolve target products
  const matchedProducts =
    selection.mode === "ids"
      ? await db
          .select()
          .from(schema.products)
          .where(inArray(schema.products.id, selection.product_ids))
      : await db
          .select()
          .from(schema.products)
          .where(
            buildAdminProductWhere({
              status: selection.filter.status ?? null,
              category: selection.filter.category ?? null,
              auto_price_sync: selection.filter.auto_price_sync ?? null,
              platform: selection.filter.platform ?? null,
              th_market_status: selection.filter.th_market_status ?? null,
              query: selection.filter.query ?? null,
              exclude_ids: selection.exclude_ids,
            })
          );

  if (matchedProducts.length === 0) {
    return NextResponse.json({
      ok: true,
      applied: false,
      dry_run,
      matched_count: 0,
      affected_count: 0,
      unchanged_count: 0,
      skipped_count: 0,
      skipped: [],
      previews: [],
    });
  }

  const matchedIds = matchedProducts.map((p) => p.id);
  const allVariants = await db
    .select()
    .from(schema.productVariants)
    .where(inArray(schema.productVariants.product_id, matchedIds))
    .orderBy(asc(schema.productVariants.sort_order));

  const variantsByProduct = new Map<string, schema.ProductVariantRow[]>();
  for (const v of allVariants) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  const fxRow = await ensureDefaultFxRules(db);
  const fxRules = fxRowToInput(fxRow);

  const skipped: BulkSkippedRow[] = [];
  const previews: BulkPreviewRow[] = [];
  const plannedUpdates: Array<{
    product: schema.ProductRow;
    nextStatus: schema.ProductStatus;
    nextCategory: schema.ProductCategory;
    nextAutoSync: boolean;
    nextEtaMin: number;
    nextEtaMax: number;
    variantUpdates: VariantRecalcUpdate[];
    newlyPublished: boolean;
  }> = [];

  let unchangedCount = 0;

  for (const product of matchedProducts) {
    const pVariants = variantsByProduct.get(product.id) ?? [];
    const nextStatus = operations.status ?? product.status;
    const nextCategory = operations.category ?? product.category;
    const nextAutoSync =
      operations.auto_price_sync !== undefined
        ? operations.auto_price_sync
        : product.auto_price_sync;
    const nextEtaMin = operations.eta_min_days ?? product.eta_min_days;
    const nextEtaMax = operations.eta_max_days ?? product.eta_max_days;

    if (nextEtaMin > nextEtaMax) {
      skipped.push({
        product_id: product.id,
        slug: product.slug,
        reason: `ETA min (${nextEtaMin}d) exceeds ETA max (${nextEtaMax}d)`,
      });
      continue;
    }

    const oldMinThb =
      pVariants.length > 0
        ? Math.min(...pVariants.map((v) => toNumeric(v.price_thb, 0)))
        : 0;
    const oldAvgMargin =
      pVariants.length > 0
        ? pVariants.reduce((s, v) => s + toNumeric(v.est_margin_pct, 0), 0) /
          pVariants.length
        : 0;

    // Optional variant pricing recalculation when moving category
    const variantUpdates: VariantRecalcUpdate[] = [];
    const shouldRecalc =
      Boolean(operations.recalculate_pricing) &&
      operations.category !== undefined &&
      operations.category !== product.category;

    const effectiveVariantPrices = pVariants.map((v) => {
      if (!shouldRecalc) {
        return {
          sku: v.sku,
          price_thb: toNumeric(v.price_thb, 0),
          price_usd: toNumeric(v.price_usd, 0),
          est_margin_pct: toNumeric(v.est_margin_pct, 0),
        };
      }
      const calc = calculateVariantPricing(
        {
          source_price: toNumeric(v.source_price, 0),
          source_currency: (v.source_currency === "USD"
            ? "USD"
            : "CNY") as SourceCurrency,
          category: nextCategory,
          weight_g: v.weight_g,
          override_thb: v.override_thb != null ? toNumeric(v.override_thb) : null,
          override_usd: v.override_usd != null ? toNumeric(v.override_usd) : null,
        },
        fxRules
      );
      variantUpdates.push({
        variant_id: v.id,
        price_thb: calc.price_thb,
        price_usd: calc.price_usd,
        est_margin_pct: calc.est_margin_pct,
      });
      return {
        sku: v.sku,
        price_thb: calc.price_thb,
        price_usd: calc.price_usd,
        est_margin_pct: calc.est_margin_pct,
      };
    });

    // Publish validation when transitioning to published
    if (nextStatus === "published" && product.status !== "published") {
      const problems: string[] = [];
      if (!product.th_content?.title?.trim()) problems.push("Missing TH title");
      if (!product.en_content?.title?.trim()) problems.push("Missing EN title");
      if (!product.th_content?.meta_title?.trim())
        problems.push("Missing TH meta_title");
      if (!product.en_content?.meta_title?.trim())
        problems.push("Missing EN meta_title");
      if (effectiveVariantPrices.length === 0)
        problems.push("At least 1 variant required");
      for (const vp of effectiveVariantPrices) {
        if (vp.price_thb <= 0 || vp.price_usd <= 0) {
          problems.push(`Variant ${vp.sku} missing positive THB/USD price`);
        }
      }
      if (problems.length > 0) {
        skipped.push({
          product_id: product.id,
          slug: product.slug,
          reason: problems.join("; "),
        });
        continue;
      }
    }

    const newMinThb =
      effectiveVariantPrices.length > 0
        ? Math.min(...effectiveVariantPrices.map((v) => v.price_thb))
        : 0;
    const newAvgMargin =
      effectiveVariantPrices.length > 0
        ? effectiveVariantPrices.reduce((s, v) => s + v.est_margin_pct, 0) /
          effectiveVariantPrices.length
        : 0;

    const changedFields: string[] = [];
    if (nextStatus !== product.status) changedFields.push("status");
    if (nextCategory !== product.category) changedFields.push("category");
    if (nextAutoSync !== product.auto_price_sync)
      changedFields.push("auto_price_sync");
    if (
      nextEtaMin !== product.eta_min_days ||
      nextEtaMax !== product.eta_max_days
    ) {
      changedFields.push("eta");
    }
    if (
      shouldRecalc &&
      (newMinThb !== oldMinThb ||
        Number(newAvgMargin.toFixed(1)) !== Number(oldAvgMargin.toFixed(1)))
    ) {
      changedFields.push("pricing");
    }

    if (changedFields.length === 0) {
      unchangedCount += 1;
      continue;
    }

    plannedUpdates.push({
      product,
      nextStatus,
      nextCategory,
      nextAutoSync,
      nextEtaMin,
      nextEtaMax,
      variantUpdates,
      newlyPublished:
        nextStatus === "published" && product.status !== "published",
    });

    if (previews.length < 100) {
      previews.push({
        product_id: product.id,
        slug: product.slug,
        title_th: product.th_content?.title ?? product.slug,
        title_en: product.en_content?.title ?? product.slug,
        old_status: product.status,
        new_status: nextStatus,
        old_category: product.category,
        new_category: nextCategory,
        old_auto_price_sync: product.auto_price_sync,
        new_auto_price_sync: nextAutoSync,
        old_eta: `${product.eta_min_days}–${product.eta_max_days}d`,
        new_eta: `${nextEtaMin}–${nextEtaMax}d`,
        old_min_thb: oldMinThb,
        new_min_thb: newMinThb,
        old_avg_margin_pct: Number(oldAvgMargin.toFixed(1)),
        new_avg_margin_pct: Number(newAvgMargin.toFixed(1)),
        changed_fields: changedFields,
      });
    }
  }

  if (!dry_run && plannedUpdates.length > 0) {
    const now = new Date();
    const touchedCategories = new Set<string>();
    const touchedSlugs: string[] = [];

    await db.transaction(async (tx) => {
      for (const plan of plannedUpdates) {
        touchedCategories.add(plan.product.category);
        touchedCategories.add(plan.nextCategory);
        touchedSlugs.push(plan.product.slug);

        await tx
          .update(schema.products)
          .set({
            status: plan.nextStatus,
            category: plan.nextCategory,
            auto_price_sync: plan.nextAutoSync,
            eta_min_days: plan.nextEtaMin,
            eta_max_days: plan.nextEtaMax,
            updated_at: now,
          })
          .where(eq(schema.products.id, plan.product.id));

        for (const vu of plan.variantUpdates) {
          const origVar = (variantsByProduct.get(plan.product.id) ?? []).find(
            (v) => v.id === vu.variant_id
          );
          const nextCompare = recomputeVariantThMarketCompare(
            origVar?.th_market_compare,
            vu.price_thb
          );
          await tx
            .update(schema.productVariants)
            .set({
              price_thb: String(vu.price_thb),
              price_usd: String(vu.price_usd),
              est_margin_pct: String(vu.est_margin_pct),
              ...(nextCompare ? { th_market_compare: nextCompare } : {}),
            })
            .where(eq(schema.productVariants.id, vu.variant_id));
        }

        if (plan.variantUpdates.length > 0) {
          const refreshedVars = await tx
            .select({
              stock_status: schema.productVariants.stock_status,
              th_market_compare: schema.productVariants.th_market_compare,
            })
            .from(schema.productVariants)
            .where(eq(schema.productVariants.product_id, plan.product.id));
          if (refreshedVars.some((rv) => rv.th_market_compare)) {
            const rollup = summarizeProductThMarket(refreshedVars);
            await tx
              .update(schema.products)
              .set({
                th_market_status: rollup.status,
                th_market_checked_at: rollup.checked_at,
                th_market_summary: rollup.summary,
              })
              .where(eq(schema.products.id, plan.product.id));
          }
        }
      }
    });

    safeRevalidateCatalog(touchedSlugs, touchedCategories);
    for (const plan of plannedUpdates) {
      if (plan.newlyPublished) {
        triggerIndexNowForProduct(plan.product.slug, plan.nextCategory);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    applied: !dry_run && plannedUpdates.length > 0,
    dry_run,
    matched_count: matchedProducts.length,
    affected_count: plannedUpdates.length,
    unchanged_count: unchangedCount,
    skipped_count: skipped.length,
    skipped,
    previews,
  });
}
