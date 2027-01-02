import type {
  ProductThMarketSummary,
  StockStatus,
  ThMarketCompareData,
  ThMarketCompListing,
  ThMarketCondition,
  ThMarketRecommendation,
  ThMarketVerdict,
} from "@/db/schema";

export const TH_MARKET_PARITY_BAND_PCT = 3;

export interface BuildThMarketCompareInput {
  our_price_thb: number;
  condition: ThMarketCondition;
  listings?: ThMarketCompListing[];
  no_comparable?: boolean;
  searched_channels?: string[];
  note?: string | null;
  checked_at?: string;
}

function dedupeChannels(channels?: string[]): string[] {
  if (!channels || channels.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of channels) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function computeMedian(sortedAsc: number[]): number {
  const n = sortedAsc.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return Math.round(sortedAsc[mid]);
  return Math.round((sortedAsc[mid - 1] + sortedAsc[mid]) / 2);
}

/**
 * Deterministic, Admin-only Thailand market price comparison builder.
 * Compares our THB price against the lowest verified Thai listing (apples-to-apples condition).
 */
export function buildVariantThMarketCompare(
  input: BuildThMarketCompareInput
): ThMarketCompareData {
  const checkedAt = input.checked_at?.trim() || new Date().toISOString();
  const searchedChannels = dedupeChannels(input.searched_channels);
  const note = input.note?.trim() || null;

  const validListings: ThMarketCompListing[] = (input.listings ?? [])
    .filter((l) => Number.isFinite(l.price_thb) && l.price_thb > 0 && Boolean(l.source_name?.trim()))
    .map((l) => ({
      source_name: l.source_name.trim(),
      source_type: l.source_type ?? "retail_web",
      url: l.url?.trim() || null,
      title: l.title?.trim() || null,
      condition: l.condition ?? input.condition,
      price_thb: Math.round(l.price_thb),
      seller_note: l.seller_note?.trim() || null,
      observed_at: l.observed_at?.trim() || checkedAt,
    }))
    .sort((a, b) => a.price_thb - b.price_thb);

  if (input.no_comparable === true || validListings.length === 0) {
    return {
      condition: input.condition,
      status: "no_comparable",
      th_min_thb: null,
      th_median_thb: null,
      th_max_thb: null,
      delta_thb: null,
      delta_pct: null,
      listings: [],
      searched_channels: searchedChannels,
      recommendation: "unique_import",
      note,
      checked_at: checkedAt,
    };
  }

  const prices = validListings.map((l) => l.price_thb);
  const thMin = prices[0];
  const thMax = prices[prices.length - 1];
  const thMedian = computeMedian(prices);

  const deltaThb = Math.round(input.our_price_thb - thMin);
  const deltaPct = Number((((input.our_price_thb - thMin) / thMin) * 100).toFixed(1));

  let status: Exclude<ThMarketVerdict, "unchecked">;
  let recommendation: ThMarketRecommendation;

  if (deltaPct > TH_MARKET_PARITY_BAND_PCT) {
    status = "more_expensive";
    recommendation = deltaPct > 15 ? "hide_variant" : "lower_price";
  } else if (deltaPct < -TH_MARKET_PARITY_BAND_PCT) {
    status = "cheaper";
    recommendation = "keep";
  } else {
    status = "competitive";
    recommendation = "keep";
  }

  return {
    condition: input.condition,
    status,
    th_min_thb: thMin,
    th_median_thb: thMedian,
    th_max_thb: thMax,
    delta_thb: deltaThb,
    delta_pct: deltaPct,
    listings: validListings,
    searched_channels: searchedChannels,
    recommendation,
    note,
    checked_at: checkedAt,
  };
}

/**
 * Recompute delta/status/recommendation when our retail THB price changes
 * without losing the previously collected Thailand market listings.
 */
export function recomputeVariantThMarketCompare(
  existing: ThMarketCompareData | null | undefined,
  nextOurPriceThb: number
): ThMarketCompareData | null {
  if (!existing) return null;
  return buildVariantThMarketCompare({
    our_price_thb: nextOurPriceThb,
    condition: existing.condition,
    listings: existing.listings,
    no_comparable: existing.status === "no_comparable",
    searched_channels: existing.searched_channels,
    note: existing.note ?? null,
    checked_at: existing.checked_at,
  });
}

/**
 * Suggests a competitive retail price slightly under Thailand's lowest verified listing.
 */
export function suggestCompetitivePriceThb(
  thMinThb: number,
  rounding: "end_90" | "nearest_10" = "end_90"
): number {
  if (!Number.isFinite(thMinThb) || thMinThb <= 0) return 0;
  if (rounding === "nearest_10") {
    return Math.max(10, Math.floor((thMinThb - 10) / 10) * 10);
  }
  const target = thMinThb - 100;
  if (target < 190) {
    return Math.max(90, Math.floor((thMinThb - 10) / 10) * 10);
  }
  return Math.floor((target - 90) / 100) * 100 + 90;
}

/**
 * Rolls up per-variant Thailand market comparison data to the product level.
 * Out-of-stock (hidden) variants are ignored for the active alert status so
 * hiding all overpriced variants clears the product-level warning cleanly.
 */
export function summarizeProductThMarket(
  variants: Array<{
    stock_status?: StockStatus;
    th_market_compare?: ThMarketCompareData | null;
  }>
): {
  status: ThMarketVerdict;
  checked_at: Date | null;
  summary: ProductThMarketSummary | null;
} {
  const totalVariants = variants.length;
  const checkedAll = variants.filter(
    (v): v is { stock_status?: StockStatus; th_market_compare: ThMarketCompareData } =>
      Boolean(v.th_market_compare)
  );

  if (checkedAll.length === 0) {
    return { status: "unchecked", checked_at: null, summary: null };
  }

  // Prefer non-OOS variants when rolling up active alert status; fall back to all checked if all are OOS.
  const checkedActive = checkedAll.filter((v) => v.stock_status !== "out_of_stock");
  const evalSet = checkedActive.length > 0 ? checkedActive : checkedAll;

  let cheaperCount = 0;
  let competitiveCount = 0;
  let moreExpensiveCount = 0;
  let noComparableCount = 0;

  let worstDeltaThb: number | null = null;
  let worstDeltaPct: number | null = null;
  let bestDeltaThb: number | null = null;
  let bestDeltaPct: number | null = null;
  let thMinGlobal: number | null = null;
  let thMaxGlobal: number | null = null;

  let newCount = 0;
  let usedCount = 0;
  let latestMs = 0;
  let latestIso = checkedAll[0].th_market_compare.checked_at;

  for (const v of checkedAll) {
    const c = v.th_market_compare;
    if (c.condition === "used") usedCount += 1;
    else newCount += 1;
    const ms = Date.parse(c.checked_at);
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = c.checked_at;
    }
  }

  for (const v of evalSet) {
    const c = v.th_market_compare;
    switch (c.status) {
      case "cheaper":
        cheaperCount += 1;
        break;
      case "competitive":
        competitiveCount += 1;
        break;
      case "more_expensive":
        moreExpensiveCount += 1;
        break;
      case "no_comparable":
        noComparableCount += 1;
        break;
    }

    if (c.delta_thb != null) {
      worstDeltaThb = worstDeltaThb == null ? c.delta_thb : Math.max(worstDeltaThb, c.delta_thb);
      bestDeltaThb = bestDeltaThb == null ? c.delta_thb : Math.min(bestDeltaThb, c.delta_thb);
    }
    if (c.delta_pct != null) {
      worstDeltaPct = worstDeltaPct == null ? c.delta_pct : Math.max(worstDeltaPct, c.delta_pct);
      bestDeltaPct = bestDeltaPct == null ? c.delta_pct : Math.min(bestDeltaPct, c.delta_pct);
    }
    if (c.th_min_thb != null) {
      thMinGlobal = thMinGlobal == null ? c.th_min_thb : Math.min(thMinGlobal, c.th_min_thb);
    }
    if (c.th_max_thb != null) {
      thMaxGlobal = thMaxGlobal == null ? c.th_max_thb : Math.max(thMaxGlobal, c.th_max_thb);
    }
  }

  let status: ThMarketVerdict;
  if (moreExpensiveCount > 0) {
    status = "more_expensive";
  } else if (cheaperCount > 0 && cheaperCount >= competitiveCount) {
    status = "cheaper";
  } else if (competitiveCount > 0) {
    status = "competitive";
  } else if (noComparableCount > 0) {
    status = "no_comparable";
  } else {
    status = "unchecked";
  }

  const parsedDate = latestMs > 0 ? new Date(latestMs) : new Date(latestIso);
  const safeDate = Number.isFinite(parsedDate.getTime()) ? parsedDate : new Date();

  const summary: ProductThMarketSummary = {
    condition: usedCount > newCount ? "used" : "new",
    checked_variants: checkedAll.length,
    total_variants: totalVariants,
    cheaper_count: cheaperCount,
    competitive_count: competitiveCount,
    more_expensive_count: moreExpensiveCount,
    no_comparable_count: noComparableCount,
    unchecked_count: Math.max(0, totalVariants - checkedAll.length),
    worst_delta_thb: worstDeltaThb,
    worst_delta_pct: worstDeltaPct,
    best_delta_thb: bestDeltaThb,
    best_delta_pct: bestDeltaPct,
    th_min_thb: thMinGlobal,
    th_max_thb: thMaxGlobal,
    checked_at: safeDate.toISOString(),
  };

  return {
    status,
    checked_at: safeDate,
    summary,
  };
}
