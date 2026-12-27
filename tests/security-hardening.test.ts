import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

process.env.DATABASE_URL = "pglite://memory";
process.env.PAYMENT_MOCK_MODE = "true";
process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-secret";
process.env.ADMIN_SESSION_SECRET = "test-session-secret";
process.env.ADMIN_EMAIL = "sec-admin@casesini.com";
process.env.ADMIN_PASSWORD = "InitialPassword123!";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.com";
process.env.SEED_DEMO_DATA = "true";

import { closeDb, ensureDbReady } from "../src/db";
import * as schema from "../src/db/schema";
import { clearRevokedAdminCache } from "../src/lib/auth";
import { resetRateLimits } from "../src/lib/rate-limit";
import {
  markOrderPaymentStatus,
  settlePaidOrder,
} from "../src/lib/payments/settlement";
import { POST as checkoutOrderPOST } from "../src/app/api/checkout/order/route";
import { GET as orderStatusGET } from "../src/app/api/orders/status/route";
import { GET as orderTrackGET } from "../src/app/api/orders/track/route";
import { POST as adminLoginPOST } from "../src/app/api/admin/login/route";
import { POST as adminLogoutPOST } from "../src/app/api/admin/logout/route";
import { POST as adminChangePasswordPOST } from "../src/app/api/admin/change-password/route";
import { GET as adminOverviewGET } from "../src/app/api/admin/overview/route";

function extractCookiePair(setCookie: string | null): string {
  if (!setCookie) return "";
  return setCookie.split(";")[0] ?? "";
}

describe("Spec Kit Security & Payment Hardening Regressions", () => {
  beforeAll(async () => {
    clearRevokedAdminCache();
    resetRateLimits();
    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    clearRevokedAdminCache();
    resetRateLimits();
    await closeDb();
  });

  it("SEC-01 & SEC-07: revokes old cookies on password change/logout and blocks cross-origin logout", async () => {
    const loginRes = await adminLoginPOST(
      new Request("https://casesini.com/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "sec-admin@casesini.com",
          password: "InitialPassword123!",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const oldCookie = extractCookiePair(loginRes.headers.get("set-cookie"));
    expect(oldCookie).toContain("casesini_admin_session=");

    // Cross-origin logout must be blocked with 403
    const csrfLogout = await adminLogoutPOST(
      new Request("https://casesini.com/api/admin/logout", {
        method: "POST",
        headers: {
          cookie: oldCookie,
          origin: "https://evil.example",
        },
      })
    );
    expect(csrfLogout.status).toBe(403);

    // Change password invalidates old cookie and returns a fresh cookie
    const changeRes = await adminChangePasswordPOST(
      new Request("https://casesini.com/api/admin/change-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: oldCookie,
        },
        body: JSON.stringify({
          current_password: "InitialPassword123!",
          new_password: "RotatedPassword456!",
        }),
      })
    );
    expect(changeRes.status).toBe(200);
    const freshCookie = extractCookiePair(changeRes.headers.get("set-cookie"));

    // Old cookie is immediately rejected
    const oldAccess = await adminOverviewGET(
      new Request("https://casesini.com/api/admin/overview", {
        headers: { cookie: oldCookie },
      })
    );
    expect(oldAccess.status).toBe(401);

    // Fresh cookie works
    const freshAccess = await adminOverviewGET(
      new Request("https://casesini.com/api/admin/overview", {
        headers: { cookie: freshCookie },
      })
    );
    expect(freshAccess.status).toBe(200);

    // Same-origin logout revokes the fresh cookie
    const logoutRes = await adminLogoutPOST(
      new Request("https://casesini.com/api/admin/logout", {
        method: "POST",
        headers: {
          cookie: freshCookie,
          origin: "https://casesini.com",
        },
      })
    );
    expect(logoutRes.status).toBe(200);

    const afterLogout = await adminOverviewGET(
      new Request("https://casesini.com/api/admin/overview", {
        headers: { cookie: freshCookie },
      })
    );
    expect(afterLogout.status).toBe(401);
  });

  it("SEC-06 & BE-01: blocks orderNumber-as-ref bypass on /api/orders/status and prevents re-settling refunded orders", async () => {
    const createRes = await checkoutOrderPOST(
      new Request("https://casesini.com/api/checkout/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [{ variant_id: "var_dock_std", qty: 1 }],
          customer_name: "Hardening Tester",
          customer_email: "hardening@example.com",
          customer_phone: "0891112233",
          shipping_address: {
            line1: "99 Rama 9",
            district: "Huai Khwang",
            province: "Bangkok",
            postal_code: "10310",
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
    const paymentRef = created.order.payment_ref as string;
    const totalAmount = created.order.total_amount as number;

    // Passing orderNumber as ref MUST fail with 403
    const bypassRes = await orderStatusGET(
      new Request(
        `https://casesini.com/api/orders/status?orderNumber=${encodeURIComponent(orderNumber)}&ref=${encodeURIComponent(orderNumber)}`
      )
    );
    expect(bypassRes.status).toBe(403);

    // Passing actual payment_ref succeeds
    const validRes = await orderStatusGET(
      new Request(
        `https://casesini.com/api/orders/status?orderNumber=${encodeURIComponent(orderNumber)}&ref=${encodeURIComponent(paymentRef)}`
      )
    );
    expect(validRes.status).toBe(200);

    // Settle -> Refund -> Attempt replay settlement MUST be rejected
    const firstSettle = await settlePaidOrder({
      orderId,
      paymentRef,
      gatewayTransactionId: "TXN-HARDEN-1",
      verifiedAmount: totalAmount,
      verifiedCurrency: "THB",
    });
    expect(firstSettle.ok).toBe(true);

    await markOrderPaymentStatus({ orderId, status: "refunded" });

    const replaySettle = await settlePaidOrder({
      orderId,
      paymentRef,
      gatewayTransactionId: "TXN-HARDEN-REPLAY",
      verifiedAmount: totalAmount,
      verifiedCurrency: "THB",
    });
    expect(replaySettle.ok).toBe(false);
    if (!replaySettle.ok) {
      expect(replaySettle.reason).toBe("order_already_refunded");
    }

    const db = await ensureDbReady();
    const [orderRow] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    expect(orderRow?.payment_status).toBe("refunded");
  });

  it("SEC-02: rate-limits repeated /api/orders/track brute-force attempts with 429", async () => {
    resetRateLimits();
    let lastStatus = 0;
    for (let i = 0; i < 16; i++) {
      const res = await orderTrackGET(
        new Request(
          `https://casesini.com/api/orders/track?orderNumber=CSN-202612-999999&contact=${String(i).padStart(4, "0")}`,
          { headers: { "x-forwarded-for": "203.0.113.42" } }
        )
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
