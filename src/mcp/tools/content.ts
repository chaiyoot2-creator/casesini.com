import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { assertNoInternalLeak } from "@/lib/content/crypto";
import { buildDefaultFacebookCaption } from "@/lib/content/draft-generator";
import { fetchNewsFromSources } from "@/lib/content/rss";
import {
  cascadeArticleScheduleChange,
  upsertSocialJobForArticle,
} from "@/lib/content/scheduler";
import {
  errorToolResult,
  generateId,
  jsonToolResult,
  normalizeSlug,
  productCategorySchema,
  safeRevalidatePaths,
} from "@/mcp/helpers";

const articleSectionSchema = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
  bullets: z.array(z.string()).optional(),
  image_url: z.string().optional(),
  image_alt: z.string().optional(),
});

const articleLocalizedSchema = z.object({
  title: z.string().min(2),
  metaTitle: z.string().min(2),
  metaDescription: z.string().min(2),
  tag: z.string().min(1),
  readingTime: z.string().min(1),
  directAnswer: z.string().min(2),
  keywords: z.array(z.string()).optional(),
  comparisonTitle: z.string().optional(),
  comparisonColA: z.string().optional(),
  comparisonColB: z.string().optional(),
  comparisonRows: z
    .array(
      z.object({
        spec: z.string(),
        colA: z.string(),
        colB: z.string(),
      })
    )
    .optional(),
  sections: z.array(articleSectionSchema).min(1),
  faqs: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
      })
    )
    .optional(),
});

const sourceRefSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
  publisher: z.string().min(1),
  published_at: z.string().optional(),
});

export function registerContentTools(server: McpServer): void {
  // 1. content_list_news
  server.registerTool(
    "content_list_news",
    {
      title: "List Trusted News Items",
      description:
        "List recent tech & hardware news items from CASESINI's trusted RSS sources, optionally refreshing feeds first.",
      inputSchema: {
        category: productCategorySchema.optional(),
        status: z.enum(["new", "drafted", "dismissed"]).optional(),
        refresh: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(20),
      },
    },
    async (args) => {
      try {
        let fetchResult = null;
        if (args.refresh) {
          fetchResult = await fetchNewsFromSources({
            category: args.category,
          });
        }
        const db = await ensureDbReady();
        const conditions = [];
        if (args.category) {
          conditions.push(eq(schema.newsItems.category, args.category));
        }
        if (args.status) {
          conditions.push(eq(schema.newsItems.status, args.status));
        }
        const items = await db
          .select()
          .from(schema.newsItems)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(
            desc(schema.newsItems.published_at),
            desc(schema.newsItems.fetched_at)
          )
          .limit(args.limit);

        return jsonToolResult({
          refreshed: fetchResult,
          count: items.length,
          items,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to list news"
        );
      }
    }
  );

  // 2. content_create_article_draft
  server.registerTool(
    "content_create_article_draft",
    {
      title: "Create Bilingual SEO Article Draft",
      description:
        "Create a bilingual TH/EN SEO/GEO article DRAFT with cover/section images, Alt text, source citations, related product slugs, and optional pre-filled Facebook Page draft caption.",
      inputSchema: {
        slug: z.string().min(3).max(100),
        category: productCategorySchema,
        article_type: z.enum(["news_seo", "buying_guide"]).default("news_seo"),
        cover_image_url: z.string().optional().nullable(),
        cover_image_alt_th: z.string().optional().nullable(),
        cover_image_alt_en: z.string().optional().nullable(),
        th_content: articleLocalizedSchema,
        en_content: articleLocalizedSchema,
        related_product_slugs: z.array(z.string()).default([]),
        related_categories: z.array(z.string()).default([]),
        source_references: z.array(sourceRefSchema).default([]),
        facebook_caption: z.string().optional(),
        facebook_post_format: z.enum(["photo", "link"]).default("photo"),
        news_item_id: z.string().optional(),
      },
    },
    async (args) => {
      try {
        assertNoInternalLeak({
          th: args.th_content,
          en: args.en_content,
          facebook_caption: args.facebook_caption,
        });

        const db = await ensureDbReady();
        const cleanSlug = normalizeSlug(args.slug);
        if (!cleanSlug) {
          return errorToolResult("Invalid slug");
        }

        const existing = await db
          .select({ id: schema.articles.id, slug: schema.articles.slug })
          .from(schema.articles)
          .where(eq(schema.articles.slug, cleanSlug))
          .limit(1);

        if (existing.length > 0) {
          return jsonToolResult({
            is_duplicate: true,
            existing_article_id: existing[0].id,
            slug: existing[0].slug,
            message:
              "An article with this slug already exists. Use content_update_article or pick a new slug.",
          });
        }

        const now = new Date();
        const [article] = await db
          .insert(schema.articles)
          .values({
            id: generateId("art"),
            slug: cleanSlug,
            article_type: args.article_type,
            category: args.category,
            status: "draft",
            cover_image_url: args.cover_image_url ?? null,
            cover_image_alt_th: args.cover_image_alt_th ?? args.th_content.title,
            cover_image_alt_en: args.cover_image_alt_en ?? args.en_content.title,
            th_content: args.th_content,
            en_content: args.en_content,
            related_product_slugs: args.related_product_slugs,
            related_categories:
              args.related_categories.length > 0
                ? args.related_categories
                : [args.category],
            source_references: args.source_references,
            scheduled_at: null,
            published_at: null,
            auto_indexnow: true,
            created_by: "mcp_skill",
            created_at: now,
            updated_at: now,
          })
          .returning();

        const siteUrl = getSiteUrl();
        const caption =
          args.facebook_caption?.trim() ||
          buildDefaultFacebookCaption({
            titleTh: args.th_content.title,
            directAnswerTh: args.th_content.directAnswer,
            slug: cleanSlug,
          });

        const fbJob = await upsertSocialJobForArticle({
          articleId: article.id,
          platform: "facebook_page",
          post_format: args.facebook_post_format,
          sync_with_article: true,
          status: "draft",
          caption,
          link_url: `${siteUrl}/th/guides/${cleanSlug}`,
          image_url: article.cover_image_url,
          scheduled_at: null,
        });

        if (args.news_item_id) {
          await db
            .update(schema.newsItems)
            .set({ status: "drafted", article_id: article.id })
            .where(eq(schema.newsItems.id, args.news_item_id));
        }

        return jsonToolResult({
          created: true,
          article_id: article.id,
          slug: article.slug,
          status: article.status,
          admin_review_url: `${siteUrl}/th/admin?tab=content`,
          preview_url_th: `${siteUrl}/th/guides/${article.slug}`,
          preview_url_en: `${siteUrl}/en/guides/${article.slug}`,
          facebook_job_id: fbJob.id,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to create article draft"
        );
      }
    }
  );

  // 3. content_update_article
  server.registerTool(
    "content_update_article",
    {
      title: "Update Article Draft or Published Copy",
      description:
        "Update bilingual content, cover image, Alt SEO, related product slugs, or Facebook caption for an existing article.",
      inputSchema: {
        article_id: z.string().min(1),
        cover_image_url: z.string().optional().nullable(),
        cover_image_alt_th: z.string().optional().nullable(),
        cover_image_alt_en: z.string().optional().nullable(),
        th_content: articleLocalizedSchema.optional(),
        en_content: articleLocalizedSchema.optional(),
        related_product_slugs: z.array(z.string()).optional(),
        source_references: z.array(sourceRefSchema).optional(),
        facebook_caption: z.string().optional(),
        facebook_post_format: z.enum(["photo", "link"]).optional(),
      },
    },
    async (args) => {
      try {
        assertNoInternalLeak({
          th: args.th_content,
          en: args.en_content,
          fb: args.facebook_caption,
        });

        const db = await ensureDbReady();
        const [existing] = await db
          .select()
          .from(schema.articles)
          .where(eq(schema.articles.id, args.article_id))
          .limit(1);

        if (!existing) {
          return errorToolResult("Article not found");
        }

        const updates: Partial<typeof schema.articles.$inferInsert> = {
          updated_at: new Date(),
        };
        if (args.cover_image_url !== undefined)
          updates.cover_image_url = args.cover_image_url;
        if (args.cover_image_alt_th !== undefined)
          updates.cover_image_alt_th = args.cover_image_alt_th;
        if (args.cover_image_alt_en !== undefined)
          updates.cover_image_alt_en = args.cover_image_alt_en;
        if (args.th_content !== undefined) updates.th_content = args.th_content;
        if (args.en_content !== undefined) updates.en_content = args.en_content;
        if (args.related_product_slugs !== undefined)
          updates.related_product_slugs = args.related_product_slugs;
        if (args.source_references !== undefined)
          updates.source_references = args.source_references;

        const [updated] = await db
          .update(schema.articles)
          .set(updates)
          .where(eq(schema.articles.id, args.article_id))
          .returning();

        if (args.facebook_caption || args.facebook_post_format) {
          const siteUrl = getSiteUrl();
          await upsertSocialJobForArticle({
            articleId: updated.id,
            platform: "facebook_page",
            post_format: args.facebook_post_format,
            caption:
              args.facebook_caption ??
              buildDefaultFacebookCaption({
                titleTh: updated.th_content.title,
                directAnswerTh: updated.th_content.directAnswer,
                slug: updated.slug,
              }),
            link_url: `${siteUrl}/th/guides/${updated.slug}`,
            image_url: updated.cover_image_url,
          });
        }

        safeRevalidatePaths([
          "/th/guides",
          "/en/guides",
          `/th/guides/${updated.slug}`,
          `/en/guides/${updated.slug}`,
        ]);

        return jsonToolResult({
          updated: true,
          article_id: updated.id,
          slug: updated.slug,
          status: updated.status,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to update article"
        );
      }
    }
  );

  // 4. content_list_articles
  server.registerTool(
    "content_list_articles",
    {
      title: "List Articles and Social Schedule Status",
      description:
        "List CASESINI articles filtered by status or category along with their scheduled Facebook/Webhook publishing status.",
      inputSchema: {
        status: z.enum(["draft", "scheduled", "published", "archived"]).optional(),
        category: productCategorySchema.optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
    },
    async (args) => {
      try {
        const db = await ensureDbReady();
        const conditions = [];
        if (args.status) {
          conditions.push(eq(schema.articles.status, args.status));
        }
        if (args.category) {
          conditions.push(eq(schema.articles.category, args.category));
        }
        const [arts, jobs] = await Promise.all([
          db
            .select()
            .from(schema.articles)
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(schema.articles.updated_at))
            .limit(args.limit),
          db.select().from(schema.socialPublishJobs),
        ]);

        const byArticle = new Map<string, schema.SocialPublishJobRow[]>();
        for (const j of jobs) {
          const list = byArticle.get(j.article_id) ?? [];
          list.push(j);
          byArticle.set(j.article_id, list);
        }

        return jsonToolResult({
          count: arts.length,
          articles: arts.map((a) => ({
            id: a.id,
            slug: a.slug,
            category: a.category,
            status: a.status,
            title_th: a.th_content.title,
            title_en: a.en_content.title,
            cover_image_url: a.cover_image_url,
            scheduled_at: a.scheduled_at,
            published_at: a.published_at,
            social_jobs: (byArticle.get(a.id) ?? []).map((j) => ({
              id: j.id,
              platform: j.platform,
              post_format: j.post_format,
              status: j.status,
              scheduled_at: j.scheduled_at,
              external_post_url: j.external_post_url,
              last_error: j.last_error,
            })),
          })),
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to list articles"
        );
      }
    }
  );

  // 5. content_schedule_publish
  server.registerTool(
    "content_schedule_publish",
    {
      title: "Schedule Article and Social Publishing",
      description:
        "Schedule an article for auto-publishing to casesini.com/guides and optionally schedule its Facebook Page or Webhook post (ONLY call after explicit Admin approval).",
      inputSchema: {
        article_id: z.string().min(1),
        website_scheduled_at: z.string().datetime(),
        facebook_enabled: z.boolean().default(true),
        facebook_post_format: z.enum(["photo", "link"]).default("photo"),
        facebook_caption: z.string().optional(),
        facebook_scheduled_at: z.string().datetime().optional(),
      },
    },
    async (args) => {
      try {
        if (args.facebook_caption) assertNoInternalLeak(args.facebook_caption);
        const db = await ensureDbReady();
        const [existing] = await db
          .select()
          .from(schema.articles)
          .where(eq(schema.articles.id, args.article_id))
          .limit(1);

        if (!existing) {
          return errorToolResult("Article not found");
        }

        const webDate = new Date(args.website_scheduled_at);
        const [updated] = await db
          .update(schema.articles)
          .set({
            status: existing.status === "published" ? "published" : "scheduled",
            scheduled_at: existing.status === "published" ? null : webDate,
            updated_at: new Date(),
          })
          .where(eq(schema.articles.id, args.article_id))
          .returning();

        let fbJob = null;
        if (args.facebook_enabled) {
          const siteUrl = getSiteUrl();
          const fbDate = args.facebook_scheduled_at
            ? new Date(args.facebook_scheduled_at)
            : webDate;
          fbJob = await upsertSocialJobForArticle({
            articleId: updated.id,
            platform: "facebook_page",
            post_format: args.facebook_post_format,
            sync_with_article: !args.facebook_scheduled_at,
            status: "scheduled",
            caption:
              args.facebook_caption ??
              buildDefaultFacebookCaption({
                titleTh: updated.th_content.title,
                directAnswerTh: updated.th_content.directAnswer,
                slug: updated.slug,
              }),
            link_url: `${siteUrl}/th/guides/${updated.slug}`,
            image_url: updated.cover_image_url,
            scheduled_at: fbDate,
          });
        } else {
          await cascadeArticleScheduleChange(
            updated.id,
            updated.status,
            updated.scheduled_at
          );
        }

        return jsonToolResult({
          scheduled: true,
          article_id: updated.id,
          article_status: updated.status,
          website_scheduled_at: updated.scheduled_at,
          facebook_job: fbJob
            ? {
                id: fbJob.id,
                status: fbJob.status,
                post_format: fbJob.post_format,
                scheduled_at: fbJob.scheduled_at,
              }
            : null,
        });
      } catch (err) {
        return errorToolResult(
          err instanceof Error ? err.message : "Failed to schedule publish"
        );
      }
    }
  );
}
