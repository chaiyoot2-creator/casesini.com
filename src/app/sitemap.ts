import type { MetadataRoute } from "next";
import { desc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { VISIBLE_PRODUCT_CATEGORIES } from "@/components/types";
import { getPublishedArticles } from "@/lib/content/articles";

export const dynamic = "force-dynamic";

function buildAlternateLanguages(siteUrl: string, suffix: string) {
  return {
    th: `${siteUrl}/th${suffix}`,
    en: `${siteUrl}/en${suffix}`,
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];
  const publishedGuides = await getPublishedArticles();

  // 1. Core storefront pages (TH + EN)
  for (const locale of ["th", "en"] as const) {
    entries.push(
      {
        url: `${siteUrl}/${locale}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: locale === "th" ? 1.0 : 0.95,
        alternates: { languages: buildAlternateLanguages(siteUrl, "") },
      },
      {
        url: `${siteUrl}/${locale}/products`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.9,
        alternates: { languages: buildAlternateLanguages(siteUrl, "/products") },
      },
      {
        url: `${siteUrl}/${locale}/guides`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.85,
        alternates: { languages: buildAlternateLanguages(siteUrl, "/guides") },
      },
      {
        url: `${siteUrl}/${locale}/about`,
        lastModified: now,
        changeFrequency: "monthly",
        priority: 0.7,
        alternates: { languages: buildAlternateLanguages(siteUrl, "/about") },
      },
      {
        url: `${siteUrl}/${locale}/contact`,
        lastModified: now,
        changeFrequency: "monthly",
        priority: 0.7,
        alternates: { languages: buildAlternateLanguages(siteUrl, "/contact") },
      }
    );

    // 2. Clean SEO Category Landing Pages
    for (const cat of VISIBLE_PRODUCT_CATEGORIES) {
      entries.push({
        url: `${siteUrl}/${locale}/category/${cat}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.85,
        alternates: {
          languages: buildAlternateLanguages(siteUrl, `/category/${cat}`),
        },
      });
    }

    // 3. Published Buying Guides & News SEO Articles
    for (const guide of publishedGuides) {
      entries.push({
        url: `${siteUrl}/${locale}/guides/${guide.slug}`,
        lastModified: new Date(guide.updatedAt),
        changeFrequency: "weekly",
        priority: 0.8,
        alternates: {
          languages: buildAlternateLanguages(siteUrl, `/guides/${guide.slug}`),
        },
      });
    }
  }

  // 4. Published Products from DB (never drafts or archived)
  try {
    const db = await ensureDbReady();
    const publishedProducts = await db
      .select({
        slug: schema.products.slug,
        updated_at: schema.products.updated_at,
      })
      .from(schema.products)
      .where(eq(schema.products.status, "published"))
      .orderBy(desc(schema.products.updated_at));

    for (const p of publishedProducts) {
      for (const locale of ["th", "en"] as const) {
        entries.push({
          url: `${siteUrl}/${locale}/products/${p.slug}`,
          lastModified: p.updated_at ?? now,
          changeFrequency: "daily",
          priority: 0.9,
          alternates: {
            languages: buildAlternateLanguages(siteUrl, `/products/${p.slug}`),
          },
        });
      }
    }
  } catch (err) {
    console.warn("[sitemap] Failed to load published products:", err);
  }

  return entries;
}
