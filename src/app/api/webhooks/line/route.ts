import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  replyLineMessages,
  verifyLineWebhookSignature,
} from "@/lib/notifications/line";
import {
  createLineBindSignature,
  renderStageLineFlex,
  verifyLineBindProof,
} from "@/lib/notifications/templates";
import { safeTokenEqual } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

interface LineEvent {
  type?: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
}

const ORDER_NUMBER_REGEX = /(CSN-\d{6}-\d{4,6})(?:\s+([A-Za-z0-9]{4,32}))?/i;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-line-signature");

  if (!verifyLineWebhookSignature(rawBody, signature)) {
    return NextResponse.json(
      { error: "Invalid LINE webhook signature" },
      { status: 401 }
    );
  }

  let body: { events?: LineEvent[] };
  try {
    body = JSON.parse(rawBody) as { events?: LineEvent[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length === 0) {
    return NextResponse.json({ ok: true, handled: 0 });
  }

  const db = await ensureDbReady();
  let handled = 0;

  for (const evt of events) {
    if (evt.type !== "message" || evt.message?.type !== "text") continue;
    const lineUserId = evt.source?.userId?.trim();
    const text = evt.message.text?.trim() ?? "";
    const replyToken = evt.replyToken;
    if (!lineUserId || !text) continue;

    // 1. Check if message contains an order number (e.g. "BIND CSN-202612-0001 <sig|last4phone>")
    const match = ORDER_NUMBER_REGEX.exec(text);
    if (match) {
      const orderNumber = match[1].toUpperCase();
      const proofToken = match[2] ?? null;

      const userRl = checkRateLimit({
        key: `line-bind-user:${lineUserId}`,
        limit: 10,
        windowMs: 10 * 60 * 1000,
      });
      const orderRl = checkRateLimit({
        key: `line-bind-order:${orderNumber}`,
        limit: 15,
        windowMs: 10 * 60 * 1000,
      });
      if (!userRl.allowed || !orderRl.allowed) {
        if (replyToken) {
          await replyLineMessages({
            replyToken,
            messages: [
              {
                type: "text",
                text: "มีการพยายามผูกออเดอร์ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้งครับ",
              },
            ],
          });
        }
        handled += 1;
        continue;
      }

      const [order] = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.order_number, orderNumber))
        .limit(1);

      if (!order) {
        if (replyToken) {
          await replyLineMessages({
            replyToken,
            messages: [
              {
                type: "text",
                text: `ไม่พบเลขออเดอร์ ${orderNumber} กรุณาตรวจสอบอีกครั้งครับ`,
              },
            ],
          });
        }
        handled += 1;
        continue;
      }

      const alreadyOwner = order.line_user_id === lineUserId;
      const boundToOtherUser =
        Boolean(order.line_user_id) && order.line_user_id !== lineUserId;
      const expectedSig = createLineBindSignature(order.order_number);
      const hasValidHmacSig = Boolean(
        proofToken && expectedSig && safeTokenEqual(proofToken.toLowerCase(), expectedSig.toLowerCase())
      );
      const verified =
        alreadyOwner ||
        (boundToOtherUser
          ? hasValidHmacSig
          : verifyLineBindProof(order.order_number, proofToken, order.customer_phone));

      if (!verified) {
        if (replyToken) {
          await replyLineMessages({
            replyToken,
            messages: [
              {
                type: "text",
                text:
                  order.locale === "en"
                    ? `To verify ownership for ${order.order_number}, please send: BIND ${order.order_number} <last 4 digits of your phone> (or use the LINE link from your order email).`
                    : `เพื่อยืนยันตัวตนสำหรับออเดอร์ ${order.order_number} กรุณาส่ง: BIND ${order.order_number} <เบอร์โทร 4 ตัวท้าย> (หรือกดลิงก์จากอีเมลยืนยันคำสั่งซื้อครับ)`,
              },
            ],
          });
        }
        handled += 1;
        continue;
      }

      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          line_user_id: lineUserId,
          line_linked_at: order.line_linked_at ?? now,
          updated_at: now,
        })
        .where(eq(schema.orders.id, order.id));

      const items = await db
        .select()
        .from(schema.orderItems)
        .where(eq(schema.orderItems.order_id, order.id));

      const rendered = renderStageLineFlex({
        order: {
          order_number: order.order_number,
          customer_name: order.customer_name,
          locale: order.locale === "en" ? "en" : "th",
          currency: order.currency,
          total_amount: order.total_amount,
          tracking_number: order.tracking_number,
          carrier: order.carrier,
          items: items.map((i) => ({
            title_snapshot: i.title_snapshot,
            qty: i.qty,
            sku: i.sku,
          })),
        },
        stage: order.fulfillment_stage,
      });

      if (replyToken) {
        await replyLineMessages({
          replyToken,
          messages: [
            {
              type: "text",
              text:
                order.locale === "en"
                  ? `Connected! You will receive live updates for ${order.order_number} right here.`
                  : `เชื่อมต่อแจ้งเตือนเรียบร้อยแล้วครับ ระบบจะส่งอัปเดตออเดอร์ ${order.order_number} ให้ทางนี้ทุกขั้นตอน`,
            },
            {
              type: "flex",
              altText: rendered.altText,
              contents: rendered.bubble,
            },
          ],
        });
      }
      handled += 1;
      continue;
    }

    // 2. Status keyword lookup for already-linked users
    const lower = text.toLowerCase();
    if (
      lower.includes("สถานะ") ||
      lower.includes("เช็ค") ||
      lower.includes("status") ||
      lower.includes("track")
    ) {
      const [latest] = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.line_user_id, lineUserId))
        .orderBy(desc(schema.orders.updated_at))
        .limit(1);

      if (latest && replyToken) {
        const items = await db
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.order_id, latest.id));
        const rendered = renderStageLineFlex({
          order: {
            order_number: latest.order_number,
            customer_name: latest.customer_name,
            locale: latest.locale === "en" ? "en" : "th",
            currency: latest.currency,
            total_amount: latest.total_amount,
            tracking_number: latest.tracking_number,
            carrier: latest.carrier,
            items: items.map((i) => ({
              title_snapshot: i.title_snapshot,
              qty: i.qty,
              sku: i.sku,
            })),
          },
          stage: latest.fulfillment_stage,
        });
        await replyLineMessages({
          replyToken,
          messages: [
            {
              type: "flex",
              altText: rendered.altText,
              contents: rendered.bubble,
            },
          ],
        });
      } else if (replyToken) {
        await replyLineMessages({
          replyToken,
          messages: [
            {
              type: "text",
              text: "กรุณาส่งเลขออเดอร์ เช่น BIND CSN-202612-0001 เพื่อผูกการแจ้งเตือนครับ",
            },
          ],
        });
      }
      handled += 1;
    }
  }

  return NextResponse.json({ ok: true, handled });
}
