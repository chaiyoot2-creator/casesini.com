import { getSiteUrl } from "@/lib/env";
import type { ProductCategory } from "@/db/schema";

export interface IndexNowResult {
  ok: boolean;
  mode: "live" | "unconfigured" | "skipped_local" | "error";
  status?: number;
  submitted_count: number;
  urls: string[];
  message: string;
}

export function getIndexNowKey(): string | null {
  const key = process.env.INDEXNOW_API_KEY?.trim();
  return key && key.length >= 8 ? key : null;
}

export function isPublicProductionHost(siteUrl: string): boolean {
  try {
    const parsed = new URL(siteUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      !host.endsWith(".local") &&
      (parsed.protocol === "https:" || parsed.protocol === "http:")
    );
  } catch {
    return false;
  }
}

export function buildProductIndexUrls(
  slug: string,
  category?: ProductCategory | string
): string[] {
  const siteUrl = getSiteUrl();
  const urls = [
    `${siteUrl}/th/products/${slug}`,
    `${siteUrl}/en/products/${slug}`,
    `${siteUrl}/th/products`,
    `${siteUrl}/en/products`,
    `${siteUrl}/th`,
    `${siteUrl}/en`,
    `${siteUrl}/llms.txt`,
    `${siteUrl}/llms-full.txt`,
  ];
  if (category) {
    urls.push(
      `${siteUrl}/th/category/${category}`,
      `${siteUrl}/en/category/${category}`
    );
  }
  return Array.from(new Set(urls));
}

export async function pingIndexNow(urls: string[]): Promise<IndexNowResult> {
  const uniqueUrls = Array.from(
    new Set(urls.map((u) => u.trim()).filter(Boolean))
  ).slice(0, 10000);

  if (uniqueUrls.length === 0) {
    return {
      ok: true,
      mode: "skipped_local",
      submitted_count: 0,
      urls: [],
      message: "No URLs to submit",
    };
  }

  const key = getIndexNowKey();
  if (!key) {
    return {
      ok: false,
      mode: "unconfigured",
      submitted_count: 0,
      urls: uniqueUrls,
      message: "INDEXNOW_API_KEY is not configured in environment variables",
    };
  }

  const siteUrl = getSiteUrl();
  if (!isPublicProductionHost(siteUrl)) {
    return {
      ok: true,
      mode: "skipped_local",
      submitted_count: 0,
      urls: uniqueUrls,
      message: `Skipped live IndexNow ping on non-public host (${siteUrl})`,
    };
  }

  try {
    const host = new URL(siteUrl).host;
    const keyLocation = `${siteUrl}/indexnow-key.txt`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch("https://api.indexnow.org/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host,
          key,
          keyLocation,
          urlList: uniqueUrls,
        }),
        signal: controller.signal,
      });

      const ok = res.status === 200 || res.status === 202;
      return {
        ok,
        mode: ok ? "live" : "error",
        status: res.status,
        submitted_count: ok ? uniqueUrls.length : 0,
        urls: uniqueUrls,
        message: ok
          ? `Submitted ${uniqueUrls.length} URLs to IndexNow (HTTP ${res.status})`
          : `IndexNow returned HTTP ${res.status}`,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      mode: "error",
      submitted_count: 0,
      urls: uniqueUrls,
      message:
        err instanceof Error ? err.message : "Failed to reach api.indexnow.org",
    };
  }
}

/**
 * Safe fire-and-forget helper for product publish actions so SEO pings
 * never slow down or fail a publish operation.
 */
export function triggerIndexNowForProduct(
  slug: string,
  category?: ProductCategory | string
): void {
  const key = getIndexNowKey();
  if (!key || !isPublicProductionHost(getSiteUrl())) return;
  const urls = buildProductIndexUrls(slug, category);
  void pingIndexNow(urls).catch(() => {
    // Non-blocking background ping
  });
}
