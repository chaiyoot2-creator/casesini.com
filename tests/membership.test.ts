import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

process.env.DATABASE_URL = "pglite://memory";
process.env.PAYMENT_MOCK_MODE = "true";
process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-secret";
process.env.ADMIN_SESSION_SECRET = "test-session-secret";
process.env.CUSTOMER_SESSION_SECRET = "test-customer-secret";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.com";
process.env.SEED_DEMO_DATA = "true";

import { closeDb, ensureDbReady } from "../src/db";
import { clearRevokedCustomerCache } from "../src/lib/customer-auth";
import { resetRateLimits } from "../src/lib/rate-limit";
import { POST as registerPOST } from "../src/app/api/auth/register/route";
import { POST as loginPOST } from "../src/app/api/auth/login/route";
import { POST as logoutPOST } from "../src/app/api/auth/logout/route";
import { GET as meGET } from "../src/app/api/account/me/route";
import { PATCH as profilePATCH } from "../src/app/api/account/profile/route";
import { GET as ordersGET } from "../src/app/api/account/orders/route";
import { POST as claimOrderPOST } from "../src/app/api/account/orders/claim/route";
import { GET as oauthStartGET } from "../src/app/api/auth/oauth/[provider]/route";
import { GET as oauthCallbackGET } from "../src/app/api/auth/oauth/[provider]/callback/route";
import { POST as checkoutOrderPOST } from "../src/app/api/checkout/order/route";

function extractCookiePair(setCookie: string | null): string {
  if (!setCookie) return "";
  return setCookie.split(";")[0] ?? "";
}

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe("Customer Membership, Dashboard, Social OAuth & Privacy", () => {
  beforeAll(async () => {
    clearRevokedCustomerCache();
    resetRateLimits();
    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    clearRevokedCustomerCache();
    resetRateLimits();
    await closeDb();
  });

  it("registers, logs in, updates profile/password with session revocation, and never leaks password_hash", async () => {
    const regRes = await registerPOST(
      new Request("https://casesini.com/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Somchai Member",
          email: "member@casesini.test",
          password: "StrongPassword123!",
          phone: "0819991122",
        }),
      })
    );
    expect(regRes.status).toBe(201);
    const regCookie = extractCookiePair(regRes.headers.get("set-cookie"));
    expect(regCookie).toContain("casesini_customer_session=");

    // Duplicate email rejected with 409
    const dupRes = await registerPOST(
      new Request("https://casesini.com/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Duplicate",
          email: "member@casesini.test",
          password: "StrongPassword123!",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // /api/account/me works and never leaks password_hash
    const meRes = await meGET(
      new Request("https://casesini.com/api/account/me", {
        headers: { cookie: regCookie },
      })
    );
    expect(meRes.status).toBe(200);
    const meText = await meRes.text();
    expect(meText).not.toContain("password_hash");
    const meData = JSON.parse(meText);
    expect(meData.authenticated).toBe(true);
    expect(meData.customer.email).toBe("member@casesini.test");
    expect(meData.customer.has_password).toBe(true);

    // Update profile + default shipping address
    const profRes = await profilePATCH(
      new Request("https://casesini.com/api/account/profile", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: regCookie,
        },
        body: JSON.stringify({
          name: "Somchai Updated",
          phone: "0819998877",
          default_shipping_address: {
            line1: "42 Sukhumvit 21",
            district: "Watthana",
            province: "Bangkok",
            postal_code: "10110",
            country_code: "TH",
          },
        }),
      })
    );
    expect(profRes.status).toBe(200);
    const profData = await profRes.json();
    expect(profData.customer.name).toBe("Somchai Updated");
    expect(profData.customer.default_shipping_address.province).toBe("Bangkok");

    // Password rotation revokes old cookie
    const pwRes = await profilePATCH(
      new Request("https://casesini.com/api/account/profile", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: regCookie,
        },
        body: JSON.stringify({
          current_password: "StrongPassword123!",
          new_password: "RotatedMemberPass#99",
        }),
      })
    );
    expect(pwRes.status).toBe(200);
    const freshCookie = extractCookiePair(pwRes.headers.get("set-cookie"));

    // Old cookie is rejected on /api/account/orders
    const staleOrders = await ordersGET(
      new Request("https://casesini.com/api/account/orders", {
        headers: { cookie: regCookie },
      })
    );
    expect(staleOrders.status).toBe(401);

    // Logout revokes fresh cookie
    const outRes = await logoutPOST(
      new Request("https://casesini.com/api/auth/logout", {
        method: "POST",
        headers: { cookie: freshCookie, origin: "https://casesini.com" },
      })
    );
    expect(outRes.status).toBe(200);

    // Login with rotated password succeeds
    const loginRes = await loginPOST(
      new Request("https://casesini.com/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "member@casesini.test",
          password: "RotatedMemberPass#99",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
  });

  it("links checkout orders & claimed guest orders into /api/account/orders with zero internal sourcing leak", async () => {
    const loginRes = await loginPOST(
      new Request("https://casesini.com/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "member@casesini.test",
          password: "RotatedMemberPass#99",
        }),
      })
    );
    const memberCookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    // 1. Order placed while logged in
    const memberOrderRes = await checkoutOrderPOST(
      new Request("https://casesini.com/api/checkout/order", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
        body: JSON.stringify({
          items: [{ variant_id: "var_dock_std", qty: 1 }],
          customer_name: "Somchai Updated",
          customer_email: "member@casesini.test",
          customer_phone: "0819998877",
          shipping_address: {
            line1: "42 Sukhumvit 21",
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
    expect(memberOrderRes.status).toBe(201);
    const memberOrder = await memberOrderRes.json();

    // 2. Guest order with different email, later claimed via phone last-4
    const guestOrderRes = await checkoutOrderPOST(
      new Request("https://casesini.com/api/checkout/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [{ variant_id: "var_dock_std", qty: 1 }],
          customer_name: "Guest Earlier",
          customer_email: "old.guest@example.com",
          customer_phone: "0850004321",
          shipping_address: {
            line1: "77 Silom",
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
        }),
      })
    );
    expect(guestOrderRes.status).toBe(201);
    const guestOrder = await guestOrderRes.json();

    // Wrong contact fails claim
    const badClaim = await claimOrderPOST(
      new Request("https://casesini.com/api/account/orders/claim", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
        body: JSON.stringify({
          order_number: guestOrder.order.order_number,
          contact: "9999",
        }),
      })
    );
    expect(badClaim.status).toBe(404);

    // Correct last-4 phone succeeds claim
    const goodClaim = await claimOrderPOST(
      new Request("https://casesini.com/api/account/orders/claim", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: memberCookie },
        body: JSON.stringify({
          order_number: guestOrder.order.order_number,
          contact: "4321",
        }),
      })
    );
    expect(goodClaim.status).toBe(200);

    // Dashboard orders returns both orders and ZERO supplier/sourcing/transport leaks
    const ordersRes = await ordersGET(
      new Request("https://casesini.com/api/account/orders", {
        headers: { cookie: memberCookie },
      })
    );
    expect(ordersRes.status).toBe(200);
    const rawOrdersText = await ordersRes.text();
    for (const forbidden of [
      "source_url",
      "taobao.com",
      "tmall.com",
      "1688.com",
      "alibaba.com",
      "supplier_sku_id",
      "source_price",
      "est_margin_pct",
      "transport_mode",
      "hand_carry_air",
      "carrier_person",
      "flight_or_round",
    ]) {
      expect(rawOrdersText).not.toContain(forbidden);
    }

    const ordersData = JSON.parse(rawOrdersText);
    expect(ordersData.summary.total).toBe(2);
    const nums = ordersData.orders.map((o: { order_number: string }) => o.order_number);
    expect(nums).toContain(memberOrder.order.order_number);
    expect(nums).toContain(guestOrder.order.order_number);
  });

  it("handles Google, LINE, and Facebook OAuth fail-closed & signed state verification", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    // Unconfigured provider redirects cleanly to login with oauth_not_configured
    const uncfgRes = await oauthStartGET(
      new Request("https://casesini.com/api/auth/oauth/google?locale=th"),
      { params: Promise.resolve({ provider: "google" }) }
    );
    expect(uncfgRes.status).toBe(302);
    expect(uncfgRes.headers.get("location")).toContain("error=oauth_not_configured");

    // Configured providers generate proper authorize URLs & signed state cookie
    process.env.GOOGLE_CLIENT_ID = "g-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "g-client-secret";
    process.env.LINE_LOGIN_CHANNEL_ID = "line-channel-id";
    process.env.LINE_LOGIN_CHANNEL_SECRET = "line-channel-secret";
    process.env.FACEBOOK_APP_ID = "fb-app-id";
    process.env.FACEBOOK_APP_SECRET = "fb-app-secret";

    const expectedHosts: Record<string, string> = {
      google: "https://accounts.google.com/o/oauth2/v2/auth",
      line: "https://access.line.me/oauth2/v2.1/authorize",
      facebook: "https://www.facebook.com/v21.0/dialog/oauth",
    };

    for (const [provider, expectedPrefix] of Object.entries(expectedHosts)) {
      const startRes = await oauthStartGET(
        new Request(`https://casesini.com/api/auth/oauth/${provider}?locale=en`),
        { params: Promise.resolve({ provider }) }
      );
      expect(startRes.status).toBe(302);
      const location = startRes.headers.get("location") ?? "";
      expect(location.startsWith(expectedPrefix)).toBe(true);
      expect(startRes.headers.get("set-cookie")).toContain("casesini_oauth_state=");

      // Callback with tampered state MUST fail closed
      const badCb = await oauthCallbackGET(
        new Request(
          `https://casesini.com/api/auth/oauth/${provider}/callback?code=abc&state=tampered`
        ),
        { params: Promise.resolve({ provider }) }
      );
      expect(badCb.status).toBe(302);
      expect(badCb.headers.get("location")).toContain("error=oauth_state_invalid");
    }
  });

  it("maintains exact 1:1 bilingual key parity between messages/th.json and messages/en.json", () => {
    const th = JSON.parse(
      fs.readFileSync(path.resolve("messages/th.json"), "utf8")
    ) as Record<string, unknown>;
    const en = JSON.parse(
      fs.readFileSync(path.resolve("messages/en.json"), "utf8")
    ) as Record<string, unknown>;
    expect(flattenKeys(th)).toEqual(flattenKeys(en));
  });
});
