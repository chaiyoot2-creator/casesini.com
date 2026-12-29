import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { calculateShippingFee, MAX_CART_QTY_PER_VARIANT } from "@/lib/payments/shipping";
import { resolveWholesaleUnitPrice } from "@/lib/pricing";
import { getClientIp, resetRateLimits } from "@/lib/rate-limit";
import { assertSafeExternalUrl, safeFetchExternal } from "@/lib/content/crypto";
import { upsertSocialJobForArticle } from "@/lib/content/scheduler";
import { loadImageBufferAsJpegForFacebook } from "@/lib/content/facebook";
import { saveMediaFromBase64 } from "@/mcp/media";
import { sourceRefSchema } from "@/app/api/admin/content/articles/route";
import {
  buildCustomerCookieHeader,
  createCustomerSessionToken,
  createPasswordResetToken,
  verifyPasswordResetToken,
} from "@/lib/customer-auth";
import { hashPassword } from "@/lib/auth";
import { GET as getAccountOrders } from "@/app/api/account/orders/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { POST as createOrderPost } from "@/app/api/checkout/order/route";

function collectKeys(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectKeys(v, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe("P0 & P1 Security, Bug Fixes & Ops Regression Suite", () => {
  let tempUploadDir = "";
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "casesini-p0p1-"));
    process.env.DATABASE_URL = "pglite://memory";
    process.env.UPLOAD_DIR = tempUploadDir;
    process.env.SEED_DEMO_DATA = "false";
    process.env.PAYMENT_MOCK_MODE = "true";
    process.env.CUSTOMER_SESSION_SECRET = "test-customer-secret-p0p1-1234567890";
    process.env.ADMIN_SESSION_SECRET = "test-admin-secret-p0p1-1234567890";
    process.env.CASESINI_MCP_ADMIN_TOKEN = "test-mcp-token-p0p1-1234567890";
    resetRateLimits();
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
    process.env = savedEnv;
    if (tempUploadDir) {
      await fs.rm(tempUploadDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it("enforces single-source shipping fee parity & max cart quantity", () => {
    expect(MAX_CART_QTY_PER_VARIANT).toBe(50);
    expect(calculateShippingFee(1999, "THB", "TH")).toBe(80);
    expect(calculateShippingFee(2000, "THB", "TH")).toBe(0);
    expect(calculateShippingFee(1500, "THB", "SG")).toBe(500);
    expect(calculateShippingFee(2500, "THB", "SG")).toBe(0);
    expect(calculateShippingFee(59.99, "USD", "TH")).toBe(3);
    expect(calculateShippingFee(59.99, "USD", "US")).toBe(15);
    expect(calculateShippingFee(60, "USD", "US")).toBe(0);
  });

  it("resolves wholesale tier pricing accurately", () => {
    const tiers = [
      { min_qty: 3, unit_price_thb: 900, unit_price_usd: 26 },
      { min_qty: 10, unit_price_thb: 750, unit_price_usd: 22 },
    ];
    expect(
      resolveWholesaleUnitPrice({
        qty: 1,
        basePriceThb: 1000,
        basePriceUsd: 30,
        tiers,
        currency: "THB",
      })
    ).toEqual({ unitPrice: 1000, tierAppliedMinQty: null });
    expect(
      resolveWholesaleUnitPrice({
        qty: 5,
        basePriceThb: 1000,
        basePriceUsd: 30,
        tiers,
        currency: "THB",
      })
    ).toEqual({ unitPrice: 900, tierAppliedMinQty: 3 });
    expect(
      resolveWholesaleUnitPrice({
        qty: 10,
        basePriceThb: 1000,
        basePriceUsd: 30,
        tiers,
        currency: "USD",
      })
    ).toEqual({ unitPrice: 22, tierAppliedMinQty: 10 });
  });

  it("prefers x-real-ip over spoofed leftmost X-Forwarded-For and picks rightmost XFF otherwise", () => {
    const req1 = new Request("https://casesini.com/api/test", {
      headers: {
        "x-real-ip": "203.0.113.10",
        "x-forwarded-for": "1.2.3.4, 203.0.113.10",
      },
    });
    expect(getClientIp(req1)).toBe("203.0.113.10");

    const req2 = new Request("https://casesini.com/api/test", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 198.51.100.77",
      },
    });
    expect(getClientIp(req2)).toBe("198.51.100.77");
  });

  it("allows public fc*/fd* domains while blocking IPv4-mapped IPv6, 0.0.0.0, fe90::1, and redirect-to-localhost SSRF", async () => {
    expect(assertSafeExternalUrl("https://fdroid.org/repo").hostname).toBe("fdroid.org");
    expect(assertSafeExternalUrl("https://fcdn.net/img.webp").hostname).toBe("fcdn.net");

    expect(() => assertSafeExternalUrl("http://[::ffff:127.0.0.1]/")).toThrow();
    expect(() => assertSafeExternalUrl("http://0.0.0.0/")).toThrow();
    expect(() => assertSafeExternalUrl("http://[fe90::1]/")).toThrow();

    const redirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1:3150/api/admin/overview" },
      });

    await expect(
      safeFetchExternal("https://example.com/feed.xml", { fetchImpl: redirectFetch })
    ).rejects.toThrow();
  });

  it("rejects javascript: URIs in sourceRefSchema", () => {
    expect(
      sourceRefSchema.safeParse({
        title: "Bad",
        url: "javascript:alert(1)",
        publisher: "Evil",
      }).success
    ).toBe(false);
    expect(
      sourceRefSchema.safeParse({
        title: "Good",
        url: "https://example.com/news",
        publisher: "Trusted",
      }).success
    ).toBe(true);
  });

  it("prevents guest order PII leak to unverified email accounts", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    const sharedEmail = "victim-guest@example.com";

    await db.insert(schema.customerUsers).values({
      id: "cus_unverified_p0",
      email: sharedEmail,
      name: "Attacker",
      password_hash: hashPassword("Password123!"),
      email_verified_at: null,
      token_version: 1,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    await db.insert(schema.orders).values({
      id: "ord_guest_p0",
      order_number: "CSN-202612-880011",
      customer_name: "Real Victim",
      customer_email: sharedEmail,
      customer_phone: "0891112222",
      customer_id: null,
      shipping_address: {
        line1: "99 Secret Rd",
        district: "Pathum Wan",
        province: "Bangkok",
        postal_code: "10330",
        country_code: "TH",
      },
      locale: "th",
      currency: "THB",
      subtotal: "1000.00",
      shipping_fee: "80.00",
      total_amount: "1080.00",
      payment_provider: "paysolutions",
      payment_status: "paid",
      payment_ref: "999888777666",
      preorder_consent_at: now,
      fulfillment_stage: "pending_procurement",
      created_at: now,
      updated_at: now,
    });

    const token = createCustomerSessionToken({
      id: "cus_unverified_p0",
      email: sharedEmail,
      name: "Attacker",
      ver: 1,
    });
    const cookie = buildCustomerCookieHeader(token).split(";")[0];

    const res1 = await getAccountOrders(
      new Request("https://casesini.com/api/account/orders", {
        headers: { cookie },
      })
    );
    const data1 = await res1.json();
    expect(res1.status).toBe(200);
    expect(data1.orders).toHaveLength(0);

    // Once verified, guest order becomes visible
    await db
      .update(schema.customerUsers)
      .set({ email_verified_at: now })
      .where(eq(schema.customerUsers.id, "cus_unverified_p0"));

    const res2 = await getAccountOrders(
      new Request("https://casesini.com/api/account/orders", {
        headers: { cookie },
      })
    );
    const data2 = await res2.json();
    expect(data2.orders).toHaveLength(1);
    expect(data2.orders[0].order_number).toBe("CSN-202612-880011");
  });

  it("refuses to revert a published Facebook job or schedule with NULL scheduled_at", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    await db.insert(schema.articles).values({
      id: "art_p0_fb_guard",
      slug: "p0-fb-double-post-guard",
      article_type: "news_seo",
      category: "mini-pc",
      status: "published",
      th_content: {
        title: "ทดสอบป้องกันโพสต์ซ้ำ",
        metaTitle: "ทดสอบ",
        metaDescription: "รายละเอียด",
        tag: "Mini PC",
        readingTime: "2 นาที",
        directAnswer: "สรุป",
        sections: [{ heading: "H2", body: "Content" }],
      },
      en_content: {
        title: "FB Guard Test",
        metaTitle: "FB Guard",
        metaDescription: "Details",
        tag: "Mini PC",
        readingTime: "2 min",
        directAnswer: "Summary",
        sections: [{ heading: "H2", body: "Content" }],
      },
      published_at: now,
      created_at: now,
      updated_at: now,
    });

    const job = await upsertSocialJobForArticle({
      articleId: "art_p0_fb_guard",
      platform: "facebook_page",
      status: "scheduled",
      scheduled_at: null,
      caption: "Should demote to draft when scheduled_at is null",
    });
    expect(job.status).toBe("draft");

    // Mark as published
    await db
      .update(schema.socialPublishJobs)
      .set({
        status: "published",
        published_at: now,
        external_post_id: "fb_12345",
      })
      .where(eq(schema.socialPublishJobs.id, job.id));

    // Attempt to revert to draft/scheduled must be ignored
    const after = await upsertSocialJobForArticle({
      articleId: "art_p0_fb_guard",
      platform: "facebook_page",
      status: "scheduled",
      scheduled_at: new Date(Date.now() + 60_000),
      caption: "Attempted overwrite",
    });
    expect(after.status).toBe("published");
    expect(after.external_post_id).toBe("fb_12345");
  });

  it("round-trips saveMediaFromBase64 -> loadImageBufferAsJpegForFacebook", async () => {
    const webpBuf = await sharp({
      create: { width: 12, height: 12, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } },
    })
      .webp()
      .toBuffer();

    const saved = await saveMediaFromBase64(
      webpBuf.toString("base64"),
      "p0-roundtrip",
      "image/webp"
    );

    const jpeg = await loadImageBufferAsJpegForFacebook(saved.url);
    expect(jpeg.mime).toBe("image/jpeg");
    expect(jpeg.buffer[0]).toBe(0xff);
    expect(jpeg.buffer[1]).toBe(0xd8);
  });

  it("enforces MOQ and applies wholesale tiers authoritatively on POST /api/checkout/order", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    await db.insert(schema.products).values({
      id: "prod_moq_p1",
      slug: "moq-wholesale-widget",
      category: "gadgets",
      status: "published",
      th_content: {
        title: "วิดเจ็ตขายส่ง",
        meta_title: "วิดเจ็ต",
        meta_description: "รายละเอียด",
        intro: "แนะนำ",
        bullets: ["ดี"],
        specs: {},
        target_audience: "ทั่วไป",
        keywords: [],
      },
      en_content: {
        title: "Wholesale Widget",
        meta_title: "Widget",
        meta_description: "Desc",
        intro: "Intro",
        bullets: ["Good"],
        specs: {},
        target_audience: "General",
        keywords: [],
      },
      images: [],
      created_at: now,
      updated_at: now,
    });
    await db.insert(schema.productVariants).values({
      id: "var_moq_p1",
      product_id: "prod_moq_p1",
      sku: "CSN-MOQ-01",
      name_th: "มาตรฐาน",
      name_en: "Standard",
      source_price: "50.00",
      source_currency: "CNY",
      moq: 2,
      wholesale_tiers_thb: [
        {
          min_qty: 5,
          unit_price_thb: 800,
          unit_price_usd: 23,
          source_unit_price: 40,
          source_currency: "CNY",
        },
      ],
      price_thb: "1000.00",
      price_usd: "29.00",
      est_margin_pct: "25.00",
      stock_status: "preorder",
      sort_order: 0,
    });

    const basePayload = {
      customer_name: "Buyer",
      customer_email: "buyer@example.com",
      customer_phone: "0812345678",
      shipping_address: {
        line1: "1 Main St",
        district: "Bang Rak",
        province: "Bangkok",
        postal_code: "10500",
        country_code: "TH",
      },
      currency: "THB",
      payment_provider: "paysolutions",
      paysolutions_channel: "promptpay",
      preorder_consent: true,
      locale: "th",
    };

    // qty 1 < moq 2 -> 400 MOQ_NOT_MET
    const resLow = await createOrderPost(
      new Request("https://casesini.com/api/checkout/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basePayload,
          items: [{ variant_id: "var_moq_p1", qty: 1 }],
        }),
      })
    );
    expect(resLow.status).toBe(400);
    expect((await resLow.json()).code).toBe("MOQ_NOT_MET");

    // qty 5 -> wholesale tier 800 THB/unit applied => subtotal 4000, free shipping
    const resTier = await createOrderPost(
      new Request("https://casesini.com/api/checkout/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basePayload,
          items: [{ variant_id: "var_moq_p1", qty: 5 }],
        }),
      })
    );
    expect(resTier.status).toBe(201);
    const dataTier = await resTier.json();
    expect(dataTier.order.subtotal).toBe(4000);
    expect(dataTier.order.shipping_fee).toBe(0);
    expect(dataTier.items[0].unit_price).toBe(800);
  });

  it("supports single-use password reset tokens and invalidates prior token_version", async () => {
    const db = await ensureDbReady();
    const now = new Date();
    await db.insert(schema.customerUsers).values({
      id: "cus_reset_p1",
      email: "reset-user@example.com",
      name: "Reset User",
      password_hash: hashPassword("OldPassword1!"),
      token_version: 1,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    const token = createPasswordResetToken({
      id: "cus_reset_p1",
      email: "reset-user@example.com",
      ver: 1,
    });
    expect(verifyPasswordResetToken(token)?.id).toBe("cus_reset_p1");
    expect(verifyPasswordResetToken(`${token}tamper`)).toBeNull();
    expect(
      verifyPasswordResetToken(
        createPasswordResetToken(
          { id: "cus_reset_p1", email: "reset-user@example.com", ver: 1 },
          -10
        )
      )
    ).toBeNull();

    const res1 = await resetPasswordPost(
      new Request("https://casesini.com/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: "NewPassword9!" }),
      })
    );
    expect(res1.status).toBe(200);

    // Reusing the same token must fail (token_version bumped to 2)
    const res2 = await resetPasswordPost(
      new Request("https://casesini.com/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: "AnotherPassword9!" }),
      })
    );
    expect(res2.status).toBe(400);
    expect((await res2.json()).code).toBe("INVALID_RESET_TOKEN");
  });

  it("maintains exact 1:1 recursive key parity between messages/th.json and messages/en.json", async () => {
    const th = JSON.parse(await fs.readFile(path.resolve("messages/th.json"), "utf8"));
    const en = JSON.parse(await fs.readFile(path.resolve("messages/en.json"), "utf8"));
    expect(collectKeys(th)).toEqual(collectKeys(en));
  });
});
