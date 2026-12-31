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

export const dynamic = "force-dynamic";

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
});

const variantPatchSchema = z.object({
  id: z.string().min(1),
  name_th: z.string().min(1).max(300).optional(),
  name_en: z.string().min(1).max(300).optional(),
  stock_status: z.enum(["available", "preorder", "out_of_stock"]).optional(),
  override_thb: z.number().positive().nullable().optional(),
  override_usd: z.number().positive().nullable().optional(),
});

const patchProductSchema = z.object({
  action: z.enum(["publish", "unpublish", "archive"]).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  category: z
    .enum([
      "mini-pc",
      "edge-ai",
      "local-ai",
      "ai-companions",
      "ai-robotics",
      "gadgets",
      "phone-cases",
      "accessories",
    ])
    .optional(),
  eta_min_days: z.number().int().min(1).max(90).optional(),
  eta_max_days: z.number().int().min(1).max(120).optional(),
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
  const nextThContent = parsed.data.th_content ?? product.th_content;
  const nextEnContent = parsed.data.en_content ?? product.en_content;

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
  if (parsed.data.th_content !== undefined)
    updateFields.th_content = parsed.data.th_content;
  if (parsed.data.en_content !== undefined)
    updateFields.en_content = parsed.data.en_content;
  if (parsed.data.images !== undefined) updateFields.images = parsed.data.images;
  if (parsed.data.video_url !== undefined)
    updateFields.video_url = parsed.data.video_url;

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
