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
import { GET as getSimplifiedExport } from "@/app/api/admin/content/simplified-export/route";
import {
  buildSimplifiedBulkCsv,
  escapeCsvCell,
} from "@/lib/content/simplified-csv";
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
  extractJsonObject,
  generateGlobalGptCoverImage,
  partitionGlobalGptModels,
  resolveGlobalGptConfig,
  sanitizeGlobalGptBaseUrl,
  testGlobalGptChannel,
} from "@/lib/content/globalgpt";
import {
  createDraftFromNewsItem,
  enhanceArticleWithGlobalGpt,
} from "@/lib/content/draft-generator";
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

  it("integrates GlobalGPT securely (encrypted DB key, HTTPS check, model partition, JSON draft/enhance, and submit-poll cover image)", async () => {
    // 1. HTTPS enforcement & model helpers
    expect(() => sanitizeGlobalGptBaseUrl("http://api.glbgpt.com/v1")).toThrow();
    expect(() => sanitizeGlobalGptBaseUrl("http://127.0.0.1:8080/v1")).toThrow();
    expect(sanitizeGlobalGptBaseUrl("https://api.glbgpt.com/v1/")).toBe(
      "https://api.glbgpt.com/v1"
    );
    expect(extractJsonObject('```json\n{"ok":true}\n```')).toBe('{"ok":true}');

    const partitioned = partitionGlobalGptModels([
      { id: "gpt-4o-mini", type: "chat" },
      { id: "claude-sonnet-4", type: "chat" },
      { id: "gpt-image-2.5", type: "image" },
      { id: "flux-pro", category: "image" },
      { id: "veo-3", type: "video" },
      { id: "whisper-1", type: "audio" },
      { id: "text-embedding-3-small" },
    ]);
    expect(partitioned.chat).toEqual(["claude-sonnet-4", "gpt-4o-mini"]);
    expect(partitioned.image).toEqual(["flux-pro", "gpt-image-2.5"]);
    expect(partitioned.all_count).toBe(7);

    // 2. Env fallback -> Admin DB encrypted override
    process.env.GLOBALGPT_API_KEY = "sk-glb-env-secret-1111";
    const envCfg = await resolveGlobalGptConfig();
    expect(envCfg.credential_source).toBe("env");
    expect(envCfg.api_key).toBe("sk-glb-env-secret-1111");

    const saved = await updateChannelSetting({
      id: "globalgpt_ai",
      is_enabled: true,
      page_url: "https://api.glbgpt.com/v1",
      page_id: "gpt-4o-mini",
      default_hashtags: "gpt-image-2.5",
      token: "sk-glb-db-secret-9988",
    });
    expect(saved.credential_source).toBe("db");
    expect(saved.masked_token).toBe("••••9988");
    expect(JSON.stringify(saved)).not.toContain("sk-glb-db-secret-9988");

    const resolvedDb = await resolveGlobalGptConfig();
    expect(resolvedDb.api_key).toBe("sk-glb-db-secret-9988");

    // 3. Test connection parses /v1/models and persists last_test_status
    const testRes = await testGlobalGptChannel({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: "gpt-4o-mini" },
              { id: "gpt-image-2.5" },
              { id: "kling-video" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });
    expect(testRes.ok).toBe(true);
    expect(testRes.models?.chat).toEqual(["gpt-4o-mini"]);
    expect(testRes.models?.image).toEqual(["gpt-image-2.5"]);

    // 4. Draft from RSS news uses GlobalGPT (strips markdown code fences)
    const db = await ensureDbReady();
    const newsId = "news_gg_test_1";
    const now = new Date();
    await db.insert(schema.newsItems).values({
      id: newsId,
      source_name: "Liliputing",
      category: "mini-pc",
      title: "New Compact N150 Mini PC With Dual 2.5G LAN",
      url: "https://liliputing.example.com/n150-dual-lan",
      summary: "Compact desktop with Intel N150 and dual 2.5GbE Ethernet.",
      status: "new",
      published_at: now,
      fetched_at: now,
    });

    const aiJsonResponse = {
      slug: "n150-dual-2-5g-mini-pc-news",
      th_content: {
        title: "เปิดตัว Mini PC ชิป N150 พร้อมพอร์ต LAN 2.5G คู่",
        metaTitle: "เปิดตัว Mini PC ชิป N150 LAN 2.5G คู่",
        metaDescription: "สรุปข่าว Mini PC ชิป Intel N150 พร้อมพอร์ต LAN 2.5GbE คู่สำหรับสาย Homelab และเราเตอร์",
        tag: "ข่าว Mini PC & Homelab",
        readingTime: "อ่าน 4 นาที",
        directAnswer: "มินิพีซีรุ่นใหม่ใช้ชิป Intel N150 พร้อมพอร์ต LAN 2.5GbE คู่ ประหยัดไฟเหมาะกับงาน Homelab",
        keywords: ["Mini PC", "N150", "LAN 2.5G", "Homelab", "CASESINI"],
        sections: [
          {
            heading: "1. มีอะไรใหม่?",
            body: "รองรับงานเน็ตเวิร์กและเซิร์ฟเวอร์ขนาดเล็กได้ดีขึ้น",
            bullets: ["ชิป Intel N150", "พอร์ตคู่ 2.5GbE"],
          },
        ],
        faqs: [{ question: "เหมาะกับงานอะไร?", answer: "เหมาะกับ Homelab และ Router" }],
      },
      en_content: {
        title: "New N150 Mini PC Launches With Dual 2.5G LAN",
        metaTitle: "New N150 Mini PC With Dual 2.5G LAN",
        metaDescription: "Compact Intel N150 mini PC featuring dual 2.5GbE Ethernet ports.",
        tag: "Mini PC News",
        readingTime: "4 min read",
        directAnswer: "A new compact Intel N150 mini PC ships with dual 2.5GbE LAN.",
        keywords: ["Mini PC", "N150", "2.5GbE"],
        sections: [{ heading: "1. Highlights", body: "Compact dual-LAN design." }],
        faqs: [{ question: "What CPU?", answer: "Intel N150." }],
      },
      cover_image_alt_th: "ภาพประกอบ Mini PC ชิป N150 พอร์ต LAN 2.5G คู่",
      cover_image_alt_en: "Compact Intel N150 Mini PC with dual 2.5G LAN",
      facebook_caption: "🔥 เปิดตัว Mini PC ชิป N150 พร้อม LAN 2.5G คู่ #CASESINI",
    };

    const mockChatFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/chat/completions")) {
        return new Response(
          JSON.stringify({
            model: "gpt-4o-mini",
            choices: [
              {
                message: {
                  content: "```json\n" + JSON.stringify(aiJsonResponse) + "\n```",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("<html><head><title>x</title></head><body></body></html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });
    };

    const draftRes = await createDraftFromNewsItem(newsId, {
      fetchImpl: mockChatFetch,
    });
    expect(draftRes.generator).toBe("globalgpt");
    expect(draftRes.ai_model).toBe("gpt-4o-mini");
    expect(draftRes.article.th_content.title).toContain("N150");
    expect(draftRes.facebook_job.caption).toContain("N150");

    // Enhance existing article via GlobalGPT
    const enhRes = await enhanceArticleWithGlobalGpt(draftRes.article.id, {
      instruction: "Focus on homelab buyers",
      fetchImpl: mockChatFetch,
    });
    expect(enhRes.model).toBe("gpt-4o-mini");
    expect(enhRes.facebook_job?.caption).toContain("#CASESINI");

    // Privacy leak from GlobalGPT output must be rejected
    await expect(
      enhanceArticleWithGlobalGpt(draftRes.article.id, {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              model: "gpt-4o-mini",
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      ...aiJsonResponse,
                      facebook_caption: "ซื้อจาก taobao.com ได้เลย",
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          ),
      })
    ).rejects.toThrow(/taobao\.com/i);

    // 5. Cover image async task: processing -> succeeded -> saved WebP locally
    const pngBuf = await sharp({
      create: {
        width: 64,
        height: 36,
        channels: 3,
        background: { r: 245, g: 158, b: 11 },
      },
    })
      .png()
      .toBuffer();

    let pollCount = 0;
    const coverRes = await generateGlobalGptCoverImage({
      prompt: "Minimalist brushed aluminum mini PC on studio desk",
      filenameHint: "n150-ai-cover",
      pollIntervalMs: 0,
      maxPolls: 5,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/tasks") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ id: "task_img_1", status: "queued" }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/tasks/task_img_1")) {
          pollCount += 1;
          if (pollCount === 1) {
            return new Response(
              JSON.stringify({ id: "task_img_1", status: "processing" }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({
              id: "task_img_1",
              status: "succeeded",
              output: { url: "https://cdn.example.com/generated/cover.png" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "https://cdn.example.com/generated/cover.png") {
          return new Response(new Uint8Array(pngBuf), {
            status: 200,
            headers: { "Content-Type": "image/png" },
          });
        }
        return new Response("Not found", { status: 404 });
      },
    });
    expect(coverRes.url).toMatch(/^\/api\/media\/products\/n150-ai-cover-.*\.webp$/);
    expect(coverRes.width).toBe(1280);
    expect(coverRes.height).toBe(720);
    expect(pollCount).toBe(2);

    // Failed task must throw immediately without re-submitting POST /tasks
    let submitCount = 0;
    await expect(
      generateGlobalGptCoverImage({
        prompt: "Test fail",
        filenameHint: "fail-cover",
        pollIntervalMs: 0,
        maxPolls: 3,
        fetchImpl: async (input, init) => {
          const url = String(input);
          if (url.endsWith("/tasks") && init?.method === "POST") {
            submitCount += 1;
            return new Response(
              JSON.stringify({ id: "task_fail_1", status: "queued" }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({
              id: "task_fail_1",
              status: "failed",
              error: { message: "Safety check blocked" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        },
      })
    ).rejects.toThrow(/Safety check blocked/i);
    expect(submitCount).toBe(1);

    // 6. Auto-cover fallback in createDraftFromNewsItem when source image returns 403 and GlobalGPT is ON
    const autoCoverNewsId = "news_gg_autocover_1";
    await db.insert(schema.newsItems).values({
      id: autoCoverNewsId,
      source_name: "Android Authority",
      category: "phone-cases",
      title: "Google Pixel 10 Camera Coach Update",
      url: "https://blocked.example.com/pixel-camera-coach",
      summary: "Camera Coach launched with Pixel 10 series and Google is winding it down.",
      image_url: "https://blocked.example.com/pixel-camera-coach.jpg",
      status: "new",
      published_at: now,
      fetched_at: now,
    });

    let autoCoverPollCount = 0;
    const autoDraftRes = await createDraftFromNewsItem(autoCoverNewsId, {
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.startsWith("https://blocked.example.com/")) {
          return new Response("Forbidden", { status: 403 });
        }
        if (url.includes("/chat/completions")) {
          return new Response(
            JSON.stringify({
              model: "gpt-5.4-mini",
              choices: [{ message: { content: JSON.stringify(aiJsonResponse) } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/tasks") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ id: "task_auto_1", status: "queued" }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/tasks/task_auto_1")) {
          autoCoverPollCount += 1;
          return new Response(
            JSON.stringify({
              id: "task_auto_1",
              status: "succeeded",
              output: { url: "https://cdn.example.com/generated/auto-cover.png" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "https://cdn.example.com/generated/auto-cover.png") {
          return new Response(new Uint8Array(pngBuf), {
            status: 200,
            headers: { "Content-Type": "image/png" },
          });
        }
        return new Response("Not found", { status: 404 });
      },
    });
    expect(autoDraftRes.generator).toBe("globalgpt");
    expect(autoDraftRes.article.cover_image_url).toMatch(/^\/api\/media\/products\/.*-ai-cover-.*\.webp$/);
    expect(autoDraftRes.facebook_job.image_url).toBe(autoDraftRes.article.cover_image_url);
    expect(autoCoverPollCount).toBe(1);

    delete process.env.GLOBALGPT_API_KEY;
  });

  it("builds Simplified Bulk Import CSV safely, blocks internal leaks, and requires admin auth on /api/admin/content/simplified-export", async () => {
    // 1) Pure CSV formatting, UTF-8 BOM, Bangkok timezone, and formula-injection escaping
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('Line 1, "quoted"\nLine 2')).toBe(
      '"Line 1, ""quoted""\nLine 2"'
    );

    const csv = buildSimplifiedBulkCsv([
      {
        scheduledAt: new Date("2026-12-30T03:30:00.000Z"), // 10:30 Asia/Bangkok
        message: 'Syitren POTTE (SN68), 100W "HiFi" speaker\n#CASESINI',
        linkUrl: "https://casesini.com/th/products/syitren-potte-sn68",
        mediaUrl: "https://casesini.com/api/media/products/hero.webp",
        postType: "post",
      },
    ]);
    expect(csv.startsWith("\uFEFFDate,Time,Message,Link,Media URL,Post Type")).toBe(
      true
    );
    expect(csv).toContain("2026-12-30,10:30,");
    expect(csv).toContain("https://casesini.com/th/products/syitren-potte-sn68");

    // 2) Must throw when any supplier URL or private sourcing term leaks into CSV
    expect(() =>
      buildSimplifiedBulkCsv([
        {
          message: "Buy from https://detail.tmall.com/item.htm?id=123",
          linkUrl: "https://casesini.com/th/products/test",
        },
      ])
    ).toThrow(/restricted internal sourcing/i);

    // 3) Admin API route rejects unauthenticated requests with 401
    const unauthRes = await getSimplifiedExport(
      new Request(
        "https://casesini.com/api/admin/content/simplified-export?scope=articles&locale=th"
      )
    );
    expect(unauthRes.status).toBe(401);

    // 4) Authenticated admin export returns UTF-8 CSV for articles with zero leaks
    process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-token-simplified-csv";
    const authRes = await getSimplifiedExport(
      new Request(
        "https://casesini.com/api/admin/content/simplified-export?scope=articles&locale=th",
        {
          headers: {
            Authorization: "Bearer test-admin-token-simplified-csv",
          },
        }
      )
    );
    expect(authRes.status).toBe(200);
    expect(authRes.headers.get("content-type")).toContain("text/csv");
    expect(authRes.headers.get("content-disposition")).toContain(
      "casesini-simplified-articles-th-"
    );
    const rawBytes = new Uint8Array(await authRes.arrayBuffer());
    expect(Array.from(rawBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const body = Buffer.from(rawBytes).toString("utf8");
    expect(body.startsWith("\uFEFFDate,Time,Message,Link,Media URL,Post Type")).toBe(
      true
    );
    expect(body).toContain("https://casesini.com/th/guides/");
    expect(body).not.toMatch(/taobao\.com|tmall\.com|1688\.com|source_price/i);
  });
});
