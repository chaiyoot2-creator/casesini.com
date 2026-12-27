import { NextResponse } from "next/server";
import { asc, desc, inArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status")?.trim();
  const category = searchParams.get("category")?.trim();
  const query = searchParams.get("query")?.trim().toLowerCase();
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "100", 10);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), 200)
    : 100;

  const db = await ensureDbReady();
  const allProducts = await db
    .select()
    .from(schema.products)
    .orderBy(desc(schema.products.updated_at));

  const filtered = allProducts
    .filter((p) => {
      if (status && p.status !== status) return false;
      if (category && p.category !== category) return false;
      if (query) {
        const hay = [
          p.slug,
          p.th_content.title,
          p.en_content.title,
          p.source_url ?? "",
          p.source_item_id ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .slice(0, limit);

  const productIds = filtered.map((p) => p.id);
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
    products: filtered.map((p) => ({
      ...p,
      variants: (variantsByProduct.get(p.id) ?? []).map((v) => ({
        ...v,
        source_price: toNumeric(v.source_price, 0),
        price_thb: toNumeric(v.price_thb, 0),
        price_usd: toNumeric(v.price_usd, 0),
        est_margin_pct: toNumeric(v.est_margin_pct, 0),
        override_thb: v.override_thb != null ? toNumeric(v.override_thb) : null,
        override_usd: v.override_usd != null ? toNumeric(v.override_usd) : null,
      })),
    })),
  });
}
