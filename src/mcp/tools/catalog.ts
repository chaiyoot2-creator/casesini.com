import { desc, eq, inArray } from "drizzle-orm";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import {
  calculateVariantPricing,
  calculateWholesaleTiers,
  toNumeric,
} from "@/lib/pricing";
import { saveMediaFromBase64, saveMediaFromUrl } from "@/mcp/media";
import { triggerIndexNowForProduct } from "@/lib/seo/indexnow";
import {
  errorToolResult,
  generateId,
  jsonToolResult,
  localizedContentSchema,
  normalizeSlug,
  partialLocalizedContentSchema,
  preorderEtaSchema,
  productCategorySchema,
  productStatusSchema,
  safeRevalidatePaths,
  sourceInputSchema,
  variantInputSchema,
} from "@/mcp/helpers";

function serializeAdminVariant(v: schema.ProductVariantRow) {
  return {
    id: v.id,
    product_id: v.product_id,
    sku: v.sku,
    supplier_sku_id: v.supplier_sku_id,
    source_variant_name: v.source_variant_name,
    name_th: v.name_th,
    name_en: v.name_en,
    attributes: v.attributes,
    source_price: toNumeric(v.source_price),
    source_currency: v.source_currency,
    moq: v.moq,
    tier_prices: v.tier_prices,
    weight_g: v.weight_g,
    weight_estimated: v.weight_estimated,
    stock_status: v.stock_status,
    source_image_url: v.source_image_url,
    hosted_image_url: v.hosted_image_url,
    override_thb: v.override_thb != null ? toNumeric(v.override_thb) : null,
    override_usd: v.override_usd != null ? toNumeric(v.override_usd) : null,
    price_thb: toNumeric(v.price_thb),
    price_usd: toNumeric(v.price_usd),
    est_margin_pct: toNumeric(v.est_margin_pct),
    th_market_compare: v.th_market_compare ?? null,
    sort_order: v.sort_order,
  };
}

function serializeAdminProduct(
  p: schema.ProductRow,
  variants: schema.ProductVariantRow[]
) {
  return {
    id: p.id,
    slug: p.slug,
    category: p.category,
    status: p.status,
    auto_price_sync: p.auto_price_sync,
    last_price_synced_at: p.last_price_synced_at
      ? p.last_price_synced_at.toISOString()
      : null,
    th_market_status: p.th_market_status,
    th_market_checked_at: p.th_market_checked_at
      ? p.th_market_checked_at.toISOString()
      : null,
    th_market_summary: p.th_market_summary ?? null,
    source: {
      platform: p.source_platform,
      url: p.source_url,
      item_id: p.source_item_id,
      endpoint_used: p.source_endpoint_used,
      fetched_at: p.source_fetched_at ? p.source_fetched_at.toISOString() : null,
      price_range: p.source_price_range,
    },
    preorder: {
      eta_min_days: p.eta_min_days,
      eta_max_days: p.eta_max_days,
    },
    th: p.th_content,
    en: p.en_content,
    images: p.images,
    video_url: p.video_url ?? null,
    video_subtitles: p.video_subtitles ?? null,
    variants: variants
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(serializeAdminVariant),
    created_at: p.created_at.toISOString(),
    updated_at: p.updated_at.toISOString(),
  };
}

export function registerCatalogTools(server: McpServer): void {
  // 1. media_upload_from_url
  server.registerTool(
    "media_upload_from_url",
    {
      title: "Mirror Remote Image URL",
      description:
        "Download a remote product image (SSRF-guarded, 15s timeout, max 10MB, jpeg/png/webp/avif) and host it locally under /api/media/products/.",
      inputSchema: {
        url: z.string().url().describe("Public http(s) URL of the image to mirror"),
        prefix: z
          .string()
          .optional()
          .describe("Optional filename prefix (e.g. product slug)"),
      },
    },
    async ({ url, prefix }) => {
      try {
        const saved = await saveMediaFromUrl(url, prefix);
        return jsonToolResult(saved);
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to mirror remote image"
        );
      }
    }
  );

  // 2. media_upload_base64
  server.registerTool(
    "media_upload_base64",
    {
      title: "Upload Base64 Image or Video",
      description:
        "Validate and save a base64-encoded image (jpeg/png/webp/avif, max 10MB) or video (mp4/webm, max 25MB) under /api/media/products/ preserving SEO filenames. Use as fallback when remote CDNs block datacenter IPs.",
      inputSchema: {
        data: z
          .string()
          .min(1)
          .describe("Raw base64 string or data:image|video/...;base64,... URI"),
        filename_hint: z
          .string()
          .optional()
          .describe("Optional SEO filename hint/prefix"),
        mime: z
          .enum([
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/avif",
            "video/mp4",
            "video/webm",
          ])
          .optional()
          .describe("Optional expected MIME type"),
      },
    },
    async ({ data, filename_hint, mime }) => {
      try {
        const saved = await saveMediaFromBase64(data, filename_hint, mime);
        return jsonToolResult(saved);
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to upload base64 image"
        );
      }
    }
  );

  // 3. catalog_create_draft_product
  server.registerTool(
    "catalog_create_draft_product",
    {
      title: "Create Draft Product",
      description:
        "Create a bilingual (TH/EN) pre-order draft product with supplier provenance, deduplicated by source.url, and auto-computed THB/USD prices via active FX rules.",
      inputSchema: {
        source: sourceInputSchema,
        slug: z.string().min(1),
        category: productCategorySchema,
        th: localizedContentSchema,
        en: localizedContentSchema,
        variants: z.array(variantInputSchema).min(1),
        images: z.array(z.string()).optional().default([]),
        video_url: z.string().optional().nullable(),
        video_subtitles: z
          .object({
            th: z.string().optional().nullable(),
            en: z.string().optional().nullable(),
          })
          .optional()
          .nullable(),
        auto_price_sync: z.boolean().optional().default(true),
        preorder: preorderEtaSchema.optional().default({
          eta_min_days: 7,
          eta_max_days: 15,
        }),
      },
    },
    async (args) => {
      try {
        const db = await ensureDbReady();
        const trimmedSourceUrl = args.source.url.trim();
        const normalizedSlug = normalizeSlug(args.slug);

        if (!normalizedSlug) {
          return errorToolResult("Invalid slug: must contain alphanumeric characters");
        }

        if (args.preorder.eta_min_days > args.preorder.eta_max_days) {
          return errorToolResult(
            "Invalid preorder ETA: eta_min_days cannot exceed eta_max_days"
          );
        }

        // Deduplicate by source.url
        const [existingBySource] = await db
          .select()
          .from(schema.products)
          .where(eq(schema.products.source_url, trimmedSourceUrl))
          .limit(1);

        if (existingBySource) {
          const existingVariants = await db
            .select()
            .from(schema.productVariants)
            .where(eq(schema.productVariants.product_id, existingBySource.id));
          return jsonToolResult({
            is_duplicate: true,
            duplicate_reason: "source_url_exists",
            message: `Product with source.url already exists (${existingBySource.slug}). Use catalog_update_product to modify it.`,
            existing_product: serializeAdminProduct(
              existingBySource,
              existingVariants
            ),
          });
        }

        // Check slug collision
        const [existingBySlug] = await db
          .select({ id: schema.products.id, slug: schema.products.slug })
          .from(schema.products)
          .where(eq(schema.products.slug, normalizedSlug))
          .limit(1);

        if (existingBySlug) {
          return errorToolResult(
            `Slug "${normalizedSlug}" is already in use by product ${existingBySlug.id}`,
            { code: "SLUG_EXISTS", existing_product_id: existingBySlug.id }
          );
        }

        // Check duplicate SKUs inside payload or in DB
        const skuList = args.variants.map((v) => v.sku.trim());
        if (new Set(skuList).size !== skuList.length) {
          return errorToolResult("Duplicate SKU detected inside variants payload");
        }
        const existingSkus = await db
          .select({ sku: schema.productVariants.sku })
          .from(schema.productVariants)
          .where(inArray(schema.productVariants.sku, skuList));
        if (existingSkus.length > 0) {
          return errorToolResult(
            `SKU(s) already exist: ${existingSkus.map((s) => s.sku).join(", ")}`,
            { code: "SKU_EXISTS" }
          );
        }

        const fxRow = await ensureDefaultFxRules(db);
        const fxRules = fxRowToInput(fxRow);

        const productId = generateId("prod");
        const now = new Date();
        const fetchedAt = args.source.fetched_at
          ? new Date(args.source.fetched_at)
          : now;
        const validFetchedAt = Number.isNaN(fetchedAt.getTime()) ? now : fetchedAt;

        const productValues: typeof schema.products.$inferInsert = {
          id: productId,
          slug: normalizedSlug,
          category: args.category,
          status: "draft",
          source_platform: args.source.platform,
          source_url: trimmedSourceUrl,
          source_item_id: args.source.item_id ?? null,
          source_endpoint_used: args.source.endpoint_used ?? null,
          source_fetched_at: validFetchedAt,
          source_price_range: args.source.price_range ?? null,
          eta_min_days: args.preorder.eta_min_days,
          eta_max_days: args.preorder.eta_max_days,
          th_content: args.th,
          en_content: args.en,
          images: args.images,
          video_url: args.video_url ?? null,
          video_subtitles: args.video_subtitles ?? null,
          auto_price_sync: args.auto_price_sync ?? true,
          last_price_synced_at: now,
          last_sync_status: "initial",
          created_at: now,
          updated_at: now,
        };

        const pricingBreakdowns: Record<
          string,
          ReturnType<typeof calculateVariantPricing>
        > = {};

        const variantRows: Array<typeof schema.productVariants.$inferInsert> =
          args.variants.map((v, idx) => {
            const regularPrice =
              v.source_regular_price != null
                ? v.source_regular_price
                : v.source_price;
            const promoPrice =
              v.source_promo_price != null ? v.source_promo_price : null;
            const effectiveSource =
              promoPrice != null && promoPrice > 0 && promoPrice < regularPrice
                ? promoPrice
                : v.source_price;

            const calc = calculateVariantPricing(
              {
                source_price: effectiveSource,
                source_currency: v.source_currency,
                category: args.category,
                weight_g: v.weight_g ?? null,
                override_thb: v.override_thb ?? null,
                override_usd: v.override_usd ?? null,
              },
              fxRules
            );

            let compareAtThb: number | null = null;
            let compareAtUsd: number | null = null;
            if (regularPrice > effectiveSource) {
              const regCalc = calculateVariantPricing(
                {
                  source_price: regularPrice,
                  source_currency: v.source_currency,
                  category: args.category,
                  weight_g: v.weight_g ?? null,
                },
                fxRules
              );
              if (regCalc.price_thb > calc.price_thb) {
                compareAtThb = regCalc.price_thb;
                compareAtUsd = regCalc.price_usd;
              }
            }

            const wholesaleTiers = calculateWholesaleTiers(
              v.tier_prices ?? null,
              {
                source_currency: v.source_currency,
                category: args.category,
                weight_g: v.weight_g ?? null,
              },
              fxRules
            );

            const variantId = generateId("var");
            pricingBreakdowns[variantId] = calc;

            return {
              id: variantId,
              product_id: productId,
              sku: v.sku.trim(),
              supplier_sku_id: v.supplier_sku_id ?? null,
              source_variant_name: v.source_variant_name ?? null,
              name_th: v.name_th,
              name_en: v.name_en,
              attributes: v.attributes ?? {},
              source_price: String(effectiveSource),
              source_regular_price: String(regularPrice),
              source_promo_price: promoPrice != null ? String(promoPrice) : null,
              source_currency: v.source_currency,
              moq: v.moq ?? 1,
              tier_prices: v.tier_prices ?? null,
              wholesale_tiers_thb: wholesaleTiers,
              compare_at_thb: compareAtThb != null ? String(compareAtThb) : null,
              compare_at_usd: compareAtUsd != null ? String(compareAtUsd) : null,
              weight_g: v.weight_g ?? null,
              weight_estimated: v.weight_estimated ?? calc.weight_estimated,
              stock_status: v.stock_status ?? "preorder",
              source_image_url: v.source_image_url ?? null,
              hosted_image_url: v.hosted_image_url ?? null,
              override_thb:
                v.override_thb != null ? String(v.override_thb) : null,
              override_usd:
                v.override_usd != null ? String(v.override_usd) : null,
              price_thb: String(calc.price_thb),
              price_usd: String(calc.price_usd),
              est_margin_pct: String(calc.est_margin_pct),
              sort_order: v.sort_order ?? idx + 1,
            };
          });

        await db.insert(schema.products).values(productValues);
        await db.insert(schema.productVariants).values(variantRows);

        const [savedProduct] = await db
          .select()
          .from(schema.products)
          .where(eq(schema.products.id, productId))
          .limit(1);
        const savedVariants = await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.product_id, productId));

        return jsonToolResult({
          is_duplicate: false,
          product: serializeAdminProduct(savedProduct, savedVariants),
          pricing_breakdown: savedVariants.map((sv) => ({
            variant_id: sv.id,
            sku: sv.sku,
            ...pricingBreakdowns[sv.id],
          })),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to create draft product"
        );
      }
    }
  );

  // 4. catalog_update_product
  server.registerTool(
    "catalog_update_product",
    {
      title: "Update Product",
      description:
        "Update an existing product's metadata, bilingual copy, images, pre-order ETA, or variants (upserts variants by SKU and recalculates THB/USD pricing).",
      inputSchema: {
        product_id: z.string().optional().describe("Product ID (prod_...)"),
        slug: z.string().optional().describe("Lookup by current slug if product_id omitted"),
        new_slug: z.string().optional().describe("Optional new URL slug"),
        category: productCategorySchema.optional(),
        auto_price_sync: z
          .boolean()
          .optional()
          .describe(
            "Toggle whether /casesini listing sync includes this product in automatic price sync targets"
          ),
        source: sourceInputSchema.partial().optional(),
        th: partialLocalizedContentSchema.optional(),
        en: partialLocalizedContentSchema.optional(),
        images: z.array(z.string()).optional(),
        video_url: z.string().optional().nullable(),
        video_subtitles: z
          .object({
            th: z.string().optional().nullable(),
            en: z.string().optional().nullable(),
          })
          .optional()
          .nullable(),
        preorder: preorderEtaSchema.partial().optional(),
        variants: z.array(variantInputSchema).optional(),
      },
    },
    async (args) => {
      try {
        if (!args.product_id && !args.slug) {
          return errorToolResult("Either product_id or slug is required");
        }

        const db = await ensureDbReady();
        const [existing] = await db
          .select()
          .from(schema.products)
          .where(
            args.product_id
              ? eq(schema.products.id, args.product_id)
              : eq(schema.products.slug, args.slug!)
          )
          .limit(1);

        if (!existing) {
          return errorToolResult("Product not found");
        }

        const nextSlug = args.new_slug ? normalizeSlug(args.new_slug) : existing.slug;
        if (!nextSlug) {
          return errorToolResult("Invalid new_slug");
        }

        const nextCategory = args.category ?? existing.category;
        const nextEtaMin = args.preorder?.eta_min_days ?? existing.eta_min_days;
        const nextEtaMax = args.preorder?.eta_max_days ?? existing.eta_max_days;
        if (nextEtaMin > nextEtaMax) {
          return errorToolResult("eta_min_days cannot exceed eta_max_days");
        }

        const mergedTh: schema.ProductLocalizedContent = {
          ...existing.th_content,
          ...(args.th ?? {}),
        };
        const mergedEn: schema.ProductLocalizedContent = {
          ...existing.en_content,
          ...(args.en ?? {}),
        };

        const now = new Date();
        await db
          .update(schema.products)
          .set({
            slug: nextSlug,
            category: nextCategory,
            auto_price_sync:
              args.auto_price_sync !== undefined
                ? args.auto_price_sync
                : existing.auto_price_sync,
            source_platform: args.source?.platform ?? existing.source_platform,
            source_url: args.source?.url?.trim() ?? existing.source_url,
            source_item_id:
              args.source?.item_id !== undefined
                ? args.source.item_id
                : existing.source_item_id,
            source_endpoint_used:
              args.source?.endpoint_used !== undefined
                ? args.source.endpoint_used
                : existing.source_endpoint_used,
            source_price_range:
              args.source?.price_range !== undefined
                ? args.source.price_range
                : existing.source_price_range,
            eta_min_days: nextEtaMin,
            eta_max_days: nextEtaMax,
            th_content: mergedTh,
            en_content: mergedEn,
            images: args.images ?? existing.images,
            video_url:
              args.video_url !== undefined
                ? args.video_url
                : existing.video_url,
            video_subtitles:
              args.video_subtitles !== undefined
                ? args.video_subtitles
                : existing.video_subtitles,
            updated_at: now,
          })
          .where(eq(schema.products.id, existing.id));

        const fxRow = await ensureDefaultFxRules(db);
        const fxRules = fxRowToInput(fxRow);

        if (args.variants && args.variants.length > 0) {
          const existingVariants = await db
            .select()
            .from(schema.productVariants)
            .where(eq(schema.productVariants.product_id, existing.id));
          const bySku = new Map(existingVariants.map((ev) => [ev.sku, ev]));

          for (let idx = 0; idx < args.variants.length; idx++) {
            const v = args.variants[idx];
            const calc = calculateVariantPricing(
              {
                source_price: v.source_price,
                source_currency: v.source_currency,
                category: nextCategory,
                weight_g: v.weight_g ?? null,
                override_thb: v.override_thb ?? null,
                override_usd: v.override_usd ?? null,
              },
              fxRules
            );

            const match = bySku.get(v.sku.trim());
            if (match) {
              await db
                .update(schema.productVariants)
                .set({
                  supplier_sku_id: v.supplier_sku_id ?? null,
                  source_variant_name: v.source_variant_name ?? null,
                  name_th: v.name_th,
                  name_en: v.name_en,
                  attributes: v.attributes ?? {},
                  source_price: String(v.source_price),
                  source_currency: v.source_currency,
                  moq: v.moq ?? 1,
                  tier_prices: v.tier_prices ?? null,
                  weight_g: v.weight_g ?? null,
                  weight_estimated: v.weight_estimated ?? calc.weight_estimated,
                  stock_status: v.stock_status ?? "preorder",
                  source_image_url: v.source_image_url ?? null,
                  hosted_image_url: v.hosted_image_url ?? null,
                  override_thb:
                    v.override_thb != null ? String(v.override_thb) : null,
                  override_usd:
                    v.override_usd != null ? String(v.override_usd) : null,
                  price_thb: String(calc.price_thb),
                  price_usd: String(calc.price_usd),
                  est_margin_pct: String(calc.est_margin_pct),
                  sort_order: v.sort_order ?? match.sort_order,
                })
                .where(eq(schema.productVariants.id, match.id));
            } else {
              await db.insert(schema.productVariants).values({
                id: generateId("var"),
                product_id: existing.id,
                sku: v.sku.trim(),
                supplier_sku_id: v.supplier_sku_id ?? null,
                source_variant_name: v.source_variant_name ?? null,
                name_th: v.name_th,
                name_en: v.name_en,
                attributes: v.attributes ?? {},
                source_price: String(v.source_price),
                source_currency: v.source_currency,
                moq: v.moq ?? 1,
                tier_prices: v.tier_prices ?? null,
                weight_g: v.weight_g ?? null,
                weight_estimated: v.weight_estimated ?? calc.weight_estimated,
                stock_status: v.stock_status ?? "preorder",
                source_image_url: v.source_image_url ?? null,
                hosted_image_url: v.hosted_image_url ?? null,
                override_thb:
                  v.override_thb != null ? String(v.override_thb) : null,
                override_usd:
                  v.override_usd != null ? String(v.override_usd) : null,
                price_thb: String(calc.price_thb),
                price_usd: String(calc.price_usd),
                est_margin_pct: String(calc.est_margin_pct),
                sort_order: v.sort_order ?? existingVariants.length + idx + 1,
              });
            }
          }
        } else if (args.category && args.category !== existing.category) {
          // Recalculate existing variants under new category margin/weight defaults
          const existingVariants = await db
            .select()
            .from(schema.productVariants)
            .where(eq(schema.productVariants.product_id, existing.id));
          for (const ev of existingVariants) {
            const calc = calculateVariantPricing(
              {
                source_price: toNumeric(ev.source_price),
                source_currency: ev.source_currency,
                category: nextCategory,
                weight_g: ev.weight_g,
                override_thb:
                  ev.override_thb != null ? toNumeric(ev.override_thb) : null,
                override_usd:
                  ev.override_usd != null ? toNumeric(ev.override_usd) : null,
              },
              fxRules
            );
            await db
              .update(schema.productVariants)
              .set({
                price_thb: String(calc.price_thb),
                price_usd: String(calc.price_usd),
                est_margin_pct: String(calc.est_margin_pct),
                weight_estimated: calc.weight_estimated,
              })
              .where(eq(schema.productVariants.id, ev.id));
          }
        }

        if (existing.status === "published") {
          safeRevalidatePaths([
            "/",
            "/th",
            "/en",
            `/th/products/${existing.slug}`,
            `/en/products/${existing.slug}`,
            `/th/products/${nextSlug}`,
            `/en/products/${nextSlug}`,
          ]);
        }

        const [updatedProduct] = await db
          .select()
          .from(schema.products)
          .where(eq(schema.products.id, existing.id))
          .limit(1);
        const updatedVariants = await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.product_id, existing.id));

        return jsonToolResult({
          updated: true,
          product: serializeAdminProduct(updatedProduct, updatedVariants),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to update product"
        );
      }
    }
  );

  // 5. catalog_publish_product
  server.registerTool(
    "catalog_publish_product",
    {
      title: "Publish / Unpublish / Archive Product",
      description:
        "Transition a product between draft, published, and archived. Validates bilingual titles/meta, >= 1 variant, and positive THB/USD pricing before publishing.",
      inputSchema: {
        product_id: z.string().optional(),
        slug: z.string().optional(),
        action: z.enum(["publish", "unpublish", "archive"]),
      },
    },
    async ({ product_id, slug, action }) => {
      try {
        if (!product_id && !slug) {
          return errorToolResult("Either product_id or slug is required");
        }

        const db = await ensureDbReady();
        const [product] = await db
          .select()
          .from(schema.products)
          .where(
            product_id
              ? eq(schema.products.id, product_id)
              : eq(schema.products.slug, slug!)
          )
          .limit(1);

        if (!product) {
          return errorToolResult("Product not found");
        }

        if (action === "publish") {
          const errors: string[] = [];
          const th = product.th_content;
          const en = product.en_content;

          if (!th?.title?.trim()) errors.push("th.title is required");
          if (!th?.meta_title?.trim()) errors.push("th.meta_title is required");
          if (!th?.meta_description?.trim())
            errors.push("th.meta_description is required");
          if (!en?.title?.trim()) errors.push("en.title is required");
          if (!en?.meta_title?.trim()) errors.push("en.meta_title is required");
          if (!en?.meta_description?.trim())
            errors.push("en.meta_description is required");

          const variants = await db
            .select()
            .from(schema.productVariants)
            .where(eq(schema.productVariants.product_id, product.id));

          if (variants.length === 0) {
            errors.push("At least 1 product variant is required before publishing");
          } else {
            for (const v of variants) {
              if (toNumeric(v.price_thb) <= 0) {
                errors.push(`Variant ${v.sku} must have a valid positive price_thb`);
              }
              if (toNumeric(v.price_usd) <= 0) {
                errors.push(`Variant ${v.sku} must have a valid positive price_usd`);
              }
            }
          }

          if (errors.length > 0) {
            return errorToolResult("Product failed publish validation", {
              validation_errors: errors,
            });
          }
        }

        const nextStatus: schema.ProductStatus =
          action === "publish"
            ? "published"
            : action === "unpublish"
              ? "draft"
              : "archived";

        const now = new Date();
        await db
          .update(schema.products)
          .set({ status: nextStatus, updated_at: now })
          .where(eq(schema.products.id, product.id));

        safeRevalidatePaths([
          "/",
          "/th",
          "/en",
          `/th/products/${product.slug}`,
          `/en/products/${product.slug}`,
          `/th/category/${product.category}`,
          `/en/category/${product.category}`,
          "/sitemap.xml",
          "/llms.txt",
          "/llms-full.txt",
          "/feed/products.xml",
        ]);

        if (nextStatus === "published") {
          triggerIndexNowForProduct(product.slug, product.category);
        }

        return jsonToolResult({
          id: product.id,
          slug: product.slug,
          previous_status: product.status,
          status: nextStatus,
          action,
          updated_at: now.toISOString(),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to change product publish state"
        );
      }
    }
  );

  // 6. catalog_search_products
  server.registerTool(
    "catalog_search_products",
    {
      title: "Search Admin Catalog",
      description:
        "Search all products (draft, published, archived) with full sourcing metadata, margins, and variants.",
      inputSchema: {
        query: z.string().optional(),
        source_url: z.string().optional(),
        category: productCategorySchema.optional(),
        status: productStatusSchema.optional(),
        limit: z.number().int().min(1).max(100).optional().default(20),
      },
    },
    async ({ query, source_url, category, status, limit }) => {
      try {
        const db = await ensureDbReady();
        const allProducts = await db
          .select()
          .from(schema.products)
          .orderBy(desc(schema.products.updated_at));

        const q = query?.trim().toLowerCase();
        const srcUrl = source_url?.trim();

        const filtered = allProducts.filter((p) => {
          if (category && p.category !== category) return false;
          if (status && p.status !== status) return false;
          if (srcUrl && p.source_url !== srcUrl) return false;
          if (q) {
            const haystack = [
              p.id,
              p.slug,
              p.source_url ?? "",
              p.source_item_id ?? "",
              p.th_content?.title ?? "",
              p.en_content?.title ?? "",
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
            serializeAdminProduct(p, variantsByProduct.get(p.id) ?? [])
          ),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to search catalog"
        );
      }
    }
  );
}
