import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { getSiteUrl } from "@/lib/env";
import { PRODUCT_CATEGORIES } from "@/components/types";
import { getPublishedArticles } from "@/lib/content/articles";
import {
  getIndexNowKey,
  isPublicProductionHost,
  pingIndexNow,
} from "@/lib/seo/indexnow";

export const dynamic = "force-dynamic";

const postSchema = z
  .object({
    urls: z.array(z.string().url()).optional(),
  })
  .optional();

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const siteUrl = getSiteUrl();
  const db = await ensureDbReady();
  const published = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(eq(schema.products.status, "published"));

  const publishedGuides = await getPublishedArticles();
  const indexNowKey = getIndexNowKey();
  return NextResponse.json({
    site_url: siteUrl,
    is_public_host: isPublicProductionHost(siteUrl),
    published_products_count: published.length,
    category_pages_count: PRODUCT_CATEGORIES.length * 2,
    guides_count: publishedGuides.length,
    indexnow_configured: Boolean(indexNowKey),
    google_verification_configured: Boolean(
      process.env.GOOGLE_SITE_VERIFICATION?.trim()
    ),
    bing_verification_configured: Boolean(
      process.env.BING_SITE_VERIFICATION?.trim()
    ),
    endpoints: {
      robots: `${siteUrl}/robots.txt`,
      sitemap: `${siteUrl}/sitemap.xml`,
      llms: `${siteUrl}/llms.txt`,
      llms_full: `${siteUrl}/llms-full.txt`,
      product_feed: `${siteUrl}/feed/products.xml`,
      indexnow_key: `${siteUrl}/indexnow-key.txt`,
    },
  });
}

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = undefined;
  try {
    const text = await request.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  let urls = parsed.data?.urls ?? [];
  if (urls.length === 0) {
    const siteUrl = getSiteUrl();
    const db = await ensureDbReady();
    const published = await db
      .select({ slug: schema.products.slug })
      .from(schema.products)
      .where(eq(schema.products.status, "published"));

    const publishedGuides = await getPublishedArticles();

    urls = [
      `${siteUrl}/th`,
      `${siteUrl}/en`,
      `${siteUrl}/th/products`,
      `${siteUrl}/en/products`,
      `${siteUrl}/th/guides`,
      `${siteUrl}/en/guides`,
      `${siteUrl}/llms.txt`,
      `${siteUrl}/llms-full.txt`,
      ...PRODUCT_CATEGORIES.flatMap((cat) => [
        `${siteUrl}/th/category/${cat}`,
        `${siteUrl}/en/category/${cat}`,
      ]),
      ...publishedGuides.flatMap((g) => [
        `${siteUrl}/th/guides/${g.slug}`,
        `${siteUrl}/en/guides/${g.slug}`,
      ]),
      ...published.flatMap((p) => [
        `${siteUrl}/th/products/${p.slug}`,
        `${siteUrl}/en/products/${p.slug}`,
      ]),
    ];
  }

  const result = await pingIndexNow(urls);
  return NextResponse.json(result, { status: 200 });
}
