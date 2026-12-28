import crypto from "node:crypto";
import type { FulfillmentStage } from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { safeTokenEqual } from "@/lib/auth";
import { CUSTOMER_WORKFLOW_STAGES } from "@/lib/payments/config";

export interface NotificationOrderSnapshot {
  order_number: string;
  customer_name: string;
  locale: "th" | "en";
  currency: "THB" | "USD";
  total_amount: string | number;
  tracking_number?: string | null;
  carrier?: string | null;
  items: Array<{ title_snapshot: string; qty: number; sku: string }>;
}

/**
 * Customer-facing stage labels & descriptions.
 * PRIVACY RULE: NEVER disclose CN->TH transport method, hand-carry, flight,
 * carrier person, supplier links, or cost/margin data.
 */
const STAGE_COPY: Record<
  FulfillmentStage,
  {
    th: { subject: string; label: string; desc: string; color: string };
    en: { subject: string; label: string; desc: string; color: string };
  }
> = {
  awaiting_payment: {
    th: {
      subject: "รอชำระเงินคำสั่งซื้อ",
      label: "รอชำระเงิน",
      desc: "ระบบได้รับคำสั่งพรีออเดอร์แล้ว กรุณาชำระเงินเพื่อดำเนินการต่อ",
      color: "#F59E0B",
    },
    en: {
      subject: "Awaiting payment",
      label: "Awaiting Payment",
      desc: "Your pre-order has been created. Please complete payment to proceed.",
      color: "#F59E0B",
    },
  },
  pending_procurement: {
    th: {
      subject: "ยืนยันคำสั่งซื้อเรียบร้อยแล้ว",
      label: "ลูกค้าสั่งซื้อสำเร็จ",
      desc: "ได้รับยอดชำระเรียบร้อยแล้ว ทีมงานกำลังเตรียมสั่งซื้อสินค้าให้คุณ",
      color: "#06B6D4",
    },
    en: {
      subject: "Order confirmed & payment verified",
      label: "Order Confirmed",
      desc: "Payment verified! Our team is preparing your supplier order.",
      color: "#06B6D4",
    },
  },
  ordered: {
    th: {
      subject: "สั่งซื้อสินค้ากับซัพพลายเออร์แล้ว",
      label: "สั่งซื้อจาก Supplier แล้ว",
      desc: "ดำเนินการสั่งซื้อสินค้าตามรายการของคุณเรียบร้อยแล้ว",
      color: "#F59E0B",
    },
    en: {
      subject: "Ordered from supplier",
      label: "Ordered from Supplier",
      desc: "Your items have been ordered from our verified supplier.",
      color: "#F59E0B",
    },
  },
  china_warehouse: {
    th: {
      subject: "สินค้าถึงคลังต้นทางแล้ว",
      label: "ถึงคลังต้นทาง (QC)",
      desc: "สินค้าเดินทางถึงคลังต้นทางและผ่านการตรวจสอบคุณภาพเบื้องต้นเรียบร้อยแล้ว",
      color: "#06B6D4",
    },
    en: {
      subject: "Arrived at origin hub",
      label: "Origin Hub QC",
      desc: "Your items arrived at our origin hub and passed initial quality check.",
      color: "#06B6D4",
    },
  },
  in_transit: {
    th: {
      subject: "อัปเดตสถานะคำสั่งซื้อ",
      label: "อยู่ระหว่างดำเนินการ",
      desc: "สินค้ากำลังอยู่ระหว่างดำเนินการส่งเข้าคลังประเทศไทย",
      color: "#06B6D4",
    },
    en: {
      subject: "Order progress update",
      label: "In Progress",
      desc: "Your order is progressing toward our Thailand hub.",
      color: "#06B6D4",
    },
  },
  arrived_th: {
    th: {
      subject: "สินค้าถึงคลังไทยแล้ว เตรียมจัดส่ง",
      label: "ถึงคลังไทยแล้ว",
      desc: "สินค้ามาถึงศูนย์กระจายสินค้าในประเทศไทยเรียบร้อยแล้ว กำลังตรวจสอบและเตรียมแพ็กส่งในประเทศ",
      color: "#10B981",
    },
    en: {
      subject: "Arrived at Thailand hub",
      label: "Arrived in Thailand",
      desc: "Your items arrived at our Thailand hub and are being prepared for domestic dispatch.",
      color: "#10B981",
    },
  },
  shipped: {
    th: {
      subject: "จัดส่งสินค้าให้คุณแล้ว",
      label: "ส่งให้ลูกค้าแล้ว",
      desc: "ส่งมอบพัสดุให้ขนส่งในประเทศเรียบร้อยแล้ว สามารถเช็กเลขพัสดุได้ด้านล่าง",
      color: "#10B981",
    },
    en: {
      subject: "Your order has been shipped",
      label: "Shipped to You",
      desc: "Your parcel has been handed to the domestic courier. Track it below.",
      color: "#10B981",
    },
  },
  delivered: {
    th: {
      subject: "จัดส่งสำเร็จ — ได้รับสินค้าแล้ว",
      label: "ได้รับสินค้าแล้ว",
      desc: "พัสดุจัดส่งถึงปลายทางเรียบร้อยแล้ว ขอบคุณที่สั่งซื้อกับ CASESINI",
      color: "#10B981",
    },
    en: {
      subject: "Order delivered",
      label: "Delivered",
      desc: "Your package has been delivered. Thank you for shopping with CASESINI!",
      color: "#10B981",
    },
  },
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getLineBindSecret(): string | undefined {
  const s =
    process.env.LINE_CHANNEL_SECRET?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.CASESINI_MCP_ADMIN_TOKEN?.trim();
  return s ? s : undefined;
}

export function createLineBindSignature(orderNumber: string): string | null {
  const secret = getLineBindSecret();
  if (!secret) return null;
  return crypto
    .createHmac("sha256", secret)
    .update(`line-bind:${orderNumber.toUpperCase()}`, "utf8")
    .digest("hex")
    .slice(0, 10);
}

/**
 * Verifies a LINE bind proof token: either the signed HMAC token generated by
 * buildLineBindUrl() OR the last 4 digits of the customer's phone number.
 */
export function verifyLineBindProof(
  orderNumber: string,
  proof: string | null | undefined,
  customerPhone: string
): boolean {
  const cleaned = proof?.trim() ?? "";
  if (!cleaned) return false;

  const expectedSig = createLineBindSignature(orderNumber);
  if (expectedSig && safeTokenEqual(cleaned.toLowerCase(), expectedSig.toLowerCase())) {
    return true;
  }

  const proofDigits = cleaned.replace(/\D/g, "");
  const phoneDigits = customerPhone.replace(/\D/g, "");
  if (proofDigits.length === 4 && phoneDigits.length >= 4) {
    return phoneDigits.endsWith(proofDigits);
  }
  return false;
}

function getEffectiveStepIndex(stage: FulfillmentStage): number {
  if (stage === "in_transit") return 2; // Map legacy intermediate stage to china_warehouse step
  const idx = CUSTOMER_WORKFLOW_STAGES.indexOf(stage);
  return idx >= 0 ? idx : 0;
}

export function buildLineBindUrl(orderNumber: string): string | null {
  const oaId = process.env.NEXT_PUBLIC_LINE_OA_ID?.trim();
  if (!oaId) return null;
  const cleanId = oaId.startsWith("@") ? oaId : `@${oaId}`;
  const sig = createLineBindSignature(orderNumber);
  const rawMsg = sig ? `BIND ${orderNumber} ${sig}` : `BIND ${orderNumber}`;
  const msg = encodeURIComponent(rawMsg);
  return `https://line.me/R/oaMessage/${cleanId}/?${msg}`;
}

export function renderStageEmail(params: {
  order: NotificationOrderSnapshot;
  stage: FulfillmentStage;
  customNoteTh?: string | null;
  customNoteEn?: string | null;
}): { subject: string; html: string; textPreview: string } {
  const { order, stage, customNoteTh, customNoteEn } = params;
  const loc = order.locale === "en" ? "en" : "th";
  const copy = STAGE_COPY[stage][loc];
  const note = (loc === "th" ? customNoteTh : customNoteEn)?.trim() || copy.desc;
  const stepIdx = getEffectiveStepIndex(stage);
  const trackUrl = `${getSiteUrl()}/${loc}/track?orderNumber=${encodeURIComponent(
    order.order_number
  )}`;
  const lineBindUrl = buildLineBindUrl(order.order_number);

  const subject = `[CASESINI] ${copy.subject} (${order.order_number})`;

  const progressCells = CUSTOMER_WORKFLOW_STAGES.map((st, idx) => {
    const done = idx < stepIdx || (stage === "delivered" && idx === stepIdx);
    const active = idx === stepIdx && stage !== "delivered";
    const bg = done ? "#10B981" : active ? "#F59E0B" : "#E2E7EF";
    const labelColor = done || active ? "#0F172A" : "#64748B";
    const shortLabel = STAGE_COPY[st][loc].label;
    return `<td style="padding:0 3px;vertical-align:top;width:16.66%;text-align:center;">
      <div style="height:6px;border-radius:99px;background:${bg};margin-bottom:6px;"></div>
      <div style="font-size:10px;line-height:1.3;color:${labelColor};font-weight:${active || done ? "700" : "400"};">${escapeHtml(shortLabel)}</div>
    </td>`;
  }).join("");

  const itemsHtml = order.items
    .map(
      (it) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #E2E7EF;font-size:13px;color:#0F172A;">${escapeHtml(it.title_snapshot)}<div style="font-family:monospace;font-size:11px;color:#64748B;">${escapeHtml(it.sku)}</div></td>
          <td style="padding:8px 0;border-bottom:1px solid #E2E7EF;font-size:13px;color:#0F172A;text-align:right;font-family:monospace;">×${it.qty}</td>
        </tr>`
    )
    .join("");

  const trackingHtml =
    order.tracking_number && (stage === "shipped" || stage === "delivered")
      ? `<div style="margin:16px 0;padding:14px 16px;border-radius:10px;background:#ECFDF5;border:1px solid #A7F3D0;">
          <div style="font-size:12px;color:#047857;font-weight:700;">${loc === "th" ? "เลขพัสดุจัดส่งในประเทศ" : "Domestic Courier Tracking"}${order.carrier ? ` • ${escapeHtml(order.carrier)}` : ""}</div>
          <div style="font-family:monospace;font-size:18px;font-weight:700;color:#0F172A;margin-top:4px;">${escapeHtml(order.tracking_number)}</div>
        </div>`
      : "";

  const lineCtaHtml = lineBindUrl
    ? `<a href="${escapeHtml(lineBindUrl)}" style="display:inline-block;margin-left:8px;padding:11px 18px;border-radius:8px;background:#06C755;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">${loc === "th" ? "รับแจ้งเตือนทาง LINE OA" : "Track on LINE OA"}</a>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="${loc}">
<body style="margin:0;padding:24px;background:#F6F7F9;font-family:'Noto Sans Thai',system-ui,-apple-system,sans-serif;color:#0F172A;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E7EF;border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #E2E7EF;background:#0B0D10;color:#F3F5F8;">
      <div style="font-weight:700;font-size:16px;letter-spacing:0.08em;">CASESINI</div>
      <div style="font-size:12px;color:#9AA4B2;margin-top:2px;">Order ${escapeHtml(order.order_number)}</div>
    </div>
    <div style="padding:24px;">
      <div style="display:inline-block;padding:4px 12px;border-radius:99px;background:${copy.color}22;color:${copy.color === "#F59E0B" ? "#B45309" : copy.color === "#06B6D4" ? "#0E7490" : "#047857"};font-size:12px;font-weight:700;margin-bottom:12px;">
        ${escapeHtml(copy.label)}
      </div>
      <h1 style="margin:0 0 8px;font-size:20px;line-height:1.35;">${escapeHtml(copy.subject)}</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#475569;">${escapeHtml(note)}</p>

      <table role="presentation" style="width:100%;border-collapse:collapse;margin:18px 0 22px;">
        <tr>${progressCells}</tr>
      </table>

      ${trackingHtml}

      <div style="margin-top:16px;padding:14px 16px;border-radius:10px;background:#F6F7F9;border:1px solid #E2E7EF;">
        <table role="presentation" style="width:100%;border-collapse:collapse;">
          ${itemsHtml}
        </table>
      </div>

      <div style="margin-top:22px;">
        <a href="${escapeHtml(trackUrl)}" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#F59E0B;color:#0B0D10;font-size:13px;font-weight:700;text-decoration:none;">
          ${loc === "th" ? "ดูสถานะคำสั่งซื้อ" : "View Order Status"}
        </a>
        ${lineCtaHtml}
      </div>
    </div>
    <div style="padding:14px 24px;border-top:1px solid #E2E7EF;font-size:11px;color:#64748B;">
      ${loc === "th" ? "อีเมลนี้ส่งอัตโนมัติจาก CASESINI กรุณาตรวจสอบสถานะได้ตลอดเวลาที่หน้าเว็บ" : "Automated update from CASESINI. Check your live order status anytime online."}
    </div>
  </div>
</body>
</html>`;

  return {
    subject,
    html,
    textPreview: `${copy.label}: ${note}`.slice(0, 240),
  };
}

export function renderStageLineFlex(params: {
  order: NotificationOrderSnapshot;
  stage: FulfillmentStage;
  customNoteTh?: string | null;
  customNoteEn?: string | null;
}): { altText: string; bubble: Record<string, unknown> } {
  const { order, stage, customNoteTh, customNoteEn } = params;
  const loc = order.locale === "en" ? "en" : "th";
  const copy = STAGE_COPY[stage][loc];
  const note = (loc === "th" ? customNoteTh : customNoteEn)?.trim() || copy.desc;
  const stepIdx = getEffectiveStepIndex(stage);
  const trackUrl = `${getSiteUrl()}/${loc}/track?orderNumber=${encodeURIComponent(
    order.order_number
  )}`;

  const progressBars = CUSTOMER_WORKFLOW_STAGES.map((st, idx) => {
    const done = idx < stepIdx || (stage === "delivered" && idx === stepIdx);
    const active = idx === stepIdx && stage !== "delivered";
    return {
      type: "box",
      layout: "vertical",
      flex: 1,
      height: "6px",
      backgroundColor: done ? "#10B981" : active ? "#F59E0B" : "#E2E7EF",
      cornerRadius: "4px",
      contents: [],
    };
  });

  const bodyContents: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: copy.label,
      weight: "bold",
      size: "lg",
      color: "#0F172A",
      wrap: true,
    },
    {
      type: "text",
      text: note,
      size: "sm",
      color: "#475569",
      wrap: true,
      margin: "sm",
    },
    {
      type: "box",
      layout: "horizontal",
      spacing: "xs",
      margin: "lg",
      contents: progressBars,
    },
    {
      type: "text",
      text:
        loc === "th"
          ? `ขั้นตอน ${stepIdx + 1} / ${CUSTOMER_WORKFLOW_STAGES.length}`
          : `Step ${stepIdx + 1} / ${CUSTOMER_WORKFLOW_STAGES.length}`,
      size: "xs",
      color: "#64748B",
      margin: "xs",
    },
  ];

  if (order.tracking_number && (stage === "shipped" || stage === "delivered")) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      margin: "md",
      paddingAll: "10px",
      backgroundColor: "#ECFDF5",
      cornerRadius: "8px",
      contents: [
        {
          type: "text",
          text: `${loc === "th" ? "เลขพัสดุ" : "Tracking"}${order.carrier ? ` (${order.carrier})` : ""}`,
          size: "xs",
          color: "#047857",
          weight: "bold",
        },
        {
          type: "text",
          text: order.tracking_number,
          size: "md",
          weight: "bold",
          color: "#0F172A",
          margin: "xs",
        },
      ],
    });
  }

  return {
    altText: `[CASESINI] ${order.order_number} — ${copy.label}`,
    bubble: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: "#0B0D10",
        paddingAll: "14px",
        contents: [
          {
            type: "text",
            text: "CASESINI",
            color: "#F3F5F8",
            weight: "bold",
            size: "sm",
            flex: 1,
          },
          {
            type: "text",
            text: order.order_number,
            color: "#F59E0B",
            weight: "bold",
            size: "xs",
            align: "end",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        contents: bodyContents,
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#F59E0B",
            height: "sm",
            action: {
              type: "uri",
              label: loc === "th" ? "ดูสถานะคำสั่งซื้อ" : "Track Order",
              uri: trackUrl,
            },
          },
        ],
      },
    },
  };
}
