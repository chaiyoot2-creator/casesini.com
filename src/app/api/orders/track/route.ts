import { NextResponse } from "next/server";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { toNumeric } from "@/lib/pricing";
import { buildLineBindUrl } from "@/lib/notifications/templates";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function matchesContact(order: schema.OrderRow, contactRaw: string): boolean {
  const contact = contactRaw.trim();
  if (!contact) return false;

  // 1. Exact case-insensitive email match
  if (contact.toLowerCase() === order.customer_email.trim().toLowerCase()) {
    return true;
  }

  // 2. Last 4 digits of phone (or full phone digits)
  const contactDigits = contact.replace(/\D/g, "");
  const phoneDigits = order.customer_phone.replace(/\D/g, "");
  if (contactDigits.length === 4 && phoneDigits.length >= 4) {
    return phoneDigits.endsWith(contactDigits);
  }
  if (contactDigits.length >= 6 && phoneDigits.length >= 6) {
    return contactDigits === phoneDigits;
  }

  return false;
}

async function handleTrackOrder(
  orderNumberRaw: string,
  contactRaw: string,
  request: Request,
  wrapEnvelope: boolean
) {
  const orderNumber = orderNumberRaw.trim();
  const contact = contactRaw.trim();

  if (!orderNumber || !contact) {
    const msg =
      "Both orderNumber and contact (email or last 4 digits of phone) are required.";
    return NextResponse.json(
      wrapEnvelope
        ? { Success: false, Code: 400, Message: msg, Data: null, error: msg }
        : { error: msg },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `order-track:${ip}:${orderNumber.toUpperCase()}`,
    limit: 15,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    const msg = "Too many tracking attempts. Please try again later.";
    return NextResponse.json(
      wrapEnvelope
        ? { Success: false, Code: 429, Message: msg, Data: null, error: msg }
        : { error: msg },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(sql`UPPER(${schema.orders.order_number}) = ${orderNumber.toUpperCase()}`)
    .limit(1);

  if (!order || !matchesContact(order, contact)) {
    const msg = "Order not found or contact verification failed.";
    return NextResponse.json(
      wrapEnvelope
        ? { Success: false, Code: 404, Message: msg, Data: null, error: msg }
        : { error: msg },
      { status: 404 }
    );
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.order_id, order.id));

  const timeline = await db
    .select()
    .from(schema.orderTimelineEvents)
    .where(eq(schema.orderTimelineEvents.order_id, order.id))
    .orderBy(asc(schema.orderTimelineEvents.created_at));

  // Derive ETA from order items' products (fallback 7–15 days)
  let etaMin = 7;
  let etaMax = 15;
  if (items.length > 0) {
    const productIds = Array.from(new Set(items.map((i) => i.product_id)));
    const prods = await db
      .select({
        eta_min_days: schema.products.eta_min_days,
        eta_max_days: schema.products.eta_max_days,
      })
      .from(schema.products)
      .where(inArray(schema.products.id, productIds));
    if (prods.length > 0) {
      etaMin = Math.min(...prods.map((p) => p.eta_min_days));
      etaMax = Math.max(...prods.map((p) => p.eta_max_days));
    }
  }

  // Sanitized public response — NEVER exposes full address, email, phone, or sourcing/cost info
  const payload = {
    order_number: order.order_number,
    created_at: order.created_at.toISOString(),
    updated_at: order.updated_at.toISOString(),
    currency: order.currency,
    subtotal: toNumeric(order.subtotal, 0),
    shipping_fee: toNumeric(order.shipping_fee, 0),
    total_amount: toNumeric(order.total_amount, 0),
    payment_provider: order.payment_provider,
    payment_status: order.payment_status,
    fulfillment_stage: order.fulfillment_stage,
    tracking_number: order.tracking_number,
    carrier: order.carrier,
    line_linked: Boolean(order.line_user_id),
    line_bind_url: buildLineBindUrl(order.order_number),
    eta_min_days: etaMin,
    eta_max_days: etaMax,
    destination: {
      province: order.shipping_address.province,
      country_code: order.shipping_address.country_code,
    },
    items: items.map((item) => ({
      sku: item.sku,
      title_snapshot: item.title_snapshot,
      qty: item.qty,
      unit_price: toNumeric(item.unit_price, 0),
      currency: item.currency,
    })),
    timeline: timeline.map((evt) => ({
      id: evt.id,
      stage: evt.stage,
      note_th: evt.note_th,
      note_en: evt.note_en,
      tracking_number: evt.tracking_number,
      carrier: evt.carrier,
      created_at: evt.created_at.toISOString(),
    })),
  };

  return NextResponse.json(
    wrapEnvelope
      ? { Success: true, Code: 200, Message: "OK", Data: payload, ...payload }
      : payload
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderNumber =
    searchParams.get("orderNumber") ?? searchParams.get("order_number") ?? "";
  const contact = searchParams.get("contact") ?? "";
  return handleTrackOrder(orderNumber, contact, request, false);
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }
  const orderNumber = String(body.orderNumber ?? body.order_number ?? "");
  const contact = String(body.contact ?? "");
  return handleTrackOrder(orderNumber, contact, request, true);
}
