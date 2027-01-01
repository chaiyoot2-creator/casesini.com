export type ProductCategory =
  | "mini-pc"
  | "edge-ai"
  | "local-ai"
  | "lab-outlet"
  | "ai-companions"
  | "ai-robotics"
  | "gadgets"
  | "phone-cases"
  | "accessories";

export type SourceCurrency = "CNY" | "USD";
export type RoundingThb = "nearest_10" | "end_90";

export interface FxRuleInput {
  cny_to_thb: number;
  usd_to_thb: number;
  china_domestic_cny: number;
  shipping_thb_per_kg: number;
  customs_vat_buffer_pct: number;
  gateway_fee_buffer_pct: number;
  category_margins: Record<string, number>;
  category_default_weights_g: Record<string, number>;
  rounding_thb: RoundingThb;
}

export const DEFAULT_FX_RULES: FxRuleInput = {
  cny_to_thb: 5.05,
  usd_to_thb: 35.5,
  china_domestic_cny: 12,
  shipping_thb_per_kg: 180,
  customs_vat_buffer_pct: 7,
  gateway_fee_buffer_pct: 3.6,
  category_margins: {
    "mini-pc": 18,
    "edge-ai": 20,
    "local-ai": 16,
    "lab-outlet": 20,
    "ai-companions": 28,
    "ai-robotics": 18,
    gadgets: 28,
    "phone-cases": 45,
    accessories: 35,
  },
  category_default_weights_g: {
    "mini-pc": 1400,
    "edge-ai": 1100,
    "local-ai": 3200,
    "lab-outlet": 1400,
    "ai-companions": 1200,
    "ai-robotics": 5500,
    gadgets: 450,
    "phone-cases": 120,
    accessories: 250,
  },
  rounding_thb: "end_90",
};

export interface VariantPriceInput {
  source_price: number;
  source_currency: SourceCurrency;
  category: string;
  weight_g?: number | null;
  override_thb?: number | null;
  override_usd?: number | null;
}

export interface VariantPriceBreakdown {
  base_cost_thb: number;
  china_domestic_thb: number;
  shipping_thb: number;
  customs_vat_thb: number;
  landed_cost_thb: number;
  weight_used_g: number;
  weight_estimated: boolean;
  target_margin_pct: number;
  price_thb: number;
  price_usd: number;
  est_margin_pct: number;
  override_thb_applied: boolean;
  override_usd_applied: boolean;
}

export function toNumeric(value: string | number | null | undefined, fallback = 0): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function roundPriceThb(value: number, mode: RoundingThb): number {
  if (!Number.isFinite(value) || value <= 0) return 0;

  if (mode === "nearest_10") {
    return Math.round(value / 10) * 10;
  }

  // "end_90": retail psychology ending in 90 (e.g., 1290, 1390, 15990).
  // For very small items under 90 THB, fall back to nearest 10.
  if (value < 90) {
    return Math.max(10, Math.round(value / 10) * 10);
  }
  const roundedHundred = Math.round((value + 10) / 100) * 100;
  return Math.max(90, roundedHundred - 10);
}

export function roundPriceUsd(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Computes landed cost in THB, retail price in THB & USD, and estimated net margin %
 * after accounting for gateway fee buffer.
 *
 * Formula:
 *   base_cost_thb      = source_price * (cny_to_thb | usd_to_thb)
 *   china_domestic_thb = china_domestic_cny * cny_to_thb
 *   shipping_thb       = (weight_g / 1000) * shipping_thb_per_kg
 *   subtotal_cost      = base_cost_thb + china_domestic_thb + shipping_thb
 *   customs_vat_thb    = subtotal_cost * (customs_vat_buffer_pct / 100)
 *   landed_cost_thb    = subtotal_cost + customs_vat_thb
 *   gross_price_thb    = landed_cost_thb / (1 - (margin_pct + gateway_fee_buffer_pct) / 100)
 *   price_thb          = override_thb ?? roundPriceThb(gross_price_thb, rounding_thb)
 *   price_usd          = override_usd ?? Math.ceil(price_thb / usd_to_thb)
 *   est_margin_pct     = ((price_thb * (1 - gateway_fee_buffer_pct / 100) - landed_cost_thb) / price_thb) * 100
 */
export function calculateVariantPricing(
  variant: VariantPriceInput,
  rules: FxRuleInput
): VariantPriceBreakdown {
  if (!Number.isFinite(variant.source_price) || variant.source_price < 0) {
    throw new Error("source_price must be a non-negative finite number");
  }
  if (rules.usd_to_thb <= 0 || rules.cny_to_thb <= 0) {
    throw new Error("FX rates must be positive numbers");
  }

  const hasExplicitWeight =
    typeof variant.weight_g === "number" &&
    Number.isFinite(variant.weight_g) &&
    variant.weight_g > 0;

  const fallbackWeight =
    rules.category_default_weights_g[variant.category] ??
    DEFAULT_FX_RULES.category_default_weights_g[variant.category] ??
    500;

  const weight_used_g = hasExplicitWeight ? variant.weight_g! : fallbackWeight;
  const weight_estimated = !hasExplicitWeight;

  const fxRate =
    variant.source_currency === "USD" ? rules.usd_to_thb : rules.cny_to_thb;

  const base_cost_thb = variant.source_price * fxRate;
  const china_domestic_thb =
    Math.max(0, rules.china_domestic_cny) * rules.cny_to_thb;
  const shipping_thb = (weight_used_g / 1000) * Math.max(0, rules.shipping_thb_per_kg);
  const subtotalCost = base_cost_thb + china_domestic_thb + shipping_thb;
  const customs_vat_thb =
    subtotalCost * (Math.max(0, rules.customs_vat_buffer_pct) / 100);
  const landed_cost_thb = subtotalCost + customs_vat_thb;

  const target_margin_pct =
    rules.category_margins[variant.category] ??
    DEFAULT_FX_RULES.category_margins[variant.category] ??
    25;

  const gatewayPct = Math.max(0, rules.gateway_fee_buffer_pct);
  const divisor = 1 - (target_margin_pct + gatewayPct) / 100;
  if (divisor <= 0.05) {
    throw new Error(
      `Combined margin (${target_margin_pct}%) + gateway buffer (${gatewayPct}%) must be < 95%`
    );
  }

  const rawPriceThb = landed_cost_thb / divisor;
  const overrideThbApplied =
    typeof variant.override_thb === "number" &&
    Number.isFinite(variant.override_thb) &&
    variant.override_thb > 0;

  const price_thb = overrideThbApplied
    ? Math.round(variant.override_thb! * 100) / 100
    : roundPriceThb(rawPriceThb, rules.rounding_thb);

  const overrideUsdApplied =
    typeof variant.override_usd === "number" &&
    Number.isFinite(variant.override_usd) &&
    variant.override_usd > 0;

  const price_usd = overrideUsdApplied
    ? roundPriceUsd(variant.override_usd!)
    : roundPriceUsd(Math.ceil(price_thb / rules.usd_to_thb));

  const netRevenueThb = price_thb * (1 - gatewayPct / 100);
  const rawMarginPct =
    price_thb > 0
      ? Math.round(((netRevenueThb - landed_cost_thb) / price_thb) * 1000) / 10
      : 0;
  const est_margin_pct = Math.max(-999.9, Math.min(999.9, rawMarginPct));

  return {
    base_cost_thb: round2(base_cost_thb),
    china_domestic_thb: round2(china_domestic_thb),
    shipping_thb: round2(shipping_thb),
    customs_vat_thb: round2(customs_vat_thb),
    landed_cost_thb: round2(landed_cost_thb),
    weight_used_g,
    weight_estimated,
    target_margin_pct,
    price_thb,
    price_usd,
    est_margin_pct,
    override_thb_applied: overrideThbApplied,
    override_usd_applied: overrideUsdApplied,
  };
}

export function formatMoney(
  amount: number | string,
  currency: "THB" | "USD",
  locale: "th" | "en" = "th"
): string {
  const num = toNumeric(amount, 0);
  const intlLocale = locale === "th" ? "th-TH" : "en-US";
  if (currency === "THB") {
    return new Intl.NumberFormat(intlLocale, {
      style: "currency",
      currency: "THB",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(num);
  }
  return new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure helper to resolve the effective unit price for a given quantity
 * taking MOQ / wholesale tier pricing into account (client & server safe).
 */
export function resolveWholesaleUnitPrice(params: {
  qty: number;
  basePriceThb: number;
  basePriceUsd: number;
  tiers?: Array<{
    min_qty: number;
    unit_price_thb?: number;
    unit_price_usd?: number;
  }> | null;
  currency: "THB" | "USD";
}): { unitPrice: number; tierAppliedMinQty: number | null } {
  const fallback =
    params.currency === "THB" ? params.basePriceThb : params.basePriceUsd;
  if (!params.tiers || params.tiers.length === 0 || params.qty <= 0) {
    return { unitPrice: round2(fallback), tierAppliedMinQty: null };
  }
  const eligible = params.tiers
    .filter((tier) => {
      if (!Number.isFinite(tier.min_qty) || tier.min_qty > params.qty) {
        return false;
      }
      const p =
        params.currency === "THB" ? tier.unit_price_thb : tier.unit_price_usd;
      return typeof p === "number" && Number.isFinite(p) && p > 0;
    })
    .sort((a, b) => b.min_qty - a.min_qty);

  if (eligible.length === 0) {
    return { unitPrice: round2(fallback), tierAppliedMinQty: null };
  }
  const best = eligible[0];
  const price =
    params.currency === "THB" ? best.unit_price_thb! : best.unit_price_usd!;
  return { unitPrice: round2(price), tierAppliedMinQty: best.min_qty };
}

/**
 * Converts wholesale supplier tier prices into landed THB/USD retail tiers
 * using active FX, freight, buffer, and category margin rules.
 */
export function calculateWholesaleTiers(
  tiers: Array<{ min_qty: number; unit_price: number; currency?: SourceCurrency }> | null | undefined,
  params: {
    source_currency: SourceCurrency;
    category: string;
    weight_g?: number | null;
  },
  rules: FxRuleInput
): Array<{
  min_qty: number;
  unit_price_thb: number;
  unit_price_usd: number;
  source_unit_price: number;
  source_currency: SourceCurrency;
}> | null {
  if (!tiers || tiers.length === 0) return null;
  const sorted = [...tiers]
    .filter(
      (t) =>
        Number.isFinite(t.min_qty) &&
        t.min_qty >= 1 &&
        Number.isFinite(t.unit_price) &&
        t.unit_price >= 0
    )
    .sort((a, b) => a.min_qty - b.min_qty);
  if (sorted.length === 0) return null;

  return sorted.map((t) => {
    const cur: SourceCurrency = t.currency ?? params.source_currency;
    const calc = calculateVariantPricing(
      {
        source_price: t.unit_price,
        source_currency: cur,
        category: params.category,
        weight_g: params.weight_g,
      },
      rules
    );
    return {
      min_qty: Math.floor(t.min_qty),
      unit_price_thb: calc.price_thb,
      unit_price_usd: calc.price_usd,
      source_unit_price: t.unit_price,
      source_currency: cur,
    };
  });
}
