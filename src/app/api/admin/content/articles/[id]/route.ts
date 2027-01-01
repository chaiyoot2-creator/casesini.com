import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { getSiteUrl } from "@/lib/env";
import { assertNoInternalLeak } from "@/lib/content/crypto";
import {
  cascadeArticleScheduleChange,
  upsertSocialJobForArticle,
} from "@/lib/content/scheduler";
import { articleLocalizedContentSchema, sourceRefSchema } from "../route";

export const dynamic = "force-dynamic";

const socialJobPatchSchema = z.object({
  platform: z.enum(["facebook_page", "webhook", "line_oa"]),
  enabled: z.boolean().optional(),
  post_format: z.enum(["photo", "link"]).optional(),
  sync_with_article: z.boolean().optional(),
  status: z
    .enum(["draft", "scheduled", "cancelled"])
    .optional(),
  caption: z.string().min(1).max(4000),
  link_url: z.string().url().nullable().optional(),
  image_url: z.string().max(500).nullable().optional(),
  scheduled_at: z.string().datetime().nullable().optional(),
});

const patchArticleSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  article_type: z.enum(["buying_guide", "news_seo"]).optional(),
  category: z
    .enum([
      "mini-pc",
      "edge-ai",
      "local-ai",
      "lab-outlet",
      "ai-companions",
      "ai-robotics",
      "gadgets",
      "phone-cases",
      "accessories",
    ])
    .optional(),
  status: z.enum(["draft", "scheduled", "published", "archived"]).optional(),
  cover_image_url: z.string().max(500).nullable().optional(),
  cover_image_alt_th: z.string().max(240).nullable().optional(),
  cover_image_alt_en: z.string().max(240).nullable().optional(),
  th_content: articleLocalizedContentSchema.optional(),
  en_content: articleLocalizedContentSchema.optional(),
  related_product_slugs: z.array(z.string().max(120)).max(12).optional(),
  related_categories: z.array(z.string().max(40)).max(6).optional(),
  source_references: z.array(sourceRefSchema).max(15).optional(),
  scheduled_at: z.string().datetime().nullable().optional(),
  auto_indexnow: z.boolean().optional(),
  social_jobs: z.array(socialJobPatchSchema).max(4).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const db = await ensureDbReady();
  const [article] = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, id))
    .limit(1);

  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const jobs = await db
    .select()
    .from(schema.socialPublishJobs)
    .where(eq(schema.socialPublishJobs.article_id, id));

  return NextResponse.json({
    article: { ...article, social_jobs: jobs },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;

  try {
    const raw = await request.json();
    const parsed = patchArticleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const db = await ensureDbReady();
    const [existing] = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const d = parsed.data;
    assertNoInternalLeak({
      th: d.th_content,
      en: d.en_content,
      refs: d.source_references,
      jobs: d.social_jobs,
    });

    const nextStatus = d.status ?? existing.status;
    const nextScheduledAt =
      d.scheduled_at !== undefined
        ? d.scheduled_at
          ? new Date(d.scheduled_at)
          : null
        : existing.scheduled_at;

    if (nextStatus === "scheduled" && !nextScheduledAt) {
      return NextResponse.json(
        { error: "scheduled_at is required when status is scheduled" },
        { status: 400 }
      );
    }

    const now = new Date();
    const updates: Partial<typeof schema.articles.$inferInsert> = {
      updated_at: now,
    };

    if (d.slug !== undefined) updates.slug = d.slug;
    if (d.article_type !== undefined) updates.article_type = d.article_type;
    if (d.category !== undefined) updates.category = d.category;
    if (d.status !== undefined) updates.status = d.status;
    if (d.cover_image_url !== undefined) updates.cover_image_url = d.cover_image_url;
    if (d.cover_image_alt_th !== undefined)
      updates.cover_image_alt_th = d.cover_image_alt_th;
    if (d.cover_image_alt_en !== undefined)
      updates.cover_image_alt_en = d.cover_image_alt_en;
    if (d.th_content !== undefined) updates.th_content = d.th_content;
    if (d.en_content !== undefined) updates.en_content = d.en_content;
    if (d.related_product_slugs !== undefined)
      updates.related_product_slugs = d.related_product_slugs;
    if (d.related_categories !== undefined)
      updates.related_categories = d.related_categories;
    if (d.source_references !== undefined)
      updates.source_references = d.source_references;
    if (d.auto_indexnow !== undefined) updates.auto_indexnow = d.auto_indexnow;

    if (nextStatus === "scheduled") {
      updates.scheduled_at = nextScheduledAt;
    } else if (nextStatus === "published") {
      updates.scheduled_at = null;
      updates.published_at = existing.published_at ?? now;
    } else if (d.scheduled_at !== undefined) {
      updates.scheduled_at = nextScheduledAt;
    }

    const [updated] = await db
      .update(schema.articles)
      .set(updates)
      .where(eq(schema.articles.id, id))
      .returning();

    // Upsert explicitly submitted social jobs first
    if (d.social_jobs && d.social_jobs.length > 0) {
      const siteUrl = getSiteUrl();
      for (const jobInput of d.social_jobs) {
        const sync = jobInput.sync_with_article ?? true;
        const jobSched = sync
          ? updated.scheduled_at
          : jobInput.scheduled_at
            ? new Date(jobInput.scheduled_at)
            : null;

        let targetStatus: schema.SocialJobStatus = jobInput.status ?? "draft";
        if (jobInput.enabled === false) {
          targetStatus = "draft";
        } else if (
          jobInput.enabled === true &&
          targetStatus !== "cancelled" &&
          jobSched &&
          (updated.status === "scheduled" || updated.status === "published")
        ) {
          targetStatus = "scheduled";
        }

        await upsertSocialJobForArticle({
          articleId: updated.id,
          platform: jobInput.platform,
          post_format: jobInput.post_format,
          sync_with_article: sync,
          status: targetStatus,
          caption: jobInput.caption,
          link_url:
            jobInput.link_url ?? `${siteUrl}/th/guides/${updated.slug}`,
          image_url:
            jobInput.image_url !== undefined
              ? jobInput.image_url
              : updated.cover_image_url,
          scheduled_at: jobSched,
        });
      }
    }

    // Cascade schedule/revert safety rule
    await cascadeArticleScheduleChange(
      updated.id,
      updated.status,
      updated.scheduled_at
    );

    const jobs = await db
      .select()
      .from(schema.socialPublishJobs)
      .where(eq(schema.socialPublishJobs.article_id, updated.id));

    return NextResponse.json({
      article: { ...updated, social_jobs: jobs },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update article" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const db = await ensureDbReady();
  const [deleted] = await db
    .delete(schema.articles)
    .where(eq(schema.articles.id, id))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id: deleted.id });
}
