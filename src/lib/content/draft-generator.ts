import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { saveMediaFromUrl } from "@/mcp/media";
import { assertNoInternalLeak } from "./crypto";
import {
  callGlobalGptChatJson,
  generateGlobalGptCoverImage,
  resolveGlobalGptConfig,
} from "./globalgpt";
import { fetchSafeArticleDetails } from "./rss";

const CATEGORY_TAGS: Record<
  schema.ProductCategory,
  { th: string; en: string; thLabel: string; hashtags: string }
> = {
  "mini-pc": {
    th: "ข่าว Mini PC & Homelab",
    en: "Mini PC & Homelab News",
    thLabel: "มินิพีซีและ Homelab",
    hashtags: "#CASESINI #MiniPC #มินิพีซี #Homelab #ข่าวไอที",
  },
  "edge-ai": {
    th: "ข่าว Edge AI Hardware",
    en: "Edge AI Hardware News",
    thLabel: "ฮาร์ดแวร์ Edge AI",
    hashtags: "#CASESINI #EdgeAI #AIHardware #ข่าวเทคโนโลยี",
  },
  "local-ai": {
    th: "ข่าว Local AI & LLM",
    en: "Local AI & LLM News",
    thLabel: "Local AI และ LLM",
    hashtags: "#CASESINI #LocalAI #LLM #AIส่วนตัว #ข่าวไอที",
  },
  "lab-outlet": {
    th: "ข่าว Lab Outlet & มือสองคัดเกรด",
    en: "Lab Outlet & Refurbished Hardware News",
    thLabel: "มินิพีซีและ Mac mini มือสองคัดเกรด",
    hashtags: "#CASESINI #LabOutlet #MacMiniมือสอง #MiniPCมือสอง #Homelab",
  },
  "ai-companions": {
    th: "ข่าวหุ่นยนต์ AI ตั้งโต๊ะ & Companion",
    en: "AI Companion Robots News",
    thLabel: "หุ่นยนต์เพื่อนคุย AI ตั้งโต๊ะ",
    hashtags: "#CASESINI #AICompanion #AIRobot #หุ่นยนต์AI #DeskSetup",
  },
  "ai-robotics": {
    th: "ข่าว AI Robotics & แขนกล",
    en: "AI Robotics & Embodied AI News",
    thLabel: "หุ่นยนต์ AI เชิงพัฒนาและแขนกล",
    hashtags: "#CASESINI #AIRobotics #ROS2 #EmbodiedAI #หุ่นยนต์AI",
  },
  gadgets: {
    th: "ข่าว Tech Gadgets",
    en: "Tech Gadgets News",
    thLabel: "แก็ดเจ็ตและอุปกรณ์ไอที",
    hashtags: "#CASESINI #TechGadget #แก็ดเจ็ต #ข่าวไอที",
  },
  "phone-cases": {
    th: "ข่าวสมาร์ทโฟน & อุปกรณ์เสริม",
    en: "Smartphone & Accessories News",
    thLabel: "สมาร์ทโฟน เคส และพาวเวอร์แบงก์",
    hashtags: "#CASESINI #iPhone #MagSafe #อุปกรณ์เสริมมือถือ #ข่าวไอที",
  },
  accessories: {
    th: "ข่าวอุปกรณ์เสริมฮาร์ดแวร์",
    en: "Hardware Accessories News",
    thLabel: "อุปกรณ์เสริมคอมพิวเตอร์",
    hashtags: "#CASESINI #Hardware #Accessories #ข่าวเทคโนโลยี",
  },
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
  bulletsTh?: string[];
  slug: string;
  hashtags?: string | null;
}): string {
  const siteUrl = getSiteUrl();
  const articleUrl = `${siteUrl}/th/guides/${options.slug}`;
  const tags =
    options.hashtags?.trim() || "#CASESINI #MiniPC #LocalAI #ข่าวไอที";
  const bulletLines =
    options.bulletsTh && options.bulletsTh.length > 0
      ? ["", ...options.bulletsTh.slice(0, 3).map((b) => `✅ ${b}`)]
      : [];

  return [
    `🔥 ${options.titleTh}`,
    "",
    options.directAnswerTh,
    ...bulletLines,
    "",
    `👉 อ่านสรุปฉบับเต็มและรายละเอียดเพิ่มเติม: ${articleUrl}`,
    "",
    tags,
  ].join("\n");
}

/**
 * Best-effort translation to natural Thai for RSS/source excerpts when GEMINI_API_KEY
 * is not configured on the server. Falls back cleanly to original text on error.
 */
async function translateTextToThai(
  text: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  // Already predominantly Thai
  const thaiChars = (clean.match(/[\u0E00-\u0E7F]/g) ?? []).length;
  if (thaiChars > clean.length * 0.25) return clean;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7_000);
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=th&dt=t&q=${encodeURIComponent(clean.slice(0, 1800))}`;
      const res = await fetchImpl(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: controller.signal,
      });
      if (!res.ok) return clean;
      const data = (await res.json()) as [Array<[string, string]>];
      if (!Array.isArray(data?.[0])) return clean;
      const joined = data[0]
        .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      return joined || clean;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return clean;
  }
}

function extractFactHighlights(text: string): string[] {
  const seen = new Set<string>();
  const sentences: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+/)) {
    const cleaned = raw.trim();
    if (cleaned.length < 35 || cleaned.length > 240) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sentences.push(cleaned);
  }

  // Prefer sentences containing concrete specs/numbers/units
  const specHeavy = sentences.filter((s) =>
    /\b\d+(?:\.\d+)?\s*(?:mAh|W|GB|TB|GHz|MHz|mm|g|kg|TOPS|Mbps|Gbps|%|USD|\$|Qi2|USB-C|PCIe|DDR\d|Wi-?Fi\s*\d)/i.test(
      s
    )
  );
  const picked = [...specHeavy, ...sentences.filter((s) => !specHeavy.includes(s))];
  return picked.slice(0, 4);
}

interface GeneratedDraftPayload {
  slug: string;
  th_content: schema.ArticleLocalizedContent;
  en_content: schema.ArticleLocalizedContent;
  facebook_caption: string;
  generator: "globalgpt" | "gemini" | "starter";
  ai_model?: string;
}

interface RawAiArticlePayload {
  slug?: string;
  th_content?: schema.ArticleLocalizedContent;
  en_content?: schema.ArticleLocalizedContent;
  cover_image_alt_th?: string;
  cover_image_alt_en?: string;
  facebook_caption?: string;
}

function buildArticleSeoPrompt(options: {
  sourceName: string;
  category: schema.ProductCategory;
  headline: string;
  summary: string | null;
  excerpt: string | null;
  relatedProductTitles: string[];
  extraInstruction?: string;
}): string {
  const tag = CATEGORY_TAGS[options.category] ?? CATEGORY_TAGS["mini-pc"];

  return [
    "You are a senior Thai tech journalist & SEO editor for CASESINI (https://casesini.com).",
    "WRITING STYLE & SEO RULES (CRITICAL):",
    "- Write natural, engaging, easy-to-read Thai tech journalism (like Blognone / DroidSans / Beartai style for hardware enthusiasts).",
    "- Keep familiar English tech terms intact (e.g., Mini PC, MagSafe, Qi2, USB-C, NVMe, DDR5, Local AI, Solid-State) instead of awkward literal translation.",
    "- NEVER leave raw untranslated English sentences inside `th_content` or `facebook_caption`.",
    "- Target medium length: ~600-900 Thai words across 4 clear, well-paced H2 sections (not too short, not bloated).",
    "- Use short paragraphs (2-3 sentences each) + scannable bullet points so readers can skim effortlessly on mobile.",
    "- STRICT ANTI-HALLUCINATION: Use ONLY verified facts from the source headline, summary, and excerpt below. NEVER invent prices, benchmarks, or release dates.",
    "- NEVER mention taobao, tmall, 1688, alibaba, margins, or hand-carry shipping.",
    "- NEVER append '| CASESINI' to metaTitle (the site adds it automatically). Keep metaTitle <= 55 chars and metaDescription 135-160 chars.",
    options.extraInstruction?.trim()
      ? `- EDITOR INSTRUCTION: ${options.extraInstruction.trim()}`
      : "",
    "- Return STRICT valid JSON matching this schema:",
    `{
  "slug": "lowercase-english-kebab-case-max-60-chars",
  "th_content": {
    "title": "พาดหัวข่าวภาษาไทยที่ติด SEO อ่านง่าย น่าคลิก",
    "metaTitle": "<= 55 chars Thai SEO title (no | CASESINI)",
    "metaDescription": "135-160 chars Thai meta description with main keyword",
    "tag": "${tag.th}",
    "readingTime": "อ่าน 4 นาที",
    "directAnswer": "สรุปประเด็นสำคัญ 50-70 คำ เป็นภาษาไทยล้วน อ่านแล้วเข้าใจทันทีว่ามีอะไรใหม่และดีอย่างไร",
    "keywords": ["คีย์เวิร์ดไทย1","คีย์เวิร์ดไทย2","English Keyword","รุ่นสินค้า","CASESINI"],
    "sections": [
      {"heading":"1. มีอะไรใหม่? สรุปไฮไลต์สำคัญ","body":"ย่อหน้าภาษาไทยอ่านง่าย 2-3 ประโยค","bullets":["จุดเด่น 1","จุดเด่น 2","จุดเด่น 3"]},
      {"heading":"2. เจาะลึกสเปกและเทคโนโลยีที่น่าสนใจ","body":"อธิบายสเปกและจุดแข็งเป็นภาษาไทยเข้าใจง่าย","bullets":["สเปก/ฟีเจอร์จริงจากข่าว"]},
      {"heading":"3. จุดเด่นด้านการใช้งานจริงและสิ่งที่เปลี่ยนไป","body":"วิเคราะห์ข้อดี-ข้อจำกัดจากการใช้งานจริงในชีวิตประจำวัน"},
      {"heading":"4. เหมาะกับใคร และมุมมองสำหรับผู้ใช้ในไทย","body":"สรุปว่าใครควรสนใจและควรดูอะไรเพิ่มก่อนตัดสินใจซื้อ"}
    ],
    "faqs": [
      {"question":"คำถามที่คนไทยมักค้นหาข้อ 1?","answer":"คำตอบกระชับตรงประเด็น"},
      {"question":"คำถามที่คนไทยมักค้นหาข้อ 2?","answer":"คำตอบกระชับตรงประเด็น"},
      {"question":"คำถามที่คนไทยมักค้นหาข้อ 3?","answer":"คำตอบกระชับตรงประเด็น"}
    ]
  },
  "en_content": {
    "title": "Clear English SEO headline",
    "metaTitle": "<= 55 chars English meta title",
    "metaDescription": "135-160 chars English meta description",
    "tag": "${tag.en}",
    "readingTime": "4 min read",
    "directAnswer": "50-70 word direct English takeaway",
    "keywords": ["kw1","kw2","kw3","kw4","kw5"],
    "sections": [
      {"heading":"1. What's New","body":"...","bullets":["..."]},
      {"heading":"2. Key Specs & Design Details","body":"...","bullets":["..."]},
      {"heading":"3. Real-World Use & Takeaways","body":"..."}
    ],
    "faqs": [{"question":"...","answer":"..."}]
  },
  "cover_image_alt_th": "คำอธิบายภาพปกภาษาไทยสั้นๆ ที่มีคีย์เวิร์ด",
  "cover_image_alt_en": "Concise English SEO alt text describing the cover visual",
  "facebook_caption": "แคปชันโพสต์เพจ Facebook ภาษาไทย 100% อ่านง่าย น่าหยุดดู เปิดด้วย Hook + สรุป 3 จุดเด่น + ชวนอ่านต่อ + แฮชแท็ก"
}`,
    "",
    `Source Publisher: ${options.sourceName}`,
    `Category: ${options.category}`,
    `Source Headline: ${options.headline}`,
    `Source Summary: ${options.summary ?? "(none)"}`,
    options.excerpt ? `Source Excerpt:\n${options.excerpt}` : "",
    options.relatedProductTitles.length > 0
      ? `Related CASESINI Catalog Items (context only): ${options.relatedProductTitles.join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function validateAiArticlePayload(
  parsed: RawAiArticlePayload,
  category: schema.ProductCategory,
  fallbackSlugSource: string,
  generator: "globalgpt" | "gemini",
  aiModel?: string
): GeneratedDraftPayload | null {
  if (
    !parsed.th_content?.title ||
    !parsed.en_content?.title ||
    !Array.isArray(parsed.th_content.sections) ||
    !Array.isArray(parsed.en_content.sections)
  ) {
    return null;
  }

  const tag = CATEGORY_TAGS[category] ?? CATEGORY_TAGS["mini-pc"];
  const cleanSlug = slugifyArticleTitle(
    parsed.slug || parsed.en_content.title || fallbackSlugSource
  );
  const facebookCaption =
    parsed.facebook_caption?.trim() ||
    buildDefaultFacebookCaption({
      titleTh: parsed.th_content.title,
      directAnswerTh: parsed.th_content.directAnswer,
      bulletsTh: parsed.th_content.sections[0]?.bullets,
      slug: cleanSlug,
      hashtags: tag.hashtags,
    });

  assertNoInternalLeak({
    th: parsed.th_content,
    en: parsed.en_content,
    facebookCaption,
  });

  return {
    slug: cleanSlug,
    th_content: parsed.th_content,
    en_content: parsed.en_content,
    facebook_caption: facebookCaption,
    generator,
    ai_model: aiModel,
  };
}

async function generateWithGlobalGptIfConfigured(options: {
  item: schema.NewsItemRow;
  excerpt: string | null;
  relatedProductTitles: string[];
  fetchImpl?: typeof fetch;
}): Promise<GeneratedDraftPayload | null> {
  const cfg = await resolveGlobalGptConfig();
  if (!cfg.is_enabled || !cfg.api_key) return null;

  const prompt = buildArticleSeoPrompt({
    sourceName: options.item.source_name,
    category: options.item.category,
    headline: options.item.title,
    summary: options.item.summary,
    excerpt: options.excerpt,
    relatedProductTitles: options.relatedProductTitles,
  });

  try {
    const result = await callGlobalGptChatJson<RawAiArticlePayload>({
      systemPrompt:
        "You return ONLY strict valid JSON representing a bilingual TH/EN SEO tech article and Thai Facebook caption.",
      userPrompt: prompt,
      temperature: 0.35,
      maxTokens: 4000,
      fetchImpl: options.fetchImpl,
    });

    return validateAiArticlePayload(
      result.data,
      options.item.category,
      options.item.title,
      "globalgpt",
      result.model
    );
  } catch {
    return null;
  }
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
  const prompt = buildArticleSeoPrompt({
    sourceName: options.item.source_name,
    category: options.item.category,
    headline: options.item.title,
    summary: options.item.summary,
    excerpt: options.excerpt,
    relatedProductTitles: options.relatedProductTitles,
  });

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
            temperature: 0.35,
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
    const parsed = JSON.parse(rawText) as RawAiArticlePayload;
    return validateAiArticlePayload(
      parsed,
      options.item.category,
      options.item.title,
      "gemini",
      "gemini-2.5-flash"
    );
  } catch {
    return null;
  }
}

/**
 * Generates a crisp 16:9 editorial hardware cover prompt with zero embedded text or logos.
 */
export function buildCoverImagePrompt(article: {
  category: schema.ProductCategory;
  en_content: schema.ArticleLocalizedContent;
  th_content: schema.ArticleLocalizedContent;
}): string {
  const subjectByCategory: Record<schema.ProductCategory, string> = {
    "mini-pc":
      "sleek anodized aluminum compact mini PC on a clean modern dark-wood engineer desk",
    "edge-ai":
      "compact edge AI developer board with matte black heatsink on an anti-static studio desk",
    "local-ai":
      "compact desktop AI workstation cube with minimalist brushed metal chassis on a studio desk",
    "lab-outlet":
      "certified refurbished silver aluminum compact mini desktop beside a matte-black enterprise micro PC on a dark slate hardware lab bench",
    "ai-companions":
      "sleek compact desktop AI companion robot with glowing cyan OLED eyes on a minimalist dark-wood workspace",
    "ai-robotics":
      "precision CNC aluminum 6-DOF developer robotic arm with stereo vision camera on a clean dark-slate engineering lab bench",
    gadgets:
      "modern minimalist consumer tech hardware gadget displayed on a clean architectural desk",
    "phone-cases":
      "sleek matte titanium smartphone with slim magnetic protective case and minimalist charging dock",
    accessories:
      "precision CNC aluminum desktop tech accessories arranged neatly on a studio mat",
  };
  const scene = subjectByCategory[article.category] ?? subjectByCategory.gadgets;
  const topic = (article.en_content.title || article.th_content.title)
    .replace(/["'`]/g, "")
    .slice(0, 120);

  return `Clean editorial tech photography inspired by "${topic}", featuring ${scene}. Soft studio rim lighting, subtle amber and cool cyan accent reflections, shallow depth of field, sharp industrial product focus, 16:9 widescreen hero banner composition. No text, no letters, no watermark, no logos, no UI overlays.`;
}

/**
 * Rewrites/polishes an existing article draft into natural Thai-first SEO/GEO copy
 * plus English copy, SEO alt texts, and a 100% Thai Facebook caption using GlobalGPT.
 */
export async function enhanceArticleWithGlobalGpt(
  articleId: string,
  options?: {
    instruction?: string;
    model?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<{
  article: schema.ArticleRow;
  facebook_job: schema.SocialPublishJobRow | null;
  model: string;
}> {
  const db = await ensureDbReady();
  const [existing] = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, articleId))
    .limit(1);

  if (!existing) {
    throw new Error("Article not found");
  }

  const catProducts = await db
    .select({
      en_content: schema.products.en_content,
    })
    .from(schema.products)
    .where(
      and(
        eq(schema.products.status, "published"),
        eq(schema.products.category, existing.category)
      )
    )
    .orderBy(desc(schema.products.updated_at))
    .limit(3);

  const primarySource = existing.source_references?.[0];
  const currentExcerpt = [
    existing.en_content.directAnswer,
    ...existing.en_content.sections.map((s) => `${s.heading}: ${s.body}`),
    existing.th_content.directAnswer,
    ...existing.th_content.sections.map((s) => `${s.heading}: ${s.body}`),
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 5000);

  const prompt = buildArticleSeoPrompt({
    sourceName: primarySource?.publisher || "CASESINI Editorial",
    category: existing.category,
    headline: existing.en_content.title || existing.th_content.title,
    summary: existing.en_content.metaDescription || existing.th_content.metaDescription,
    excerpt: currentExcerpt,
    relatedProductTitles: catProducts.map((p) => p.en_content.title),
    extraInstruction:
      options?.instruction?.trim() ||
      "Polish readability, strengthen SEO/GEO clarity, keep every verified fact intact, and make the Thai Facebook caption punchy and engaging.",
  });

  const result = await callGlobalGptChatJson<RawAiArticlePayload>({
    systemPrompt:
      "You are CASESINI's senior Thai/English SEO tech editor. Return ONLY strict valid JSON.",
    userPrompt: prompt,
    model: options?.model,
    temperature: 0.35,
    maxTokens: 4000,
    fetchImpl: options?.fetchImpl,
  });

  const validated = validateAiArticlePayload(
    result.data,
    existing.category,
    existing.slug,
    "globalgpt",
    result.model
  );

  if (!validated) {
    throw new Error("GlobalGPT returned incomplete article JSON");
  }

  const nextAltTh =
    result.data.cover_image_alt_th?.trim() ||
    existing.cover_image_alt_th ||
    validated.th_content.title;
  const nextAltEn =
    result.data.cover_image_alt_en?.trim() ||
    existing.cover_image_alt_en ||
    validated.en_content.title;

  assertNoInternalLeak({
    th: validated.th_content,
    en: validated.en_content,
    altTh: nextAltTh,
    altEn: nextAltEn,
    fbCaption: validated.facebook_caption,
  });

  const now = new Date();
  const [updatedArticle] = await db
    .update(schema.articles)
    .set({
      th_content: validated.th_content,
      en_content: validated.en_content,
      cover_image_alt_th: nextAltTh,
      cover_image_alt_en: nextAltEn,
      updated_at: now,
    })
    .where(eq(schema.articles.id, existing.id))
    .returning();

  const [existingFbJob] = await db
    .select()
    .from(schema.socialPublishJobs)
    .where(
      and(
        eq(schema.socialPublishJobs.article_id, existing.id),
        eq(schema.socialPublishJobs.platform, "facebook_page")
      )
    )
    .limit(1);

  let facebookJob: schema.SocialPublishJobRow | null = existingFbJob ?? null;
  const siteUrl = getSiteUrl();

  if (existingFbJob && existingFbJob.status !== "published") {
    const [updatedJob] = await db
      .update(schema.socialPublishJobs)
      .set({
        caption: validated.facebook_caption,
        link_url: `${siteUrl}/th/guides/${existing.slug}`,
        updated_at: now,
      })
      .where(eq(schema.socialPublishJobs.id, existingFbJob.id))
      .returning();
    facebookJob = updatedJob;
  } else if (!existingFbJob) {
    const [insertedJob] = await db
      .insert(schema.socialPublishJobs)
      .values({
        id: `job_${crypto.randomBytes(6).toString("hex")}`,
        article_id: existing.id,
        platform: "facebook_page",
        post_format: "photo",
        sync_with_article: true,
        status: "draft",
        caption: validated.facebook_caption,
        link_url: `${siteUrl}/th/guides/${existing.slug}`,
        image_url: updatedArticle.cover_image_url,
        scheduled_at: updatedArticle.scheduled_at,
        created_at: now,
        updated_at: now,
      })
      .returning();
    facebookJob = insertedJob;
  }

  return {
    article: updatedArticle,
    facebook_job: facebookJob,
    model: result.model,
  };
}

export async function createDraftFromNewsItem(
  newsItemId: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<{
  article: schema.ArticleRow;
  facebook_job: schema.SocialPublishJobRow;
  generator: "globalgpt" | "gemini" | "starter";
  ai_model?: string;
}> {
  const fetcher = options?.fetchImpl ?? fetch;
  const db = await ensureDbReady();
  const [item] = await db
    .select()
    .from(schema.newsItems)
    .where(eq(schema.newsItems.id, newsItemId))
    .limit(1);

  if (!item) {
    throw new Error("News item not found");
  }

  // 1. Find up to 3 published products in the same category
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

  // 2. Always fetch source article details (og:image + readable paragraphs) for AI & Thai Starter mode
  const sourceDetails = await fetchSafeArticleDetails(item.url, 5000, fetcher);

  const tag = CATEGORY_TAGS[item.category] ?? CATEGORY_TAGS["mini-pc"];
  const aiDraft =
    (await generateWithGlobalGptIfConfigured({
      item,
      excerpt: sourceDetails.full_excerpt,
      relatedProductTitles: relatedTitles,
      fetchImpl: options?.fetchImpl,
    })) ??
    (await generateWithGeminiIfConfigured({
      item,
      excerpt: sourceDetails.full_excerpt,
      relatedProductTitles: relatedTitles,
      fetchImpl: fetcher,
    }));

  const baseSlug = aiDraft?.slug ?? slugifyArticleTitle(item.title);
  const existingSlug = await db
    .select({ id: schema.articles.id })
    .from(schema.articles)
    .where(eq(schema.articles.slug, baseSlug))
    .limit(1);
  const slug =
    existingSlug.length > 0
      ? `${baseSlug.slice(0, 52)}-${crypto.randomBytes(2).toString("hex")}`
      : baseSlug;

  // 3. Auto-import source hero image (deduplicated og:image + RSS enclosure) into CASESINI media storage
  let coverImageUrl: string | null = null;
  let coverSource: "source" | "globalgpt" | "none" = "none";
  const candidateImageUrls = Array.from(
    new Set(
      [sourceDetails.og_image_url, item.image_url]
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean)
    )
  );
  for (const candidateUrl of candidateImageUrls) {
    try {
      const mirrored = await saveMediaFromUrl(candidateUrl, `${slug}-cover`);
      coverImageUrl = mirrored.url;
      coverSource = "source";
      break;
    } catch {
      // Try next candidate if source blocks hotlink (e.g. Cloudflare 403) or uses unsupported format
    }
  }

  let thContent: schema.ArticleLocalizedContent;
  let enContent: schema.ArticleLocalizedContent;

  if (aiDraft) {
    thContent = aiDraft.th_content;
    enContent = aiDraft.en_content;
  } else {
    // Rich Thai-first SEO article built from real extracted paragraphs + natural Thai translation
    const cleanTitleEn = item.title
      .replace(/^Hands-on:\s*/i, "")
      .replace(/^Review:\s*/i, "")
      .trim();
    const rawParas =
      sourceDetails.paragraphs.length > 0
        ? sourceDetails.paragraphs
        : [
            item.summary?.trim() ||
              sourceDetails.meta_description?.trim() ||
              item.title,
          ];

    const summaryEn = (
      item.summary?.trim() ||
      sourceDetails.meta_description?.trim() ||
      rawParas[0] ||
      item.title
    )
      .replace(/\bmore\.\.\.$/i, "")
      .trim();

    const paraBlock1En = rawParas.slice(0, 2).join("\n\n");
    const paraBlock2En = rawParas.slice(2, 5).join("\n\n");
    const paraBlock3En = rawParas.slice(5, 8).join("\n\n");
    const factBulletsEn = extractFactHighlights(
      [summaryEn, ...rawParas.slice(0, 6)].join(" ")
    );

    // Parallel Thai translations for crisp speed
    const [
      titleThRaw,
      summaryTh,
      block1Th,
      block2Th,
      block3Th,
      bulletsTh,
    ] = await Promise.all([
      translateTextToThai(cleanTitleEn, fetcher),
      translateTextToThai(summaryEn, fetcher),
      translateTextToThai(paraBlock1En, fetcher),
      paraBlock2En ? translateTextToThai(paraBlock2En, fetcher) : Promise.resolve(""),
      paraBlock3En ? translateTextToThai(paraBlock3En, fetcher) : Promise.resolve(""),
      Promise.all(factBulletsEn.map((b) => translateTextToThai(b, fetcher))),
    ]);

    const titleTh = titleThRaw || cleanTitleEn;
    const cleanBulletsTh = bulletsTh.filter(Boolean);

    const thSections: schema.ArticleSection[] = [
      {
        heading: "1. สรุปไฮไลต์สำคัญ: มีอะไรน่าสนใจบ้าง?",
        body: block1Th || summaryTh,
        bullets:
          cleanBulletsTh.length > 0
            ? cleanBulletsTh.slice(0, 4)
            : [`รายงานต้นทางโดย ${item.source_name}`],
      },
    ];

    if (block2Th) {
      thSections.push({
        heading: "2. เจาะลึกสเปกและรายละเอียดจากการใช้งานจริง",
        body: block2Th,
      });
    }

    if (block3Th) {
      thSections.push({
        heading: "3. สิ่งที่พัฒนาขึ้นและข้อสังเกตที่น่าสนใจ",
        body: block3Th,
      });
    }

    thSections.push({
      heading: `${thSections.length + 1}. มุมมองสำหรับผู้ใช้งานในไทย & แนวทางเลือกซื้อ`,
      body: `สำหรับผู้ใช้งานสาย${tag.thLabel}ในประเทศไทย ความเคลื่อนไหวนี้สะท้อนเทรนด์ฮาร์ดแวร์ยุคใหม่ที่เน้นขนาดกะทัดรัด ประสิทธิภาพต่อวัตต์สูงขึ้น และความสะดวกในการพกพาใช้งานจริง แนะนำให้ตรวจสอบความเข้ากันได้ของพอร์ตเชื่อมต่อ มาตรฐานไฟชาร์จ และการรับประกันก่อนตัดสินใจสั่งซื้อ`,
      bullets: [
        `ติดตามข่าวสารและคู่มือเปรียบเทียบสเปกเพิ่มเติมในหมวด ${tag.thLabel} ได้ที่ CASESINI`,
        `ข้อมูลอ้างอิงจากรายงานต้นฉบับของ ${item.source_name} (ดูลิงก์ด้านล่างบทความ)`,
      ],
    });

    thContent = {
      title: titleTh,
      metaTitle: titleTh.slice(0, 55),
      metaDescription: `${titleTh} — ${summaryTh}`.slice(0, 158),
      tag: tag.th,
      readingTime: thSections.length >= 4 ? "อ่าน 4 นาที" : "อ่าน 3 นาที",
      directAnswer: `${summaryTh} (อ้างอิงรายงานจาก ${item.source_name})`,
      keywords: [
        tag.thLabel,
        item.category,
        item.source_name,
        "ข่าวไอที",
        "CASESINI",
      ],
      sections: thSections,
      faqs: [
        {
          question: `${titleTh} มีจุดเด่นหลักอะไรบ้าง?`,
          answer: summaryTh,
        },
        {
          question: "ข้อมูลและภาพประกอบในบทความนี้อ้างอิงจากที่ไหน?",
          answer: `เรียบเรียงและสรุปข้อมูลจากรายงานของ ${item.source_name} โดยสามารถคลิกดูบทความต้นฉบับได้ที่ส่วนแหล่งข่าวอ้างอิงด้านล่าง`,
        },
        {
          question: `สามารถดูอุปกรณ์สาย${tag.thLabel}ที่ CASESINI คัดมาได้ที่ไหน?`,
          answer: `คุณสามารถเลือกชมสินค้าพรีออเดอร์ในหมวด ${tag.thLabel} ที่ผ่านการคัดสเปกและตรวจ QC ได้ที่หน้าแค็ตตาล็อกของ casesini.com`,
        },
      ],
    };

    const enSections: schema.ArticleSection[] = [
      {
        heading: "1. Key Highlights",
        body: paraBlock1En || summaryEn,
        bullets:
          factBulletsEn.length > 0
            ? factBulletsEn.slice(0, 4)
            : [`Reported by ${item.source_name}`],
      },
    ];
    if (paraBlock2En) {
      enSections.push({
        heading: "2. Closer Look at Specs & Hands-On Details",
        body: paraBlock2En,
      });
    }
    if (paraBlock3En) {
      enSections.push({
        heading: "3. What Stands Out in Practice",
        body: paraBlock3En,
      });
    }

    enContent = {
      title: cleanTitleEn,
      metaTitle: cleanTitleEn.slice(0, 55),
      metaDescription: `${cleanTitleEn} — ${summaryEn}`.slice(0, 158),
      tag: tag.en,
      readingTime: enSections.length >= 3 ? "4 min read" : "3 min read",
      directAnswer: `${summaryEn} (Source: ${item.source_name})`,
      keywords: [item.category, item.source_name, "CASESINI", "Hardware News"],
      sections: enSections,
      faqs: [
        {
          question: `What are the main takeaways from ${cleanTitleEn}?`,
          answer: summaryEn,
        },
        {
          question: "Where does this report originate?",
          answer: `Summarized from reporting by ${item.source_name}; see the original source link below.`,
        },
      ],
    };
  }

  assertNoInternalLeak({ thContent, enContent });

  // 4. Fallback: if all free source images failed (e.g. Cloudflare 403) and GlobalGPT is enabled,
  // auto-generate a clean 16:9 editorial cover once (non-fatal if generation fails).
  if (!coverImageUrl) {
    const ggCfg = await resolveGlobalGptConfig();
    if (ggCfg.is_enabled && ggCfg.api_key) {
      try {
        const generatedCover = await generateGlobalGptCoverImage({
          prompt: buildCoverImagePrompt({
            category: item.category,
            en_content: enContent,
            th_content: thContent,
          }),
          filenameHint: `${slug}-ai-cover`,
          aspectRatio: "16:9",
          pollIntervalMs: options?.fetchImpl ? 0 : 2_000,
          maxPolls: options?.fetchImpl ? 5 : 45,
          fetchImpl: options?.fetchImpl,
        });
        coverImageUrl = generatedCover.url;
        coverSource = "globalgpt";
      } catch {
        // Non-fatal: admin can generate or upload a cover manually from the editor modal
      }
    }
  }

  const coverAltTh =
    coverSource === "source"
      ? `${thContent.title} (ภาพประกอบจาก ${item.source_name})`
      : thContent.title;
  const coverAltEn =
    coverSource === "source"
      ? `${enContent.title} (Image credit: ${item.source_name})`
      : enContent.title;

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
      cover_image_url: coverImageUrl,
      cover_image_alt_th: coverAltTh,
      cover_image_alt_en: coverAltEn,
      th_content: thContent,
      en_content: enContent,
      related_product_slugs: relatedProductSlugs,
      related_categories: [item.category],
      source_references: sourceRefs,
      scheduled_at: null,
      published_at: null,
      auto_indexnow: true,
      created_by: aiDraft ? aiDraft.generator : "admin",
      created_at: now,
      updated_at: now,
    })
    .returning();

  const fbCaption =
    aiDraft?.facebook_caption ??
    buildDefaultFacebookCaption({
      titleTh: thContent.title,
      directAnswerTh: thContent.directAnswer,
      bulletsTh: thContent.sections[0]?.bullets,
      slug,
      hashtags: fbChannel?.default_hashtags || tag.hashtags,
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
      image_url: coverImageUrl,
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
    generator: aiDraft ? aiDraft.generator : "starter",
    ai_model: aiDraft?.ai_model,
  };
}
