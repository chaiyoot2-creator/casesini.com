import { eq, inArray } from "drizzle-orm";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import { calculateVariantPricing, calculateWholesaleTiers, toNumeric } from "@/lib/pricing";
import {
  errorToolResult,
  jsonToolResult,
  productCategorySchema,
  safeRevalidatePaths,
  sourceCurrencySchema,
  stockStatusSchema,
  tierPriceSchema,
} from "@/mcp/helpers";

function serializeFxRule(row: schema.FxRuleRow) {
  const input = fxRowToInput(row);
  return {
    id: row.id,
    ...input,
    is_active: row.is_active,
    updated_at: row.updated_at.toISOString(),
  };
}

export function registerPricingTools(server: McpServer): void {
  // 7. pricing_get_fx_rules
  server.registerTool(
    "pricing_get_fx_rules",
    {
      title: "Get Active FX & Margin Rules",
      description:
        "Retrieve the active CNY/THB and USD/THB FX rates, shipping per kg, customs/VAT buffer, gateway fee buffer, category target margins, default weights, and THB rounding mode.",
      inputSchema: {},
    },
    async () => {
      try {
        const db = await ensureDbReady();
        const fxRow = await ensureDefaultFxRules(db);
        return jsonToolResult(serializeFxRule(fxRow));
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to fetch FX rules"
        );
      }
    }
  );

  // 8. pricing_update_fx_rules
  server.registerTool(
    "pricing_update_fx_rules",
    {
      title: "Update FX & Margin Rules",
      description:
        "Update active FX rates, shipping/customs/gateway buffers, category margins, default category weights, or THB rounding mode. Does not auto-reprice existing SKUs until pricing_recalculate_batch is called.",
      inputSchema: {
        cny_to_thb: z.number().positive().optional(),
        usd_to_thb: z.number().positive().optional(),
        china_domestic_cny: z.number().nonnegative().optional(),
        shipping_thb_per_kg: z.number().nonnegative().optional(),
        customs_vat_buffer_pct: z.number().nonnegative().max(100).optional(),
        gateway_fee_buffer_pct: z.number().nonnegative().max(50).optional(),
        category_margins: z.record(z.string(), z.number().min(0).max(90)).optional(),
        category_default_weights_g: z
          .record(z.string(), z.number().int().positive())
          .optional(),
        rounding_thb: z.enum(["nearest_10", "end_90"]).optional(),
      },
    },
    async (args) => {
      try {
        const db = await ensureDbReady();
        const existing = await ensureDefaultFxRules(db);
        const current = fxRowToInput(existing);

        const nextGateway = args.gateway_fee_buffer_pct ?? current.gateway_fee_buffer_pct;
        const mergedMargins: Record<string, number> = {
          ...current.category_margins,
          ...(args.category_margins ?? {}),
        };
        const mergedWeights: Record<string, number> = {
          ...current.category_default_weights_g,
          ...(args.category_default_weights_g ?? {}),
        };

        for (const [cat, marginPct] of Object.entries(mergedMargins)) {
          if (marginPct + nextGateway >= 95) {
            return errorToolResult(
              `Combined margin (${marginPct}%) + gateway fee (${nextGateway}%) for category "${cat}" must be < 95%`
            );
          }
        }

        const now = new Date();
        await db
          .update(schema.fxRules)
          .set({
            cny_to_thb: String(args.cny_to_thb ?? current.cny_to_thb),
            usd_to_thb: String(args.usd_to_thb ?? current.usd_to_thb),
            china_domestic_cny: String(
              args.china_domestic_cny ?? current.china_domestic_cny
            ),
            shipping_thb_per_kg: String(
              args.shipping_thb_per_kg ?? current.shipping_thb_per_kg
            ),
            customs_vat_buffer_pct: String(
              args.customs_vat_buffer_pct ?? current.customs_vat_buffer_pct
            ),
            gateway_fee_buffer_pct: String(nextGateway),
            category_margins: mergedMargins,
            category_default_weights_g: mergedWeights,
            rounding_thb: args.rounding_thb ?? current.rounding_thb,
            updated_at: now,
          })
          .where(eq(schema.fxRules.id, existing.id));

        const [updated] = await db
          .select()
          .from(schema.fxRules)
          .where(eq(schema.fxRules.id, existing.id))
          .limit(1);

        return jsonToolResult({
          updated: true,
          rules: serializeFxRule(updated),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to update FX rules"
        );
      }
    }
  );

  // 9. pricing_recalculate_batch
  server.registerTool(
    "pricing_recalculate_batch",
    {
      title: "Recalculate Variant Pricing Batch",
      description:
        "Preview (dry_run=true) or apply (dry_run=false) FX/margin pricing recalculation across all or filtered products/categories, optionally respecting manual override_thb/override_usd values.",
      inputSchema: {
        category: productCategorySchema.optional(),
        product_ids: z.array(z.string().min(1)).optional(),
        dry_run: z.boolean().default(true),
        respect_overrides: z.boolean().optional().default(true),
      },
    },
    async ({ category, product_ids, dry_run, respect_overrides }) => {
      try {
        const db = await ensureDbReady();
        const fxRow = await ensureDefaultFxRules(db);
        const rules = fxRowToInput(fxRow);

        let targetProducts = await db.select().from(schema.products);
        if (category) {
          targetProducts = targetProducts.filter((p) => p.category === category);
        }
        if (product_ids && product_ids.length > 0) {
          const allowedIds = new Set(product_ids);
          targetProducts = targetProducts.filter((p) => allowedIds.has(p.id));
        }

        if (targetProducts.length === 0) {
          return jsonToolResult({
            affected_variants: 0,
            total_evaluated: 0,
            diffs: [],
            applied: !dry_run,
            respect_overrides,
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
          product_id: string;
          slug: string;
          variant_id: string;
          sku: string;
          old_price_thb: number;
          new_price_thb: number;
          old_price_usd: number;
          new_price_usd: number;
          old_est_margin_pct: number;
          new_est_margin_pct: number;
          override_thb_respected: boolean;
          override_usd_respected: boolean;
          changed: boolean;
        }> = [];

        let affectedVariants = 0;

        for (const v of variants) {
          const product = productMap.get(v.product_id);
          if (!product) continue;

          const overrideThb =
            respect_overrides && v.override_thb != null
              ? toNumeric(v.override_thb)
              : null;
          const overrideUsd =
            respect_overrides && v.override_usd != null
              ? toNumeric(v.override_usd)
              : null;

          const calc = calculateVariantPricing(
            {
              source_price: toNumeric(v.source_price),
              source_currency: v.source_currency,
              category: product.category,
              weight_g: v.weight_g,
              override_thb: overrideThb,
              override_usd: overrideUsd,
            },
            rules
          );

          const oldThb = toNumeric(v.price_thb);
          const oldUsd = toNumeric(v.price_usd);
          const oldMargin = toNumeric(v.est_margin_pct);

          const changed =
            oldThb !== calc.price_thb ||
            oldUsd !== calc.price_usd ||
            oldMargin !== calc.est_margin_pct ||
            (!respect_overrides &&
              (v.override_thb != null || v.override_usd != null));

          if (changed) {
            affectedVariants += 1;
          }

          diffs.push({
            product_id: product.id,
            slug: product.slug,
            variant_id: v.id,
            sku: v.sku,
            old_price_thb: oldThb,
            new_price_thb: calc.price_thb,
            old_price_usd: oldUsd,
            new_price_usd: calc.price_usd,
            old_est_margin_pct: oldMargin,
            new_est_margin_pct: calc.est_margin_pct,
            override_thb_respected: calc.override_thb_applied,
            override_usd_respected: calc.override_usd_applied,
            changed,
          });

          if (!dry_run && changed) {
            await db
              .update(schema.productVariants)
              .set({
                price_thb: String(calc.price_thb),
                price_usd: String(calc.price_usd),
                est_margin_pct: String(calc.est_margin_pct),
                weight_estimated: calc.weight_estimated,
                ...(respect_overrides
                  ? {}
                  : { override_thb: null, override_usd: null }),
              })
              .where(eq(schema.productVariants.id, v.id));
          }
        }

        if (!dry_run && affectedVariants > 0) {
          safeRevalidatePaths(["/", "/th", "/en"]);
        }

        return jsonToolResult({
          affected_variants: affectedVariants,
          total_evaluated: variants.length,
          diffs,
          applied: !dry_run,
          respect_overrides,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to recalculate batch pricing"
        );
      }
    }
  );

  // 15. pricing_list_sync_targets
  server.registerTool(
    "pricing_list_sync_targets",
    {
      title: "List Auto Price Sync Products",
      description:
        "List all products with auto_price_sync=true and a linked source_url (oldest last_price_synced_at first) so /casesini listing sync can re-fetch current promo/wholesale prices.",
      inputSchema: {
        limit: z.number().int().positive().max(200).optional().default(50),
        slug: z.string().optional(),
      },
    },
    async ({ limit, slug }) => {
      try {
        const db = await ensureDbReady();
        let allProducts = await db.select().from(schema.products);
        allProducts = allProducts.filter(
          (p) => Boolean(p.source_url) && (slug ? p.slug === slug : p.auto_price_sync)
        );
        allProducts.sort((a, b) => {
          const ta = a.last_price_synced_at ? a.last_price_synced_at.getTime() : 0;
          const tb = b.last_price_synced_at ? b.last_price_synced_at.getTime() : 0;
          return ta - tb;
        });

        const selected = allProducts.slice(0, limit);
        if (selected.length === 0) {
          return jsonToolResult({ count: 0, targets: [] });
        }

        const variants = await db
          .select()
          .from(schema.productVariants)
          .where(
            inArray(
              schema.productVariants.product_id,
              selected.map((p) => p.id)
            )
          );
        const byProduct = new Map<string, schema.ProductVariantRow[]>();
        for (const v of variants) {
          const arr = byProduct.get(v.product_id) ?? [];
          arr.push(v);
          byProduct.set(v.product_id, arr);
        }

        return jsonToolResult({
          count: selected.length,
          targets: selected.map((p) => ({
            product_id: p.id,
            slug: p.slug,
            status: p.status,
            category: p.category,
            source_platform: p.source_platform,
            source_url: p.source_url,
            auto_price_sync: p.auto_price_sync,
            last_price_synced_at: p.last_price_synced_at
              ? p.last_price_synced_at.toISOString()
              : null,
            last_sync_status: p.last_sync_status ?? null,
            variants: (byProduct.get(p.id) ?? []).map((v) => ({
              sku: v.sku,
              supplier_sku_id: v.supplier_sku_id,
              source_variant_name: v.source_variant_name,
              source_price: toNumeric(v.source_price),
              source_regular_price:
                v.source_regular_price != null
                  ? toNumeric(v.source_regular_price)
                  : null,
              source_promo_price:
                v.source_promo_price != null
                  ? toNumeric(v.source_promo_price)
                  : null,
              source_currency: v.source_currency,
              price_thb: toNumeric(v.price_thb),
              price_usd: toNumeric(v.price_usd),
              compare_at_thb:
                v.compare_at_thb != null ? toNumeric(v.compare_at_thb) : null,
            })),
          })),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to list sync targets"
        );
      }
    }
  );

  // 16. pricing_sync_from_source
  server.registerTool(
    "pricing_sync_from_source",
    {
      title: "Sync Retail & Wholesale Promo Prices from Source URL",
      description:
        "Update a linked product's variant regular/promo source prices, wholesale tier prices, stock status, and automatically recalculate retail THB/USD, compare-at strikethrough prices, and landed wholesale tiers.",
      inputSchema: {
        product_id: z.string().optional(),
        source_url: z.string().optional(),
        fetched_at: z.string().optional(),
        sync_status: z.string().optional(),
        dry_run: z.boolean().optional().default(true),
        respect_overrides: z.boolean().optional().default(true),
        variants: z
          .array(
            z.object({
              sku: z.string().optional(),
              supplier_sku_id: z.string().optional(),
              source_price: z.number().nonnegative(),
              source_regular_price: z.number().nonnegative().optional().nullable(),
              source_promo_price: z.number().nonnegative().optional().nullable(),
              source_currency: sourceCurrencySchema.optional(),
              tier_prices: z.array(tierPriceSchema).optional().nullable(),
              stock_status: stockStatusSchema.optional(),
            })
          )
          .min(1),
      },
    },
    async (args) => {
      try {
        if (!args.product_id && !args.source_url) {
          return errorToolResult("Provide either product_id or source_url");
        }

        const db = await ensureDbReady();
        const [product] = await db
          .select()
          .from(schema.products)
          .where(
            args.product_id
              ? eq(schema.products.id, args.product_id)
              : eq(schema.products.source_url, args.source_url!.trim())
          )
          .limit(1);

        if (!product) {
          return errorToolResult("Linked product not found");
        }

        const fxRow = await ensureDefaultFxRules(db);
        const rules = fxRowToInput(fxRow);

        const existingVariants = await db
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.product_id, product.id));

        const bySku = new Map(existingVariants.map((v) => [v.sku, v]));
        const bySupplierSku = new Map(
          existingVariants
            .filter((v) => v.supplier_sku_id)
            .map((v) => [v.supplier_sku_id!, v])
        );

        const diffs: Array<{
          sku: string;
          old_source_price: number;
          new_source_price: number;
          old_thb: number;
          new_thb: number;
          compare_at_thb: number | null;
          old_usd: number;
          new_usd: number;
          compare_at_usd: number | null;
          wholesale_tiers_count: number;
          promo_active: boolean;
          changed: boolean;
        }> = [];

        let updatedCount = 0;
        const now = args.fetched_at ? new Date(args.fetched_at) : new Date();
        const effectiveNow = Number.isNaN(now.getTime()) ? new Date() : now;

        const allSourcePrices: number[] = [];
        let rangeCurrency: schema.SourceCurrency = "CNY";

        for (const incoming of args.variants) {
          const target =
            (incoming.sku ? bySku.get(incoming.sku) : undefined) ??
            (incoming.supplier_sku_id
              ? bySupplierSku.get(incoming.supplier_sku_id)
              : undefined);
          if (!target) continue;

          const cur = incoming.source_currency ?? target.source_currency;
          rangeCurrency = cur;
          const regularPrice =
            incoming.source_regular_price != null
              ? incoming.source_regular_price
              : incoming.source_price;
          const promoPrice =
            incoming.source_promo_price != null
              ? incoming.source_promo_price
              : null;
          const effectiveSource =
            promoPrice != null && promoPrice > 0 && promoPrice < regularPrice
              ? promoPrice
              : incoming.source_price;

          allSourcePrices.push(effectiveSource);

          const overrideThb =
            args.respect_overrides && target.override_thb != null
              ? toNumeric(target.override_thb)
              : null;
          const overrideUsd =
            args.respect_overrides && target.override_usd != null
              ? toNumeric(target.override_usd)
              : null;

          const activeCalc = calculateVariantPricing(
            {
              source_price: effectiveSource,
              source_currency: cur,
              category: product.category,
              weight_g: target.weight_g,
              override_thb: overrideThb,
              override_usd: overrideUsd,
            },
            rules
          );

          const promoActive =
            regularPrice > 0 && effectiveSource < regularPrice;
          let compareAtThb: number | null = null;
          let compareAtUsd: number | null = null;
          if (promoActive) {
            const regCalc = calculateVariantPricing(
              {
                source_price: regularPrice,
                source_currency: cur,
                category: product.category,
                weight_g: target.weight_g,
              },
              rules
            );
            if (regCalc.price_thb > activeCalc.price_thb) {
              compareAtThb = regCalc.price_thb;
              compareAtUsd = regCalc.price_usd;
            }
          }

          const tiersInput =
            incoming.tier_prices !== undefined
              ? incoming.tier_prices
              : target.tier_prices;
          const wholesaleTiers = calculateWholesaleTiers(
            tiersInput,
            {
              source_currency: cur,
              category: product.category,
              weight_g: target.weight_g,
            },
            rules
          );

          const oldSource = toNumeric(target.source_price);
          const oldThb = toNumeric(target.price_thb);
          const oldUsd = toNumeric(target.price_usd);
          const changed =
            oldSource !== effectiveSource ||
            oldThb !== activeCalc.price_thb ||
            oldUsd !== activeCalc.price_usd ||
            (target.compare_at_thb != null
              ? toNumeric(target.compare_at_thb)
              : null) !== compareAtThb ||
            (incoming.stock_status != null &&
              incoming.stock_status !== target.stock_status);

          if (changed) updatedCount += 1;

          diffs.push({
            sku: target.sku,
            old_source_price: oldSource,
            new_source_price: effectiveSource,
            old_thb: oldThb,
            new_thb: activeCalc.price_thb,
            compare_at_thb: compareAtThb,
            old_usd: oldUsd,
            new_usd: activeCalc.price_usd,
            compare_at_usd: compareAtUsd,
            wholesale_tiers_count: wholesaleTiers?.length ?? 0,
            promo_active: promoActive,
            changed,
          });

          if (!args.dry_run) {
            await db
              .update(schema.productVariants)
              .set({
                source_price: String(effectiveSource),
                source_regular_price: String(regularPrice),
                source_promo_price: promoPrice != null ? String(promoPrice) : null,
                source_currency: cur,
                tier_prices: tiersInput,
                wholesale_tiers_thb: wholesaleTiers,
                compare_at_thb:
                  compareAtThb != null ? String(compareAtThb) : null,
                compare_at_usd:
                  compareAtUsd != null ? String(compareAtUsd) : null,
                price_thb: String(activeCalc.price_thb),
                price_usd: String(activeCalc.price_usd),
                est_margin_pct: String(activeCalc.est_margin_pct),
                stock_status: incoming.stock_status ?? target.stock_status,
              })
              .where(eq(schema.productVariants.id, target.id));
          }
        }

        if (!args.dry_run) {
          const priceRange =
            allSourcePrices.length > 0
              ? Math.min(...allSourcePrices) === Math.max(...allSourcePrices)
                ? `${rangeCurrency} ${Math.min(...allSourcePrices)}`
                : `${rangeCurrency} ${Math.min(...allSourcePrices)} - ${Math.max(...allSourcePrices)}`
              : product.source_price_range;

          await db
            .update(schema.products)
            .set({
              source_price_range: priceRange,
              last_price_synced_at: effectiveNow,
              last_sync_status: args.sync_status ?? "ok",
              updated_at: effectiveNow,
            })
            .where(eq(schema.products.id, product.id));

          safeRevalidatePaths([
            "/",
            "/th",
            "/en",
            `/th/products/${product.slug}`,
            `/en/products/${product.slug}`,
          ]);
        }

        return jsonToolResult({
          product_id: product.id,
          slug: product.slug,
          applied: !args.dry_run,
          updated_variants: updatedCount,
          diffs,
          synced_at: effectiveNow.toISOString(),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to sync prices from source"
        );
      }
    }
  );
}
