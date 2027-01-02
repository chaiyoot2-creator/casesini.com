import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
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
import {
  buildVariantThMarketCompare,
  recomputeVariantThMarketCompare,
  summarizeProductThMarket,
} from "@/lib/th-market";

export const dynamic = "force-dynamic";

const benchmarkItemPatchSchema = z.object({
  category: z.enum([
    "cpu",
    "ai",
    "gpu",
    "storage",
    "thermal",
    "power",
    "reliability",
  ]),
  metric: z.string().min(1).max(200),
  value: z.string().min(1).max(500),
  tool: z.string().max(120).optional(),
  note: z.string().max(300).optional(),
  source_type: z.enum(["lab_tested", "manufacturer", "chip_reference"]),
});

const modelFitItemPatchSchema = z.object({
  model_tier: z.string().min(1).max(80),
  rating: z.enum(["optimal", "good", "tight", "not_recommended"]),
  est_speed: z.string().max(100).optional(),
  note: z.string().max(240).optional(),
});

const cpuTierItemPatchSchema = z.object({
  cpu: z.string().min(1).max(120),
  tdp: z.string().min(1).max(60),
  r23_multi: z.string().max(80).optional(),
  best_for: z.string().min(1).max(200),
  score_pct: z.number().min(0).max(100),
});

const aiProfilePatchSchema = z.object({
  profile_type: z.enum(["mini-pc", "local-pc", "edge-ai", "local-ai"]),
  npu_tops: z.string().max(80).optional(),
  igpu_tops: z.string().max(80).optional(),
  total_tops: z.string().max(80).optional(),
  memory_bandwidth_gbs: z.string().max(120).optional(),
  max_ram_gb: z.number().int().positive().optional(),
  ram_upgradeable: z.boolean().optional(),
  max_shared_vram: z.string().max(80).optional(),
  tdp_profile: z.string().max(160).optional(),
  noise_db: z.string().max(80).optional(),
  operating_temp: z.string().max(100).optional(),
  storage_speed: z.string().max(240).optional(),
  upgrade_access: z.string().max(160).optional(),
  offline_ready: z.boolean().optional(),
  supported_runtimes: z.array(z.string().max(100)).optional(),
  reliability_badges: z.array(z.string().max(120)).optional(),
  model_fit: z.array(modelFitItemPatchSchema).optional(),
  cpu_tiers: z.array(cpuTierItemPatchSchema).optional(),
});

const localizedContentPatchSchema = z.object({
  title: z.string().min(1).max(300),
  meta_title: z.string().min(1).max(160),
  meta_description: z.string().min(1).max(320),
  intro: z.string().max(4000).default(""),
  bullets: z.array(z.string()).default([]),
  specs: z.record(z.string(), z.string()).default({}),
  target_audience: z.string().max(1000).default(""),
  keywords: z.array(z.string()).default([]),
  image_alts: z.record(z.string(), z.string().max(300)).optional(),
  benchmarks: z.array(benchmarkItemPatchSchema).optional(),
  ai_profile: aiProfilePatchSchema.optional(),
});

const thMarketListingPatchSchema = z.object({
  source_name: z.string().min(1).max(120),
  source_type: z
    .enum(["ecommerce", "retail_web", "social", "other"])
    .default("retail_web"),
  url: z.string().max(1000).optional().nullable(),
  title: z.string().max(300).optional().nullable(),
  condition: z.enum(["new", "used"]).optional(),
  price_thb: z.number().positive(),
  seller_note: z.string().max(300).optional().nullable(),
  observed_at: z.string().optional().nullable(),
});

const thMarketComparePatchSchema = z.object({
  condition: z.enum(["new", "used"]).default("new"),
  no_comparable: z.boolean().optional().default(false),
  listings: z.array(thMarketListingPatchSchema).max(20).optional().default([]),
  searched_channels: z.array(z.string().min(1).max(100)).max(20).optional().default([]),
  note: z.string().max(500).optional().nullable(),
  checked_at: z.string().optional(),
});

const variantPatchSchema = z.object({
  id: z.string().min(1),
  name_th: z.string().min(1).max(300).optional(),
  name_en: z.string().min(1).max(300).optional(),
  stock_status: z.enum(["available", "preorder", "out_of_stock"]).optional(),
  override_thb: z.number().positive().nullable().optional(),
  override_usd: z.number().positive().nullable().optional(),
  th_market_compare: thMarketComparePatchSchema.nullable().optional(),
});

const patchProductSchema = z.object({
  action: z.enum(["publish", "unpublish", "archive"]).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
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
  eta_min_days: z.number().int().min(1).max(90).optional(),
  eta_max_days: z.number().int().min(1).max(120).optional(),
  auto_price_sync: z.boolean().optional(),
  th_content: localizedContentPatchSchema.optional(),
  en_content: localizedContentPatchSchema.optional(),
  images: z.array(z.string().min(1).max(1000)).max(30).optional(),
  video_url: z.string().min(1).max(1000).nullable().optional(),
  variants: z.array(variantPatchSchema).optional(),
});

function serializeAdminVariant(v: schema.ProductVariantRow) {
  return {
    ...v,
    source_price: toNumeric(v.source_price, 0),
    price_thb: toNumeric(v.price_thb, 0),
    price_usd: toNumeric(v.price_usd, 0),
    est_margin_pct: toNumeric(v.est_margin_pct, 0),
    override_thb: v.override_thb != null ? toNumeric(v.override_thb) : null,
    override_usd: v.override_usd != null ? toNumeric(v.override_usd) : null,
    compare_at_thb:
      v.compare_at_thb != null ? toNumeric(v.compare_at_thb) : null,
    compare_at_usd:
      v.compare_at_usd != null ? toNumeric(v.compare_at_usd) : null,
  };
}

function safeRevalidate(slug: string, category?: string): void {
  try {
    revalidatePath("/");
    revalidatePath("/th");
    revalidatePath("/en");
    revalidatePath("/th/products");
    revalidatePath("/en/products");
    revalidatePath(`/th/products/${slug}`);
    revalidatePath(`/en/products/${slug}`);
    if (category) {
      revalidatePath(`/th/category/${category}`);
      revalidatePath(`/en/category/${category}`);
    }
    revalidatePath("/sitemap.xml");
    revalidatePath("/llms.txt");
    revalidatePath("/llms-full.txt");
    revalidatePath("/feed/products.xml");
  } catch {
    // No Next.js static generation store during Vitest / standalone script execution
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { error: "Product ID is required" },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [product] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, id))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const variants = await db
    .select()
    .from(schema.productVariants)
    .where(eq(schema.productVariants.product_id, product.id))
    .orderBy(asc(schema.productVariants.sort_order));

  return NextResponse.json({
    product: {
      ...product,
      variants: variants.map(serializeAdminVariant),
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { error: "Product ID is required" },
      { status: 400 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchProductSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [product] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, id))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  const nextCategory = parsed.data.category ?? product.category;
  const nextThContent: schema.ProductLocalizedContent = parsed.data.th_content
    ? {
        ...parsed.data.th_content,
        image_alts:
          parsed.data.th_content.image_alts ?? product.th_content?.image_alts,
        benchmarks:
          parsed.data.th_content.benchmarks ?? product.th_content?.benchmarks,
        ai_profile:
          parsed.data.th_content.ai_profile ?? product.th_content?.ai_profile,
      }
    : product.th_content;
  const nextEnContent: schema.ProductLocalizedContent = parsed.data.en_content
    ? {
        ...parsed.data.en_content,
        image_alts:
          parsed.data.en_content.image_alts ?? product.en_content?.image_alts,
        benchmarks:
          parsed.data.en_content.benchmarks ?? product.en_content?.benchmarks,
        ai_profile:
          parsed.data.en_content.ai_profile ?? product.en_content?.ai_profile,
      }
    : product.en_content;

  // Apply variant updates first so publish validation checks final prices
  if (parsed.data.variants && parsed.data.variants.length > 0) {
    const existingVariants = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.product_id, product.id));

    const existingMap = new Map(existingVariants.map((v) => [v.id, v]));
    const fxRow = await ensureDefaultFxRules(db);
    const fxRules = fxRowToInput(fxRow);

    for (const vPatch of parsed.data.variants) {
      const existing = existingMap.get(vPatch.id);
      if (!existing) continue;

      const nextOverrideThb =
        vPatch.override_thb !== undefined
          ? vPatch.override_thb
          : existing.override_thb != null
            ? toNumeric(existing.override_thb)
            : null;
      const nextOverrideUsd =
        vPatch.override_usd !== undefined
          ? vPatch.override_usd
          : existing.override_usd != null
            ? toNumeric(existing.override_usd)
            : null;

      const vUpdate: Partial<typeof schema.productVariants.$inferInsert> = {};
      if (vPatch.name_th !== undefined) vUpdate.name_th = vPatch.name_th.trim();
      if (vPatch.name_en !== undefined) vUpdate.name_en = vPatch.name_en.trim();
      if (vPatch.stock_status !== undefined)
        vUpdate.stock_status = vPatch.stock_status;

      let effectivePriceThb = toNumeric(existing.price_thb, 0);
      if (
        vPatch.override_thb !== undefined ||
        vPatch.override_usd !== undefined ||
        parsed.data.category !== undefined
      ) {
        const calc = calculateVariantPricing(
          {
            source_price: toNumeric(existing.source_price, 0),
            source_currency: (existing.source_currency === "USD"
              ? "USD"
              : "CNY") as SourceCurrency,
            category: nextCategory,
            weight_g: existing.weight_g,
            override_thb: nextOverrideThb,
            override_usd: nextOverrideUsd,
          },
          fxRules
        );
        vUpdate.override_thb =
          nextOverrideThb != null ? String(nextOverrideThb) : null;
        vUpdate.override_usd =
          nextOverrideUsd != null ? String(nextOverrideUsd) : null;
        vUpdate.price_thb = String(calc.price_thb);
        vUpdate.price_usd = String(calc.price_usd);
        vUpdate.est_margin_pct = String(calc.est_margin_pct);
        effectivePriceThb = calc.price_thb;
      }

      if (vPatch.th_market_compare !== undefined) {
        if (vPatch.th_market_compare === null) {
          vUpdate.th_market_compare = null;
        } else {
          const cond = vPatch.th_market_compare.condition;
          vUpdate.th_market_compare = buildVariantThMarketCompare({
            our_price_thb: effectivePriceThb,
            condition: cond,
            no_comparable: vPatch.th_market_compare.no_comparable,
            listings: vPatch.th_market_compare.listings.map((l) => ({
              ...l,
              condition: l.condition ?? cond,
            })),
            searched_channels: vPatch.th_market_compare.searched_channels,
            note: vPatch.th_market_compare.note ?? null,
            checked_at: vPatch.th_market_compare.checked_at,
          });
        }
      } else if (
        existing.th_market_compare &&
        effectivePriceThb !== toNumeric(existing.price_thb, 0)
      ) {
        vUpdate.th_market_compare = recomputeVariantThMarketCompare(
          existing.th_market_compare,
          effectivePriceThb
        );
      }

      if (Object.keys(vUpdate).length > 0) {
        await db
          .update(schema.productVariants)
          .set(vUpdate)
          .where(eq(schema.productVariants.id, existing.id));
      }
    }
  }

  let targetStatus: schema.ProductStatus | undefined = parsed.data.status;
  if (parsed.data.action === "publish") targetStatus = "published";
  else if (parsed.data.action === "unpublish") targetStatus = "draft";
  else if (parsed.data.action === "archive") targetStatus = "archived";

  const finalVariants = await db
    .select()
    .from(schema.productVariants)
    .where(eq(schema.productVariants.product_id, product.id))
    .orderBy(asc(schema.productVariants.sort_order));

  if (targetStatus === "published") {
    const problems: string[] = [];
    if (!nextThContent?.title?.trim()) problems.push("Missing TH title");
    if (!nextEnContent?.title?.trim()) problems.push("Missing EN title");
    if (!nextThContent?.meta_title?.trim())
      problems.push("Missing TH meta_title");
    if (!nextEnContent?.meta_title?.trim())
      problems.push("Missing EN meta_title");
    if (finalVariants.length === 0)
      problems.push("At least 1 variant is required");
    for (const v of finalVariants) {
      if (toNumeric(v.price_thb, 0) <= 0 || toNumeric(v.price_usd, 0) <= 0) {
        problems.push(`Variant ${v.sku} must have positive THB and USD prices`);
      }
    }

    if (problems.length > 0) {
      return NextResponse.json(
        { error: "Product failed publish validation", problems },
        { status: 400 }
      );
    }
  }

  const updateFields: Partial<typeof schema.products.$inferInsert> = {
    updated_at: new Date(),
  };
  if (targetStatus) updateFields.status = targetStatus;
  if (parsed.data.category !== undefined)
    updateFields.category = parsed.data.category;
  if (parsed.data.eta_min_days !== undefined)
    updateFields.eta_min_days = parsed.data.eta_min_days;
  if (parsed.data.eta_max_days !== undefined)
    updateFields.eta_max_days = parsed.data.eta_max_days;
  if (parsed.data.auto_price_sync !== undefined)
    updateFields.auto_price_sync = parsed.data.auto_price_sync;
  if (parsed.data.th_content !== undefined)
    updateFields.th_content = nextThContent;
  if (parsed.data.en_content !== undefined)
    updateFields.en_content = nextEnContent;
  if (parsed.data.images !== undefined) updateFields.images = parsed.data.images;
  if (parsed.data.video_url !== undefined)
    updateFields.video_url = parsed.data.video_url;

  if (
    parsed.data.variants &&
    parsed.data.variants.length > 0
  ) {
    const rollup = summarizeProductThMarket(finalVariants);
    updateFields.th_market_status = rollup.status;
    updateFields.th_market_checked_at = rollup.checked_at;
    updateFields.th_market_summary = rollup.summary;
  }

  const [updated] = await db
    .update(schema.products)
    .set(updateFields)
    .where(eq(schema.products.id, product.id))
    .returning();

  safeRevalidate(product.slug, nextCategory);
  if (targetStatus === "published") {
    triggerIndexNowForProduct(product.slug, nextCategory);
  }

  return NextResponse.json({
    product: {
      ...updated,
      variants: finalVariants.map(serializeAdminVariant),
    },
  });
}
