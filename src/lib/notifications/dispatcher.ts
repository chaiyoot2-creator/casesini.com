import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { generateId } from "@/lib/payments/config";
import { sendResendEmail } from "./email";
import { pushLineFlexMessage } from "./line";
import {
  escapeHtml,
  renderStageEmail,
  renderStageLineFlex,
  type NotificationOrderSnapshot,
} from "./templates";

export interface NotifyResult {
  channel: schema.NotificationChannel;
  status: schema.NotificationStatus;
  recipient: string | null;
  error?: string;
}

/**
 * Dispatches bilingual Email (Resend) and LINE OA Flex Message notifications
 * for a customer-safe fulfillment stage transition, writing durable rows to
 * `notification_logs`. Never throws — notification failures must never block
 * payment settlement or order fulfillment transitions.
 */
export async function notifyOrderStageChange(params: {
  orderId: string;
  stage: schema.FulfillmentStage;
  noteTh?: string | null;
  noteEn?: string | null;
  channels?: schema.NotificationChannel[];
}): Promise<NotifyResult[]> {
  const results: NotifyResult[] = [];
  const requestedChannels = params.channels ?? ["email", "line_oa"];

  try {
    const db = await ensureDbReady();
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, params.orderId))
      .limit(1);

    if (!order) return results;

    const items = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.order_id, order.id));

    const snapshot: NotificationOrderSnapshot = {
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
    };

    const now = new Date();

    if (requestedChannels.includes("email")) {
      const to = order.customer_email?.trim() || null;
      if (!to) {
        await db.insert(schema.notificationLogs).values({
          id: generateId("ntf"),
          order_id: order.id,
          stage: params.stage,
          channel: "email",
          recipient: null,
          status: "skipped",
          subject_or_title: "No customer email",
          created_at: now,
        });
        results.push({ channel: "email", status: "skipped", recipient: null });
      } else {
        const rendered = renderStageEmail({
          order: snapshot,
          stage: params.stage,
          customNoteTh: params.noteTh,
          customNoteEn: params.noteEn,
        });
        const sendRes = await sendResendEmail({
          to,
          subject: rendered.subject,
          html: rendered.html,
        });
        await db.insert(schema.notificationLogs).values({
          id: generateId("ntf"),
          order_id: order.id,
          stage: params.stage,
          channel: "email",
          recipient: to,
          status: sendRes.status,
          subject_or_title: rendered.subject,
          payload_preview: rendered.textPreview,
          provider_message_id: sendRes.providerMessageId ?? null,
          error_message: sendRes.errorMessage ?? null,
          created_at: now,
        });
        results.push({
          channel: "email",
          status: sendRes.status,
          recipient: to,
          error: sendRes.errorMessage,
        });
      }
    }

    if (requestedChannels.includes("line_oa")) {
      const lineUserId = order.line_user_id?.trim() || null;
      const rendered = renderStageLineFlex({
        order: snapshot,
        stage: params.stage,
        customNoteTh: params.noteTh,
        customNoteEn: params.noteEn,
      });

      if (!lineUserId) {
        await db.insert(schema.notificationLogs).values({
          id: generateId("ntf"),
          order_id: order.id,
          stage: params.stage,
          channel: "line_oa",
          recipient: null,
          status: "skipped",
          subject_or_title: rendered.altText,
          payload_preview: "line_not_linked",
          created_at: now,
        });
        results.push({
          channel: "line_oa",
          status: "skipped",
          recipient: null,
        });
      } else {
        const sendRes = await pushLineFlexMessage({
          lineUserId,
          altText: rendered.altText,
          bubble: rendered.bubble,
        });
        await db.insert(schema.notificationLogs).values({
          id: generateId("ntf"),
          order_id: order.id,
          stage: params.stage,
          channel: "line_oa",
          recipient: lineUserId,
          status: sendRes.status,
          subject_or_title: rendered.altText,
          payload_preview: JSON.stringify(rendered.bubble).slice(0, 300),
          provider_message_id: sendRes.providerMessageId ?? null,
          error_message: sendRes.errorMessage ?? null,
          created_at: now,
        });
        results.push({
          channel: "line_oa",
          status: sendRes.status,
          recipient: lineUserId,
          error: sendRes.errorMessage,
        });
      }
    }
  } catch (err) {
    console.warn(
      "[notifications] safe swallow:",
      err instanceof Error ? err.message : err
    );
  }

  return results;
}

/**
 * Sends an INTERNAL-ONLY procurement alert to the store owner whenever a
 * customer completes payment, with clickable Taobao/Tmall/1688/Alibaba
 * source URLs, exact Chinese variant names, SKUs, and quantities.
 * Never sends this payload to customers.
 */
export async function notifyAdminNewPaidOrder(orderId: string): Promise<void> {
  try {
    const db = await ensureDbReady();
    const [order] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    if (!order) return;

    const items = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.order_id, order.id));
    if (items.length === 0) return;

    const adminEmail =
      process.env.ADMIN_NOTIFY_EMAIL?.trim() ||
      process.env.ADMIN_EMAIL?.trim() ||
      null;
    const adminLineId = process.env.ADMIN_LINE_USER_ID?.trim() || null;
    const now = new Date();
    const siteBase = getSiteUrl();

    const subject = `[ADMIN BUY LINK] ออเดอร์ใหม่ ${order.order_number} (${items.length} รายการ)`;
    const textLines = items.map((it, i) => {
      const link = it.source_url || "(no source_url)";
      const variant = it.source_variant_name || it.sku;
      return `${i + 1}. ${it.sku} ×${it.qty} | ${variant} | ${it.source_currency_snapshot} ${it.source_price_snapshot} | ${link}`;
    });
    const preview = textLines.join("\n").slice(0, 600);

    const safeHref = (url: string | null | undefined): string | null => {
      if (!url) return null;
      const trimmed = url.trim();
      return /^https?:\/\//i.test(trimmed) ? escapeHtml(trimmed) : null;
    };

    const htmlRows = items
      .map((it) => {
        const buyHref = safeHref(it.source_url);
        return `<tr>
          <td style="padding:8px;border-bottom:1px solid #E2E7EF;font-size:13px;">
            <strong>${escapeHtml(it.title_snapshot)}</strong><br/>
            <span style="font-family:monospace;color:#475569;">${escapeHtml(it.sku)} • ${escapeHtml(it.supplier_sku_id || "-")}</span><br/>
            <span>${escapeHtml(it.source_variant_name || "")}</span>
          </td>
          <td style="padding:8px;border-bottom:1px solid #E2E7EF;font-family:monospace;text-align:center;">×${it.qty}</td>
          <td style="padding:8px;border-bottom:1px solid #E2E7EF;font-size:12px;">
            ${buyHref ? `<a href="${buyHref}" style="color:#0E7490;font-weight:700;">เปิดลิงก์สั่งซื้อ →</a>` : "—"}
          </td>
        </tr>`;
      })
      .join("");

    const html = `<!DOCTYPE html><html><body style="font-family:system-ui,sans-serif;padding:20px;color:#0F172A;">
      <h2 style="margin:0 0 8px;">ออเดอร์ชำระแล้ว: ${escapeHtml(order.order_number)}</h2>
      <p style="margin:0 0 14px;color:#475569;">ลูกค้า: ${escapeHtml(order.customer_name)} • ยอด: ${escapeHtml(order.currency)} ${escapeHtml(String(order.total_amount))}</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #E2E7EF;">${htmlRows}</table>
      <p style="margin-top:16px;"><a href="${escapeHtml(siteBase)}/th/admin?tab=procurement" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#F59E0B;color:#0B0D10;text-decoration:none;font-weight:700;">เปิดคิวจัดซื้อใน Admin →</a></p>
    </body></html>`;

    if (adminEmail) {
      const sendRes = await sendResendEmail({
        to: adminEmail,
        subject,
        html,
      });
      await db.insert(schema.notificationLogs).values({
        id: generateId("ntf"),
        order_id: order.id,
        stage: "pending_procurement",
        channel: "email",
        recipient: `admin:${adminEmail}`,
        status: sendRes.status,
        subject_or_title: subject,
        payload_preview: preview,
        provider_message_id: sendRes.providerMessageId ?? null,
        error_message: sendRes.errorMessage ?? null,
        created_at: now,
      });
    } else {
      await db.insert(schema.notificationLogs).values({
        id: generateId("ntf"),
        order_id: order.id,
        stage: "pending_procurement",
        channel: "email",
        recipient: "admin:unset",
        status: "skipped",
        subject_or_title: subject,
        payload_preview: preview,
        created_at: now,
      });
    }

    if (adminLineId) {
      const res = await pushLineFlexMessage({
        lineUserId: adminLineId,
        altText: subject,
        bubble: {
          type: "bubble",
          body: {
            type: "box",
            layout: "vertical",
            contents: [
              { type: "text", text: subject, weight: "bold", size: "md", wrap: true },
              { type: "text", text: preview, size: "xs", wrap: true, margin: "md", color: "#334155" },
            ],
          },
          footer: {
            type: "box",
            layout: "vertical",
            contents: [
              {
                type: "button",
                style: "primary",
                color: "#F59E0B",
                action: {
                  type: "uri",
                  label: "เปิดคิวจัดซื้อ",
                  uri: `${siteBase}/th/admin?tab=procurement`,
                },
              },
            ],
          },
        },
      });
      await db.insert(schema.notificationLogs).values({
        id: generateId("ntf"),
        order_id: order.id,
        stage: "pending_procurement",
        channel: "line_oa",
        recipient: `admin:${adminLineId}`,
        status: res.status,
        subject_or_title: subject,
        payload_preview: preview,
        provider_message_id: res.providerMessageId ?? null,
        error_message: res.errorMessage ?? null,
        created_at: now,
      });
    }
  } catch (err) {
    console.warn(
      "[notifications] admin buy-link alert safe swallow:",
      err instanceof Error ? err.message : err
    );
  }
}
