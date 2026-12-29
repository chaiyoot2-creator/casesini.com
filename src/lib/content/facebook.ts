import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { resolveSafeMediaPath } from "@/mcp/media";
import { assertNoInternalLeak, safeFetchExternal } from "./crypto";
import { resolveFacebookChannel, type ResolvedFacebookChannel } from "./channels";

const FB_GRAPH_BASE = "https://graph.facebook.com/v22.0";

export interface FacebookPublishResult {
  external_post_id: string;
  external_post_url: string;
}

/**
 * Loads an article image (either local /api/media/products/... or safe external URL)
 * and transcodes WebP/AVIF to JPEG via sharp so Meta Graph API /{pageId}/photos accepts it.
 */
export async function loadImageBufferAsJpegForFacebook(
  imageUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ buffer: Buffer; filename: string; mime: "image/jpeg" | "image/png" }> {
  let rawBuf: Buffer;
  let baseName = "casesini-article";

  const localPrefix = "/api/media/products/";
  if (imageUrl.startsWith(localPrefix)) {
    const relName = path.basename(imageUrl.slice(localPrefix.length));
    if (!relName || relName.includes("..")) {
      throw new Error("Invalid local media path");
    }
    baseName = relName.replace(/\.[^.]+$/, "") || baseName;
    const primaryPath = resolveSafeMediaPath(["products", relName]);
    const fallbackPath = resolveSafeMediaPath([relName]);
    if (!primaryPath) {
      throw new Error("Invalid local media path");
    }
    try {
      rawBuf = await fs.readFile(primaryPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT" && fallbackPath && fallbackPath !== primaryPath) {
        rawBuf = await fs.readFile(fallbackPath);
      } else {
        throw err;
      }
    }
  } else {
    const res = await safeFetchExternal(imageUrl, {
      method: "GET",
      timeoutMs: 12_000,
      fetchImpl,
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch cover image for Facebook: HTTP ${res.status}`);
    }
    rawBuf = Buffer.from(await res.arrayBuffer());
  }

  // Always normalize to high-quality JPEG via sharp (handles WebP, AVIF, PNG, JPEG reliably)
  const jpegBuffer = await sharp(rawBuf)
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  return {
    buffer: jpegBuffer,
    filename: `${baseName}.jpg`,
    mime: "image/jpeg",
  };
}

export async function publishToFacebookPage(options: {
  job: schema.SocialPublishJobRow;
  article: schema.ArticleRow;
  channel?: ResolvedFacebookChannel;
  fetchImpl?: typeof fetch;
}): Promise<FacebookPublishResult> {
  const fetcher = options.fetchImpl ?? fetch;
  const channel = options.channel ?? (await resolveFacebookChannel());

  if (!channel.is_enabled) {
    throw new Error("Facebook Page channel is disabled in Admin settings");
  }
  if (!channel.page_id || !channel.access_token) {
    throw new Error(
      "Facebook Page ID or Page Access Token is not configured"
    );
  }

  const siteUrl = getSiteUrl();
  const articleUrl =
    options.job.link_url?.trim() || `${siteUrl}/th/guides/${options.article.slug}`;
  const rawCaption = options.job.caption.trim();
  assertNoInternalLeak({ caption: rawCaption, link_url: articleUrl });

  const captionWithLink = rawCaption.includes(articleUrl)
    ? rawCaption
    : `${rawCaption}\n\n${articleUrl}`;

  const coverUrl =
    options.job.image_url?.trim() || options.article.cover_image_url?.trim() || null;

  // Format A: Photo post (default — uploads transcoded JPEG multipart via /{pageId}/photos)
  if (options.job.post_format === "photo" && coverUrl) {
    const photo = await loadImageBufferAsJpegForFacebook(coverUrl, fetcher);
    const form = new FormData();
    const blob = new Blob([new Uint8Array(photo.buffer)], { type: photo.mime });
    form.append("source", blob, photo.filename);
    form.append("caption", captionWithLink);
    form.append("published", "true");
    form.append("access_token", channel.access_token);

    const res = await fetcher(
      `${FB_GRAPH_BASE}/${encodeURIComponent(channel.page_id)}/photos`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(15_000),
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      post_id?: string;
      error?: { message?: string; code?: number };
    };

    if (!res.ok || (!data.post_id && !data.id)) {
      throw new Error(
        data.error?.message ||
          `Facebook Graph API photo upload failed (HTTP ${res.status})`
      );
    }

    const postId = data.post_id ?? data.id!;
    return {
      external_post_id: postId,
      external_post_url: `https://www.facebook.com/${postId}`,
    };
  }

  // Format B: Clickable Link Card post via /{pageId}/feed
  const params = new URLSearchParams();
  params.set("message", rawCaption);
  params.set("link", articleUrl);
  params.set("access_token", channel.access_token);

  const res = await fetcher(
    `${FB_GRAPH_BASE}/${encodeURIComponent(channel.page_id)}/feed`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(15_000),
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string; code?: number };
  };

  if (!res.ok || !data.id) {
    throw new Error(
      data.error?.message ||
        `Facebook Graph API feed post failed (HTTP ${res.status})`
    );
  }

  return {
    external_post_id: data.id,
    external_post_url: `https://www.facebook.com/${data.id}`,
  };
}

export async function testFacebookChannel(
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; page_name?: string; page_id?: string; error?: string }> {
  const channel = await resolveFacebookChannel();
  const db = await ensureDbReady();
  const now = new Date();

  if (!channel.page_id || !channel.access_token) {
    const err = "Missing Facebook Page ID or Page Access Token";
    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: `error: ${err}` })
      .where(eq(schema.contentChannelSettings.id, "facebook_page"));
    return { ok: false, error: err };
  }

  try {
    const url = `${FB_GRAPH_BASE}/${encodeURIComponent(channel.page_id)}?fields=id,name&access_token=${encodeURIComponent(channel.access_token)}`;
    const res = await fetchImpl(url, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      const err =
        data.error?.message || `Graph API verification failed (HTTP ${res.status})`;
      await db
        .update(schema.contentChannelSettings)
        .set({ last_tested_at: now, last_test_status: `error: ${err.slice(0, 200)}` })
        .where(eq(schema.contentChannelSettings.id, "facebook_page"));
      return { ok: false, error: err };
    }

    const okMsg = `ok: Connected to ${data.name ?? data.id}`;
    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: okMsg })
      .where(eq(schema.contentChannelSettings.id, "facebook_page"));
    return { ok: true, page_id: data.id, page_name: data.name };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    await db
      .update(schema.contentChannelSettings)
      .set({ last_tested_at: now, last_test_status: `error: ${msg.slice(0, 200)}` })
      .where(eq(schema.contentChannelSettings.id, "facebook_page"));
    return { ok: false, error: msg };
  }
}
