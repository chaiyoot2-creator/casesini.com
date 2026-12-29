import crypto from "node:crypto";
import type { Currency } from "@/db/schema";
import { safeTokenEqual } from "@/lib/auth";
import { isPaymentMockMode, roundMoney2 } from "./config";

export interface PayPalCurrencyResolution {
  currency: Currency;
  locked: boolean;
  reason: "th_domestic_thb_required" | null;
}

export interface CreatePayPalOrderInput {
  orderNumber: string;
  amount: number;
  currency: Currency;
  description: string;
  returnUrl: string;
  cancelUrl: string;
}

export interface CreatePayPalOrderResult {
  id: string;
  status: string;
  approveUrl: string | null;
  mock: boolean;
}

export interface CapturePayPalOrderResult {
  id: string;
  status: string;
  captureId: string;
  amount: number;
  currency: Currency;
  raw: unknown;
  mock: boolean;
}

export interface VerifyPayPalWebhookResult {
  verified: boolean;
  reason?: string;
  status?: string;
}

export interface PushPayPalTrackingInput {
  captureId: string;
  trackingNumber: string;
  carrier: string;
}

export interface PushPayPalTrackingResult {
  ok: boolean;
  mock?: boolean;
  error?: string;
  raw?: unknown;
}

interface MockPayPalOrder {
  id: string;
  orderNumber: string;
  amount: number;
  currency: Currency;
  status: "CREATED" | "COMPLETED";
  captureId?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  env: string;
}

const globalForPayPal = globalThis as unknown as {
  __casesiniMockPayPal?: Map<string, MockPayPalOrder>;
  __casesiniPayPalToken?: CachedToken;
};

function getMockStore(): Map<string, MockPayPalOrder> {
  if (!globalForPayPal.__casesiniMockPayPal) {
    globalForPayPal.__casesiniMockPayPal = new Map();
  }
  return globalForPayPal.__casesiniMockPayPal;
}

export function mockResetPayPalStore(): void {
  getMockStore().clear();
}

export function getPayPalEnv(): "sandbox" | "live" {
  const raw = (process.env.PAYPAL_ENV ?? process.env.PAYPAL_MODE ?? "sandbox")
    .trim()
    .toLowerCase();
  return raw === "live" ? "live" : "sandbox";
}

export function getPayPalBaseUrl(): string {
  return getPayPalEnv() === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

export function isPayPalConfigured(): boolean {
  if (isPaymentMockMode()) return true;
  return Boolean(
    process.env.PAYPAL_CLIENT_ID?.trim() &&
      process.env.PAYPAL_CLIENT_SECRET?.trim()
  );
}

export function getPayPalPublicStatus(): {
  enabled: boolean;
  env: "sandbox" | "live";
  mock_mode: boolean;
} {
  return {
    enabled: isPayPalConfigured(),
    env: getPayPalEnv(),
    mock_mode: isPaymentMockMode(),
  };
}

/**
 * Thailand Domestic THB Guardrail:
 * PayPal Thailand merchant accounts cannot process domestic Thailand-to-Thailand
 * payments in foreign currencies (USD). Any TH destination is locked to THB.
 */
export function resolvePayPalCurrency(
  requestedCurrency: Currency,
  countryCode: string
): PayPalCurrencyResolution {
  const normalizedCountry = (countryCode || "").trim().toUpperCase();
  if (normalizedCountry === "TH") {
    const locked = requestedCurrency !== "THB";
    return {
      currency: "THB",
      locked,
      reason: locked ? "th_domestic_thb_required" : null,
    };
  }
  return {
    currency: requestedCurrency,
    locked: false,
    reason: null,
  };
}

export async function getPayPalAccessToken(): Promise<string> {
  const env = getPayPalEnv();
  const cached = globalForPayPal.__casesiniPayPalToken;
  if (cached && cached.env === env && Date.now() < cached.expiresAt - 60_000) {
    return cached.accessToken;
  }

  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("PayPal credentials (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET) are not configured");
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString(
    "base64"
  );

  const response = await fetch(`${getPayPalBaseUrl()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`PayPal OAuth token request failed (${response.status})`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("PayPal OAuth response missing access_token");
  }

  globalForPayPal.__casesiniPayPalToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3000) * 1000,
    env,
  };
  return data.access_token;
}

export async function createPayPalOrder(
  input: CreatePayPalOrderInput
): Promise<CreatePayPalOrderResult> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("PayPal order amount must be positive");
  }

  const amountRounded = roundMoney2(input.amount);

  if (isPaymentMockMode()) {
    const id = `MOCK-PP-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    getMockStore().set(id, {
      id,
      orderNumber: input.orderNumber,
      amount: amountRounded,
      currency: input.currency,
      status: "CREATED",
    });
    return {
      id,
      status: "CREATED",
      approveUrl: `${input.returnUrl}${input.returnUrl.includes("?") ? "&" : "?"}token=${encodeURIComponent(id)}&mock=1`,
      mock: true,
    };
  }

  const token = await getPayPalAccessToken();
  const response = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "PayPal-Request-Id": `csn-${input.orderNumber}`,
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: input.orderNumber,
          custom_id: input.orderNumber,
          description: input.description.slice(0, 127),
          amount: {
            currency_code: input.currency,
            value: amountRounded.toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: "CASESINI",
        user_action: "PAY_NOW",
        return_url: input.returnUrl,
        cancel_url: input.cancelUrl,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`PayPal create order failed (${response.status})`);
  }

  const data = (await response.json()) as {
    id?: string;
    status?: string;
    links?: Array<{ rel?: string; href?: string }>;
  };

  if (!data.id) {
    throw new Error("PayPal create order response missing id");
  }

  const approveLink = data.links?.find(
    (l) => l.rel === "approve" || l.rel === "payer-action"
  )?.href;

  return {
    id: data.id,
    status: data.status ?? "CREATED",
    approveUrl: approveLink ?? null,
    mock: false,
  };
}

export async function capturePayPalOrder(
  paypalOrderId: string
): Promise<CapturePayPalOrderResult> {
  if (!paypalOrderId || !paypalOrderId.trim()) {
    throw new Error("paypalOrderId is required");
  }

  if (isPaymentMockMode() && paypalOrderId.startsWith("MOCK-PP-")) {
    const store = getMockStore();
    const existing = store.get(paypalOrderId);
    if (!existing) {
      throw new Error(`Mock PayPal order not found: ${paypalOrderId}`);
    }
    const captureId =
      existing.captureId ?? `MOCK-CAP-${paypalOrderId.replace(/^MOCK-PP-/, "")}`;
    existing.status = "COMPLETED";
    existing.captureId = captureId;
    store.set(paypalOrderId, existing);

    return {
      id: existing.id,
      status: "COMPLETED",
      captureId,
      amount: existing.amount,
      currency: existing.currency,
      raw: {
        id: existing.id,
        status: "COMPLETED",
        capture_id: captureId,
        amount: {
          value: existing.amount.toFixed(2),
          currency_code: existing.currency,
        },
      },
      mock: true,
    };
  }

  const token = await getPayPalAccessToken();
  const response = await fetch(
    `${getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "PayPal-Request-Id": `cap-${paypalOrderId}`,
      },
      body: "{}",
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    if (response.status === 422 && errBody.includes("ORDER_ALREADY_CAPTURED")) {
      const err = new Error("ORDER_ALREADY_CAPTURED");
      err.name = "PayPalOrderAlreadyCapturedError";
      throw err;
    }
    throw new Error(`PayPal capture order failed (${response.status})`);
  }

  const data = (await response.json()) as {
    id?: string;
    status?: string;
    purchase_units?: Array<{
      payments?: {
        captures?: Array<{
          id?: string;
          status?: string;
          amount?: { value?: string; currency_code?: string };
        }>;
      };
    }>;
  };

  const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
  const amountValue = Number.parseFloat(capture?.amount?.value ?? "NaN");
  const currencyCode = (capture?.amount?.currency_code ?? "").toUpperCase();

  if (
    !capture?.id ||
    !Number.isFinite(amountValue) ||
    (currencyCode !== "THB" && currencyCode !== "USD")
  ) {
    throw new Error("PayPal capture response missing verified capture details");
  }

  return {
    id: data.id ?? paypalOrderId,
    status: capture.status ?? data.status ?? "UNKNOWN",
    captureId: capture.id,
    amount: roundMoney2(amountValue),
    currency: currencyCode as Currency,
    raw: data,
    mock: false,
  };
}

function readHeader(
  headers: Headers | Record<string, string | null | undefined>,
  name: string
): string | null {
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.get(name);
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && typeof v === "string") {
      return v;
    }
  }
  return null;
}

/**
 * Deterministic HMAC-SHA256 helper used ONLY in mock mode so tests can sign
 * mock PayPal webhooks while still failing closed on missing/tampered signatures.
 */
export function signMockPayPalWebhook(
  rawBody: string,
  params: {
    transmissionId: string;
    transmissionTime: string;
    webhookId?: string;
  }
): string {
  const secret =
    params.webhookId ??
    process.env.PAYPAL_WEBHOOK_ID?.trim() ??
    "mock-paypal-webhook-id";
  return crypto
    .createHmac("sha256", secret)
    .update(`${params.transmissionId}|${params.transmissionTime}|${secret}|${rawBody}`)
    .digest("base64");
}

/**
 * Verifies PayPal webhook signature using `/v1/notifications/verify-webhook-signature`.
 * Always fails closed when headers, webhook ID, JSON body, or signature are missing/invalid.
 */
export async function verifyPayPalWebhookSignature(
  rawBody: string,
  headers: Headers | Record<string, string | null | undefined>
): Promise<VerifyPayPalWebhookResult> {
  const transmissionId = readHeader(headers, "paypal-transmission-id")?.trim();
  const transmissionTime = readHeader(headers, "paypal-transmission-time")?.trim();
  const certUrl = readHeader(headers, "paypal-cert-url")?.trim();
  const authAlgo = readHeader(headers, "paypal-auth-algo")?.trim();
  const transmissionSig = readHeader(headers, "paypal-transmission-sig")?.trim();

  if (
    !transmissionId ||
    !transmissionTime ||
    !certUrl ||
    !authAlgo ||
    !transmissionSig
  ) {
    return { verified: false, reason: "missing_signature_headers" };
  }

  let webhookEvent: unknown;
  try {
    webhookEvent = JSON.parse(rawBody);
  } catch {
    return { verified: false, reason: "invalid_json_body" };
  }

  if (isPaymentMockMode()) {
    const webhookId =
      process.env.PAYPAL_WEBHOOK_ID?.trim() || "mock-paypal-webhook-id";
    const expectedSig = signMockPayPalWebhook(rawBody, {
      transmissionId,
      transmissionTime,
      webhookId,
    });
    const ok = safeTokenEqual(transmissionSig, expectedSig);
    return ok
      ? { verified: true, status: "SUCCESS" }
      : { verified: false, reason: "invalid_signature", status: "FAILURE" };
  }

  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!webhookId) {
    return { verified: false, reason: "webhook_id_not_configured" };
  }

  try {
    const token = await getPayPalAccessToken();
    const response = await fetch(
      `${getPayPalBaseUrl()}/v1/notifications/verify-webhook-signature`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: webhookId,
          webhook_event: webhookEvent,
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!response.ok) {
      return { verified: false, reason: `verify_http_${response.status}` };
    }

    const data = (await response.json()) as { verification_status?: string };
    const verified = data.verification_status === "SUCCESS";
    return {
      verified,
      status: data.verification_status,
      reason: verified ? undefined : "verification_failed",
    };
  } catch {
    return { verified: false, reason: "verify_network_error" };
  }
}

function normalizePayPalCarrier(carrier: string): {
  carrier: string;
  carrier_name_other?: string;
} {
  const upper = (carrier || "").trim().toUpperCase();
  const known: Record<string, string> = {
    THAILAND_POST: "THAILAND_POST",
    THAI_POST: "THAILAND_POST",
    EMS: "THAILAND_POST",
    KERRY: "KERRY_EXPRESS_TH",
    KERRY_EXPRESS: "KERRY_EXPRESS_TH",
    FLASH: "OTHER",
    JNT: "OTHER",
    DHL: "DHL",
    FEDEX: "FEDEX",
    UPS: "UPS",
    SF_EXPRESS: "SF_EXPRESS",
  };
  const mapped = known[upper];
  if (mapped && mapped !== "OTHER") {
    return { carrier: mapped };
  }
  return {
    carrier: "OTHER",
    carrier_name_other: (carrier || "Local Courier").slice(0, 64),
  };
}

/**
 * Pushes shipment tracking to PayPal (`POST /v1/shipping/trackers-batch`)
 * so PayPal Seller Protection & buyer tracking are automatically updated on `shipped`.
 * Exact exported signature consumed by admin order advance & MCP `preorder_advance_stage`.
 */
export async function pushPayPalTracking(
  input: PushPayPalTrackingInput
): Promise<PushPayPalTrackingResult> {
  if (!input.captureId || !input.trackingNumber) {
    return { ok: false, error: "captureId and trackingNumber are required" };
  }

  const carrierInfo = normalizePayPalCarrier(input.carrier);

  if (isPaymentMockMode()) {
    return {
      ok: true,
      mock: true,
      raw: {
        tracker_identifiers: [
          {
            transaction_id: input.captureId,
            tracking_number: input.trackingNumber,
            carrier: carrierInfo.carrier,
          },
        ],
      },
    };
  }

  try {
    const token = await getPayPalAccessToken();
    const response = await fetch(
      `${getPayPalBaseUrl()}/v1/shipping/trackers-batch`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          trackers: [
            {
              transaction_id: input.captureId,
              tracking_number: input.trackingNumber,
              status: "SHIPPED",
              ...carrierInfo,
            },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );

    const raw = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        ok: false,
        error: `PayPal tracking API error (${response.status})`,
        raw,
      };
    }

    return { ok: true, mock: false, raw };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "PayPal tracking push failed",
    };
  }
}
