import crypto from "node:crypto";
import type { Currency, FulfillmentStage, PreorderStage } from "@/db/schema";

export const PREORDER_STAGES: readonly PreorderStage[] = [
  "ordered",
  "china_warehouse",
  "arrived_th",
  "shipped",
  "delivered",
] as const;

export const ALL_PREORDER_STAGES: readonly PreorderStage[] = [
  "ordered",
  "china_warehouse",
  "in_transit",
  "arrived_th",
  "shipped",
  "delivered",
] as const;

export const CUSTOMER_WORKFLOW_STAGES: readonly FulfillmentStage[] = [
  "pending_procurement",
  "ordered",
  "china_warehouse",
  "arrived_th",
  "shipped",
  "delivered",
] as const;

export const FULFILLMENT_STAGE_ORDER: Record<FulfillmentStage, number> = {
  awaiting_payment: 0,
  pending_procurement: 1,
  ordered: 2,
  china_warehouse: 3,
  in_transit: 4,
  arrived_th: 5,
  shipped: 6,
  delivered: 7,
};

/**
 * Customer-facing default notes.
 * PRIVACY RULE: Never disclose CN->TH transport method, hand-carry/flight, or carrier person.
 */
export const STAGE_DEFAULT_NOTES: Record<
  FulfillmentStage,
  { th: string; en: string }
> = {
  awaiting_payment: {
    th: "สร้างคำสั่งซื้อพรีออเดอร์แล้ว รอการยืนยันชำระเงิน",
    en: "Pre-order created. Awaiting payment confirmation.",
  },
  pending_procurement: {
    th: "ได้รับคำสั่งซื้อและยืนยันการชำระเงินเรียบร้อยแล้ว กำลังเตรียมสั่งซื้อสินค้า",
    en: "Order confirmed and payment verified. Preparing your supplier order.",
  },
  ordered: {
    th: "ดำเนินการสั่งซื้อสินค้ากับซัพพลายเออร์ต้นทางเรียบร้อยแล้ว",
    en: "Order placed with our verified supplier.",
  },
  china_warehouse: {
    th: "สินค้าถึงคลังสินค้าในจีนและตรวจเช็กคุณภาพ (QC) เรียบร้อยแล้ว",
    en: "Arrived at our China hub and passed initial quality check (QC).",
  },
  in_transit: {
    th: "สินค้าอยู่ระหว่างดำเนินการนำเข้ามายังประเทศไทย",
    en: "Shipment is progressing toward our Thailand hub.",
  },
  arrived_th: {
    th: "สินค้ามาถึงคลังสินค้าในประเทศไทยเรียบร้อยแล้ว กำลังตรวจสอบและเตรียมจัดส่งในประเทศ",
    en: "Arrived at our Thailand hub and passed inspection. Preparing domestic dispatch.",
  },
  shipped: {
    th: "จัดส่งพัสดุให้ลูกค้าเรียบร้อยแล้ว สามารถติดตามเลขพัสดุได้ทันที",
    en: "Dispatched via domestic courier. Tracking details are now available.",
  },
  delivered: {
    th: "ลูกค้ารับสินค้าเรียบร้อยแล้ว ขอบคุณที่สั่งซื้อกับ CASESINI",
    en: "Package delivered. Thank you for shopping with CASESINI!",
  },
};

/**
 * Payment mock mode is allowed only when PAYMENT_MOCK_MODE=true AND either:
 * - NODE_ENV !== "production", OR
 * - ALLOW_PAYMENT_MOCK=true is explicitly set (for local Docker staging tests).
 */
export function isPaymentMockMode(): boolean {
  const flag = process.env.PAYMENT_MOCK_MODE?.trim().toLowerCase();
  if (flag !== "true" && flag !== "1") return false;
  if (process.env.NODE_ENV === "production") {
    const allowProdMock = process.env.ALLOW_PAYMENT_MOCK?.trim().toLowerCase();
    return allowProdMock === "true" || allowProdMock === "1";
  }
  return true;
}

export function canAdvanceStage(
  current: FulfillmentStage,
  next: PreorderStage
): boolean {
  if (current === "awaiting_payment") return false;
  return FULFILLMENT_STAGE_ORDER[next] > FULFILLMENT_STAGE_ORDER[current];
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function generateOrderNumber(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const suffix = crypto.randomInt(100000, 999999);
  return `CSN-${y}${m}-${suffix}`;
}

export function roundMoney2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes shipping fee server-side:
 * - Free shipping over 2,000 THB or $60 USD
 * - Otherwise 80 THB (domestic TH) / 500 THB (intl in THB) or $15 USD
 */
export function calculateShippingFee(
  subtotal: number,
  currency: Currency,
  countryCode: string
): number {
  const isThailand = (countryCode || "").trim().toUpperCase() === "TH";
  if (currency === "THB") {
    if (subtotal >= 2000) return 0;
    return isThailand ? 80 : 500;
  }
  if (subtotal >= 60) return 0;
  return isThailand ? 3 : 15;
}
