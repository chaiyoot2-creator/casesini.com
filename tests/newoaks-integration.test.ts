import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { GET as getPublicCatalog, POST as postPublicCatalog } from "@/app/api/public/catalog/route";
import { POST as postTrackOrder } from "@/app/api/orders/track/route";
import {
  buildNewOaksIframeScriptUrl,
  buildNewOaksIframeUrl,
  isNewOaksExcludedPath,
  isValidNewOaksChatbotId,
  sanitizeNewOaksScriptUrl,
} from "@/lib/integrations/newoaks";
import { resetRateLimits } from "@/lib/rate-limit";

describe("NewOaks AI Phase 1 Integration", () => {
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite://memory";
    process.env.SEED_DEMO_DATA = "false";
    resetRateLimits();
    const db = await ensureDbReady();
    const now = new Date();
    const baseContent = (title: string, intro: string, keywords: string[]) => ({
      title,
      meta_title: title,
      meta_description: intro,
      intro,
      bullets: ["Bullet"],
      specs: { cpu: "AMD Ryzen R2314" },
      target_audience: "Developers",
      keywords,
    });

    await db.insert(schema.products).values([
      {
        id: "prod_no_1",
        slug: "newoaks-mini-pc-pro",
        category: "mini-pc",
        status: "published",
        source_url: "https://detail.tmall.com/item.htm?id=999999",
        th_content: baseContent("มินิพีซี Pro", "มินิพีซีทำงาน", ["mini pc", "n100"]),
        en_content: baseContent("Mini PC Pro", "Workstation mini PC", ["mini pc", "n100"]),
        images: ["/api/media/products/demo-mini-pc.webp"],
        created_at: now,
        updated_at: now,
      },
      {
        id: "prod_no_draft",
        slug: "newoaks-secret-draft",
        category: "mini-pc",
        status: "draft",
        source_url: "https://item.taobao.com/item.htm?id=111111",
        th_content: baseContent("ดราฟต์ลับ", "ไม่ควรออก", []),
        en_content: baseContent("Secret Draft", "Hidden", []),
        images: [],
        created_at: now,
        updated_at: now,
      },
    ]);

    await db.insert(schema.productVariants).values([
      {
        id: "var_no_1a",
        product_id: "prod_no_1",
        sku: "NO-MINI-8G",
        supplier_sku_id: "sup_secret_8g",
        source_variant_name: "中文秘密规格 8G",
        name_th: "8G+128G",
        name_en: "8G+128G",
        source_price: "999.00",
        source_currency: "CNY",
        price_thb: "6990.00",
        price_usd: "199.00",
        est_margin_pct: "19.50",
        stock_status: "preorder",
        sort_order: 0,
      },
      {
        id: "var_no_1b",
        product_id: "prod_no_1",
        sku: "NO-MINI-32G",
        supplier_sku_id: "sup_secret_32g",
        source_variant_name: "中文秘密规格 32G",
        name_th: "32G+1TB",
        name_en: "32G+1TB",
        source_price: "2100.00",
        source_currency: "CNY",
        price_thb: "14990.00",
        price_usd: "429.00",
        est_margin_pct: "21.00",
        stock_status: "preorder",
        sort_order: 1,
      },
    ]);
  });

  afterAll(async () => {
    await closeDb();
    process.env = savedEnv;
  });

  it("GET /api/public/catalog filters by q, category, max_price_thb, slug and leaks zero internal fields", async () => {
    const res = await getPublicCatalog(
      new Request("https://casesini.com/api/public/catalog?q=mini&category=mini-pc&max_price_thb=10000")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");

    const text = await res.text();
    expect(text).not.toContain("tmall.com");
    expect(text).not.toContain("taobao.com");
    expect(text).not.toContain("sup_secret_");
    expect(text).not.toContain("est_margin_pct");
    expect(text).not.toContain("source_price");
    expect(text).not.toContain("中文秘密");
    expect(text).not.toContain("newoaks-secret-draft");

    const data = JSON.parse(text);
    expect(data.total).toBe(1);
    expect(data.products[0].slug).toBe("newoaks-mini-pc-pro");
    expect(data.products[0].variants).toHaveLength(1);
    expect(data.products[0].variants[0].sku).toBe("NO-MINI-8G");

    // Exact slug lookup
    const slugRes = await getPublicCatalog(
      new Request("https://casesini.com/api/public/catalog?slug=newoaks-mini-pc-pro")
    );
    const slugData = await slugRes.json();
    expect(slugData.total).toBe(1);
    expect(slugData.products[0].variants).toHaveLength(2);
  });

  it("isNewOaksExcludedPath blocks sensitive routes and allows public storefront pages", () => {
    const blocked = [
      "/admin",
      "/th/admin",
      "/en/admin/orders",
      "/th/checkout",
      "/en/checkout/success",
      "/th/account",
      "/en/account",
      "/th/track",
      "/en/track",
      "/th/login",
      "/en/register",
      "/th/reset-password",
      "/api/mcp",
      "",
      null,
      undefined,
    ];
    for (const p of blocked) {
      expect(isNewOaksExcludedPath(p), String(p)).toBe(true);
    }

    const allowed = [
      "/",
      "/th",
      "/en",
      "/th/products",
      "/en/products/newoaks-mini-pc-pro",
      "/th/category/mini-pc",
      "/th/guides/sample-guide",
      "/th/about",
      "/th/contact",
    ];
    for (const p of allowed) {
      expect(isNewOaksExcludedPath(p), p).toBe(false);
    }
  });

  it("validates chatbot IDs and restricts script URLs to newoaks.ai or site CNAME subdomains", () => {
    expect(isValidNewOaksChatbotId("abc123_XYZ-789")).toBe(true);
    expect(isValidNewOaksChatbotId("short")).toBe(false);
    expect(isValidNewOaksChatbotId("bad<script>id")).toBe(false);

    expect(
      sanitizeNewOaksScriptUrl("https://www.newoaks.ai/embed.min.js", "https://casesini.com")
    ).toBe("https://www.newoaks.ai/embed.min.js");
    expect(
      sanitizeNewOaksScriptUrl("https://chat.casesini.com/embed.min.js", "https://casesini.com")
    ).toBe("https://chat.casesini.com/embed.min.js");

    expect(
      sanitizeNewOaksScriptUrl("http://www.newoaks.ai/embed.min.js", "https://casesini.com")
    ).toBeNull();
    expect(
      sanitizeNewOaksScriptUrl("https://evil.example.com/embed.min.js", "https://casesini.com")
    ).toBeNull();
    expect(
      sanitizeNewOaksScriptUrl("javascript:alert(1)", "https://casesini.com")
    ).toBeNull();

    expect(
      buildNewOaksIframeUrl(
        "bf30caa9798c4c85a56a1cea5845c78a",
        "https://www.newoaks.ai/embed.min.js",
        "https://casesini.com"
      )
    ).toBe("https://www.newoaks.ai/chatbot-iframe/bf30caa9798c4c85a56a1cea5845c78a");
    expect(
      buildNewOaksIframeUrl(
        "bf30caa9798c4c85a56a1cea5845c78a",
        "https://chat.casesini.com/embed.min.js",
        "https://casesini.com"
      )
    ).toBe("https://chat.casesini.com/chatbot-iframe/bf30caa9798c4c85a56a1cea5845c78a");
    expect(
      buildNewOaksIframeUrl("bad", "https://www.newoaks.ai/embed.min.js", "https://casesini.com")
    ).toBeNull();
    expect(
      buildNewOaksIframeUrl("bf30caa9798c4c85a56a1cea5845c78a", "https://evil.example/embed.min.js", "https://casesini.com")
    ).toBeNull();

    expect(
      buildNewOaksIframeScriptUrl(
        "https://www.newoaks.ai/embed.min.js",
        "https://casesini.com"
      )
    ).toBe("https://www.newoaks.ai/embed.iframe.js");
    expect(
      buildNewOaksIframeScriptUrl(
        "https://chat.casesini.com/embed.min.js",
        "https://casesini.com"
      )
    ).toBe("https://chat.casesini.com/embed.iframe.js");
    expect(
      buildNewOaksIframeScriptUrl(
        "http://www.newoaks.ai/embed.min.js",
        "https://casesini.com"
      )
    ).toBeNull();
    expect(
      buildNewOaksIframeScriptUrl(
        "https://evil.example/embed.min.js",
        "https://casesini.com"
      )
    ).toBeNull();
    expect(
      buildNewOaksIframeScriptUrl("javascript:alert(1)", "https://casesini.com")
    ).toBeNull();
  });

  it("POST /api/public/catalog and POST /api/orders/track return NewOaks Success/Code/Message/Data envelopes", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    await db.insert(schema.orders).values({
      id: "ord_no_post_1",
      order_number: "CSN-202612-770099",
      customer_name: "NewOaks Buyer",
      customer_email: "no-buyer@example.com",
      customer_phone: "0812349988",
      shipping_address: {
        line1: "1 Test Rd",
        district: "Bang Rak",
        province: "Bangkok",
        postal_code: "10500",
        country_code: "TH",
      },
      locale: "th",
      currency: "THB",
      subtotal: "6990.00",
      shipping_fee: "0.00",
      total_amount: "6990.00",
      payment_provider: "paysolutions",
      payment_status: "paid",
      payment_ref: "777666555444",
      preorder_consent_at: now,
      fulfillment_stage: "china_warehouse",
      created_at: now,
      updated_at: now,
    });

    const catRes = await postPublicCatalog(
      new Request("https://casesini.com/api/public/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: "mini", max_price_thb: 10000 }),
      })
    );
    expect(catRes.status).toBe(200);
    const catBody = await catRes.json();
    expect(catBody.Success).toBe(true);
    expect(catBody.Code).toBe(200);
    expect(catBody.Data.total).toBe(1);
    expect(JSON.stringify(catBody)).not.toContain("tmall.com");

    const trkRes = await postTrackOrder(
      new Request("https://casesini.com/api/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber: "csn-202612-770099",
          contact: "9988",
        }),
      })
    );
    expect(trkRes.status).toBe(200);
    const trkBody = await trkRes.json();
    expect(trkBody.Success).toBe(true);
    expect(trkBody.Code).toBe(200);
    expect(trkBody.Data.fulfillment_stage).toBe("china_warehouse");
    expect(JSON.stringify(trkBody)).not.toContain("no-buyer@example.com");
  });
});
