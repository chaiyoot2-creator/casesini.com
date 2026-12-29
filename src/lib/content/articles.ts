import { cache } from "react";
import { and, desc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { BUYING_GUIDES } from "@/lib/seo/guides";
import type { SupportedLocale } from "@/lib/seo/metadata";

export interface PublicArticle {
  id: string;
  slug: string;
  article_type: schema.ArticleType;
  category: schema.ProductCategory;
  cover_image_url: string | null;
  cover_image_alt_th: string | null;
  cover_image_alt_en: string | null;
  th: schema.ArticleLocalizedContent;
  en: schema.ArticleLocalizedContent;
  relatedProductSlugs: string[];
  relatedCategories: string[];
  sourceReferences: schema.ArticleSourceRef[];
  publishedAt: string;
  updatedAt: string;
}

export function rowToPublicArticle(row: schema.ArticleRow): PublicArticle {
  const pubDate = (row.published_at ?? row.created_at).toISOString();
  const updDate = row.updated_at.toISOString();
  return {
    id: row.id,
    slug: row.slug,
    article_type: row.article_type,
    category: row.category,
    cover_image_url: row.cover_image_url ?? null,
    cover_image_alt_th: row.cover_image_alt_th ?? null,
    cover_image_alt_en: row.cover_image_alt_en ?? null,
    th: row.th_content,
    en: row.en_content,
    relatedProductSlugs: Array.isArray(row.related_product_slugs)
      ? row.related_product_slugs
      : [],
    relatedCategories: Array.isArray(row.related_categories)
      ? row.related_categories
      : [],
    sourceReferences: Array.isArray(row.source_references)
      ? row.source_references
      : [],
    publishedAt: pubDate,
    updatedAt: updDate,
  };
}

function staticGuidesFallback(): PublicArticle[] {
  return BUYING_GUIDES.map((g) => ({
    id: `art_seed_${g.slug.slice(0, 48)}`,
    slug: g.slug,
    article_type: "buying_guide",
    category: (g.relatedCategories[0] as schema.ProductCategory) || "mini-pc",
    cover_image_url: null,
    cover_image_alt_th: g.th.title,
    cover_image_alt_en: g.en.title,
    th: g.th,
    en: g.en,
    relatedProductSlugs: g.relatedProductSlugs,
    relatedCategories: g.relatedCategories,
    sourceReferences: [],
    publishedAt: `${g.publishedAt}T00:00:00.000Z`,
    updatedAt: `${g.updatedAt}T00:00:00.000Z`,
  }));
}

export const getPublishedArticles = cache(
  async (category?: string): Promise<PublicArticle[]> => {
    try {
      const db = await ensureDbReady();
      const conditions = [eq(schema.articles.status, "published")];
      if (category && category.trim()) {
        conditions.push(
          eq(schema.articles.category, category.trim() as schema.ProductCategory)
        );
      }
      const rows = await db
        .select()
        .from(schema.articles)
        .where(and(...conditions))
        .orderBy(desc(schema.articles.published_at), desc(schema.articles.created_at));

      return rows.map(rowToPublicArticle);
    } catch (err) {
      console.warn("[content/articles] DB read fallback:", err);
      const fallback = staticGuidesFallback();
      if (category && category.trim()) {
        return fallback.filter(
          (a) =>
            a.category === category.trim() ||
            a.relatedCategories.includes(category.trim())
        );
      }
      return fallback;
    }
  }
);

export const getPublishedArticleBySlug = cache(
  async (slug: string): Promise<PublicArticle | null> => {
    try {
      const db = await ensureDbReady();
      const [row] = await db
        .select()
        .from(schema.articles)
        .where(
          and(
            eq(schema.articles.slug, slug),
            eq(schema.articles.status, "published")
          )
        )
        .limit(1);
      return row ? rowToPublicArticle(row) : null;
    } catch (err) {
      console.warn("[content/articles] DB slug fallback:", err);
      return staticGuidesFallback().find((a) => a.slug === slug) ?? null;
    }
  }
);

export function getArticleLocalizedContent(
  article: PublicArticle,
  locale: SupportedLocale
): schema.ArticleLocalizedContent {
  return locale === "en" ? article.en : article.th;
}

export function getArticleCoverAlt(
  article: PublicArticle,
  locale: SupportedLocale
): string {
  const content = getArticleLocalizedContent(article, locale);
  const alt =
    locale === "en" ? article.cover_image_alt_en : article.cover_image_alt_th;
  return (alt && alt.trim()) || content.title;
}
