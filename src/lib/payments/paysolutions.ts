import crypto from "node:crypto";
import { getSiteUrl } from "@/lib/env";
import { isPaymentMockMode, roundMoney2 } from "./config";

export type PaySolutionsChannel =
  | "promptpay"
  | "full"
  | "installment"
  | "truewallet";

export type PaySolutionsHostedChannel = "full" | "installment" | "truewallet";

export interface PromptPayQrInput {
  orderNumber: string;
  refno: string;
  amountThb: number;
  customerEmail: string;
  productDetail: string;
}

export interface PromptPayQrResult {
  image: string;
  expiredate: string;
  orderNo: string;
  referenceNo: string;
  total: string;
  mock: boolean;
}

export interface HostedCheckoutInput {
  orderNumber: string;
  refno: string;
  amountThb: number;
  customerEmail: string;
  productDetail: string;
  locale: "th" | "en";
  channel: PaySolutionsHostedChannel;
}

export interface HostedCheckoutPayload {
  action: string;
  method: "POST";
  fields: {
    merchantid: string;
    refno: string;
    customeremail: string;
    productdetail: string;
    total: string;
    cc: "00";
    lang: "TH" | "EN";
    channel: PaySolutionsHostedChannel;
    returnurl: string;
    postbackurl: string;
  };
  mock: boolean;
}

export interface VerifyPaySolutionsInput {
  refno: string;
  expectedTotalThb: number;
}

export interface VerifyPaySolutionsResult {
  verified: boolean;
  status?: string;
  total?: number;
  merchantId?: string;
  transactionId?: string;
  reason?: string;
  raw?: unknown;
}

interface MockPaySolutionsOrder {
  refno: string;
  orderNo: string;
  merchantId: string;
  total: number;
  status: "PENDING" | "CP" | "FAILED";
  updatedAt: string;
}

const PAID_STATUSES = new Set(["CP", "COMPLETE", "COMPLETED", "PAID"]);

const globalForMockPs = globalThis as unknown as {
  __casesiniMockPaySolutions?: Map<string, MockPaySolutionsOrder>;
};

function getMockStore(): Map<string, MockPaySolutionsOrder> {
  if (!globalForMockPs.__casesiniMockPaySolutions) {
    globalForMockPs.__casesiniMockPaySolutions = new Map();
  }
  return globalForMockPs.__casesiniMockPaySolutions;
}

function getMerchantId(): string {
  const configured = process.env.PAYSOLUTIONS_MERCHANT_ID?.trim();
  if (configured) return configured;
  if (isPaymentMockMode()) return "MOCKMERCHANT";
  throw new Error("PAYSOLUTIONS_MERCHANT_ID is not configured");
}

function getBaseUrl(): string {
  return (
    process.env.PAYSOLUTIONS_BASE_URL?.trim().replace(/\/+$/, "") ||
    "https://apis.paysolutions.asia"
  );
}

/**
 * Generates a unique 12-digit numeric reference number required by PaySolutions.
 */
export function generatePaySolutionsRefno(): string {
  const timePart = String(Date.now()).slice(-6);
  const randPart = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  return `${timePart}${randPart}`;
}

export function assertValidRefno(refno: string): void {
  if (!/^\d{12}$/.test(refno)) {
    throw new Error("PaySolutions refno must be a 12-digit numeric string");
  }
}

export function mockRegisterPaySolutionsOrder(params: {
  refno: string;
  orderNo: string;
  total: number;
  merchantId?: string;
}): void {
  const store = getMockStore();
  store.set(params.refno, {
    refno: params.refno,
    orderNo: params.orderNo,
    merchantId: params.merchantId ?? getMerchantId(),
    total: roundMoney2(params.total),
    status: "PENDING",
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Marks a mock PaySolutions order as paid ("CP") for tests & local dev simulation.
 * Optionally accepts an override total or merchantId to test S2S tamper rejection.
 */
export function mockApprovePaySolutions(
  refno: string,
  options?: { total?: number; merchantId?: string; orderNo?: string }
): void {
  const store = getMockStore();
  const existing = store.get(refno);
  store.set(refno, {
    refno,
    orderNo: options?.orderNo ?? existing?.orderNo ?? `PS-MOCK-${refno}`,
    merchantId: options?.merchantId ?? existing?.merchantId ?? getMerchantId(),
    total:
      options?.total !== undefined
        ? roundMoney2(options.total)
        : existing?.total ?? 0,
    status: "CP",
    updatedAt: new Date().toISOString(),
  });
}

export function mockResetPaySolutionsStore(): void {
  getMockStore().clear();
}

function buildMockPromptPaySvgDataUrl(refno: string, amountThb: number): string {
  // Deterministic pseudo-QR finder + data grid encoded as clean SVG data URL
  const hash = crypto.createHash("sha256").update(`${refno}:${amountThb}`).digest();
  const cells: string[] = [];
  const size = 21;
  const scale = 8;
  const pad = 16;

  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        const border = lr === 0 || lr === 6 || lc === 0 || lc === 6;
        const inner = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
        if (border || inner) {
          cells.push(
            `<rect x="${pad + c * scale}" y="${pad + r * scale}" width="${scale}" height="${scale}" fill="#0d1117"/>`
          );
        }
      } else {
        const bitIndex = (r * size + c) % (hash.length * 8);
        const byte = hash[Math.floor(bitIndex / 8)];
        if ((byte >> (bitIndex % 8)) & 1) {
          cells.push(
            `<rect x="${pad + c * scale}" y="${pad + r * scale}" width="${scale}" height="${scale}" fill="#0d1117"/>`
          );
        }
      }
    }
  }

  const dim = size * scale + pad * 2;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim + 34}" width="${dim}" height="${dim + 34}">`,
    `<rect width="${dim}" height="${dim + 34}" rx="8" fill="#ffffff"/>`,
    ...cells,
    `<text x="${dim / 2}" y="${dim + 14}" text-anchor="middle" font-family="monospace" font-size="10" fill="#111827">PROMPTPAY MOCK REF ${refno}</text>`,
    `<text x="${dim / 2}" y="${dim + 27}" text-anchor="middle" font-family="monospace" font-size="10" font-weight="bold" fill="#0f766e">THB ${amountThb.toFixed(2)}</text>`,
    `</svg>`,
  ].join("");

  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

/**
 * Creates a Thai PromptPay QR via PaySolutions API v2 (`POST /tep/api/v2/promptpaynew`).
 */
export async function createPromptPayQr(
  input: PromptPayQrInput
): Promise<PromptPayQrResult> {
  assertValidRefno(input.refno);
  if (!Number.isFinite(input.amountThb) || input.amountThb <= 0) {
    throw new Error("amountThb must be a positive number");
  }

  const totalFormatted = roundMoney2(input.amountThb).toFixed(2);
  const merchantid = getMerchantId();

  if (isPaymentMockMode()) {
    mockRegisterPaySolutionsOrder({
      refno: input.refno,
      orderNo: input.orderNumber,
      total: input.amountThb,
      merchantId: merchantid,
    });
    const expiredate = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    return {
      image: buildMockPromptPaySvgDataUrl(input.refno, input.amountThb),
      expiredate,
      orderNo: input.orderNumber,
      referenceNo: input.refno,
      total: totalFormatted,
      mock: true,
    };
  }

  const apiKey = process.env.PAYSOLUTIONS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("PAYSOLUTIONS_API_KEY is not configured");
  }

  const endpoint = `${getBaseUrl()}/tep/api/v2/promptpaynew`;
  const params = new URLSearchParams({
    merchantid,
    refno: input.refno,
    customeremail: input.customerEmail,
    productdetail: input.productDetail.slice(0, 255),
    total: totalFormatted,
  });

  const response = await fetch(`${endpoint}?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      merchantid,
      refno: input.refno,
      customeremail: input.customerEmail,
      productdetail: input.productDetail.slice(0, 255),
      total: totalFormatted,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`PaySolutions PromptPay API error (${response.status})`);
  }

  const payload = (await response.json()) as {
    status?: string;
    data?: {
      image?: string;
      expiredate?: string;
      orderNo?: string;
      referenceNo?: string;
      total?: string | number;
    };
    image?: string;
    expiredate?: string;
    orderNo?: string;
    referenceNo?: string;
    total?: string | number;
  };

  const data = payload.data ?? payload;
  if (!data.image) {
    throw new Error("PaySolutions PromptPay API returned no QR image");
  }

  return {
    image: data.image,
    expiredate:
      data.expiredate ?? new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    orderNo: data.orderNo ?? input.orderNumber,
    referenceNo: data.referenceNo ?? input.refno,
    total: data.total !== undefined ? String(data.total) : totalFormatted,
    mock: false,
  };
}

/**
 * Builds validated form action + fields for PaySolutions Hosted Checkout
 * (cards full/installment, TrueMoney Wallet).
 */
export function buildHostedCheckoutPayload(
  input: HostedCheckoutInput
): HostedCheckoutPayload {
  assertValidRefno(input.refno);
  if (!Number.isFinite(input.amountThb) || input.amountThb <= 0) {
    throw new Error("amountThb must be a positive number");
  }

  const merchantid = getMerchantId();
  const siteUrl = getSiteUrl();
  const totalFormatted = roundMoney2(input.amountThb).toFixed(2);
  const mock = isPaymentMockMode();

  if (mock) {
    mockRegisterPaySolutionsOrder({
      refno: input.refno,
      orderNo: input.orderNumber,
      total: input.amountThb,
      merchantId: merchantid,
    });
  }

  const returnurl = `${siteUrl}/${input.locale}/checkout/success?order=${encodeURIComponent(input.orderNumber)}&ref=${encodeURIComponent(input.refno)}`;
  const postbackurl = `${siteUrl}/api/webhooks/paysolutions`;

  return {
    action: "https://payments.paysolutions.asia/payment",
    method: "POST",
    fields: {
      merchantid,
      refno: input.refno,
      customeremail: input.customerEmail,
      productdetail: input.productDetail.slice(0, 255),
      total: totalFormatted,
      cc: "00",
      lang: input.locale === "th" ? "TH" : "EN",
      channel: input.channel,
      returnurl,
      postbackurl,
    },
    mock,
  };
}

/**
 * MANDATORY Server-to-Server verification against PaySolutions Order Detail API.
 * Never trusts webhook/postback parameters alone.
 */
export async function verifyPaySolutionsOrder(
  input: VerifyPaySolutionsInput
): Promise<VerifyPaySolutionsResult> {
  if (!/^\d{12}$/.test(input.refno)) {
    return { verified: false, reason: "invalid_refno" };
  }

  let expectedMerchantId: string;
  try {
    expectedMerchantId = getMerchantId();
  } catch {
    return { verified: false, reason: "merchant_not_configured" };
  }

  if (isPaymentMockMode()) {
    const record = getMockStore().get(input.refno);
    if (!record) {
      return { verified: false, reason: "order_not_found_in_gateway" };
    }
    if (!PAID_STATUSES.has(record.status.toUpperCase())) {
      return {
        verified: false,
        status: record.status,
        total: record.total,
        merchantId: record.merchantId,
        reason: "payment_not_completed",
      };
    }
    if (record.merchantId !== expectedMerchantId) {
      return {
        verified: false,
        status: record.status,
        total: record.total,
        merchantId: record.merchantId,
        reason: "merchant_mismatch",
      };
    }
    if (Math.abs(record.total - input.expectedTotalThb) > 0.01) {
      return {
        verified: false,
        status: record.status,
        total: record.total,
        merchantId: record.merchantId,
        reason: "amount_mismatch",
      };
    }
    return {
      verified: true,
      status: record.status,
      total: record.total,
      merchantId: record.merchantId,
      transactionId: record.orderNo,
      raw: record,
    };
  }

  const apiKey = process.env.PAYSOLUTIONS_API_KEY?.trim();
  const secretKey = process.env.PAYSOLUTIONS_SECRET_KEY?.trim();
  if (!apiKey || !secretKey) {
    return { verified: false, reason: "gateway_credentials_missing" };
  }

  try {
    const response = await fetch(`${getBaseUrl()}/order/orderdetailpost`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        merchantId: expectedMerchantId,
        merchantSecretKey: secretKey,
        apikey: apiKey,
      },
      body: JSON.stringify({
        merchantId: expectedMerchantId,
        referenceNo: input.refno,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return {
        verified: false,
        reason: `gateway_http_${response.status}`,
      };
    }

    const raw = (await response.json()) as unknown;
    const item = extractOrderDetailItem(raw, input.refno);
    if (!item) {
      return { verified: false, reason: "order_not_found_in_gateway", raw };
    }

    const status = String(item.Status ?? item.status ?? "").trim().toUpperCase();
    const total = Number.parseFloat(String(item.Total ?? item.total ?? "NaN"));
    const merchantId = String(
      item.MerchantID ?? item.merchantId ?? item.merchantid ?? ""
    ).trim();
    const transactionId = String(
      item.OrderNo ?? item.orderNo ?? item.ReferenceNo ?? input.refno
    ).trim();

    if (!PAID_STATUSES.has(status)) {
      return {
        verified: false,
        status,
        total: Number.isFinite(total) ? total : undefined,
        merchantId,
        reason: "payment_not_completed",
        raw,
      };
    }

    if (merchantId !== expectedMerchantId) {
      return {
        verified: false,
        status,
        total: Number.isFinite(total) ? total : undefined,
        merchantId,
        reason: "merchant_mismatch",
        raw,
      };
    }

    if (!Number.isFinite(total) || Math.abs(total - input.expectedTotalThb) > 0.01) {
      return {
        verified: false,
        status,
        total: Number.isFinite(total) ? total : undefined,
        merchantId,
        reason: "amount_mismatch",
        raw,
      };
    }

    return {
      verified: true,
      status,
      total,
      merchantId,
      transactionId,
      raw,
    };
  } catch {
    return { verified: false, reason: "gateway_network_error" };
  }
}

function extractOrderDetailItem(
  raw: unknown,
  refno: string
): Record<string, unknown> | null {
  if (Array.isArray(raw)) {
    const found = raw.find((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const rec = entry as Record<string, unknown>;
      const candidate = String(
        rec.ReferenceNo ?? rec.referenceNo ?? rec.refno ?? ""
      ).trim();
      return !candidate || candidate === refno;
    });
    return (found as Record<string, unknown> | undefined) ?? null;
  }
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    if (Array.isArray(rec.data)) {
      return extractOrderDetailItem(rec.data, refno);
    }
    if (rec.data && typeof rec.data === "object") {
      return rec.data as Record<string, unknown>;
    }
    return rec;
  }
  return null;
}
