import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { assertNoInternalLeak, assertSafeExternalUrl } from "./crypto";
import { resolveWebhookChannel, type ResolvedWebhookChannel } from "./channels";

export interface WebhookPublishResult {
  external_post_id: string;
  external_post_url: string | null;
}

export function signWebhookPayload(rawBody: string, secret: string): string {
  return `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

export async function publishToWebhook(options: {
  job: schema.SocialPublishJobRow;
  article: schema.ArticleRow;
  channel?: ResolvedWebhookChannel;
  fetchImpl?: typeof fetch;
}): Promise<WebhookPublishResult> {
  const fetcher = options.fetchImpl ?? fetch;
  const channel = options.channel ?? (await resolveWebhookChannel());

  if (!channel.is_enabled) {
    throw new Error("Webhook channel is disabled in Admin settings");
  }
  if (!channel.webhook_url) {
    throw new Error("Webhook URL is not configured");
  }

  const safeUrl = assertSafeExternalUrl(channel.webhook_url);
  const siteUrl = getSiteUrl();
  const articleUrl =
    options.job.link_url?.trim() || `${siteUrl}/th/guides/${options.article.slug}`;
  const coverRel =
    options.job.image_url?.trim() || options.article.cover_image_url?.trim() || null;
  const coverAbsolute = coverRel
    ? coverRel.startsWith("http")
      ? coverRel
      : `${siteUrl}${coverRel.startsWith("/") ? coverRel : `/${coverRel}`}`
    : null;

  const payload = {
    event: "article.social_publish",
    timestamp: new Date().toISOString(),
    platform: options.job.platform,
    post_format: options.job.post_format,
    caption: options.job.caption,
    link_url: articleUrl,
    image_url: coverAbsolute,
    article: {
      id: options.article.id,
      slug: options.article.slug,
      category: options.article.category,
      title_th: options.article.th_content.title,
      title_en: options.article.en_content.title,
      meta_description_th: options.article.th_content.metaDescription,
      meta_description_en: options.article.en_content.metaDescription,
      url_th: `${siteUrl}/th/guides/${options.article.slug}`,
      url_en: `${siteUrl}/en/guides/${options.article.slug}`,
    },
  };

  assertNoInternalLeak(payload);

  const rawBody = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "CASESINI-ContentPublisher/1.0",
  };
  if (channel.secret) {
    headers["X-CASESINI-Signature"] = signWebhookPayload(rawBody, channel.secret);
  }

  const res = await fetcher(safeUrl.toString(), {
    method: "POST",
    headers,
    body: rawBody,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Webhook returned HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ""}`
    );
  }

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    post_id?: string;
    post_url?: string;
    url?: string;
  };

  return {
    external_post_id:
      data.post_id ?? data.id ?? `wh_${Date.now().toString(36)}`,
    external_post_url: data.post_url ?? data.url ?? null,
  };
}

export async function testWebhookChannel(
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const channel = await resolveWebhookChannel();
  const db = await ensureDbReady();
  const now = new Date();

  if (!channel.webhook_url) {
    const err = "Webhook URL is not configured";
    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: `error: ${err}` })
      .where(eq(schema.contentChannelSettings.id, "webhook"));
    return { ok: false, error: err };
  }

  try {
    const safeUrl = assertSafeExternalUrl(channel.webhook_url);
    const rawBody = JSON.stringify({
      event: "channel.test",
      timestamp: now.toISOString(),
      source: "CASESINI Content Studio",
    });
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "CASESINI-ContentPublisher/1.0",
    };
    if (channel.secret) {
      headers["X-CASESINI-Signature"] = signWebhookPayload(rawBody, channel.secret);
    }
    const res = await fetchImpl(safeUrl.toString(), {
      method: "POST",
      headers,
      body: rawBody,
    });
    if (!res.ok) {
      const err = `Webhook responded HTTP ${res.status}`;
      await db
        .update(schema.contentChannelSettings)
        .set({ last_tested_at: now, last_test_status: `error: ${err}` })
        .where(eq(schema.contentChannelSettings.id, "webhook"));
      return { ok: false, status: res.status, error: err };
    }

    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: `ok: HTTP ${res.status}` })
      .where(eq(schema.contentChannelSettings.id, "webhook"));
    return { ok: true, status: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: `error: ${msg.slice(0, 200)}` })
      .where(eq(schema.contentChannelSettings.id, "webhook"));
    return { ok: false, error: msg };
  }
}
