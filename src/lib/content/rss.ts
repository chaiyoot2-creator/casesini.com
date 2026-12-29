import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { assertSafeExternalUrl, safeFetchExternal } from "./crypto";

export interface ParsedFeedEntry {
  title: string;
  url: string;
  summary: string | null;
  image_url: string | null;
  published_at: Date | null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTagContent(block: string, tagNames: string[]): string | null {
  for (const tag of tagNames) {
    const escaped = tag.replace(":", "\\:");
    const re = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      "i"
    );
    const m = block.match(re);
    if (m && m[1]?.trim()) {
      return m[1].trim();
    }
  }
  return null;
}

function extractAtomLink(block: string): string | null {
  // Prefer rel="alternate", fallback to first href
  const altMatch = block.match(
    /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i
  ) ?? block.match(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i
  );
  if (altMatch?.[1]) return decodeHtmlEntities(altMatch[1].trim());

  const anyHref = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (anyHref?.[1]) return decodeHtmlEntities(anyHref[1].trim());
  return null;
}

function extractFeedImage(block: string): string | null {
  const mediaMatch =
    block.match(/<media:(?:content|thumbnail)\b[^>]*url=["']([^"']+)["']/i) ??
    block.match(
      /<enclosure\b[^>]*type=["']image\/[^"']+["'][^>]*url=["']([^"']+)["']/i
    ) ??
    block.match(
      /<enclosure\b[^>]*url=["']([^"']+)["'][^>]*type=["']image\/[^"']+["']/i
    ) ??
    block.match(/<img\b[^>]*src=["'](https?:\/\/[^"']+)["']/i);
  if (!mediaMatch?.[1]) return null;
  const candidate = decodeHtmlEntities(mediaMatch[1].trim());
  try {
    assertSafeExternalUrl(candidate);
    return candidate;
  } catch {
    return null;
  }
}

export function canonicalizeNewsUrl(rawUrl: string): string {
  const parsed = assertSafeExternalUrl(rawUrl);
  // Strip common tracking query params for clean deduplication
  const dropPrefixes = ["utm_", "fbclid", "gclid", "mc_cid", "mc_eid", "ref"];
  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (dropPrefixes.some((p) => lower === p || lower.startsWith(p))) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = "";
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Lightweight zero-dependency RSS 2.0 + Atom feed parser.
 */
export function parseFeedXml(xml: string, maxItems = 15): ParsedFeedEntry[] {
  const entries: ParsedFeedEntry[] = [];
  const isAtom = /<feed\b[^>]*>/i.test(xml) && !/<rss\b/i.test(xml);
  const itemRegex = isAtom
    ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
    : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null && entries.length < maxItems) {
    const block = match[1];
    const rawTitle = extractTagContent(block, ["title"]);
    const rawLink = isAtom
      ? extractAtomLink(block) ?? extractTagContent(block, ["id"])
      : extractTagContent(block, ["link", "guid"]);

    if (!rawTitle || !rawLink) continue;

    let cleanUrl: string;
    try {
      cleanUrl = canonicalizeNewsUrl(stripHtmlTags(rawLink));
    } catch {
      continue;
    }

    const title = stripHtmlTags(rawTitle).slice(0, 240);
    if (!title) continue;

    const rawDesc = extractTagContent(block, [
      "description",
      "summary",
      "content:encoded",
      "content",
    ]);
    const summary = rawDesc ? stripHtmlTags(rawDesc).slice(0, 500) : null;

    const rawDate = extractTagContent(block, [
      "pubDate",
      "published",
      "updated",
      "dc:date",
    ]);
    let publishedAt: Date | null = null;
    if (rawDate) {
      const parsedDate = new Date(stripHtmlTags(rawDate));
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate;
      }
    }

    entries.push({
      title,
      url: cleanUrl,
      summary,
      image_url: extractFeedImage(block),
      published_at: publishedAt,
    });
  }

  return entries;
}

export interface FetchNewsResult {
  sources_checked: number;
  items_inserted: number;
  errors: Array<{ source_id: string; name: string; error: string }>;
}

export async function fetchNewsFromSources(options?: {
  category?: schema.ProductCategory;
  sourceId?: string;
  maxPerSource?: number;
  fetchImpl?: typeof fetch;
}): Promise<FetchNewsResult> {
  const db = await ensureDbReady();
  const fetcher = options?.fetchImpl ?? fetch;
  const maxPerSource = Math.min(Math.max(options?.maxPerSource ?? 8, 1), 25);

  const conditions = [eq(schema.newsSources.is_enabled, true)];
  if (options?.category) {
    conditions.push(eq(schema.newsSources.category, options.category));
  }
  if (options?.sourceId) {
    conditions.push(eq(schema.newsSources.id, options.sourceId));
  }

  const sources = await db
    .select()
    .from(schema.newsSources)
    .where(and(...conditions));

  let inserted = 0;
  const errors: Array<{ source_id: string; name: string; error: string }> = [];

  for (const src of sources) {
    const now = new Date();
    try {
      assertSafeExternalUrl(src.feed_url);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      let xml = "";
      try {
        const res = await safeFetchExternal(src.feed_url, {
          method: "GET",
          headers: {
            "User-Agent": "CASESINI-NewsRadar/1.0 (+https://casesini.com)",
            Accept:
              "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1",
          },
          signal: controller.signal,
          fetchImpl: fetcher,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const buf = await res.text();
        xml = buf.slice(0, 1_500_000);
      } finally {
        clearTimeout(timer);
      }

      const parsed = parseFeedXml(xml, maxPerSource);
      for (const entry of parsed) {
        const id = `news_${crypto
          .createHash("sha256")
          .update(entry.url)
          .digest("hex")
          .slice(0, 16)}`;

        const rows = await db
          .insert(schema.newsItems)
          .values({
            id,
            source_id: src.id,
            source_name: src.name,
            category: src.category,
            title: entry.title,
            url: entry.url,
            summary: entry.summary,
            image_url: entry.image_url,
            published_at: entry.published_at ?? now,
            status: "new",
            fetched_at: now,
          })
          .onConflictDoNothing({ target: schema.newsItems.url })
          .returning();

        if (rows.length > 0) {
          inserted += 1;
        }
      }

      await db
        .update(schema.newsSources)
        .set({ last_fetched_at: now, last_error: null })
        .where(eq(schema.newsSources.id, src.id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch feed";
      errors.push({ source_id: src.id, name: src.name, error: msg });
      await db
        .update(schema.newsSources)
        .set({ last_fetched_at: now, last_error: msg.slice(0, 300) })
        .where(eq(schema.newsSources.id, src.id));
    }
  }

  return {
    sources_checked: sources.length,
    items_inserted: inserted,
    errors,
  };
}

export interface ExtractedSourceArticle {
  og_image_url: string | null;
  meta_description: string | null;
  paragraphs: string[];
  full_excerpt: string | null;
}

function extractMetaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m =
      html.match(
        new RegExp(
          `<meta\\b[^>]*(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`,
          "i"
        )
      ) ??
      html.match(
        new RegExp(
          `<meta\\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']${escaped}["'][^>]*>`,
          "i"
        )
      );
    if (m?.[1]?.trim()) {
      return decodeHtmlEntities(m[1].trim());
    }
  }
  return null;
}

/**
 * Best-effort SSRF-guarded extraction of og:image, meta description, and clean
 * readable paragraphs from the public source article page (never bypasses paywalls).
 */
export async function fetchSafeArticleDetails(
  rawUrl: string,
  maxChars = 5000,
  fetchImpl: typeof fetch = fetch
): Promise<ExtractedSourceArticle> {
  const empty: ExtractedSourceArticle = {
    og_image_url: null,
    meta_description: null,
    paragraphs: [],
    full_excerpt: null,
  };
  try {
    assertSafeExternalUrl(rawUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    try {
      const res = await safeFetchExternal(rawUrl, {
        headers: {
          "User-Agent": "CASESINI-NewsRadar/1.0 (+https://casesini.com)",
          Accept: "text/html,text/plain;q=0.9",
        },
        signal: controller.signal,
        fetchImpl,
      });
      if (!res.ok) return empty;
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("text/")) return empty;

      const html = (await res.text()).slice(0, 500_000);

      let ogImg = extractMetaContent(html, [
        "og:image",
        "og:image:secure_url",
        "twitter:image",
        "twitter:image:src",
      ]);
      if (ogImg) {
        try {
          ogImg = new URL(ogImg, rawUrl).toString();
          assertSafeExternalUrl(ogImg);
        } catch {
          ogImg = null;
        }
      }

      const metaDesc = extractMetaContent(html, [
        "og:description",
        "description",
        "twitter:description",
      ]);

      const container =
        html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
        html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
        html;

      const paragraphs: string[] = [];
      const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
      let match: RegExpExecArray | null;
      let totalChars = 0;

      while ((match = pRegex.exec(container)) !== null && totalChars < maxChars) {
        const text = stripHtmlTags(match[1]);
        if (text.length < 45) continue;
        if (
          /^(subscribe|sign up|cookie|privacy policy|read more|advertisement|share this)/i.test(
            text
          )
        ) {
          continue;
        }
        paragraphs.push(text);
        totalChars += text.length;
        if (paragraphs.length >= 12) break;
      }

      const fullExcerpt =
        paragraphs.length > 0
          ? paragraphs.join("\n\n").slice(0, maxChars)
          : stripHtmlTags(container).slice(0, maxChars) || null;

      return {
        og_image_url: ogImg,
        meta_description: metaDesc ? metaDesc.slice(0, 320) : null,
        paragraphs,
        full_excerpt: fullExcerpt && fullExcerpt.length >= 100 ? fullExcerpt : null,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return empty;
  }
}

export async function fetchSafePlainTextExcerpt(
  rawUrl: string,
  maxChars = 4000,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  const details = await fetchSafeArticleDetails(rawUrl, maxChars, fetchImpl);
  return details.full_excerpt;
}
