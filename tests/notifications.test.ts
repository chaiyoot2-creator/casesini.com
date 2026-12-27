import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

process.env.DATABASE_URL = "pglite://memory";
process.env.PAYMENT_MOCK_MODE = "true";
process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-secret";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.skillhall.art";
process.env.SEED_DEMO_DATA = "true";
process.env.LINE_CHANNEL_SECRET = "test-line-secret-xyz";
process.env.NEXT_PUBLIC_LINE_OA_ID = "@casesini";

import { closeDb, ensureDbReady } from "../src/db";
import * as schema from "../src/db/schema";
import {
  renderStageEmail,
  renderStageLineFlex,
} from "../src/lib/notifications/templates";
import { POST as checkoutOrderPOST } from "../src/app/api/checkout/order/route";
import { POST as mockConfirmPOST } from "../src/app/api/checkout/mock-confirm/route";
import { POST as adminBatchesPOST } from "../src/app/api/admin/batches/route";
import { POST as adminOrdersAdvancePOST } from "../src/app/api/admin/orders/advance/route";
import { GET as adminNotificationsGET } from "../src/app/api/admin/notifications/route";
import { POST as adminNotificationsResendPOST } from "../src/app/api/admin/notifications/resend/route";
import { GET as trackOrderGET } from "../src/app/api/orders/track/route";
import { POST as lineWebhookPOST } from "../src/app/api/webhooks/line/route";

const AUTH_HEADERS = {
  authorization: "Bearer test-admin-secret",
  "content-type": "application/json",
};

function signLineBody(rawBody: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");
}

describe("6-stage workflow, private hand-carry fields & Email/LINE OA notifications", () => {
  beforeAll(async () => {
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("never leaks hand-carry/air/flight/carrier details in customer Email HTML or LINE Flex JSON", () => {
    const order = {
      order_number: "CSN-202612-7777",
      customer_name: "Privacy Tester",
      locale: "th" as const,
      currency: "THB" as const,
      total_amount: 4490,
      tracking_number: "TH1234567890",
      carrier: "Flash Express",
      items: [
        {
          title_snapshot: "OCuLink eGPU Dock",
          qty: 1,
          sku: "CSN-ACC-OCUDOCK-STD",
        },
      ],
    };

    const email = renderStageEmail({ order, stage: "arrived_th" });
    const flex = renderStageLineFlex({ order, stage: "arrived_th" });
    const combined = `${email.subject} ${email.html} ${flex.altText} ${JSON.stringify(
      flex.bubble
    )}`.toLowerCase();

    for (const forbidden of [
      "hand_carry",
      "hand-carry",
      "หิ้ว",
      "เครื่องบิน",
      "flight",
      "tg669",
      "airplane",
      "cargo",
    ]) {
      expect(combined).not.toContain(forbidden);
    }
    expect(email.html).toContain("https://line.me/R/oaMessage/@casesini/?BIND%20CSN-202612-7777");
  });

  it("runs full 6-stage lifecycle, hides internal transport metadata, binds LINE OA via webhook & logs notifications", async () => {
    // 1. Create & pay order via mock PaySolutions
    const createRes = await checkoutOrderPOST(
      new Request("https://casesini.skillhall.art/api/checkout/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [{ variant_id: "var_dock_std", qty: 1 }],
          customer_name: "LINE Buyer",
          customer_email: "line.buyer@example.com",
          customer_phone: "0815559988",
          shipping_address: {
            line1: "123 Sukhumvit",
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
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const orderId = created.order.id as string;
    const orderNumber = created.order.order_number as string;

    const confirmRes = await mockConfirmPOST(
      new Request("https://casesini.skillhall.art/api/checkout/mock-confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_number: orderNumber }),
      })
    );
    expect(confirmRes.status).toBe(200);

    // 2. Create batch with INTERNAL hand-carry air fields
    const batchRes = await adminBatchesPOST(
      new Request("https://casesini.skillhall.art/api/admin/batches", {
        method: "POST",
        headers: AUTH_HEADERS,
        body: JSON.stringify({
          batch_code: "CSN-HC-TEST-01",
          warehouse_code: "GZ-WH02",
          transport_mode: "hand_carry_air",
          carrier_person: "SECRET_COURIER_SOMSAK",
          flight_or_round: "TG669-SECRET",
          supplier_po_refs: ["TB-HC-001"],
          order_ids: [orderId],
        }),
      })
    );
    expect(batchRes.status).toBe(201);
    const batchData = await batchRes.json();
    expect(batchData.batch.transport_mode).toBe("hand_carry_air");
    expect(batchData.batch.carrier_person).toBe("SECRET_COURIER_SOMSAK");

    // 3. Reject unsigned/bad LINE webhook (401)
    const unverifiedBindPayload = JSON.stringify({
      events: [
        {
          type: "message",
          replyToken: "reply-tok-unverified",
          source: { type: "user", userId: "U_ATTACKER_000" },
          message: { type: "text", text: `BIND ${orderNumber}` },
        },
      ],
    });
    const badLineRes = await lineWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/line", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-line-signature": "invalid-sig",
        },
        body: unverifiedBindPayload,
      })
    );
    expect(badLineRes.status).toBe(401);

    // 3b. Signed LINE webhook WITHOUT phone last-4 or HMAC bind token MUST NOT hijack line_user_id
    const unverifiedOkSigRes = await lineWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/line", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-line-signature": signLineBody(unverifiedBindPayload, "test-line-secret-xyz"),
        },
        body: unverifiedBindPayload,
      })
    );
    expect(unverifiedOkSigRes.status).toBe(200);
    const dbCheck = await ensureDbReady();
    const [orderAfterHijackAttempt] = await dbCheck
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    expect(orderAfterHijackAttempt?.line_user_id).toBeNull();

    // 4. Valid signed LINE webhook with last-4 phone proof (9988) binds order to U_LINE_BUYER_999
    const bindPayload = JSON.stringify({
      events: [
        {
          type: "message",
          replyToken: "reply-tok-123",
          source: { type: "user", userId: "U_LINE_BUYER_999" },
          message: { type: "text", text: `BIND ${orderNumber} 9988` },
        },
      ],
    });
    const okLineRes = await lineWebhookPOST(
      new Request("https://casesini.skillhall.art/api/webhooks/line", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-line-signature": signLineBody(bindPayload, "test-line-secret-xyz"),
        },
        body: bindPayload,
      })
    );
    expect(okLineRes.status).toBe(200);
    expect((await okLineRes.json()).handled).toBe(1);

    // 5. Advance china_warehouse -> arrived_th -> shipped -> delivered (skipping in_transit!)
    for (const step of [
      { next_stage: "china_warehouse" },
      { next_stage: "arrived_th" },
      { next_stage: "shipped", tracking_number: "FLASH9988", carrier: "Flash" },
      { next_stage: "delivered" },
    ]) {
      const adv = await adminOrdersAdvancePOST(
        new Request("https://casesini.skillhall.art/api/admin/orders/advance", {
          method: "POST",
          headers: AUTH_HEADERS,
          body: JSON.stringify({ batch_id: batchData.batch.id, ...step }),
        })
      );
      expect(adv.status).toBe(200);
    }

    // 6. Verify public tracker returns `delivered`, `line_linked: true`, and ZERO internal leak
    const trackRes = await trackOrderGET(
      new Request(
        `https://casesini.skillhall.art/api/orders/track?orderNumber=${orderNumber}&contact=9988`
      )
    );
    expect(trackRes.status).toBe(200);
    const trackedText = await trackRes.text();
    const tracked = JSON.parse(trackedText);
    expect(tracked.fulfillment_stage).toBe("delivered");
    expect(tracked.line_linked).toBe(true);
    expect(tracked.line_user_id).toBeUndefined();
    expect(trackedText).not.toContain("U_LINE_BUYER_999");
    expect(trackedText).not.toContain("hand_carry_air");
    expect(trackedText).not.toContain("SECRET_COURIER_SOMSAK");
    expect(trackedText).not.toContain("TG669-SECRET");

    // 7. Verify notification_logs captured both Email and LINE OA mock_sent after bind
    const db = await ensureDbReady();
    const logs = await db
      .select()
      .from(schema.notificationLogs)
      .where(eq(schema.notificationLogs.order_id, orderId));
    expect(logs.some((l) => l.channel === "line_oa" && l.stage === "pending_procurement" && l.status === "skipped")).toBe(true);
    expect(logs.some((l) => l.channel === "line_oa" && l.stage === "delivered" && l.status === "mock_sent")).toBe(true);
    expect(logs.some((l) => l.channel === "email" && l.stage === "delivered" && l.status === "mock_sent")).toBe(true);

    // 7b. Verify owner-only [ADMIN BUY LINK] alert was logged with clickable source URL (never to customer!)
    const adminBuyLog = logs.find(
      (l) => l.recipient?.startsWith("admin:") && l.subject_or_title?.includes("[ADMIN BUY LINK]")
    );
    expect(adminBuyLog).toBeDefined();
    expect(adminBuyLog?.payload_preview).toContain("https://item.taobao.com/item.htm?id=858019442107");
    expect(
      logs
        .filter((l) => !l.recipient?.startsWith("admin:"))
        .some((l) => l.payload_preview?.includes("item.taobao.com"))
    ).toBe(false);

    // 8. Admin notification GET & resend work
    const ntfGet = await adminNotificationsGET(
      new Request("https://casesini.skillhall.art/api/admin/notifications", {
        headers: AUTH_HEADERS,
      })
    );
    expect(ntfGet.status).toBe(200);
    const ntfData = await ntfGet.json();
    expect(ntfData.logs.length).toBeGreaterThanOrEqual(6);

    const resendRes = await adminNotificationsResendPOST(
      new Request("https://casesini.skillhall.art/api/admin/notifications/resend", {
        method: "POST",
        headers: AUTH_HEADERS,
        body: JSON.stringify({ order_id: orderId, channels: ["email"] }),
      })
    );
    expect(resendRes.status).toBe(200);
    expect((await resendRes.json()).ok).toBe(true);
  });
});
