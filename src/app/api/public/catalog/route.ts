import { NextResponse } from "next/server";
import {
  getPublishedProductBySlug,
  getPublishedProducts,
  getPublishedProductsByCategory,
} from "@/app/[locale]/_lib/catalog";
import type { PublicProduct } from "@/components/types";
import { getSiteUrl } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isValidCategory } from "@/lib/seo/categories";

export const dynamic = "force-dynamic";

const PUBLIC_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function serializeCatalogProduct(
  p: PublicProduct,
  siteUrl: string,
  maxPriceThb: number | null
) {
  const variants = p.variants
    .filter((v) => v.price_thb > 0)
    .filter((v) => (maxPriceThb !== null ? v.price_thb <= maxPriceThb : true))
    .map((v) => ({
      sku: v.sku,
      name_th: v.name_th,
      name_en: v.name_en,
      price_thb: v.price_thb,
      price_usd: v.price_usd,
      compare_at_thb: v.compare_at_thb ?? null,
      compare_at_usd: v.compare_at_usd ?? null,
      moq: v.moq ?? 1,
      wholesale_tiers: v.tier_prices ?? null,
      stock_status: v.stock_status,
      buy_url_th: `${siteUrl}/th/products/${p.slug}?sku=${encodeURIComponent(v.sku)}`,
      buy_url_en: `${siteUrl}/en/products/${p.slug}?sku=${encodeURIComponent(v.sku)}`,
    }));

  if (variants.length === 0 && maxPriceThb !== null) {
    return null;
  }

  const thbPrices = variants.map((v) => v.price_thb);
  const usdPrices = variants.map((v) => v.price_usd);

  const image = p.images[0]
    ? p.images[0].startsWith("http")
      ? p.images[0]
      : `${siteUrl}${p.images[0].startsWith("/") ? p.images[0] : `/${p.images[0]}`}`
    : null;

  return {
    slug: p.slug,
    category: p.category,
    url_th: `${siteUrl}/th/products/${p.slug}`,
    url_en: `${siteUrl}/en/products/${p.slug}`,
    title_th: p.th_content.title,
    title_en: p.en_content.title,
    intro_th: p.th_content.intro,
    intro_en: p.en_content.intro,
    eta_min_days: p.eta_min_days,
    eta_max_days: p.eta_max_days,
    min_price_thb: thbPrices.length > 0 ? Math.min(...thbPrices) : null,
    max_price_thb: thbPrices.length > 0 ? Math.max(...thbPrices) : null,
    min_price_usd: usdPrices.length > 0 ? Math.min(...usdPrices) : null,
    max_price_usd: usdPrices.length > 0 ? Math.max(...usdPrices) : null,
    specs_th: p.th_content.specs ?? {},
    specs_en: p.en_content.specs ?? {},
    image_url: image,
    variants,
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

/**
 * Strictly public read-only catalog search REST endpoint for AI chat integrations
 * (e.g., NewOaks AI Custom Actions). Never exposes supplier URLs, source prices,
 * supplier SKUs, margins, or China->Thailand transport methods.
 */
export async function GET(request: Request) {
  const rl = checkRateLimit({
    key: `public-catalog:${getClientIp(request)}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      {
        status: 429,
        headers: {
          ...PUBLIC_CORS_HEADERS,
          "Retry-After": String(rl.retryAfterSeconds),
        },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug")?.trim() || "";
  const rawCategory = searchParams.get("category")?.trim().toLowerCase() || "";
  const query = searchParams.get("q")?.trim().toLowerCase() || "";
  const rawMaxPrice = searchParams.get("max_price_thb")?.trim() || "";
  const rawLimit = Number.parseInt(searchParams.get("limit") ?? "5", 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 15)
    : 5;

  let maxPriceThb: number | null = null;
  if (rawMaxPrice) {
    const parsed = Number.parseFloat(rawMaxPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return NextResponse.json(
        { error: "max_price_thb must be a positive number" },
        { status: 400, headers: PUBLIC_CORS_HEADERS }
      );
    }
    maxPriceThb = parsed;
  }

  let sourceProducts: PublicProduct[];
  if (slug) {
    const found = await getPublishedProductBySlug(slug);
    sourceProducts = found ? [found] : [];
  } else if (rawCategory) {
    if (!isValidCategory(rawCategory)) {
      return NextResponse.json(
        { error: `Invalid category: ${rawCategory}` },
        { status: 400, headers: PUBLIC_CORS_HEADERS }
      );
    }
    sourceProducts = await getPublishedProductsByCategory(rawCategory);
  } else {
    sourceProducts = await getPublishedProducts();
  }

  const matched = sourceProducts.filter((p) => {
    if (!query) return true;
    const haystack = [
      p.slug,
      p.category,
      p.th_content?.title ?? "",
      p.en_content?.title ?? "",
      p.th_content?.intro ?? "",
      p.en_content?.intro ?? "",
      ...(p.th_content?.keywords ?? []),
      ...(p.en_content?.keywords ?? []),
      ...p.variants.flatMap((v) => [v.sku, v.name_th, v.name_en]),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  const siteUrl = getSiteUrl();
  const serialized = matched
    .map((p) => serializeCatalogProduct(p, siteUrl, maxPriceThb))
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const page = serialized.slice(0, limit);

  return NextResponse.json(
    {
      store: {
        name: "CASESINI",
        site_url: siteUrl,
        preorder_eta_days: "7-15",
        free_shipping_thb: 2000,
        free_shipping_usd: 60,
        payment_methods: [
          "PromptPay QR",
          "Credit Card (Full & Installment up to 36m)",
          "TrueMoney Wallet",
          "PayPal",
        ],
      },
      total: serialized.length,
      returned: page.length,
      products: page,
    },
    {
      status: 200,
      headers: {
        ...PUBLIC_CORS_HEADERS,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
