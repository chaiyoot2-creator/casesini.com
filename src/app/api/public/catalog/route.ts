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
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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

interface CatalogQueryInput {
  slug?: string;
  category?: string;
  q?: string;
  max_price_thb?: string | number | null;
  limit?: string | number | null;
}

async function handlePublicCatalogQuery(
  input: CatalogQueryInput,
  request: Request,
  wrapEnvelope: boolean
) {
  const rl = checkRateLimit({
    key: `public-catalog:${getClientIp(request)}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    const errBody = wrapEnvelope
      ? {
          Success: false,
          Code: 429,
          Message: "Too many requests. Please try again shortly.",
          Data: null,
          error: "Too many requests. Please try again shortly.",
        }
      : { error: "Too many requests. Please try again shortly." };
    return NextResponse.json(errBody, {
      status: 429,
      headers: {
        ...PUBLIC_CORS_HEADERS,
        "Retry-After": String(rl.retryAfterSeconds),
      },
    });
  }

  const slug = String(input.slug ?? "").trim();
  const rawCategory = String(input.category ?? "").trim().toLowerCase();
  const query = String(input.q ?? "").trim().toLowerCase();
  const rawMaxPrice =
    input.max_price_thb !== undefined && input.max_price_thb !== null
      ? String(input.max_price_thb).trim()
      : "";
  const rawLimit = Number.parseInt(String(input.limit ?? "5"), 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 15)
    : 5;

  let maxPriceThb: number | null = null;
  if (rawMaxPrice) {
    const parsed = Number.parseFloat(rawMaxPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      const errBody = wrapEnvelope
        ? {
            Success: false,
            Code: 400,
            Message: "max_price_thb must be a positive number",
            Data: null,
            error: "max_price_thb must be a positive number",
          }
        : { error: "max_price_thb must be a positive number" };
      return NextResponse.json(errBody, {
        status: 400,
        headers: PUBLIC_CORS_HEADERS,
      });
    }
    maxPriceThb = parsed;
  }

  let sourceProducts: PublicProduct[];
  if (slug) {
    const found = await getPublishedProductBySlug(slug);
    sourceProducts = found ? [found] : [];
  } else if (rawCategory) {
    if (!isValidCategory(rawCategory)) {
      const msg = `Invalid category: ${rawCategory}`;
      const errBody = wrapEnvelope
        ? { Success: false, Code: 400, Message: msg, Data: null, error: msg }
        : { error: msg };
      return NextResponse.json(errBody, {
        status: 400,
        headers: PUBLIC_CORS_HEADERS,
      });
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
  const payload = {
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
  };

  return NextResponse.json(
    wrapEnvelope
      ? {
          Success: true,
          Code: 200,
          Message: "OK",
          Data: payload,
          ...payload,
        }
      : payload,
    {
      status: 200,
      headers: {
        ...PUBLIC_CORS_HEADERS,
        "Cache-Control": wrapEnvelope
          ? "no-store"
          : "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

/**
 * Strictly public read-only catalog search REST endpoint for AI chat integrations
 * (GET for standard clients; POST returning `{ Success, Code, Message, Data }` for NewOaks AI Actions).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return handlePublicCatalogQuery(
    {
      slug: searchParams.get("slug") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      q: searchParams.get("q") ?? undefined,
      max_price_thb: searchParams.get("max_price_thb"),
      limit: searchParams.get("limit"),
    },
    request,
    false
  );
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  return handlePublicCatalogQuery(
    {
      slug: typeof body.slug === "string" ? body.slug : undefined,
      category: typeof body.category === "string" ? body.category : undefined,
      q: typeof body.q === "string" ? body.q : undefined,
      max_price_thb:
        typeof body.max_price_thb === "number" ||
        typeof body.max_price_thb === "string"
          ? body.max_price_thb
          : undefined,
      limit:
        typeof body.limit === "number" || typeof body.limit === "string"
          ? body.limit
          : undefined,
    },
    request,
    true
  );
}
