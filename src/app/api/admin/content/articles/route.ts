import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { getSiteUrl } from "@/lib/env";
import { assertNoInternalLeak } from "@/lib/content/crypto";
import { slugifyArticleTitle } from "@/lib/content/draft-generator";
import { upsertSocialJobForArticle } from "@/lib/content/scheduler";

export const dynamic = "force-dynamic";

const sectionSchema = z.object({
  heading: z.string().min(1).max(200),
  body: z.string().min(1).max(12000),
  bullets: z.array(z.string().max(400)).optional(),
  image_url: z.string().max(500).optional(),
  image_alt: z.string().max(240).optional(),
});

const comparisonRowSchema = z.object({
  spec: z.string().min(1).max(120),
  colA: z.string().min(1).max(300),
  colB: z.string().min(1).max(300),
});

const faqSchema = z.object({
  question: z.string().min(1).max(240),
  answer: z.string().min(1).max(2000),
});

export const articleLocalizedContentSchema = z.object({
  title: z.string().min(2).max(220),
  metaTitle: z.string().min(2).max(120),
  metaDescription: z.string().min(2).max(320),
  tag: z.string().min(1).max(80),
  readingTime: z.string().min(1).max(40),
  directAnswer: z.string().min(2).max(1200),
  keywords: z.array(z.string().max(80)).max(30).optional(),
  comparisonTitle: z.string().max(180).optional(),
  comparisonColA: z.string().max(120).optional(),
  comparisonColB: z.string().max(120).optional(),
  comparisonRows: z.array(comparisonRowSchema).max(20).optional(),
  sections: z.array(sectionSchema).min(1).max(20),
  faqs: z.array(faqSchema).max(15).optional(),
});

export const sourceRefSchema = z.object({
  title: z.string().min(1).max(240),
  url: z
    .string()
    .url()
    .refine(
      (u) => {
        try {
          const p = new URL(u);
          return p.protocol === "http:" || p.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Only http:// and https:// URLs are allowed" }
    ),
  publisher: z.string().min(1).max(120),
  published_at: z.string().optional(),
});

const createArticleSchema = z.object({
  slug: z.string().min(2).max(100).optional(),
  article_type: z.enum(["buying_guide", "news_seo"]).default("news_seo"),
  category: z.enum([
    "mini-pc",
    "edge-ai",
    "local-ai",
    "lab-outlet",
    "ai-companions",
    "ai-robotics",
    "gadgets",
    "phone-cases",
    "accessories",
  ]),
  status: z.enum(["draft", "scheduled", "published", "archived"]).default("draft"),
  cover_image_url: z.string().max(500).nullable().optional(),
  cover_image_alt_th: z.string().max(240).nullable().optional(),
  cover_image_alt_en: z.string().max(240).nullable().optional(),
  th_content: articleLocalizedContentSchema,
  en_content: articleLocalizedContentSchema,
  related_product_slugs: z.array(z.string().max(120)).max(12).default([]),
  related_categories: z.array(z.string().max(40)).max(6).default([]),
  source_references: z.array(sourceRefSchema).max(15).default([]),
  scheduled_at: z.string().datetime().nullable().optional(),
  auto_indexnow: z.boolean().default(true),
  facebook_job: z
    .object({
      enabled: z.boolean().default(false),
      post_format: z.enum(["photo", "link"]).default("photo"),
      sync_with_article: z.boolean().default(true),
      caption: z.string().min(1).max(4000),
      scheduled_at: z.string().datetime().nullable().optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status")?.trim();
  const category = searchParams.get("category")?.trim();

  const db = await ensureDbReady();
  const conditions = [];
  if (status && status !== "all") {
    conditions.push(eq(schema.articles.status, status as schema.ArticleStatus));
  }
  if (category && category !== "all") {
    conditions.push(
      eq(schema.articles.category, category as schema.ProductCategory)
    );
  }

  const [allArticles, filteredArticles, allJobs] = await Promise.all([
    db
      .select({ status: schema.articles.status })
      .from(schema.articles),
    db
      .select()
      .from(schema.articles)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(schema.articles.updated_at), desc(schema.articles.created_at)),
    db.select().from(schema.socialPublishJobs),
  ]);

  const jobsByArticle = new Map<string, schema.SocialPublishJobRow[]>();
  for (const job of allJobs) {
    const arr = jobsByArticle.get(job.article_id) ?? [];
    arr.push(job);
    jobsByArticle.set(job.article_id, arr);
  }

  const counts = {
    total: allArticles.length,
    draft: allArticles.filter((a) => a.status === "draft").length,
    scheduled: allArticles.filter((a) => a.status === "scheduled").length,
    published: allArticles.filter((a) => a.status === "published").length,
    archived: allArticles.filter((a) => a.status === "archived").length,
    social_scheduled: allJobs.filter((j) => j.status === "scheduled").length,
    social_published: allJobs.filter((j) => j.status === "published").length,
    social_failed: allJobs.filter((j) => j.status === "failed").length,
  };

  return NextResponse.json({
    counts,
    articles: filteredArticles.map((art) => ({
      ...art,
      social_jobs: jobsByArticle.get(art.id) ?? [],
    })),
  });
}

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const raw = await request.json();
    const parsed = createArticleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const d = parsed.data;
    assertNoInternalLeak({
      th: d.th_content,
      en: d.en_content,
      refs: d.source_references,
      fb: d.facebook_job?.caption,
    });

    const scheduledAt = d.scheduled_at ? new Date(d.scheduled_at) : null;
    if (d.status === "scheduled" && !scheduledAt) {
      return NextResponse.json(
        { error: "scheduled_at is required when status is scheduled" },
        { status: 400 }
      );
    }

    const db = await ensureDbReady();
    const baseSlug = slugifyArticleTitle(d.slug || d.en_content.title);
    const existing = await db
      .select({ id: schema.articles.id })
      .from(schema.articles)
      .where(eq(schema.articles.slug, baseSlug))
      .limit(1);
    const slug =
      existing.length > 0
        ? `${baseSlug.slice(0, 52)}-${crypto.randomBytes(2).toString("hex")}`
        : baseSlug;

    const now = new Date();
    const [created] = await db
      .insert(schema.articles)
      .values({
        id: `art_${crypto.randomBytes(6).toString("hex")}`,
        slug,
        article_type: d.article_type,
        category: d.category,
        status: d.status,
        cover_image_url: d.cover_image_url ?? null,
        cover_image_alt_th: d.cover_image_alt_th ?? d.th_content.title,
        cover_image_alt_en: d.cover_image_alt_en ?? d.en_content.title,
        th_content: d.th_content,
        en_content: d.en_content,
        related_product_slugs: d.related_product_slugs,
        related_categories:
          d.related_categories.length > 0 ? d.related_categories : [d.category],
        source_references: d.source_references,
        scheduled_at: d.status === "scheduled" ? scheduledAt : null,
        published_at: d.status === "published" ? now : null,
        auto_indexnow: d.auto_indexnow,
        created_by: "admin",
        created_at: now,
        updated_at: now,
      })
      .returning();

    const socialJobs: schema.SocialPublishJobRow[] = [];
    if (d.facebook_job) {
      const siteUrl = getSiteUrl();
      const fbSched = d.facebook_job.sync_with_article
        ? scheduledAt
        : d.facebook_job.scheduled_at
          ? new Date(d.facebook_job.scheduled_at)
          : null;
      const job = await upsertSocialJobForArticle({
        articleId: created.id,
        platform: "facebook_page",
        post_format: d.facebook_job.post_format,
        sync_with_article: d.facebook_job.sync_with_article,
        status:
          d.facebook_job.enabled && fbSched && d.status !== "draft"
            ? "scheduled"
            : "draft",
        caption: d.facebook_job.caption,
        link_url: `${siteUrl}/th/guides/${created.slug}`,
        image_url: created.cover_image_url,
        scheduled_at: fbSched,
      });
      socialJobs.push(job);
    }

    return NextResponse.json(
      { article: { ...created, social_jobs: socialJobs } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create article" },
      { status: 400 }
    );
  }
}
