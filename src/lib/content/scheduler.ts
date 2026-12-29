import crypto from "node:crypto";
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { pingIndexNow } from "@/lib/seo/indexnow";
import { assertNoInternalLeak, findInternalLeak } from "./crypto";
import { publishToFacebookPage } from "./facebook";
import { publishToWebhook } from "./webhook";

export interface SchedulerRunSummary {
  articles_published: string[];
  indexnow_pinged: string[];
  jobs_published: Array<{
    job_id: string;
    article_id: string;
    platform: string;
    external_post_url: string | null;
  }>;
  jobs_retried: Array<{ job_id: string; attempt_count: number; error: string }>;
  jobs_failed: Array<{ job_id: string; attempt_count: number; error: string }>;
}

/**
 * Cascades article schedule / status changes into pending synced social_publish_jobs:
 * - Rescheduling a scheduled article moves synced pending jobs' scheduled_at in lockstep.
 * - Reverting an article to draft/archived pauses pending scheduled jobs back to draft
 *   (without incrementing attempt_count).
 */
export async function cascadeArticleScheduleChange(
  articleId: string,
  newStatus: schema.ArticleStatus,
  newScheduledAt: Date | null
): Promise<void> {
  const db = await ensureDbReady();
  const now = new Date();

  if (newStatus === "draft" || newStatus === "archived") {
    await db
      .update(schema.socialPublishJobs)
      .set({
        status: "draft",
        updated_at: now,
      })
      .where(
        and(
          eq(schema.socialPublishJobs.article_id, articleId),
          eq(schema.socialPublishJobs.status, "scheduled")
        )
      );
    return;
  }

  if (newStatus === "scheduled" && newScheduledAt) {
    await db
      .update(schema.socialPublishJobs)
      .set({
        scheduled_at: newScheduledAt,
        updated_at: now,
      })
      .where(
        and(
          eq(schema.socialPublishJobs.article_id, articleId),
          eq(schema.socialPublishJobs.sync_with_article, true),
          inArray(schema.socialPublishJobs.status, ["draft", "scheduled"])
        )
      );
  }
}

export async function upsertSocialJobForArticle(input: {
  articleId: string;
  platform: schema.SocialPlatform;
  post_format?: schema.FacebookPostFormat;
  sync_with_article?: boolean;
  status?: schema.SocialJobStatus;
  caption: string;
  link_url?: string | null;
  image_url?: string | null;
  scheduled_at?: Date | null;
  force_republish?: boolean;
}): Promise<schema.SocialPublishJobRow> {
  assertNoInternalLeak({ caption: input.caption, link_url: input.link_url });
  const db = await ensureDbReady();
  const now = new Date();

  const [existing] = await db
    .select()
    .from(schema.socialPublishJobs)
    .where(
      and(
        eq(schema.socialPublishJobs.article_id, input.articleId),
        eq(schema.socialPublishJobs.platform, input.platform)
      )
    )
    .limit(1);

  if (existing) {
    // Prevent double-posting: never revert an already-published job back to draft/scheduled
    if (existing.status === "published" && !input.force_republish) {
      return existing;
    }

    const nextScheduledAt =
      input.scheduled_at !== undefined
        ? input.scheduled_at
        : existing.scheduled_at;
    let nextStatus: schema.SocialJobStatus = input.status ?? existing.status;
    if (nextStatus === "scheduled" && !nextScheduledAt) {
      nextStatus = "draft";
    }

    const [updated] = await db
      .update(schema.socialPublishJobs)
      .set({
        post_format: input.post_format ?? existing.post_format,
        sync_with_article:
          input.sync_with_article !== undefined
            ? input.sync_with_article
            : existing.sync_with_article,
        status: nextStatus,
        caption: input.caption,
        link_url:
          input.link_url !== undefined ? input.link_url : existing.link_url,
        image_url:
          input.image_url !== undefined ? input.image_url : existing.image_url,
        scheduled_at: nextScheduledAt,
        ...(nextStatus === "scheduled" ? { last_error: null } : {}),
        updated_at: now,
      })
      .where(eq(schema.socialPublishJobs.id, existing.id))
      .returning();
    return updated;
  }

  let initialStatus: schema.SocialJobStatus = input.status ?? "draft";
  const initialScheduledAt = input.scheduled_at ?? null;
  if (initialStatus === "scheduled" && !initialScheduledAt) {
    initialStatus = "draft";
  }

  const [created] = await db
    .insert(schema.socialPublishJobs)
    .values({
      id: `job_${crypto.randomBytes(6).toString("hex")}`,
      article_id: input.articleId,
      platform: input.platform,
      post_format: input.post_format ?? "photo",
      sync_with_article: input.sync_with_article ?? true,
      status: initialStatus,
      caption: input.caption,
      link_url: input.link_url ?? null,
      image_url: input.image_url ?? null,
      scheduled_at: initialScheduledAt,
      created_at: now,
      updated_at: now,
    })
    .returning();

  return created;
}

async function executeClaimedSocialJob(
  job: schema.SocialPublishJobRow,
  article: schema.ArticleRow,
  options?: { fetchImpl?: typeof fetch }
): Promise<{
  outcome: "published" | "retried" | "failed";
  external_post_url?: string | null;
  error?: string;
}> {
  const db = await ensureDbReady();
  const now = new Date();

  try {
    let externalId: string;
    let externalUrl: string | null = null;

    if (job.platform === "facebook_page") {
      const res = await publishToFacebookPage({
        job,
        article,
        fetchImpl: options?.fetchImpl,
      });
      externalId = res.external_post_id;
      externalUrl = res.external_post_url;
    } else if (job.platform === "webhook") {
      const res = await publishToWebhook({
        job,
        article,
        fetchImpl: options?.fetchImpl,
      });
      externalId = res.external_post_id;
      externalUrl = res.external_post_url;
    } else {
      throw new Error(`Unsupported social platform: ${job.platform}`);
    }

    await db
      .update(schema.socialPublishJobs)
      .set({
        status: "published",
        published_at: now,
        external_post_id: externalId,
        external_post_url: externalUrl,
        last_error: null,
        updated_at: now,
      })
      .where(eq(schema.socialPublishJobs.id, job.id));

    return { outcome: "published", external_post_url: externalUrl };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Social publish error";
    const truncated = message.slice(0, 400);

    // Non-retriable configuration errors fail immediately; transient errors retry up to 3 attempts
    const isConfigError =
      truncated.includes("disabled") ||
      truncated.includes("not configured") ||
      truncated.includes("Unsupported");

    if (!isConfigError && job.attempt_count < 3) {
      const retryAt = new Date(now.getTime() + 5 * 60 * 1000);
      await db
        .update(schema.socialPublishJobs)
        .set({
          status: "scheduled",
          scheduled_at: retryAt,
          last_error: truncated,
          updated_at: now,
        })
        .where(eq(schema.socialPublishJobs.id, job.id));
      return { outcome: "retried", error: truncated };
    }

    await db
      .update(schema.socialPublishJobs)
      .set({
        status: "failed",
        last_error: truncated,
        updated_at: now,
      })
      .where(eq(schema.socialPublishJobs.id, job.id));
    return { outcome: "failed", error: truncated };
  }
}

/**
 * Publishes an article immediately to the website (+ IndexNow ping), and optionally
 * publishes any pending synced social jobs with isolated error handling.
 */
export async function publishArticleNow(
  articleId: string,
  options?: { publish_social?: boolean; fetchImpl?: typeof fetch }
): Promise<{
  article: schema.ArticleRow;
  indexnow_pinged: boolean;
  social_results: Array<{
    job_id: string;
    platform: string;
    outcome: "published" | "retried" | "failed";
    external_post_url?: string | null;
    error?: string;
  }>;
}> {
  const db = await ensureDbReady();
  const now = new Date();
  const [existing] = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, articleId))
    .limit(1);

  if (!existing) {
    throw new Error("Article not found");
  }

  assertNoInternalLeak({
    th: existing.th_content,
    en: existing.en_content,
  });

  const [publishedArticle] = await db
    .update(schema.articles)
    .set({
      status: "published",
      published_at: existing.published_at ?? now,
      scheduled_at: null,
      updated_at: now,
    })
    .where(eq(schema.articles.id, articleId))
    .returning();

  let indexNowPinged = false;
  if (publishedArticle.auto_indexnow) {
    const siteUrl = getSiteUrl();
    const pingRes = await pingIndexNow([
      `${siteUrl}/th/guides/${publishedArticle.slug}`,
      `${siteUrl}/en/guides/${publishedArticle.slug}`,
    ]).catch(() => ({ ok: false, mode: "error" as const }));
    if (pingRes.ok && pingRes.mode === "live") {
      indexNowPinged = true;
      await db
        .update(schema.articles)
        .set({ indexnow_pinged_at: now })
        .where(eq(schema.articles.id, articleId));
    }
  }

  const socialResults: Array<{
    job_id: string;
    platform: string;
    outcome: "published" | "retried" | "failed";
    external_post_url?: string | null;
    error?: string;
  }> = [];

  if (options?.publish_social) {
    const pendingJobs = await db
      .update(schema.socialPublishJobs)
      .set({
        status: "publishing",
        attempt_count: sql`${schema.socialPublishJobs.attempt_count} + 1`,
        updated_at: now,
      })
      .where(
        and(
          eq(schema.socialPublishJobs.article_id, articleId),
          inArray(schema.socialPublishJobs.status, ["draft", "scheduled", "failed"])
        )
      )
      .returning();

    for (const job of pendingJobs) {
      const outcome = await executeClaimedSocialJob(job, publishedArticle, {
        fetchImpl: options.fetchImpl,
      });
      socialResults.push({
        job_id: job.id,
        platform: job.platform,
        ...outcome,
      });
    }
  }

  return {
    article: publishedArticle,
    indexnow_pinged: indexNowPinged,
    social_results: socialResults,
  };
}

/**
 * Atomic 1-minute scheduler pass:
 * 1) Publishes due scheduled website articles (+ IndexNow ping)
 * 2) Atomically claims due social jobs ONLY for already-published parent articles
 *    so overlapping ticks never double-post and unpublished articles never burn retries.
 */
export async function runScheduledPublisher(options?: {
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<SchedulerRunSummary> {
  const db = await ensureDbReady();
  const now = options?.now ?? new Date();
  const siteUrl = getSiteUrl();

  const summary: SchedulerRunSummary = {
    articles_published: [],
    indexnow_pinged: [],
    jobs_published: [],
    jobs_retried: [],
    jobs_failed: [],
  };

  // Step 0: Reap stale 'publishing' locks (stuck > 5 minutes after a crash/restart)
  const staleCutoff = new Date(now.getTime() - 5 * 60 * 1000);
  const staleJobs = await db
    .select()
    .from(schema.socialPublishJobs)
    .where(
      and(
        eq(schema.socialPublishJobs.status, "publishing"),
        lte(schema.socialPublishJobs.updated_at, staleCutoff)
      )
    );
  for (const stale of staleJobs) {
    if (stale.attempt_count < 3) {
      await db
        .update(schema.socialPublishJobs)
        .set({
          status: stale.scheduled_at ? "scheduled" : "draft",
          last_error: "Recovered from stale publishing lock",
          updated_at: now,
        })
        .where(eq(schema.socialPublishJobs.id, stale.id));
    } else {
      await db
        .update(schema.socialPublishJobs)
        .set({
          status: "failed",
          last_error: "Timed out while publishing",
          updated_at: now,
        })
        .where(eq(schema.socialPublishJobs.id, stale.id));
    }
  }

  // Step 1: Publish due scheduled articles (checking privacy leak guard before publishing)
  const candidateArticles = await db
    .select()
    .from(schema.articles)
    .where(
      and(
        eq(schema.articles.status, "scheduled"),
        lte(schema.articles.scheduled_at, now)
      )
    );

  const dueArticles: schema.ArticleRow[] = [];
  for (const art of candidateArticles) {
    const leakHit = findInternalLeak({
      th: art.th_content,
      en: art.en_content,
      refs: art.source_references,
    });
    if (leakHit) {
      await db
        .update(schema.articles)
        .set({ status: "draft", updated_at: now })
        .where(eq(schema.articles.id, art.id));
      continue;
    }
    const [flipped] = await db
      .update(schema.articles)
      .set({
        status: "published",
        published_at: art.published_at ?? now,
        updated_at: now,
      })
      .where(
        and(eq(schema.articles.id, art.id), eq(schema.articles.status, "scheduled"))
      )
      .returning();
    if (flipped) {
      dueArticles.push(flipped);
    }
  }

  for (const art of dueArticles) {
    summary.articles_published.push(art.slug);
    if (art.auto_indexnow) {
      const ping = await pingIndexNow([
        `${siteUrl}/th/guides/${art.slug}`,
        `${siteUrl}/en/guides/${art.slug}`,
      ]).catch(() => ({ ok: false, mode: "error" as const }));
      if (ping.ok && ping.mode === "live") {
        summary.indexnow_pinged.push(art.slug);
        await db
          .update(schema.articles)
          .set({ indexnow_pinged_at: now })
          .where(eq(schema.articles.id, art.id));
      }
    }
  }

  // Step 2: Find due social jobs whose parent article is strictly PUBLISHED
  const eligibleRows = await db
    .select({
      jobId: schema.socialPublishJobs.id,
    })
    .from(schema.socialPublishJobs)
    .innerJoin(
      schema.articles,
      eq(schema.articles.id, schema.socialPublishJobs.article_id)
    )
    .where(
      and(
        eq(schema.articles.status, "published"),
        eq(schema.socialPublishJobs.status, "scheduled"),
        lte(schema.socialPublishJobs.scheduled_at, now)
      )
    );

  if (eligibleRows.length === 0) {
    return summary;
  }

  const candidateIds = eligibleRows.map((r) => r.jobId);

  // Atomic claim: WHERE status = 'scheduled' prevents duplicate post across overlapping ticks
  const claimedJobs = await db
    .update(schema.socialPublishJobs)
    .set({
      status: "publishing",
      attempt_count: sql`${schema.socialPublishJobs.attempt_count} + 1`,
      updated_at: now,
    })
    .where(
      and(
        inArray(schema.socialPublishJobs.id, candidateIds),
        eq(schema.socialPublishJobs.status, "scheduled")
      )
    )
    .returning();

  for (const job of claimedJobs) {
    const [article] = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, job.article_id))
      .limit(1);

    if (!article || article.status !== "published") {
      // Defensive guard: revert without burning retry if status flipped concurrently
      await db
        .update(schema.socialPublishJobs)
        .set({
          status: "draft",
          attempt_count: Math.max(0, job.attempt_count - 1),
          updated_at: now,
        })
        .where(eq(schema.socialPublishJobs.id, job.id));
      continue;
    }

    const res = await executeClaimedSocialJob(job, article, {
      fetchImpl: options?.fetchImpl,
    });

    if (res.outcome === "published") {
      summary.jobs_published.push({
        job_id: job.id,
        article_id: article.id,
        platform: job.platform,
        external_post_url: res.external_post_url ?? null,
      });
    } else if (res.outcome === "retried") {
      summary.jobs_retried.push({
        job_id: job.id,
        attempt_count: job.attempt_count,
        error: res.error ?? "Retry scheduled",
      });
    } else {
      summary.jobs_failed.push({
        job_id: job.id,
        attempt_count: job.attempt_count,
        error: res.error ?? "Failed",
      });
    }
  }

  return summary;
}
