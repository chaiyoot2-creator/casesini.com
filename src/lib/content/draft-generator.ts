import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { assertNoInternalLeak } from "./crypto";
import { fetchSafePlainTextExcerpt } from "./rss";

const CATEGORY_TAGS: Record<schema.ProductCategory, { th: string; en: string }> = {
  "mini-pc": { th: "ข่าว Mini PC & Homelab", en: "Mini PC & Homelab News" },
  "edge-ai": { th: "ข่าว Edge AI Hardware", en: "Edge AI Hardware News" },
  "local-ai": { th: "ข่าว Local AI & LLM", en: "Local AI & LLM News" },
  gadgets: { th: "ข่าว Tech Gadgets", en: "Tech Gadgets News" },
  "phone-cases": { th: "ข่าว Smartphone & Cases", en: "Smartphone & Cases News" },
  accessories: { th: "ข่าว Hardware Accessories", en: "Hardware Accessories News" },
};

export function slugifyArticleTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (base.length >= 6) return base;
  return `tech-news-${crypto.randomBytes(4).toString("hex")}`;
}

export function buildDefaultFacebookCaption(options: {
  titleTh: string;
  directAnswerTh: string;
  slug: string;
  hashtags?: string | null;
}): string {
  const siteUrl = getSiteUrl();
  const articleUrl = `${siteUrl}/th/guides/${options.slug}`;
  const tags =
    options.hashtags?.trim() || "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews";
  return [
    `🔥 ${options.titleTh}`,
    "",
    options.directAnswerTh,
    "",
    `อ่านบทความฉบับเต็มและสเปกที่เกี่ยวข้องได้ที่: ${articleUrl}`,
    "",
    tags,
  ].join("\n");
}

interface GeneratedDraftPayload {
  slug: string;
  th_content: schema.ArticleLocalizedContent;
  en_content: schema.ArticleLocalizedContent;
  facebook_caption: string;
  generator: "gemini" | "starter";
}

async function generateWithGeminiIfConfigured(options: {
  item: schema.NewsItemRow;
  excerpt: string | null;
  relatedProductTitles: string[];
  fetchImpl?: typeof fetch;
}): Promise<GeneratedDraftPayload | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const fetcher = options.fetchImpl ?? fetch;
  const tag = CATEGORY_TAGS[options.item.category] ?? CATEGORY_TAGS["mini-pc"];

  const prompt = [
    "You are an editor for CASESINI (https://casesini.com), a Thai/English precision AI & Mini PC hardware store.",
    "STRICT ANTI-HALLUCINATION RULES:",
    "- Use ONLY facts present in the source headline, summary, and excerpt below.",
    "- NEVER invent benchmarks, prices, FPS, TOPS, release dates, or specs not stated in the source.",
    "- If a detail is missing, write '[รอตรวจสอบข้อมูลเพิ่มเติม]' (TH) or '[Pending verification]' (EN).",
    "- NEVER mention taobao, tmall, 1688, alibaba, margins, or hand-carry shipping.",
    "- Never append '| CASESINI' to metaTitle (the site adds it automatically).",
    "- Return STRICT valid JSON matching this schema:",
    `{
  "slug": "lowercase-english-kebab-case-max-60-chars",
  "th_content": {
    "title": "Thai SEO headline",
    "metaTitle": "<= 55 chars Thai meta title",
    "metaDescription": "130-160 chars Thai meta description",
    "tag": "${tag.th}",
    "readingTime": "อ่าน 3 นาที",
    "directAnswer": "40-60 word direct Thai takeaway",
    "keywords": ["kw1","kw2","kw3","kw4","kw5"],
    "sections": [{"heading":"...","body":"...","bullets":["..."]}],
    "faqs": [{"question":"...","answer":"..."}]
  },
  "en_content": {
    "title": "English SEO headline",
    "metaTitle": "<= 55 chars English meta title",
    "metaDescription": "130-160 chars English meta description",
    "tag": "${tag.en}",
    "readingTime": "3 min read",
    "directAnswer": "40-60 word direct English takeaway",
    "keywords": ["kw1","kw2","kw3","kw4","kw5"],
    "sections": [{"heading":"...","body":"...","bullets":["..."]}],
    "faqs": [{"question":"...","answer":"..."}]
  },
  "facebook_caption": "Engaging Thai Facebook post hook (2-3 short paragraphs + call to action)"
}`,
    "",
    `Source Publisher: ${options.item.source_name}`,
    `Category: ${options.item.category}`,
    `Source Headline: ${options.item.title}`,
    `Source Summary: ${options.item.summary ?? "(none)"}`,
    options.excerpt ? `Source Excerpt:\n${options.excerpt}` : "",
    options.relatedProductTitles.length > 0
      ? `Related CASESINI Catalog Items (for natural context only): ${options.relatedProductTitles.join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as Partial<GeneratedDraftPayload>;
    if (
      !parsed.th_content?.title ||
      !parsed.en_content?.title ||
      !Array.isArray(parsed.th_content.sections) ||
      !Array.isArray(parsed.en_content.sections)
    ) {
      return null;
    }
    return {
      slug: slugifyArticleTitle(parsed.slug || parsed.en_content.title),
      th_content: parsed.th_content,
      en_content: parsed.en_content,
      facebook_caption:
        parsed.facebook_caption?.trim() ||
        buildDefaultFacebookCaption({
          titleTh: parsed.th_content.title,
          directAnswerTh: parsed.th_content.directAnswer,
          slug: slugifyArticleTitle(parsed.slug || parsed.en_content.title),
        }),
      generator: "gemini",
    };
  } catch {
    return null;
  }
}

export async function createDraftFromNewsItem(
  newsItemId: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<{
  article: schema.ArticleRow;
  facebook_job: schema.SocialPublishJobRow;
  generator: "gemini" | "starter";
}> {
  const db = await ensureDbReady();
  const [item] = await db
    .select()
    .from(schema.newsItems)
    .where(eq(schema.newsItems.id, newsItemId))
    .limit(1);

  if (!item) {
    throw new Error("News item not found");
  }

  // Find up to 3 published products in the same category for automatic linking
  const catProducts = await db
    .select({
      slug: schema.products.slug,
      en_content: schema.products.en_content,
    })
    .from(schema.products)
    .where(
      and(
        eq(schema.products.status, "published"),
        eq(schema.products.category, item.category)
      )
    )
    .orderBy(desc(schema.products.updated_at))
    .limit(3);

  const relatedProductSlugs = catProducts.map((p) => p.slug);
  const relatedTitles = catProducts.map((p) => p.en_content.title);

  const excerpt = process.env.GEMINI_API_KEY?.trim()
    ? await fetchSafePlainTextExcerpt(item.url, 4000, options?.fetchImpl)
    : null;

  const aiDraft = await generateWithGeminiIfConfigured({
    item,
    excerpt,
    relatedProductTitles: relatedTitles,
    fetchImpl: options?.fetchImpl,
  });

  const tag = CATEGORY_TAGS[item.category] ?? CATEGORY_TAGS["mini-pc"];
  const baseSlug = aiDraft?.slug ?? slugifyArticleTitle(item.title);

  // Ensure unique slug
  const existingSlug = await db
    .select({ id: schema.articles.id })
    .from(schema.articles)
    .where(eq(schema.articles.slug, baseSlug))
    .limit(1);
  const slug =
    existingSlug.length > 0
      ? `${baseSlug.slice(0, 52)}-${crypto.randomBytes(2).toString("hex")}`
      : baseSlug;

  const summaryText =
    item.summary?.trim() ||
    `รายงานข่าวเทคโนโลยีล่าสุดจาก ${item.source_name} ในหมวด ${item.category}`;

  const thContent: schema.ArticleLocalizedContent = aiDraft?.th_content ?? {
    title: `${item.title} — สรุปประเด็นสำคัญ`,
    metaTitle: item.title.slice(0, 55),
    metaDescription: summaryText.slice(0, 155),
    tag: tag.th,
    readingTime: "อ่าน 3 นาที",
    directAnswer: `${item.source_name} รายงานความเคลื่อนไหวล่าสุด: ${summaryText.slice(0, 220)} [ตรวจสอบรายละเอียดและเพิ่มเติมมุมมองการใช้งานก่อนเผยแพร่]`,
    keywords: [item.category, item.source_name, "CASESINI", "Hardware News"],
    sections: [
      {
        heading: "1. สรุปประเด็นหลักจากข่าวต้นทาง",
        body: summaryText,
        bullets: [
          `แหล่งข่าวอ้างอิง: ${item.source_name}`,
          "[เพิ่มรายละเอียดสเปกหรือข้อมูลที่ตรวจสอบแล้วจากแหล่งข่าวต้นทาง]",
        ],
      },
      {
        heading: "2. ผลกระทบต่อผู้ใช้งานสาย AI & ฮาร์ดแวร์ในไทย",
        body: "[ขยายมุมมองการเลือกซื้อและการใช้งานจริงสำหรับผู้อ่าน CASESINI — หรือใช้สกิล /casesini-news เพื่อเรียบเรียงพร้อมสร้างรูปปกอัตโนมัติ]",
      },
    ],
    faqs: [
      {
        question: "ข้อมูลข่าวนี้มาจากแหล่งใด?",
        answer: `ข้อมูลอ้างอิงจากรายงานของ ${item.source_name} (ดูลิงก์ต้นฉบับด้านล่างบทความ)`,
      },
    ],
  };

  const enContent: schema.ArticleLocalizedContent = aiDraft?.en_content ?? {
    title: `${item.title} — Key Takeaways`,
    metaTitle: item.title.slice(0, 55),
    metaDescription: (item.summary ?? item.title).slice(0, 155),
    tag: tag.en,
    readingTime: "3 min read",
    directAnswer: `${item.source_name} reports: ${(item.summary ?? item.title).slice(0, 220)} [Review and expand verified details before publishing.]`,
    keywords: [item.category, item.source_name, "CASESINI", "Tech News"],
    sections: [
      {
        heading: "1. What Was Announced",
        body: item.summary ?? item.title,
        bullets: [
          `Primary Source: ${item.source_name}`,
          "[Add verified specifications or key figures from the primary article]",
        ],
      },
      {
        heading: "2. Why It Matters for Local AI & Hardware Buyers",
        body: "[Expand practical takeaways for CASESINI readers, or enrich with /casesini-news.]",
      },
    ],
    faqs: [
      {
        question: "Where does this report originate?",
        answer: `This summary references reporting by ${item.source_name}; see the source link below.`,
      },
    ],
  };

  assertNoInternalLeak({ thContent, enContent });

  const [fbChannel] = await db
    .select()
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, "facebook_page"))
    .limit(1);

  const now = new Date();
  const articleId = `art_${crypto.randomBytes(6).toString("hex")}`;
  const sourceRefs: schema.ArticleSourceRef[] = [
    {
      title: item.title,
      url: item.url,
      publisher: item.source_name,
      published_at: item.published_at?.toISOString(),
    },
  ];

  const [article] = await db
    .insert(schema.articles)
    .values({
      id: articleId,
      slug,
      article_type: "news_seo",
      category: item.category,
      status: "draft",
      cover_image_url: null,
      cover_image_alt_th: thContent.title,
      cover_image_alt_en: enContent.title,
      th_content: thContent,
      en_content: enContent,
      related_product_slugs: relatedProductSlugs,
      related_categories: [item.category],
      source_references: sourceRefs,
      scheduled_at: null,
      published_at: null,
      auto_indexnow: true,
      created_by: aiDraft ? "gemini" : "admin",
      created_at: now,
      updated_at: now,
    })
    .returning();

  const fbCaption =
    aiDraft?.facebook_caption ??
    buildDefaultFacebookCaption({
      titleTh: thContent.title,
      directAnswerTh: thContent.directAnswer,
      slug,
      hashtags: fbChannel?.default_hashtags,
    });

  assertNoInternalLeak(fbCaption);

  const siteUrl = getSiteUrl();
  const [facebookJob] = await db
    .insert(schema.socialPublishJobs)
    .values({
      id: `job_${crypto.randomBytes(6).toString("hex")}`,
      article_id: article.id,
      platform: "facebook_page",
      post_format: "photo",
      sync_with_article: true,
      status: "draft",
      caption: fbCaption,
      link_url: `${siteUrl}/th/guides/${slug}`,
      image_url: null,
      scheduled_at: null,
      created_at: now,
      updated_at: now,
    })
    .returning();

  await db
    .update(schema.newsItems)
    .set({ status: "drafted", article_id: article.id })
    .where(eq(schema.newsItems.id, item.id));

  return {
    article,
    facebook_job: facebookJob,
    generator: aiDraft ? "gemini" : "starter",
  };
}
