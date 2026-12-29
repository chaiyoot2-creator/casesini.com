import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getActiveCustomerFromRequest } from "@/lib/customer-auth";
import { getSiteUrl } from "@/lib/env";
import { resolveWholesaleUnitPrice, toNumeric } from "@/lib/pricing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  calculateShippingFee,
  generateId,
  generateOrderNumber,
  isPaymentMockMode,
  MAX_CART_QTY_PER_VARIANT,
  roundMoney2,
  STAGE_DEFAULT_NOTES,
} from "@/lib/payments/config";
import {
  buildHostedCheckoutPayload,
  createPromptPayQr,
  generatePaySolutionsRefno,
} from "@/lib/payments/paysolutions";
import {
  createPayPalOrder,
  isPayPalConfigured,
  resolvePayPalCurrency,
} from "@/lib/payments/paypal";

export const dynamic = "force-dynamic";

const cartItemSchema = z.object({
  variant_id: z.string().trim().min(1),
  qty: z.number().int().min(1).max(50),
});

const shippingAddressSchema = z.object({
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  district: z.string().trim().max(100).optional().default(""),
  province: z.string().trim().min(1).max(100),
  postal_code: z.string().trim().min(3).max(20),
  country_code: z
    .string()
    .trim()
    .length(2)
    .transform((s) => s.toUpperCase()),
});

const checkoutOrderSchema = z.object({
  items: z.array(cartItemSchema).min(1).max(20),
  customer_name: z.string().trim().min(1).max(120),
  customer_email: z.string().trim().email().max(200),
  customer_phone: z.string().trim().min(6).max(30),
  shipping_address: shippingAddressSchema,
  currency: z.enum(["THB", "USD"]).default("THB"),
  payment_provider: z.enum(["paysolutions", "paypal"]),
  paysolutions_channel: z
    .enum(["promptpay", "full", "installment", "truewallet"])
    .optional()
    .default("promptpay"),
  preorder_consent: z.boolean(),
  locale: z.enum(["th", "en"]).default("th"),
});

function normalizeCheckoutBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const customer =
    obj.customer && typeof obj.customer === "object"
      ? (obj.customer as Record<string, unknown>)
      : undefined;

  return {
    items: obj.items,
    customer_name: obj.customer_name ?? customer?.name,
    customer_email: obj.customer_email ?? customer?.email,
    customer_phone: obj.customer_phone ?? customer?.phone,
    shipping_address: obj.shipping_address,
    currency: obj.currency,
    payment_provider: obj.payment_provider,
    paysolutions_channel: obj.paysolutions_channel,
    preorder_consent: obj.preorder_consent,
    locale: obj.locale,
  };
}

export async function POST(request: Request) {
  const rl = checkRateLimit({
    key: `checkout-order:${getClientIp(request)}`,
    limit: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many checkout requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const parsed = checkoutOrderSchema.safeParse(normalizeCheckoutBody(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.preorder_consent !== true) {
    return NextResponse.json(
      {
        error:
          "Explicit pre-order consent (7–15 day China-to-Thailand shipping ETA) is required.",
        code: "PREORDER_CONSENT_REQUIRED",
      },
      { status: 400 }
    );
  }

  // Merge duplicate variant_id entries in cart
  const qtyByVariant = new Map<string, number>();
  for (const item of input.items) {
    const nextQty = (qtyByVariant.get(item.variant_id) ?? 0) + item.qty;
    if (nextQty > MAX_CART_QTY_PER_VARIANT) {
      return NextResponse.json(
        {
          error: `Maximum quantity per variant is ${MAX_CART_QTY_PER_VARIANT} (${item.variant_id})`,
        },
        { status: 400 }
      );
    }
    qtyByVariant.set(item.variant_id, nextQty);
  }

  // Currency & provider rules
  let effectiveCurrency: schema.Currency = input.currency;
  let currencyLock: {
    locked: boolean;
    reason: string | null;
    requested_currency: schema.Currency;
    effective_currency: schema.Currency;
  } = {
    locked: false,
    reason: null,
    requested_currency: input.currency,
    effective_currency: input.currency,
  };

  if (input.payment_provider === "paysolutions") {
    if (input.currency !== "THB") {
      return NextResponse.json(
        {
          error: "PaySolutions only supports THB currency.",
          code: "PAYSOLUTIONS_THB_ONLY",
        },
        { status: 400 }
      );
    }
    effectiveCurrency = "THB";
  } else {
    if (!isPayPalConfigured()) {
      return NextResponse.json(
        {
          error:
            "PayPal checkout is not configured yet. Please use PaySolutions.",
          code: "PAYPAL_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }
    const resolution = resolvePayPalCurrency(
      input.currency,
      input.shipping_address.country_code
    );
    effectiveCurrency = resolution.currency;
    currencyLock = {
      locked: resolution.locked,
      reason: resolution.reason,
      requested_currency: input.currency,
      effective_currency: resolution.currency,
    };
  }

  try {
    const db = await ensureDbReady();
    const variantIds = Array.from(qtyByVariant.keys());

    const rows = await db
      .select({
        variant: schema.productVariants,
        product: schema.products,
      })
      .from(schema.productVariants)
      .innerJoin(
        schema.products,
        eq(schema.productVariants.product_id, schema.products.id)
      )
      .where(inArray(schema.productVariants.id, variantIds));

    const rowMap = new Map(rows.map((r) => [r.variant.id, r]));

    // Validate all requested variants exist, belong to published products, and are orderable
    const resolvedItems: Array<{
      variant: schema.ProductVariantRow;
      product: schema.ProductRow;
      qty: number;
      unitPrice: number;
      lineTotal: number;
      titleSnapshot: string;
    }> = [];

    for (const [variantId, qty] of qtyByVariant.entries()) {
      const found = rowMap.get(variantId);
      if (!found) {
        return NextResponse.json(
          { error: `Variant not found: ${variantId}` },
          { status: 400 }
        );
      }
      if (found.product.status !== "published") {
        return NextResponse.json(
          { error: `Product is not available for purchase: ${found.product.slug}` },
          { status: 400 }
        );
      }
      if (found.variant.stock_status === "out_of_stock") {
        return NextResponse.json(
          { error: `Variant is out of stock: ${found.variant.sku}` },
          { status: 400 }
        );
      }
      const minOrderQty = Math.max(1, found.variant.moq ?? 1);
      if (qty < minOrderQty) {
        return NextResponse.json(
          {
            error: `Minimum order quantity for ${found.variant.sku} is ${minOrderQty}.`,
            code: "MOQ_NOT_MET",
            moq: minOrderQty,
          },
          { status: 400 }
        );
      }

      // Server-side authoritative pricing ONLY (including wholesale tier pricing)
      const baseThb = toNumeric(found.variant.price_thb, 0);
      const baseUsd = toNumeric(found.variant.price_usd, 0);
      const { unitPrice } = resolveWholesaleUnitPrice({
        qty,
        basePriceThb: baseThb,
        basePriceUsd: baseUsd,
        tiers:
          found.variant.wholesale_tiers_thb ??
          (found.variant.tier_prices as Array<{
            min_qty: number;
            unit_price_thb?: number;
            unit_price_usd?: number;
          }> | null),
        currency: effectiveCurrency,
      });

      if (unitPrice <= 0) {
        return NextResponse.json(
          { error: `Invalid catalog pricing for SKU ${found.variant.sku}` },
          { status: 500 }
        );
      }

      const productTitle =
        input.locale === "th"
          ? found.product.th_content.title
          : found.product.en_content.title;
      const variantLabel =
        input.locale === "th" ? found.variant.name_th : found.variant.name_en;

      resolvedItems.push({
        variant: found.variant,
        product: found.product,
        qty,
        unitPrice: roundMoney2(unitPrice),
        lineTotal: roundMoney2(unitPrice * qty),
        titleSnapshot: `${productTitle} — ${variantLabel}`,
      });
    }

    const subtotal = roundMoney2(
      resolvedItems.reduce((sum, item) => sum + item.lineTotal, 0)
    );
    const shippingFee = calculateShippingFee(
      subtotal,
      effectiveCurrency,
      input.shipping_address.country_code
    );
    const totalAmount = roundMoney2(subtotal + shippingFee);

    const orderId = generateId("ord");
    const orderNumber = generateOrderNumber();
    const now = new Date();
    const productDetail = resolvedItems
      .map((i) => `${i.variant.sku} x${i.qty}`)
      .join(", ")
      .slice(0, 250);

    const mockMode = isPaymentMockMode();
    const siteUrl = getSiteUrl();

    let paymentRef: string;
    let paymentPayload: Record<string, unknown>;
    let paymentMeta: Record<string, unknown> = {
      mock_mode: mockMode,
      currency_lock: currencyLock,
    };

    if (input.payment_provider === "paysolutions") {
      paymentRef = generatePaySolutionsRefno();
      if (input.paysolutions_channel === "promptpay") {
        const qr = await createPromptPayQr({
          orderNumber,
          refno: paymentRef,
          amountThb: totalAmount,
          customerEmail: input.customer_email,
          productDetail: `CASESINI ${orderNumber}: ${productDetail}`,
        });
        paymentPayload = {
          provider: "paysolutions",
          channel: "promptpay",
          promptpay: qr,
        };
        paymentMeta = {
          ...paymentMeta,
          channel: "promptpay",
          expiredate: qr.expiredate,
        };
      } else {
        const hosted = buildHostedCheckoutPayload({
          orderNumber,
          refno: paymentRef,
          amountThb: totalAmount,
          customerEmail: input.customer_email,
          productDetail: `CASESINI ${orderNumber}: ${productDetail}`,
          locale: input.locale,
          channel: input.paysolutions_channel,
        });
        paymentPayload = {
          provider: "paysolutions",
          channel: input.paysolutions_channel,
          hosted_checkout: hosted,
        };
        paymentMeta = {
          ...paymentMeta,
          channel: input.paysolutions_channel,
        };
      }
    } else {
      const returnUrl = `${siteUrl}/${input.locale}/checkout/success?order=${encodeURIComponent(orderNumber)}`;
      const cancelUrl = `${siteUrl}/${input.locale}/checkout?cancelled=1&order=${encodeURIComponent(orderNumber)}`;
      const ppOrder = await createPayPalOrder({
        orderNumber,
        amount: totalAmount,
        currency: effectiveCurrency,
        description: `CASESINI Pre-Order ${orderNumber}`,
        returnUrl,
        cancelUrl,
      });
      paymentRef = ppOrder.id;
      paymentPayload = {
        provider: "paypal",
        paypal: {
          order_id: ppOrder.id,
          status: ppOrder.status,
          approve_url: ppOrder.approveUrl,
          mock: ppOrder.mock,
        },
      };
      paymentMeta = {
        ...paymentMeta,
        paypal_order_id: ppOrder.id,
      };
    }

    const itemRows = resolvedItems.map((item) => ({
      id: generateId("oi"),
      order_id: orderId,
      product_id: item.product.id,
      variant_id: item.variant.id,
      sku: item.variant.sku,
      supplier_sku_id: item.variant.supplier_sku_id,
      source_url: item.product.source_url,
      source_variant_name: item.variant.source_variant_name,
      title_snapshot: item.titleSnapshot,
      qty: item.qty,
      unit_price: item.unitPrice.toFixed(2),
      currency: effectiveCurrency,
      source_price_snapshot: item.variant.source_price,
      source_currency_snapshot: item.variant.source_currency,
    }));

    const activeCustomer = await getActiveCustomerFromRequest(request);

    await db.transaction(async (tx) => {
      await tx.insert(schema.orders).values({
        id: orderId,
        order_number: orderNumber,
        customer_name: input.customer_name,
        customer_email: input.customer_email.toLowerCase(),
        customer_phone: input.customer_phone,
        customer_id: activeCustomer?.id ?? null,
        shipping_address: input.shipping_address,
        locale: input.locale,
        currency: effectiveCurrency,
        subtotal: subtotal.toFixed(2),
        shipping_fee: shippingFee.toFixed(2),
        total_amount: totalAmount.toFixed(2),
        payment_provider: input.payment_provider,
        payment_status: "pending",
        payment_ref: paymentRef,
        gateway_transaction_id: null,
        payment_meta: paymentMeta,
        preorder_consent_at: now,
        batch_id: null,
        fulfillment_stage: "awaiting_payment",
        tracking_number: null,
        carrier: null,
        line_user_id: activeCustomer?.line_user_id ?? null,
        line_linked_at: activeCustomer?.line_user_id ? now : null,
        created_at: now,
        updated_at: now,
      });

      await tx.insert(schema.orderItems).values(itemRows);

      await tx.insert(schema.orderTimelineEvents).values({
        id: generateId("evt"),
        order_id: orderId,
        stage: "awaiting_payment",
        note_th: STAGE_DEFAULT_NOTES.awaiting_payment.th,
        note_en: STAGE_DEFAULT_NOTES.awaiting_payment.en,
        created_at: now,
      });
    });

    const etaMin = Math.min(...resolvedItems.map((i) => i.product.eta_min_days));
    const etaMax = Math.max(...resolvedItems.map((i) => i.product.eta_max_days));

    const currencyLockNote = currencyLock.locked
      ? input.locale === "th"
        ? "บัญชี PayPal ในประเทศไทยรองรับเฉพาะสกุลเงินบาท (THB) สำหรับการจัดส่งในประเทศ ระบบจึงปรับยอดชำระเป็น THB อัตโนมัติ"
        : "PayPal Thailand requires THB for domestic Thailand orders. Currency was automatically switched to THB."
      : null;

    return NextResponse.json(
      {
        order: {
          id: orderId,
          order_number: orderNumber,
          currency: effectiveCurrency,
          subtotal,
          shipping_fee: shippingFee,
          total_amount: totalAmount,
          payment_provider: input.payment_provider,
          payment_status: "pending",
          payment_ref: paymentRef,
          fulfillment_stage: "awaiting_payment",
          eta_min_days: etaMin,
          eta_max_days: etaMax,
          created_at: now.toISOString(),
        },
        items: resolvedItems.map((i) => ({
          variant_id: i.variant.id,
          sku: i.variant.sku,
          title: i.titleSnapshot,
          qty: i.qty,
          unit_price: i.unitPrice,
          line_total: i.lineTotal,
          currency: effectiveCurrency,
        })),
        payment: paymentPayload,
        promptpay:
          "promptpay" in paymentPayload ? paymentPayload.promptpay : undefined,
        hosted_checkout:
          "hosted_checkout" in paymentPayload
            ? paymentPayload.hosted_checkout
            : undefined,
        paypal: "paypal" in paymentPayload ? paymentPayload.paypal : undefined,
        currency_lock: currencyLock,
        currency_lock_note: currencyLockNote,
        mock_mode: mockMode,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[checkout/order] Error creating order:", error);
    return NextResponse.json(
      { error: "Unable to create order at this time." },
      { status: 500 }
    );
  }
}
