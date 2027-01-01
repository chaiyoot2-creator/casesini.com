import type {
  ProductCategory,
  ProductLocalizedContent,
  StockStatus,
  TierPrice,
  PreorderStage,
  FulfillmentStage,
  Currency,
} from "@/db/schema";

/**
 * Strictly public-safe variant DTO.
 * Never includes source_price, source_currency, supplier_sku_id,
 * source_variant_name, override_thb, override_usd, or est_margin_pct.
 */
export interface PublicVariant {
  id: string;
  sku: string;
  name_th: string;
  name_en: string;
  attributes: Record<string, string>;
  moq: number;
  tier_prices: Array<{ min_qty: number; unit_price_thb?: number; unit_price_usd?: number }> | null;
  weight_g: number | null;
  weight_estimated: boolean;
  stock_status: StockStatus;
  hosted_image_url: string | null;
  price_thb: number;
  price_usd: number;
  compare_at_thb?: number | null;
  compare_at_usd?: number | null;
  sort_order: number;
}

/**
 * Strictly public-safe product DTO.
 * Never includes source_platform, source_url, source_item_id, source_endpoint_used, or source_price_range.
 */
export interface PublicProduct {
  id: string;
  slug: string;
  category: ProductCategory;
  eta_min_days: number;
  eta_max_days: number;
  th_content: ProductLocalizedContent;
  en_content: ProductLocalizedContent;
  images: string[];
  video_url?: string | null;
  video_subtitles?: { th?: string | null; en?: string | null } | null;
  created_at: string;
  variants: PublicVariant[];
}

export interface CartItem {
  variant_id: string;
  product_id: string;
  slug: string;
  sku: string;
  category: ProductCategory;
  title_th: string;
  title_en: string;
  variant_name_th: string;
  variant_name_en: string;
  image_url: string | null;
  price_thb: number;
  price_usd: number;
  eta_min_days: number;
  eta_max_days: number;
  moq?: number;
  tier_prices?: PublicVariant["tier_prices"];
  qty: number;
}

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  "mini-pc",
  "edge-ai",
  "local-ai",
  "lab-outlet",
  "ai-companions",
  "ai-robotics",
  "gadgets",
  "phone-cases",
  "accessories",
];

/**
 * Categories temporarily hidden from public storefront navigation, catalog filters,
 * category landing pages, sitemap, and llms.txt while remaining valid in DB/Admin/MCP.
 */
export const HIDDEN_STOREFRONT_CATEGORIES: ReadonlySet<ProductCategory> =
  new Set<ProductCategory>(["phone-cases"]);

export const VISIBLE_PRODUCT_CATEGORIES: ProductCategory[] =
  PRODUCT_CATEGORIES.filter((c) => !HIDDEN_STOREFRONT_CATEGORIES.has(c));

export function isHiddenStorefrontCategory(category: string): boolean {
  return HIDDEN_STOREFRONT_CATEGORIES.has(category as ProductCategory);
}

export const CATEGORY_CODES: Record<ProductCategory, string> = {
  "mini-pc": "MINI-PC",
  "edge-ai": "EDGE-AI",
  "local-ai": "LOCAL-AI",
  "lab-outlet": "LAB-OUTLET",
  "ai-companions": "AI-COMPANION",
  "ai-robotics": "AI-ROBOTICS",
  gadgets: "GADGET",
  "phone-cases": "CASE",
  accessories: "ACCESSORY",
};

export const PREORDER_STAGES: PreorderStage[] = [
  "ordered",
  "china_warehouse",
  "arrived_th",
  "shipped",
  "delivered",
];

export const CUSTOMER_WORKFLOW_STAGES: FulfillmentStage[] = [
  "pending_procurement",
  "ordered",
  "china_warehouse",
  "arrived_th",
  "shipped",
  "delivered",
];

export const ALL_FULFILLMENT_STAGES: FulfillmentStage[] = [
  "awaiting_payment",
  ...CUSTOMER_WORKFLOW_STAGES,
];

export function formatDualPrice(
  priceThb: number,
  priceUsd: number,
  currency: Currency,
  locale: "th" | "en"
): { primary: string; secondary: string } {
  const intlLocale = locale === "th" ? "th-TH" : "en-US";
  const thbStr = new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(priceThb);
  const usdStr = new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: priceUsd % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(priceUsd);

  return currency === "THB"
    ? { primary: thbStr, secondary: usdStr }
    : { primary: usdStr, secondary: thbStr };
}

export function extractTopSpecs(specs: Record<string, string>, limit = 3): string[] {
  const entries = Object.values(specs).filter(
    (v) => typeof v === "string" && v.trim().length > 0
  );
  return entries.slice(0, limit).map((val) => {
    const cleaned = val.replace(/\s*\(.*?\)\s*/g, " ").trim();
    return cleaned.length > 26 ? `${cleaned.slice(0, 24)}…` : cleaned;
  });
}

export function sanitizeTierPricesForPublic(
  tiers: TierPrice[] | null | undefined,
  variantSourcePrice: number,
  variantPriceThb: number,
  variantPriceUsd: number
): PublicVariant["tier_prices"] {
  if (!tiers || tiers.length === 0 || variantSourcePrice <= 0) return null;
  // Convert supplier tier ratios proportionally into retail THB/USD hints without leaking source currency/cost.
  return tiers.map((t) => {
    const ratio = t.unit_price / variantSourcePrice;
    const estThb = Math.round((variantPriceThb * ratio) / 10) * 10;
    const estUsd = Math.round(variantPriceUsd * ratio);
    return {
      min_qty: t.min_qty,
      unit_price_thb: estThb,
      unit_price_usd: estUsd,
    };
  });
}
