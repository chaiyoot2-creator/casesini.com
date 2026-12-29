import type { Currency } from "@/db/schema";

/**
 * Pure client- & server-safe shipping and cart quantity constants.
 * Single source of truth used by CheckoutClient, CartDrawer, /api/checkout/order, and GMC feed.
 */
export const MAX_CART_QTY_PER_VARIANT = 50;

/**
 * Computes shipping fee:
 * - Free shipping over 2,000 THB or $60 USD
 * - Otherwise 80 THB (domestic TH) / 500 THB (international in THB)
 * - Or $3 USD (domestic TH) / $15 USD (international in USD)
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
