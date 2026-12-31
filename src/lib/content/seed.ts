import type { AppDb } from "@/db";
import * as schema from "@/db/schema";
import { BUYING_GUIDES } from "@/lib/seo/guides";

export interface DefaultNewsSourceSeed {
  id: string;
  name: string;
  category: schema.ProductCategory;
  feed_url: string;
  site_url: string;
  trust_tier: "tier1" | "tier2";
}

export const DEFAULT_NEWS_SOURCES: DefaultNewsSourceSeed[] = [
  // Mini PC
  {
    id: "src_liliputing",
    name: "Liliputing",
    category: "mini-pc",
    feed_url: "https://liliputing.com/feed/",
    site_url: "https://liliputing.com",
    trust_tier: "tier1",
  },
  {
    id: "src_cnx_software",
    name: "CNX Software",
    category: "mini-pc",
    feed_url: "https://www.cnx-software.com/feed/",
    site_url: "https://www.cnx-software.com",
    trust_tier: "tier1",
  },
  {
    id: "src_servethehome",
    name: "ServeTheHome",
    category: "mini-pc",
    feed_url: "https://www.servethehome.com/feed/",
    site_url: "https://www.servethehome.com",
    trust_tier: "tier1",
  },
  // Edge AI
  {
    id: "src_nvidia_blog",
    name: "NVIDIA Blog",
    category: "edge-ai",
    feed_url: "https://blogs.nvidia.com/feed/",
    site_url: "https://blogs.nvidia.com",
    trust_tier: "tier1",
  },
  {
    id: "src_hackster_edge",
    name: "Hackster.io News",
    category: "edge-ai",
    feed_url: "https://www.hackster.io/news.rss",
    site_url: "https://www.hackster.io/news",
    trust_tier: "tier1",
  },
  // Local AI
  {
    id: "src_huggingface_blog",
    name: "Hugging Face Blog",
    category: "local-ai",
    feed_url: "https://huggingface.co/blog/feed.xml",
    site_url: "https://huggingface.co/blog",
    trust_tier: "tier1",
  },
  {
    id: "src_simon_willison",
    name: "Simon Willison's Weblog",
    category: "local-ai",
    feed_url: "https://simonwillison.net/atom/everything/",
    site_url: "https://simonwillison.net",
    trust_tier: "tier1",
  },
  // AI Companions
  {
    id: "src_new_atlas_robotics",
    name: "New Atlas Robotics",
    category: "ai-companions",
    feed_url: "https://newatlas.com/robotics/index.rss",
    site_url: "https://newatlas.com/robotics",
    trust_tier: "tier2",
  },
  // AI Robotics
  {
    id: "src_ieee_spectrum_robotics",
    name: "IEEE Spectrum Robotics",
    category: "ai-robotics",
    feed_url: "https://spectrum.ieee.org/feeds/topic/robotics.rss",
    site_url: "https://spectrum.ieee.org/topic/robotics",
    trust_tier: "tier1",
  },
  {
    id: "src_the_robot_report",
    name: "The Robot Report",
    category: "ai-robotics",
    feed_url: "https://www.therobotreport.com/feed/",
    site_url: "https://www.therobotreport.com",
    trust_tier: "tier1",
  },
  // Gadgets
  {
    id: "src_the_verge_tech",
    name: "The Verge",
    category: "gadgets",
    feed_url: "https://www.theverge.com/rss/index.xml",
    site_url: "https://www.theverge.com",
    trust_tier: "tier1",
  },
  {
    id: "src_yanko_design",
    name: "Yanko Design",
    category: "gadgets",
    feed_url: "https://www.yankodesign.com/feed/",
    site_url: "https://www.yankodesign.com",
    trust_tier: "tier2",
  },
  // Phone Cases
  {
    id: "src_9to5mac",
    name: "9to5Mac",
    category: "phone-cases",
    feed_url: "https://9to5mac.com/feed/",
    site_url: "https://9to5mac.com",
    trust_tier: "tier1",
  },
  {
    id: "src_android_authority",
    name: "Android Authority",
    category: "phone-cases",
    feed_url: "https://www.androidauthority.com/feed/",
    site_url: "https://www.androidauthority.com",
    trust_tier: "tier1",
  },
  // Accessories
  {
    id: "src_toms_hardware",
    name: "Tom's Hardware",
    category: "accessories",
    feed_url: "https://www.tomshardware.com/feeds/all",
    site_url: "https://www.tomshardware.com",
    trust_tier: "tier1",
  },
  {
    id: "src_videocardz",
    name: "VideoCardz",
    category: "accessories",
    feed_url: "https://videocardz.com/rss-feed",
    site_url: "https://videocardz.com",
    trust_tier: "tier1",
  },
];

function inferGuideCategory(relatedCategories: string[]): schema.ProductCategory {
  const valid: schema.ProductCategory[] = [
    "mini-pc",
    "edge-ai",
    "local-ai",
    "ai-companions",
    "ai-robotics",
    "gadgets",
    "phone-cases",
    "accessories",
  ];
  for (const cat of relatedCategories) {
    if (valid.includes(cat as schema.ProductCategory)) {
      return cat as schema.ProductCategory;
    }
  }
  return "mini-pc";
}

/**
 * Idempotently seeds:
 * 1) The 3 existing static BUYING_GUIDES into `articles` (preserving slugs/URLs)
 * 2) Curated trusted RSS/Atom sources across all 6 categories
 * 3) Default `content_channel_settings` rows for `facebook_page` and `webhook`
 */
export async function seedDefaultContentData(db: AppDb): Promise<void> {
  const now = new Date();

  for (const guide of BUYING_GUIDES) {
    const publishedDate = new Date(`${guide.publishedAt}T00:00:00.000Z`);
    const updatedDate = new Date(`${guide.updatedAt}T00:00:00.000Z`);

    await db
      .insert(schema.articles)
      .values({
        id: `art_seed_${guide.slug.slice(0, 48)}`,
        slug: guide.slug,
        article_type: "buying_guide",
        category: inferGuideCategory(guide.relatedCategories),
        status: "published",
        cover_image_url: null,
        cover_image_alt_th: guide.th.title,
        cover_image_alt_en: guide.en.title,
        th_content: {
          title: guide.th.title,
          metaTitle: guide.th.metaTitle,
          metaDescription: guide.th.metaDescription,
          tag: guide.th.tag,
          readingTime: guide.th.readingTime,
          directAnswer: guide.th.directAnswer,
          comparisonTitle: guide.th.comparisonTitle,
          comparisonColA: guide.th.comparisonColA,
          comparisonColB: guide.th.comparisonColB,
          comparisonRows: guide.th.comparisonRows,
          sections: guide.th.sections,
          faqs: guide.th.faqs,
        },
        en_content: {
          title: guide.en.title,
          metaTitle: guide.en.metaTitle,
          metaDescription: guide.en.metaDescription,
          tag: guide.en.tag,
          readingTime: guide.en.readingTime,
          directAnswer: guide.en.directAnswer,
          comparisonTitle: guide.en.comparisonTitle,
          comparisonColA: guide.en.comparisonColA,
          comparisonColB: guide.en.comparisonColB,
          comparisonRows: guide.en.comparisonRows,
          sections: guide.en.sections,
          faqs: guide.en.faqs,
        },
        related_product_slugs: guide.relatedProductSlugs,
        related_categories: guide.relatedCategories,
        source_references: [],
        scheduled_at: null,
        published_at: Number.isNaN(publishedDate.getTime()) ? now : publishedDate,
        auto_indexnow: true,
        indexnow_pinged_at: null,
        created_by: "seed",
        created_at: Number.isNaN(publishedDate.getTime()) ? now : publishedDate,
        updated_at: Number.isNaN(updatedDate.getTime()) ? now : updatedDate,
      })
      .onConflictDoNothing({ target: schema.articles.slug });
  }

  for (const src of DEFAULT_NEWS_SOURCES) {
    await db
      .insert(schema.newsSources)
      .values({
        ...src,
        is_enabled: true,
        created_at: now,
      })
      .onConflictDoNothing({ target: schema.newsSources.feed_url });
  }

  const hasFbEnv = Boolean(
    process.env.FACEBOOK_PAGE_ID?.trim() &&
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()
  );
  const hasWebhookEnv = Boolean(process.env.SOCIAL_WEBHOOK_URL?.trim());

  await db
    .insert(schema.contentChannelSettings)
    .values({
      id: "facebook_page",
      is_enabled: hasFbEnv,
      page_url: "https://www.facebook.com/casesini",
      page_id: null,
      encrypted_token: null,
      webhook_url: null,
      default_hashtags: "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews",
      updated_at: now,
    })
    .onConflictDoNothing({ target: schema.contentChannelSettings.id });

  await db
    .insert(schema.contentChannelSettings)
    .values({
      id: "webhook",
      is_enabled: hasWebhookEnv,
      page_url: null,
      page_id: null,
      encrypted_token: null,
      webhook_url: null,
      default_hashtags: "#CASESINI #TechNews",
      updated_at: now,
    })
    .onConflictDoNothing({ target: schema.contentChannelSettings.id });
}
