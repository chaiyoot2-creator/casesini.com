import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { POST as postCron } from "@/app/api/cron/publish-scheduled/route";
import {
  assertNoInternalLeak,
  assertSafeExternalUrl,
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "@/lib/content/crypto";
import { parseFeedXml, canonicalizeNewsUrl } from "@/lib/content/rss";
import {
  listPublicChannelStatuses,
  resolveFacebookChannel,
  updateChannelSetting,
} from "@/lib/content/channels";
import { publishToFacebookPage } from "@/lib/content/facebook";
import { publishToWebhook, signWebhookPayload } from "@/lib/content/webhook";
import {
  cascadeArticleScheduleChange,
  runScheduledPublisher,
  upsertSocialJobForArticle,
} from "@/lib/content/scheduler";
import { getPublishedArticles } from "@/lib/content/articles";
import { createAdminMcpServer } from "@/mcp/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

let tempUploadDir = "";

describe("CASESINI SEO News & Content Studio", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite://memory";
    process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.com";
    process.env.CONTENT_ENCRYPTION_KEY = "test-dedicated-encryption-key-32bytes!";
    process.env.CRON_SECRET = "test-cron-secret-value-12345";
    process.env.FACEBOOK_PAGE_ID = "env-page-111";
    process.env.FACEBOOK_PAGE_ACCESS_TOKEN = "env-secret-token-9999";

    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "casesini-content-"));
    process.env.UPLOAD_DIR = tempUploadDir;

    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
    if (tempUploadDir) {
      await fs.rm(tempUploadDir, { recursive: true, force: true });
    }
  });

  it("seeds existing 3 buying guides, exposes /api/media/ in robots.txt, and hides drafts from sitemap & llms.txt", async () => {
    const published = await getPublishedArticles();
    expect(published.length).toBeGreaterThanOrEqual(3);
    expect(published.some((a) => a.slug === "local-ai-mini-pc-buying-guide")).toBe(
      true
    );

    const rb = robots();
    const firstRule = Array.isArray(rb.rules) ? rb.rules[0] : rb.rules;
    expect(firstRule.allow).toContain("/api/media/");

    const db = await ensureDbReady();
    const now = new Date();
    await db.insert(schema.articles).values({
      id: "art_secret_draft_test",
      slug: "unreleased-draft-article-xyz",
      article_type: "news_seo",
      category: "mini-pc",
      status: "draft",
      th_content: {
        title: "Draft TH",
        metaTitle: "Draft TH",
        metaDescription: "Draft desc",
        tag: "Mini PC",
        readingTime: "3 min",
        directAnswer: "Draft answer",
        sections: [{ heading: "S1", body: "Body" }],
      },
      en_content: {
        title: "Draft EN",
        metaTitle: "Draft EN",
        metaDescription: "Draft desc",
        tag: "Mini PC",
        readingTime: "3 min",
        directAnswer: "Draft answer",
        sections: [{ heading: "S1", body: "Body" }],
      },
      created_at: now,
      updated_at: now,
    });

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain("https://casesini.com/th/guides/local-ai-mini-pc-buying-guide");
    expect(urls.some((u) => u.includes("unreleased-draft-article-xyz"))).toBe(false);

    const llmsRes = await getLlmsTxt();
    const llmsBody = await llmsRes.text();
    expect(llmsBody).not.toContain("unreleased-draft-article-xyz");
  });

  it("parses RSS 2.0 & Atom feeds, canonicalizes tracking params, blocks SSRF hosts, and blocks internal sourcing leaks", () => {
    const rssXml = `<?xml version="1.0"?><rss version="2.0"><channel>
      <item>
        <title><![CDATA[AMD Ryzen AI Max Mini PC Launches]]></title>
        <link>https://liliputing.com/2026/12/amd-mini-pc/?utm_source=rss&amp;fbclid=abc</link>
        <description>&lt;p&gt;New 128GB unified memory box.&lt;/p&gt;</description>
        <pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate>
      </item>
    </channel></rss>`;

    const items = parseFeedXml(rssXml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("AMD Ryzen AI Max Mini PC Launches");
    expect(items[0].url).toBe("https://liliputing.com/2026/12/amd-mini-pc");
    expect(items[0].summary).toContain("128GB unified memory");

    expect(
      canonicalizeNewsUrl("https://example.com/news/?utm_medium=social&id=42")
    ).toBe("https://example.com/news/?id=42");

    expect(() => assertSafeExternalUrl("http://127.0.0.1:3150/api/health")).toThrow();
    expect(() => assertSafeExternalUrl("http://169.254.169.254/latest")).toThrow();
    expect(() => assertSafeExternalUrl("file:///etc/passwd")).toThrow();

    expect(() => assertNoInternalLeak("Buy from taobao.com cheap")).toThrow();
    expect(() => assertNoInternalLeak("transport hand_carry_air")).toThrow();
    expect(() => assertNoInternalLeak("Clean verified AMD R2314 specs")).not.toThrow();
  });

  it("encrypts channel tokens at rest, prefers Admin DB over .env, and never leaks plaintext tokens", async () => {
    const cipher = encryptSecret("EAAB-super-secret-token-7788");
    expect(cipher.startsWith("enc:v1:")).toBe(true);
    expect(cipher).not.toContain("super-secret");
    expect(decryptSecret(cipher)).toBe("EAAB-super-secret-token-7788");
    expect(maskSecret("EAAB-super-secret-token-7788")).toBe("••••7788");

    // Initially resolves from .env
    const initialFb = await resolveFacebookChannel();
    expect(initialFb.credential_source).toBe("env");
    expect(initialFb.page_id).toBe("env-page-111");

    // Admin DB update overrides .env
    const saved = await updateChannelSetting({
      id: "facebook_page",
      is_enabled: true,
      page_id: "db-page-222",
      token: "EAAB-rotated-token-5566",
    });
    expect(saved.credential_source).toBe("db");
    expect(saved.has_token).toBe(true);
    expect(saved.masked_token).toBe("••••5566");
    expect(JSON.stringify(saved)).not.toContain("EAAB-rotated-token-5566");

    const resolvedAfter = await resolveFacebookChannel();
    expect(resolvedAfter.page_id).toBe("db-page-222");
    expect(resolvedAfter.access_token).toBe("EAAB-rotated-token-5566");

    const publicList = await listPublicChannelStatuses();
    expect(JSON.stringify(publicList)).not.toContain("EAAB-rotated-token-5566");
  });

  it("cascades reschedule/revert safely, transcodes WebP cover to JPEG for Facebook Photo Post, signs Webhooks, and never double-posts", async () => {
    // Write a real 16x16 WebP image into temp UPLOAD_DIR
    const webpBuf = await sharp({
      create: { width: 16, height: 16, channels: 4, background: { r: 30, g: 144, b: 255, alpha: 1 } },
    })
      .webp()
      .toBuffer();
    await fs.writeFile(path.join(tempUploadDir, "test-cover-seo.webp"), webpBuf);

    const db = await ensureDbReady();
    const pastTime = new Date(Date.now() - 60_000);
    const artId = "art_sched_lifecycle_1";

    await db.insert(schema.articles).values({
      id: artId,
      slug: "edge-ai-jetson-news-2026",
      article_type: "news_seo",
      category: "edge-ai",
      status: "scheduled",
      cover_image_url: "/api/media/products/test-cover-seo.webp",
      cover_image_alt_th: "ภาพปกข่าว Edge AI",
      cover_image_alt_en: "Edge AI News Cover",
      th_content: {
        title: "ข่าว Edge AI ใหม่ล่าสุด",
        metaTitle: "ข่าว Edge AI ใหม่ล่าสุด",
        metaDescription: "รายละเอียดข่าว Edge AI",
        tag: "Edge AI",
        readingTime: "อ่าน 3 นาที",
        directAnswer: "สรุปข่าว Edge AI",
        sections: [{ heading: "S1", body: "Verified specs" }],
      },
      en_content: {
        title: "Latest Edge AI News",
        metaTitle: "Latest Edge AI News",
        metaDescription: "Edge AI news details",
        tag: "Edge AI",
        readingTime: "3 min read",
        directAnswer: "Edge AI summary",
        sections: [{ heading: "S1", body: "Verified specs" }],
      },
      scheduled_at: pastTime,
      auto_indexnow: false,
      created_at: pastTime,
      updated_at: pastTime,
    });

    const fbJob = await upsertSocialJobForArticle({
      articleId: artId,
      platform: "facebook_page",
      post_format: "photo",
      sync_with_article: true,
      status: "scheduled",
      caption: "🔥 ข่าว Edge AI ใหม่ล่าสุด #CASESINI",
      scheduled_at: pastTime,
    });

    // 1) Test revert-to-draft cascade: paused job must NOT be claimed or burn attempts
    await db
      .update(schema.articles)
      .set({ status: "draft" })
      .where(eq(schema.articles.id, artId));
    await cascadeArticleScheduleChange(artId, "draft", null);

    const [pausedJob] = await db
      .select()
      .from(schema.socialPublishJobs)
      .where(eq(schema.socialPublishJobs.id, fbJob.id));
    expect(pausedJob.status).toBe("draft");
    expect(pausedJob.attempt_count).toBe(0);

    // 2) Re-schedule both due now and execute atomic cron scheduler with mocked Facebook Graph API
    await db
      .update(schema.articles)
      .set({ status: "scheduled", scheduled_at: pastTime })
      .where(eq(schema.articles.id, artId));
    await db
      .update(schema.socialPublishJobs)
      .set({ status: "scheduled", scheduled_at: pastTime })
      .where(eq(schema.socialPublishJobs.id, fbJob.id));

    let photoUploadCount = 0;
    let uploadedMagicBytes: number[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/photos")) {
        photoUploadCount += 1;
        const form = init?.body as FormData;
        const file = form.get("source") as Blob;
        const ab = await file.arrayBuffer();
        uploadedMagicBytes = Array.from(new Uint8Array(ab).slice(0, 2));
        return new Response(
          JSON.stringify({ id: "photo_123", post_id: "db-page-222_999" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ id: "db-page-222_feed_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const run1 = await runScheduledPublisher({ fetchImpl: mockFetch });
    expect(run1.articles_published).toContain("edge-ai-jetson-news-2026");
    expect(run1.jobs_published).toHaveLength(1);
    expect(run1.jobs_published[0].external_post_url).toBe(
      "https://www.facebook.com/db-page-222_999"
    );
    // Verify sharp transcoded WebP -> JPEG (SOI magic bytes FF D8)
    expect(uploadedMagicBytes).toEqual([0xff, 0xd8]);
    expect(photoUploadCount).toBe(1);

    // Second run MUST NOT double-post
    const run2 = await runScheduledPublisher({ fetchImpl: mockFetch });
    expect(run2.jobs_published).toHaveLength(0);
    expect(photoUploadCount).toBe(1);

    // 3) Verify Link Card post format hits /feed
    const [artRow] = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, artId));
    let hitFeedEndpoint = false;
    const linkRes = await publishToFacebookPage({
      job: { ...fbJob, post_format: "link" },
      article: artRow,
      fetchImpl: async (input) => {
        if (String(input).includes("/feed")) hitFeedEndpoint = true;
        return new Response(JSON.stringify({ id: "db-page-222_link_7" }), {
          status: 200,
        });
      },
    });
    expect(hitFeedEndpoint).toBe(true);
    expect(linkRes.external_post_id).toBe("db-page-222_link_7");

    // 4) Verify Webhook HMAC-SHA256 signature
    await updateChannelSetting({
      id: "webhook",
      is_enabled: true,
      webhook_url: "https://hook.example.com/casesini",
      token: "wh-secret-abc",
    });
    let capturedSig = "";
    let capturedBody = "";
    await publishToWebhook({
      job: { ...fbJob, platform: "webhook" },
      article: artRow,
      fetchImpl: async (_url, init) => {
        capturedBody = String(init?.body ?? "");
        const headers = init?.headers as Record<string, string>;
        capturedSig = headers["X-CASESINI-Signature"] ?? "";
        return new Response(JSON.stringify({ id: "wh_ok_1" }), { status: 200 });
      },
    });
    expect(capturedSig).toBe(signWebhookPayload(capturedBody, "wh-secret-abc"));
  });

  it("protects /api/cron/publish-scheduled with CRON_SECRET and exposes Admin MCP content_* tools", async () => {
    const unauthRes = await postCron(
      new Request("https://casesini.com/api/cron/publish-scheduled", {
        method: "POST",
      })
    );
    expect(unauthRes.status).toBe(401);

    const authRes = await postCron(
      new Request("https://casesini.com/api/cron/publish-scheduled", {
        method: "POST",
        headers: { Authorization: "Bearer test-cron-secret-value-12345" },
      })
    );
    expect(authRes.status).toBe(200);

    // Test Admin MCP content_* tools in-memory
    const server = createAdminMcpServer();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const toolsList = await client.listTools();
    const names = toolsList.tools.map((t) => t.name);
    expect(names).toContain("content_list_news");
    expect(names).toContain("content_create_article_draft");
    expect(names).toContain("content_list_articles");
    expect(names).toContain("content_schedule_publish");

    const createRes = await client.callTool({
      name: "content_create_article_draft",
      arguments: {
        slug: "mcp-local-llm-news-draft",
        category: "local-ai",
        th_content: {
          title: "ข่าว Local LLM จาก MCP",
          metaTitle: "ข่าว Local LLM",
          metaDescription: "สรุปข่าว Local LLM สำหรับนักพัฒนา",
          tag: "Local AI",
          readingTime: "อ่าน 3 นาที",
          directAnswer: "โมเดลใหม่ลดการใช้ VRAM ลงอย่างชัดเจน",
          sections: [{ heading: "1. ไฮไลต์", body: "รายละเอียดที่ตรวจสอบแล้ว" }],
        },
        en_content: {
          title: "Local LLM News via MCP",
          metaTitle: "Local LLM News",
          metaDescription: "Local LLM developer news summary",
          tag: "Local AI",
          readingTime: "3 min read",
          directAnswer: "New model quantization lowers desktop memory needs.",
          sections: [{ heading: "1. Highlights", body: "Verified details" }],
        },
      },
    });

    const parsed = JSON.parse(
      (createRes.content as Array<{ text: string }>)[0].text
    );
    expect(parsed.created).toBe(true);
    expect(parsed.status).toBe("draft");
    expect(parsed.slug).toBe("mcp-local-llm-news-draft");

    await client.close();
  });
});
