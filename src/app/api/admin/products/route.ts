import { NextResponse } from "next/server";
import { asc, inArray, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";
import {
  buildAdminProductOrderBy,
  buildAdminProductWhere,
  parseAutoPriceSyncParam,
  type AdminProductSort,
} from "@/lib/admin/product-query";

export const dynamic = "force-dynamic";

const VALID_SORTS = new Set<AdminProductSort>([
  "updated_desc",
  "updated_asc",
  "title_asc",
  "sync_oldest",
  "th_more_expensive_first",
]);

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status")?.trim() || null;
  const category = searchParams.get("category")?.trim() || null;
  const platform = searchParams.get("platform")?.trim() || null;
  const thMarketStatus = searchParams.get("th_market_status")?.trim() || null;
  const query = searchParams.get("query")?.trim() || null;
  const autoPriceSync = parseAutoPriceSyncParam(
    searchParams.get("auto_price_sync")
  );
  const rawSort = (searchParams.get("sort")?.trim() ??
    "updated_desc") as AdminProductSort;
  const sort: AdminProductSort = VALID_SORTS.has(rawSort)
    ? rawSort
    : "updated_desc";

  const hasPageParam =
    searchParams.has("page") || searchParams.has("page_size");
  const pageParam = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const rawPageSize = searchParams.get("page_size") ?? searchParams.get("limit");
  const defaultSize = hasPageParam ? 25 : 100;
  const parsedSize = rawPageSize ? Number.parseInt(rawPageSize, 10) : defaultSize;
  const pageSize = Number.isFinite(parsedSize)
    ? Math.min(Math.max(parsedSize, 1), 200)
    : defaultSize;

  const whereClause = buildAdminProductWhere({
    status,
    category,
    auto_price_sync: autoPriceSync,
    platform,
    th_market_status: thMarketStatus,
    query,
  });

  const db = await ensureDbReady();

  const [[countRow], [summaryRow]] = await Promise.all([
    db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(schema.products)
      .where(whereClause),
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        published: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.status} = 'published')::int`,
        draft: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.status} = 'draft')::int`,
        archived: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.status} = 'archived')::int`,
        sync_enabled: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.auto_price_sync} = true)::int`,
        sync_locked: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.auto_price_sync} = false)::int`,
        th_more_expensive: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.th_market_status} = 'more_expensive')::int`,
        th_cheaper: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.th_market_status} = 'cheaper')::int`,
        th_competitive: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.th_market_status} = 'competitive')::int`,
        th_no_comparable: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.th_market_status} = 'no_comparable')::int`,
        th_unchecked: sql<number>`COUNT(*) FILTER (WHERE ${schema.products.th_market_status} = 'unchecked')::int`,
      })
      .from(schema.products),
  ]);

  const total = Number(countRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = await db
    .select()
    .from(schema.products)
    .where(whereClause)
    .orderBy(...buildAdminProductOrderBy(sort))
    .limit(pageSize)
    .offset(offset);

  const productIds = rows.map((p) => p.id);
  const variants =
    productIds.length > 0
      ? await db
          .select()
          .from(schema.productVariants)
          .where(inArray(schema.productVariants.product_id, productIds))
          .orderBy(asc(schema.productVariants.sort_order))
      : [];

  const variantsByProduct = new Map<string, schema.ProductVariantRow[]>();
  for (const v of variants) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  return NextResponse.json({
    products: rows.map((p) => {
      const pVariants = (variantsByProduct.get(p.id) ?? []).map((v) => ({
        ...v,
        source_price: toNumeric(v.source_price, 0),
        price_thb: toNumeric(v.price_thb, 0),
        price_usd: toNumeric(v.price_usd, 0),
        est_margin_pct: toNumeric(v.est_margin_pct, 0),
        override_thb: v.override_thb != null ? toNumeric(v.override_thb) : null,
        override_usd: v.override_usd != null ? toNumeric(v.override_usd) : null,
      }));
      const minThb =
        pVariants.length > 0
          ? Math.min(...pVariants.map((v) => v.price_thb))
          : 0;
      const maxThb =
        pVariants.length > 0
          ? Math.max(...pVariants.map((v) => v.price_thb))
          : 0;
      const avgMargin =
        pVariants.length > 0
          ? pVariants.reduce((sum, v) => sum + v.est_margin_pct, 0) /
            pVariants.length
          : 0;

      return {
        ...p,
        variant_count: pVariants.length,
        min_price_thb: minThb,
        max_price_thb: maxThb,
        avg_margin_pct: Number(avgMargin.toFixed(2)),
        variants: pVariants,
      };
    }),
    pagination: {
      page: safePage,
      page_size: pageSize,
      total,
      total_pages: totalPages,
      has_prev: safePage > 1,
      has_next: safePage < totalPages,
    },
    summary: {
      total: Number(summaryRow?.total ?? 0),
      published: Number(summaryRow?.published ?? 0),
      draft: Number(summaryRow?.draft ?? 0),
      archived: Number(summaryRow?.archived ?? 0),
      sync_enabled: Number(summaryRow?.sync_enabled ?? 0),
      sync_locked: Number(summaryRow?.sync_locked ?? 0),
      th_more_expensive: Number(summaryRow?.th_more_expensive ?? 0),
      th_cheaper: Number(summaryRow?.th_cheaper ?? 0),
      th_competitive: Number(summaryRow?.th_competitive ?? 0),
      th_no_comparable: Number(summaryRow?.th_no_comparable ?? 0),
      th_unchecked: Number(summaryRow?.th_unchecked ?? 0),
    },
  });
}
