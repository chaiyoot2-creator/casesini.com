import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

// Configure test environment before importing DB/route modules
process.env.DATABASE_URL = "pglite://memory";
process.env.PAYMENT_MOCK_MODE = "true";
process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-secret";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.skillhall.art";
process.env.SEED_DEMO_DATA = "true";

import { closeDb, ensureDbReady } from "../src/db";
import * as schema from "../src/db/schema";
import {
  isPaymentMockMode,
} from "../src/lib/payments/config";
import {
  buildHostedCheckoutPayload,
  generatePaySolutionsRefno,
  mockApprovePaySolutions,
  mockResetPaySolutionsStore,
  verifyPaySolutionsOrder,
} from "../src/lib/payments/paysolutions";
import {
  mockResetPayPalStore,
  resolvePayPalCurrency,
  signMockPayPalWebhook,
  verifyPayPalWebhookSignature,
} from "../src/lib/payments/paypal";

import { POST as checkoutOrderPOST } from "../src/app/api/checkout/order/route";
import { POST as paypalCapturePOST } from "../src/app/api/checkout/paypal/capture/route";
import { POST as mockConfirmPOST } from "../src/app/api/checkout/mock-confirm/route";
import { POST as paySolutionsWebhookPOST } from "../src/app/api/webhooks/paysolutions/route";
import { POST as paypalWebhookPOST } from "../src/app/api/webhooks/paypal/route";
import { GET as trackOrderGET } from "../src/app/api/orders/track/route";
import { GET as orderStatusGET } from "../src/app/api/orders/status/route";
import { GET as healthGET } from "../src/app/api/health/route";
import { POST as adminLoginPOST } from "../src/app/api/admin/login/route";
import { POST as adminChangePasswordPOST } from "../src/app/api/admin/change-password/route";
import { POST as adminLogoutPOST } from "../src/app/api/admin/logout/route";
import { GET as adminSessionGET } from "../src/app/api/admin/session/route";
import { GET as adminOverviewGET } from "../src/app/api/admin/overview/route";
import { GET as adminProductsGET } from "../src/app/api/admin/products/route";
import { PATCH as adminProductPATCH } from "../src/app/api/admin/products/[id]/route";
import { GET as adminFxGET, PUT as adminFxPUT } from "../src/app/api/admin/fx/route";
import { POST as adminFxRecalcPOST } from "../src/app/api/admin/fx/recalculate/route";
import { GET as adminProcurementGET } from "../src/app/api/admin/procurement/route";
import { GET as adminBatchesGET, POST as adminBatchesPOST } from "../src/app/api/admin/batches/route";
import { PATCH as adminBatchPATCH } from "../src/app/api/admin/batches/[id]/route";
import { PATCH as adminProcItemPATCH } from "../src/app/api/admin/procurement/items/[id]/route";
import { GET as adminOrdersGET } from "../src/app/api/admin/orders/route";
import { POST as adminOrdersAdvancePOST } from "../src/app/api/admin/orders/advance/route";

function jsonReq(
  url: string,
  method: string,
  body?: unknown,
  headers?: Record<string, string>
): Request {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(headers ?? {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("CASESINI Payments, Webhooks, Tracking & Admin APIs", () => {
  beforeAll(async () => {
    mockResetPaySolutionsStore();
    mockResetPayPalStore();
    await ensureDbReady();
  });

  afterAll(async () => {
    mockResetPaySolutionsStore();
    mockResetPayPalStore();
    await closeDb();
  });

  it("GET /api/health verifies DB connectivity and returns 200", async () => {
    const res = await healthGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.db).toBe("connected");
    expect(data.driver).toBe("pglite");
    expect(typeof data.timestamp).toBe("string");
  });

  it("rejects checkout when preorder_consent is false (400)", async () => {
    const res = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_case_16p_obs", qty: 1 }],
        customer_name: "Somchai Dev",
        customer_email: "somchai@example.com",
        customer_phone: "0891112233",
        shipping_address: {
          line1: "123 Rama 9 Rd",
          district: "Huai Khwang",
          province: "Bangkok",
          postal_code: "10310",
          country_code: "TH",
        },
        currency: "THB",
        payment_provider: "paysolutions",
        paysolutions_channel: "promptpay",
        preorder_consent: false,
        locale: "th",
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe("PREORDER_CONSENT_REQUIRED");
  });

  it("ignores client-side price tampering and computes authoritative DB price + shipping", async () => {
    const db = await ensureDbReady();
    const [variant] = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, "var_case_16p_obs"))
      .limit(1);
    expect(variant).toBeDefined();
    const expectedUnitThb = Number.parseFloat(variant.price_thb);

    // Client tries to inject tampered price fields
    const res = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [
          {
            variant_id: "var_case_16p_obs",
            qty: 1,
            price: 1,
            unit_price: 1,
          },
        ],
        subtotal: 1,
        shipping_fee: 0,
        total_amount: 1,
        customer_name: "Tamper Tester",
        customer_email: "tamper@example.com",
        customer_phone: "0895559999",
        shipping_address: {
          line1: "45 Sukhumvit Rd",
          district: "Watthana",
          province: "Bangkok",
          postal_code: "10110",
          country_code: "TH",
        },
        currency: "THB",
        payment_provider: "paysolutions",
        paysolutions_channel: "promptpay",
        preorder_consent: true,
        locale: "th",
      })
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.order.subtotal).toBe(expectedUnitThb);
    const expectedShipping = expectedUnitThb >= 2000 ? 0 : 80;
    expect(data.order.shipping_fee).toBe(expectedShipping);
    expect(data.order.total_amount).toBe(expectedUnitThb + expectedShipping);
    expect(data.order.total_amount).toBeGreaterThan(100);
    expect(data.mock_mode).toBe(true);
    expect(data.promptpay.image).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(data.order.payment_ref).toMatch(/^\d{12}$/);
  });

  it("PaySolutions PromptPay S2S verification, amount-mismatch rejection, and webhook idempotency", async () => {
    // 1. Create PromptPay order
    const createRes = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_aix1_barebone", qty: 1 }],
        customer: {
          name: "PromptPay Buyer",
          email: "promptpay.buyer@example.com",
          phone: "081-234-8765",
        },
        shipping_address: {
          line1: "88 Silom Rd",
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
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const refno: string = created.order.payment_ref;
    const orderId: string = created.order.id;
    const orderNumber: string = created.order.order_number;
    const totalAmount: number = created.order.total_amount;

    // 2. Spoofed webhook before gateway marks paid -> S2S rejects, order stays pending
    const spoofedRes = await paySolutionsWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paysolutions", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `refno=${refno}&status=CP&total=${totalAmount}`,
      })
    );
    expect(spoofedRes.status).toBe(200);
    const spoofedData = await spoofedRes.json();
    expect(spoofedData.verified).toBe(false);
    expect(spoofedData.reason).toBe("payment_not_completed");

    // 3. Amount mismatch in S2S check -> rejected, order stays pending
    mockApprovePaySolutions(refno, { total: totalAmount - 500 });
    const mismatchCheck = await verifyPaySolutionsOrder({
      refno,
      expectedTotalThb: totalAmount,
    });
    expect(mismatchCheck.verified).toBe(false);
    expect(mismatchCheck.reason).toBe("amount_mismatch");

    const mismatchWebhookRes = await paySolutionsWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paysolutions", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `refno=${refno}&status=CP&total=${totalAmount}`,
      })
    );
    expect(mismatchWebhookRes.status).toBe(200);
    const mismatchWebhookData = await mismatchWebhookRes.json();
    expect(mismatchWebhookData.verified).toBe(false);
    expect(mismatchWebhookData.reason).toBe("amount_mismatch");

    // 4. Exact total approved -> webhook settles order to paid + pending_procurement
    mockApprovePaySolutions(refno, { total: totalAmount });
    const firstWebhookRes = await paySolutionsWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paysolutions", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `refno=${refno}&status=CP`,
      })
    );
    expect(firstWebhookRes.status).toBe(200);
    const firstData = await firstWebhookRes.json();
    expect(firstData.ok).toBe(true);
    expect(firstData.verified).toBe(true);
    expect(firstData.already_paid).toBe(false);
    expect(firstData.order_number).toBe(orderNumber);

    // 5. Duplicate webhook -> idempotent, zero duplicate pending_procurement timeline events
    const dupWebhookRes = await paySolutionsWebhookPOST(
      new Request(
        `https://casesini.skillhall.art/api/webhooks/paysolutions?refno=${refno}`,
        { method: "POST" }
      )
    );
    expect(dupWebhookRes.status).toBe(200);
    const dupData = await dupWebhookRes.json();
    expect(dupData.ok).toBe(true);
    expect(dupData.already_paid).toBe(true);

    const db = await ensureDbReady();
    const events = await db
      .select()
      .from(schema.orderTimelineEvents)
      .where(eq(schema.orderTimelineEvents.order_id, orderId));
    const paidEvents = events.filter((e) => e.stage === "pending_procurement");
    expect(paidEvents).toHaveLength(1);

    // 6. Status poll endpoint verifies ref
    const badStatusRes = await orderStatusGET(
      new Request(
        `https://casesini.skillhall.art/api/orders/status?orderNumber=${orderNumber}&ref=000000000000`
      )
    );
    expect(badStatusRes.status).toBe(403);

    const goodStatusRes = await orderStatusGET(
      new Request(
        `https://casesini.skillhall.art/api/orders/status?orderNumber=${orderNumber}&ref=${refno}`
      )
    );
    expect(goodStatusRes.status).toBe(200);
    const goodStatus = await goodStatusRes.json();
    expect(goodStatus.payment_status).toBe("paid");
    expect(goodStatus.fulfillment_stage).toBe("pending_procurement");
  });

  it("PaySolutions hosted checkout builds validated payload and /api/checkout/mock-confirm enforces mock guard", async () => {
    const refno = generatePaySolutionsRefno();
    expect(refno).toMatch(/^\d{12}$/);

    const hosted = buildHostedCheckoutPayload({
      orderNumber: "CSN-TEST-01",
      refno,
      amountThb: 1990,
      customerEmail: "hosted@example.com",
      productDetail: "CASESINI Hardware",
      locale: "en",
      channel: "installment",
    });
    expect(hosted.action).toBe("https://payments.paysolutions.asia/payment");
    expect(hosted.fields.cc).toBe("00");
    expect(hosted.fields.lang).toBe("EN");
    expect(hosted.fields.channel).toBe("installment");
    expect(hosted.fields.postbackurl).toBe(
      "https://casesini.skillhall.art/api/webhooks/paysolutions"
    );
    expect(hosted.fields.returnurl).toContain("https://casesini.skillhall.art/en/checkout/success");

    // Create hosted checkout order and confirm via mock-confirm
    const createRes = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_deck_graphite", qty: 1 }],
        customer_name: "Mock Confirm User",
        customer_email: "mockconfirm@example.com",
        customer_phone: "0860004321",
        shipping_address: {
          line1: "10 Ratchada Rd",
          province: "Bangkok",
          postal_code: "10400",
          country_code: "TH",
        },
        currency: "THB",
        payment_provider: "paysolutions",
        paysolutions_channel: "full",
        preorder_consent: true,
        locale: "en",
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.hosted_checkout.action).toBe("https://payments.paysolutions.asia/payment");

    const confirmRes = await mockConfirmPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/mock-confirm", "POST", {
        order_number: created.order.order_number,
      })
    );
    expect(confirmRes.status).toBe(200);
    const confirmed = await confirmRes.json();
    expect(confirmed.ok).toBe(true);
    expect(confirmed.order.payment_status).toBe("paid");

    // Verify 403 when PAYMENT_MOCK_MODE is disabled
    const prevMock = process.env.PAYMENT_MOCK_MODE;
    process.env.PAYMENT_MOCK_MODE = "false";
    try {
      const disabledRes = await mockConfirmPOST(
        jsonReq("https://casesini.skillhall.art/api/checkout/mock-confirm", "POST", {
          order_number: created.order.order_number,
        })
      );
      expect(disabledRes.status).toBe(403);
    } finally {
      process.env.PAYMENT_MOCK_MODE = prevMock;
    }
  });

  it("PayPal enforces Thailand domestic THB lock and idempotent capture", async () => {
    // Unit checks on resolvePayPalCurrency
    expect(resolvePayPalCurrency("USD", "TH")).toEqual({
      currency: "THB",
      locked: true,
      reason: "th_domestic_thb_required",
    });
    expect(resolvePayPalCurrency("THB", "th")).toEqual({
      currency: "THB",
      locked: false,
      reason: null,
    });
    expect(resolvePayPalCurrency("USD", "US")).toEqual({
      currency: "USD",
      locked: false,
      reason: null,
    });

    // Checkout requesting USD with Thailand address -> forced THB
    const createRes = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_orin_dev", qty: 1 }],
        customer_name: "Bangkok PayPal User",
        customer_email: "bkk.paypal@example.com",
        customer_phone: "0829991122",
        shipping_address: {
          line1: "22 Sathorn Rd",
          district: "Sathorn",
          province: "Bangkok",
          postal_code: "10120",
          country_code: "TH",
        },
        currency: "USD",
        payment_provider: "paypal",
        preorder_consent: true,
        locale: "en",
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.order.currency).toBe("THB");
    expect(created.currency_lock.locked).toBe(true);
    expect(created.currency_lock.reason).toBe("th_domestic_thb_required");
    expect(created.currency_lock_note).toBeTruthy();
    expect(created.paypal.order_id).toMatch(/^MOCK-PP-/);

    // Capture once
    const cap1 = await paypalCapturePOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/paypal/capture", "POST", {
        paypal_order_id: created.paypal.order_id,
        order_number: created.order.order_number,
      })
    );
    expect(cap1.status).toBe(200);
    const cap1Data = await cap1.json();
    expect(cap1Data.ok).toBe(true);
    expect(cap1Data.already_paid).toBe(false);
    expect(cap1Data.order.payment_status).toBe("paid");
    expect(cap1Data.order.fulfillment_stage).toBe("pending_procurement");

    // Capture second time -> idempotent, no duplicate timeline event
    const cap2 = await paypalCapturePOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/paypal/capture", "POST", {
        paypal_order_id: created.paypal.order_id,
      })
    );
    expect(cap2.status).toBe(200);
    const cap2Data = await cap2.json();
    expect(cap2Data.ok).toBe(true);
    expect(cap2Data.already_paid).toBe(true);

    const db = await ensureDbReady();
    const events = await db
      .select()
      .from(schema.orderTimelineEvents)
      .where(eq(schema.orderTimelineEvents.order_id, created.order.id));
    expect(events.filter((e) => e.stage === "pending_procurement")).toHaveLength(1);
  });

  it("PayPal webhook rejects missing/bad signatures (401) and processes valid signed events idempotently", async () => {
    // Create international USD PayPal order
    const createRes = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_dock_std", qty: 1 }],
        customer_name: "US Buyer",
        customer_email: "us.buyer@example.com",
        customer_phone: "+14155550199",
        shipping_address: {
          line1: "500 Market St",
          province: "CA",
          postal_code: "94105",
          country_code: "US",
        },
        currency: "USD",
        payment_provider: "paypal",
        preorder_consent: true,
        locale: "en",
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.order.currency).toBe("USD");
    expect(created.currency_lock.locked).toBe(false);

    const webhookEvent = {
      id: "WH-EVT-PAYPAL-0001",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      resource: {
        id: "CAP-LIVE-998877",
        status: "COMPLETED",
        custom_id: created.order.order_number,
        amount: {
          value: created.order.total_amount.toFixed(2),
          currency_code: "USD",
        },
        supplementary_data: {
          related_ids: {
            order_id: created.paypal.order_id,
          },
        },
      },
    };
    const rawBody = JSON.stringify(webhookEvent);

    // 1. Missing headers -> 401
    const missingSigRes = await paypalWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paypal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: rawBody,
      })
    );
    expect(missingSigRes.status).toBe(401);

    // 2. Bad signature -> 401
    const badSigRes = await paypalWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paypal", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paypal-transmission-id": "tx-001",
          "paypal-transmission-time": "2026-12-27T05:00:00Z",
          "paypal-cert-url": "https://api.sandbox.paypal.com/cert",
          "paypal-auth-algo": "SHA256withRSA",
          "paypal-transmission-sig": "tampered-bad-signature",
        },
        body: rawBody,
      })
    );
    expect(badSigRes.status).toBe(401);

    // 3. Valid signed webhook -> 200 and settles order
    const validSig = signMockPayPalWebhook(rawBody, {
      transmissionId: "tx-002",
      transmissionTime: "2026-12-27T05:01:00Z",
    });
    const signedHeaders = {
      "content-type": "application/json",
      "paypal-transmission-id": "tx-002",
      "paypal-transmission-time": "2026-12-27T05:01:00Z",
      "paypal-cert-url": "https://api.sandbox.paypal.com/cert",
      "paypal-auth-algo": "SHA256withRSA",
      "paypal-transmission-sig": validSig,
    };

    const okRes = await paypalWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paypal", {
        method: "POST",
        headers: signedHeaders,
        body: rawBody,
      })
    );
    expect(okRes.status).toBe(200);
    const okData = await okRes.json();
    expect(okData.ok).toBe(true);
    expect(okData.already_paid).toBe(false);

    // 4. Duplicate event_id -> deduplicated idempotently
    const dupRes = await paypalWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/paypal", {
        method: "POST",
        headers: signedHeaders,
        body: rawBody,
      })
    );
    expect(dupRes.status).toBe(200);
    const dupData = await dupRes.json();
    expect(dupData.ok).toBe(true);
    expect(dupData.duplicate).toBe(true);
  });

  it("public order tracker verifies email or last 4 phone digits and hides PII/sourcing fields", async () => {
    // Seeded demo order: CSN-202612-0001, demo@casesini.com, 0812345678
    const wrongRes = await trackOrderGET(
      new Request(
        "https://casesini.skillhall.art/api/orders/track?orderNumber=CSN-202612-0001&contact=wrong@example.com"
      )
    );
    expect(wrongRes.status).toBe(404);

    // Case-insensitive email succeeds
    const byEmailRes = await trackOrderGET(
      new Request(
        "https://casesini.skillhall.art/api/orders/track?orderNumber=CSN-202612-0001&contact=DEMO@CASESINI.COM"
      )
    );
    expect(byEmailRes.status).toBe(200);
    const tracked = await byEmailRes.json();
    expect(tracked.order_number).toBe("CSN-202612-0001");
    expect(tracked.payment_status).toBe("paid");
    expect(tracked.fulfillment_stage).toBe("china_warehouse");
    expect(tracked.timeline.length).toBeGreaterThanOrEqual(3);
    expect(tracked.customer_email).toBeUndefined();
    expect(tracked.customer_phone).toBeUndefined();
    expect(tracked.shipping_address).toBeUndefined();
    expect(tracked.items[0].source_url).toBeUndefined();
    expect(tracked.items[0].supplier_sku_id).toBeUndefined();

    // Last 4 digits of phone succeeds
    const byPhoneRes = await trackOrderGET(
      new Request(
        "https://casesini.skillhall.art/api/orders/track?orderNumber=CSN-202612-0001&contact=5678"
      )
    );
    expect(byPhoneRes.status).toBe(200);
  });

  it("Admin APIs require auth (401), support httpOnly cookie login, FX, procurement, batching & forward-only advance", async () => {
    // 1. Unauthenticated overview -> 401
    const unauthRes = await adminOverviewGET(
      new Request("https://casesini.skillhall.art/api/admin/overview")
    );
    expect(unauthRes.status).toBe(401);

    // 2. Bad login (wrong email / wrong password) -> 401
    const badEmailLogin = await adminLoginPOST(
      jsonReq("https://casesini.skillhall.art/api/admin/login", "POST", {
        email: "nobody@casesini.skillhall.art",
        password: "Casesini@2026!",
      })
    );
    expect(badEmailLogin.status).toBe(401);

    const badPassLogin = await adminLoginPOST(
      jsonReq("https://casesini.skillhall.art/api/admin/login", "POST", {
        email: "admin@casesini.skillhall.art",
        password: "wrong-password",
      })
    );
    expect(badPassLogin.status).toBe(401);

    // 3. Valid email + password login -> sets signed httpOnly cookie
    const loginRes = await adminLoginPOST(
      jsonReq("https://casesini.skillhall.art/api/admin/login", "POST", {
        email: "ADMIN@CASESINI.SKILLHALL.ART",
        password: "Casesini@2026!",
      })
    );
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    expect(loginData.authenticated).toBe(true);
    expect(loginData.admin.email).toBe("admin@casesini.skillhall.art");
    const setCookie = loginRes.headers.get("set-cookie");
    expect(setCookie).toContain("casesini_admin_session=");
    expect(setCookie).toContain("HttpOnly");
    const cookiePair = setCookie!.split(";")[0];
    const authHeaders = { cookie: cookiePair };

    // 3b. Bearer MCP token still works for /api/admin/* automation
    const bearerSessionRes = await adminSessionGET(
      new Request("https://casesini.skillhall.art/api/admin/session", {
        headers: { authorization: "Bearer test-admin-secret" },
      })
    );
    const bearerSession = await bearerSessionRes.json();
    expect(bearerSession.authenticated).toBe(true);
    expect(bearerSession.via).toBe("bearer");

    // 3c. Change password works and rejects wrong current password
    const badChangeRes = await adminChangePasswordPOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/change-password",
        "POST",
        {
          current_password: "wrong-current-password",
          new_password: "NewStrongPassword#2027",
        },
        authHeaders
      )
    );
    expect(badChangeRes.status).toBe(401);

    const changeRes = await adminChangePasswordPOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/change-password",
        "POST",
        {
          current_password: "Casesini@2026!",
          new_password: "NewStrongPassword#2027",
        },
        authHeaders
      )
    );
    expect(changeRes.status).toBe(200);

    // Old password rejected, new password accepted
    const oldPwLogin = await adminLoginPOST(
      jsonReq("https://casesini.skillhall.art/api/admin/login", "POST", {
        email: "admin@casesini.skillhall.art",
        password: "Casesini@2026!",
      })
    );
    expect(oldPwLogin.status).toBe(401);

    const newPwLogin = await adminLoginPOST(
      jsonReq("https://casesini.skillhall.art/api/admin/login", "POST", {
        email: "admin@casesini.skillhall.art",
        password: "NewStrongPassword#2027",
      })
    );
    expect(newPwLogin.status).toBe(200);
    // Rotate authHeaders cookie to the newly issued post-password-change session
    authHeaders.cookie = (newPwLogin.headers.get("set-cookie") ?? "").split(";")[0];

    // 4. Session & Overview work with rotated cookie (old cookie was revoked on password change)
    const sessionRes = await adminSessionGET(
      new Request("https://casesini.skillhall.art/api/admin/session", {
        headers: authHeaders,
      })
    );
    const sessionData = await sessionRes.json();
    expect(sessionData.authenticated).toBe(true);
    expect(sessionData.admin.email).toBe("admin@casesini.skillhall.art");

    const overviewRes = await adminOverviewGET(
      new Request("https://casesini.skillhall.art/api/admin/overview", {
        headers: authHeaders,
      })
    );
    expect(overviewRes.status).toBe(200);
    const overview = await overviewRes.json();
    expect(overview.products.published).toBeGreaterThanOrEqual(6);
    expect(overview.revenue.paid_orders_count).toBeGreaterThanOrEqual(3);

    // 5. Products list & status toggle
    const productsRes = await adminProductsGET(
      new Request("https://casesini.skillhall.art/api/admin/products", {
        headers: authHeaders,
      })
    );
    expect(productsRes.status).toBe(200);
    const productsData = await productsRes.json();
    expect(productsData.products.length).toBeGreaterThanOrEqual(6);

    const patchRes = await adminProductPATCH(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/products/prod_oculink_egpu_dock",
        "PATCH",
        { action: "publish" },
        authHeaders
      ),
      { params: Promise.resolve({ id: "prod_oculink_egpu_dock" }) }
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).product.status).toBe("published");

    // 6. FX GET / PUT / dry-run recalculate
    const fxGetRes = await adminFxGET(
      new Request("https://casesini.skillhall.art/api/admin/fx", {
        headers: authHeaders,
      })
    );
    expect(fxGetRes.status).toBe(200);

    const fxPutRes = await adminFxPUT(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/fx",
        "PUT",
        { cny_to_thb: 5.15 },
        authHeaders
      )
    );
    expect(fxPutRes.status).toBe(200);
    expect((await fxPutRes.json()).cny_to_thb).toBe(5.15);

    const recalcRes = await adminFxRecalcPOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/fx/recalculate",
        "POST",
        { dry_run: true, respect_overrides: true },
        authHeaders
      )
    );
    expect(recalcRes.status).toBe(200);
    const recalcData = await recalcRes.json();
    expect(recalcData.dry_run).toBe(true);
    expect(recalcData.applied).toBe(false);
    expect(recalcData.affected_variants).toBeGreaterThanOrEqual(13);

    // 7. Procurement -> Create Batch -> Advance Stage (forward-only + PayPal tracking push)
    const procRes = await adminProcurementGET(
      new Request("https://casesini.skillhall.art/api/admin/procurement", {
        headers: authHeaders,
      })
    );
    expect(procRes.status).toBe(200);
    const procData = await procRes.json();
    expect(procData.pending_order_count).toBeGreaterThanOrEqual(2);
    expect(procData.groups.length).toBeGreaterThanOrEqual(1);
    expect(procData.summary).toBeDefined();
    expect(procData.summary.unpurchased_items).toBeGreaterThanOrEqual(1);

    // Update per-item procurement tracking (PO / CN tracking / status)
    const firstItemId = procData.groups[0].order_item_ids[0] as string;
    const itemPatchRes = await adminProcItemPATCH(
      jsonReq(
        `https://casesini.skillhall.art/api/admin/procurement/items/${firstItemId}`,
        "PATCH",
        {
          procurement_status: "bought",
          supplier_po_ref: "TB-PO-999111",
          cn_tracking_number: "SF9988776655",
          actual_source_cost: 520,
          procurement_note: "Confirmed color & specs",
        },
        authHeaders
      ),
      { params: Promise.resolve({ id: firstItemId }) }
    );
    expect(itemPatchRes.status).toBe(200);
    const itemPatchData = await itemPatchRes.json();
    expect(itemPatchData.item.procurement_status).toBe("bought");
    expect(itemPatchData.item.supplier_po_ref).toBe("TB-PO-999111");
    expect(itemPatchData.item.bought_at).toBeTruthy();

    const allPendingOrderIds = Array.from(
      new Set<string>(
        procData.groups.flatMap(
          (g: { order_ids: string[] }) => g.order_ids
        )
      )
    );

    const batchRes = await adminBatchesPOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/batches",
        "POST",
        {
          batch_code: "CSN-CN-TEST-W01",
          warehouse_code: "GZ-TEST",
          shipping_agent: "J&T Cargo",
          cn_master_tracking: "CNTH-MASTER-01",
          supplier_po_refs: ["TB-999111"],
          order_ids: allPendingOrderIds,
        },
        authHeaders
      )
    );
    expect(batchRes.status).toBe(201);
    const batchData = await batchRes.json();
    expect(batchData.batch.stage).toBe("ordered");
    expect(batchData.batch.shipping_agent).toBe("J&T Cargo");
    expect(batchData.batch.supplier_po_refs).toEqual(
      expect.arrayContaining(["TB-999111", "TB-PO-999111"])
    );

    // Enriched GET /api/admin/batches & PATCH /api/admin/batches/[id]
    const batchesListRes = await adminBatchesGET(
      new Request("https://casesini.skillhall.art/api/admin/batches", {
        headers: authHeaders,
      })
    );
    expect(batchesListRes.status).toBe(200);
    const batchesListData = await batchesListRes.json();
    const createdBatchView = batchesListData.batches.find(
      (b: { id: string }) => b.id === batchData.batch.id
    );
    expect(createdBatchView).toBeDefined();
    expect(createdBatchView.order_count).toBe(allPendingOrderIds.length);
    expect(createdBatchView.item_count).toBeGreaterThanOrEqual(1);
    expect(createdBatchView.orders.length).toBe(allPendingOrderIds.length);

    const batchPatchRes = await adminBatchPATCH(
      jsonReq(
        `https://casesini.skillhall.art/api/admin/batches/${batchData.batch.id}`,
        "PATCH",
        {
          cn_master_tracking: "CNTH-MASTER-UPDATED",
          notes: "Departed Guangzhou hub",
        },
        authHeaders
      ),
      { params: Promise.resolve({ id: batchData.batch.id }) }
    );
    expect(batchPatchRes.status).toBe(200);
    const batchPatchData = await batchPatchRes.json();
    expect(batchPatchData.batch.cn_master_tracking).toBe("CNTH-MASTER-UPDATED");

    // Advance batch forward to shipped with tracking -> triggers PayPal tracking push for PayPal orders
    const advRes = await adminOrdersAdvancePOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/orders/advance",
        "POST",
        {
          batch_id: batchData.batch.id,
          next_stage: "shipped",
          tracking_number: "TH9988776655",
          carrier: "THAILAND_POST",
        },
        authHeaders
      )
    );
    expect(advRes.status).toBe(200);
    const advData = await advRes.json();
    expect(advData.ok).toBe(true);
    expect(advData.next_stage).toBe("shipped");
    expect(advData.paypal_tracking_results.length).toBeGreaterThanOrEqual(1);
    expect(advData.paypal_tracking_results[0].ok).toBe(true);

    // Backward transition rejected (400)
    const backwardRes = await adminOrdersAdvancePOST(
      jsonReq(
        "https://casesini.skillhall.art/api/admin/orders/advance",
        "POST",
        {
          batch_id: batchData.batch.id,
          next_stage: "in_transit",
        },
        authHeaders
      )
    );
    expect(backwardRes.status).toBe(400);

    // Admin orders list works
    const ordersRes = await adminOrdersGET(
      new Request("https://casesini.skillhall.art/api/admin/orders", {
        headers: authHeaders,
      })
    );
    expect(ordersRes.status).toBe(200);
    expect((await ordersRes.json()).orders.length).toBeGreaterThanOrEqual(4);

    // Logout clears cookie
    const logoutRes = await adminLogoutPOST();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("enforces production guard on PAYMENT_MOCK_MODE, PaySolutions THB-only rule, and PayPal refund/live-verify", async () => {
    // 1. Production guard on PAYMENT_MOCK_MODE
    const prevEnv = process.env.NODE_ENV;
    const prevAllow = process.env.ALLOW_PAYMENT_MOCK;
    const prevMock = process.env.PAYMENT_MOCK_MODE;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      process.env.PAYMENT_MOCK_MODE = "true";
      delete process.env.ALLOW_PAYMENT_MOCK;
      expect(isPaymentMockMode()).toBe(false);

      process.env.ALLOW_PAYMENT_MOCK = "true";
      expect(isPaymentMockMode()).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      process.env.ALLOW_PAYMENT_MOCK = prevAllow;
      process.env.PAYMENT_MOCK_MODE = prevMock;
    }

    // 2. PaySolutions rejects USD currency
    const badCurrencyRes = await checkoutOrderPOST(
      jsonReq("https://casesini.skillhall.art/api/checkout/order", "POST", {
        items: [{ variant_id: "var_case_16p_obs", qty: 1 }],
        customer_name: "USD PS Tester",
        customer_email: "usd.ps@example.com",
        customer_phone: "0890001111",
        shipping_address: {
          line1: "1 Silom Rd",
          province: "Bangkok",
          postal_code: "10500",
          country_code: "TH",
        },
        currency: "USD",
        payment_provider: "paysolutions",
        preorder_consent: true,
        locale: "en",
      })
    );
    expect(badCurrencyRes.status).toBe(400);
    expect((await badCurrencyRes.json()).code).toBe("PAYSOLUTIONS_THB_ONLY");

    // 3. PayPal live signature verification fails closed when webhook ID is unset
    const prevMock2 = process.env.PAYMENT_MOCK_MODE;
    const prevWebhookId = process.env.PAYPAL_WEBHOOK_ID;
    try {
      process.env.PAYMENT_MOCK_MODE = "false";
      delete process.env.PAYPAL_WEBHOOK_ID;
      const failClosed = await verifyPayPalWebhookSignature(
        JSON.stringify({ id: "EVT-LIVE-1" }),
        {
          "paypal-transmission-id": "tx-live",
          "paypal-transmission-time": "2026-12-27T05:00:00Z",
          "paypal-cert-url": "https://api.paypal.com/cert",
          "paypal-auth-algo": "SHA256withRSA",
          "paypal-transmission-sig": "sig",
        }
      );
      expect(failClosed.verified).toBe(false);
      expect(failClosed.reason).toBe("webhook_id_not_configured");
    } finally {
      process.env.PAYMENT_MOCK_MODE = prevMock2;
      process.env.PAYPAL_WEBHOOK_ID = prevWebhookId;
    }
  });
});
