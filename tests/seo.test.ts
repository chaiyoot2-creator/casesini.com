import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite://memory";
process.env.SEED_DEMO_DATA = "true";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.skillhall.art";

import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { GET as getLlmsFullTxt } from "@/app/llms-full.txt/route";
import { GET as getProductFeedXml } from "@/app/feed/products.xml/route";
import { GET as getIndexNowKeyTxt } from "@/app/indexnow-key.txt/route";
import {
  buildProductIndexUrls,
  pingIndexNow,
} from "@/lib/seo/indexnow";
import {
  buildOrganizationSchema,
  buildProductSchema,
  buildWebSiteSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";
import { getPublishedProducts } from "@/app/[locale]/_lib/catalog";
import { CATEGORY_SEO_MAP } from "@/lib/seo/categories";
import thMessages from "../messages/th.json";
import enMessages from "../messages/en.json";

const FORBIDDEN_INTERNAL_STRINGS = [
  "taobao.com",
  "tmall.com",
  "alibaba.com",
  "1688.com",
  "source_price",
  "hand_carry_air",
  "carrier_person",
  "flight_or_round",
  "est_margin_pct",
];

describe("CASESINI SEO, GEO & AI Discovery System", () => {
  beforeAll(async () => {
    const db = await ensureDbReady();
    // Insert a draft product to verify draft exclusion across sitemap/llms/feed
    const now = new Date();
    await db
      .insert(schema.products)
      .values({
        id: "prod_seo_draft_hidden",
        slug: "secret-draft-hardware-should-not-index",
        category: "mini-pc",
        status: "draft",
        source_platform: "taobao",
        source_url: "https://item.taobao.com/item.htm?id=999999999",
        eta_min_days: 7,
        eta_max_days: 15,
        th_content: {
          title: "Secret Draft",
          meta_title: "Secret Draft",
          meta_description: "Hidden",
          intro: "Hidden",
          bullets: [],
          specs: {},
          target_audience: "",
          keywords: [],
        },
        en_content: {
          title: "Secret Draft",
          meta_title: "Secret Draft",
          meta_description: "Hidden",
          intro: "Hidden",
          bullets: [],
          specs: {},
          target_audience: "",
          keywords: [],
        },
        images: [],
        created_at: now,
        updated_at: now,
      })
      .onConflictDoNothing();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("robots.ts allows search & AI crawlers and blocks private routes", () => {
    const cfg = robots();
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [cfg.rules];
    const agents = rules.map((r) => r.userAgent);

    expect(agents).toContain("*");
    expect(agents).toContain("Googlebot");
    expect(agents).toContain("Bingbot");
    expect(agents).toContain("OAI-SearchBot");
    expect(agents).toContain("GPTBot");
    expect(agents).toContain("PerplexityBot");
    expect(agents).toContain("ClaudeBot");

    for (const rule of rules) {
      expect(rule.disallow).toContain("/api/");
      expect(rule.disallow).toContain("/th/admin");
      expect(rule.disallow).toContain("/en/checkout");
    }
    expect(cfg.sitemap).toBe("https://casesini.skillhall.art/sitemap.xml");
  });

  it("sitemap.ts lists published products, category landing pages & guides, excluding drafts", async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://casesini.skillhall.art/th");
    expect(urls).toContain("https://casesini.skillhall.art/en");
    expect(urls).toContain("https://casesini.skillhall.art/th/category/mini-pc");
    expect(urls).toContain("https://casesini.skillhall.art/en/category/edge-ai");
    expect(urls).toContain("https://casesini.skillhall.art/th/category/lab-outlet");
    expect(urls).toContain("https://casesini.skillhall.art/en/category/lab-outlet");
    expect(urls).toContain("https://casesini.skillhall.art/th/category/ai-companions");
    expect(urls).toContain("https://casesini.skillhall.art/en/category/ai-robotics");
    expect(urls).toContain(
      "https://casesini.skillhall.art/th/guides/local-ai-mini-pc-buying-guide"
    );
    expect(urls).toContain(
      "https://casesini.skillhall.art/th/products/minisforum-ai-x1-pro-ryzen-ai-9-hx370"
    );
    expect(
      urls.some((u) => u.includes("secret-draft-hardware-should-not-index"))
    ).toBe(false);
  });

  it("/llms.txt and /llms-full.txt expose published catalog cleanly with ZERO internal leaks", async () => {
    const resShort = await getLlmsTxt();
    expect(resShort.status).toBe(200);
    const shortBody = await resShort.text();

    expect(shortBody).toContain("# CASESINI");
    expect(shortBody).toContain("/api/mcp/public");
    expect(shortBody).toContain("minisforum-ai-x1-pro-ryzen-ai-9-hx370");
    expect(shortBody).not.toContain("secret-draft-hardware-should-not-index");

    const resFull = await getLlmsFullTxt();
    expect(resFull.status).toBe(200);
    const fullBody = await resFull.text();

    expect(fullBody).toContain("## Published Products");
    expect(fullBody).toContain("## Buying Guides & Comparisons");
    expect(fullBody).not.toContain("secret-draft-hardware-should-not-index");

    for (const forbidden of FORBIDDEN_INTERNAL_STRINGS) {
      expect(shortBody.toLowerCase()).not.toContain(forbidden);
      expect(fullBody.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("/feed/products.xml emits valid Google Shopping XML with preorder availability and ZERO leaks", async () => {
    const res = await getProductFeedXml();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();

    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<g:availability>preorder</g:availability>");
    expect(xml).toContain("THB</g:price>");
    expect(xml).toContain("<g:brand>CASESINI</g:brand>");
    expect(xml).not.toContain("secret-draft-hardware-should-not-index");

    for (const forbidden of FORBIDDEN_INTERNAL_STRINGS) {
      expect(xml.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("JSON-LD builders produce valid Organization, WebSite, and Product+OfferShippingDetails+VideoObject schemas", async () => {
    const products = await getPublishedProducts();
    expect(products.length).toBeGreaterThan(0);

    const sample = {
      ...products[0],
      video_url: "/api/media/demo-overview.mp4",
    };

    const org = buildOrganizationSchema("https://casesini.skillhall.art");
    const web = buildWebSiteSchema("https://casesini.skillhall.art", "th");
    const prod = buildProductSchema(
      "https://casesini.skillhall.art",
      "th",
      sample
    );

    expect(org["@type"]).toBe("Organization");
    expect(web.potentialAction["@type"]).toBe("SearchAction");
    expect(prod["@type"]).toBe("Product");
    expect(prod.subjectOf).toBeDefined();
    expect((prod.subjectOf as Record<string, unknown>)["@type"]).toBe(
      "VideoObject"
    );

    const serialized = serializeJsonLd(prod);
    expect(serialized).toContain("OfferShippingDetails");
    expect(serialized).toContain("https://schema.org/PreOrder");
    for (const forbidden of FORBIDDEN_INTERNAL_STRINGS) {
      expect(serialized.toLowerCase()).not.toContain(forbidden);
    }

    const refurbProd = buildProductSchema("https://casesini.skillhall.art", "th", {
      ...products[0],
      category: "lab-outlet",
    });
    expect(serializeJsonLd(refurbProd)).toContain(
      "https://schema.org/RefurbishedCondition"
    );
  });

  it("IndexNow handles unconfigured key cleanly and builds complete product URL sets", async () => {
    delete process.env.INDEXNOW_API_KEY;
    const keyRes404 = await getIndexNowKeyTxt();
    expect(keyRes404.status).toBe(404);

    const urls = buildProductIndexUrls("demo-mini-pc", "mini-pc");
    expect(urls).toContain("https://casesini.skillhall.art/th/products/demo-mini-pc");
    expect(urls).toContain("https://casesini.skillhall.art/en/category/mini-pc");
    expect(urls).toContain("https://casesini.skillhall.art/llms.txt");

    const unconfigured = await pingIndexNow(urls);
    expect(unconfigured.ok).toBe(false);
    expect(unconfigured.mode).toBe("unconfigured");

    process.env.INDEXNOW_API_KEY = "casesini-test-key-123456";
    const keyRes200 = await getIndexNowKeyTxt();
    expect(keyRes200.status).toBe(200);
    expect(await keyRes200.text()).toBe("casesini-test-key-123456");
    delete process.env.INDEXNOW_API_KEY;
  });

  it("homepage and mini-pc category metadata stay within SEO length bounds", () => {
    expect(thMessages.meta.siteTitle.length).toBeLessThanOrEqual(60);
    expect(enMessages.meta.siteTitle.length).toBeLessThanOrEqual(60);
    expect(thMessages.meta.siteDescription.length).toBeGreaterThanOrEqual(70);
    expect(thMessages.meta.siteDescription.length).toBeLessThanOrEqual(160);
    expect(enMessages.meta.siteDescription.length).toBeGreaterThanOrEqual(70);
    expect(enMessages.meta.siteDescription.length).toBeLessThanOrEqual(160);

    for (const catKey of ["mini-pc", "lab-outlet", "ai-companions", "ai-robotics"] as const) {
      const catSeo = CATEGORY_SEO_MAP[catKey];
      expect(`${catSeo.th.metaTitle} | CASESINI`.length).toBeLessThanOrEqual(60);
      expect(`${catSeo.en.metaTitle} | CASESINI`.length).toBeLessThanOrEqual(60);
      expect(catSeo.th.metaDescription.length).toBeGreaterThanOrEqual(70);
      expect(catSeo.th.metaDescription.length).toBeLessThanOrEqual(160);
      expect(catSeo.en.metaDescription.length).toBeGreaterThanOrEqual(70);
      expect(catSeo.en.metaDescription.length).toBeLessThanOrEqual(160);
    }
  });
});
