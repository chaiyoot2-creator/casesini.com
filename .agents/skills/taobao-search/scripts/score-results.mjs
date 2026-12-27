#!/usr/bin/env node
/**
 * Deterministic Trust-First Scorer, Anti-Bait Price Filter & CASESINI THB Estimator
 * for the `/taobao search` (`taobao-search`) Antigravity skill.
 *
 * Usage:
 *   node score-results.mjs --input raw.json [--category mini-pc] [--top 5] [--cny-rate 5.05] [--margin-pct 28]
 */

import fs from "node:fs";

const BAIT_TITLE_PATTERNS = [
  "定金",
  "订金",
  "预付款",
  "补差价",
  "差价",
  "补邮",
  "邮费",
  "运费",
  "专拍",
  "补拍",
  "赠品",
  "空盒",
  "咨询客服改价",
  "一元拍",
  "1元拍",
];

const DEFAULT_CATEGORY_MARGINS = {
  "mini-pc": 26,
  "edge-ai": 28,
  "local-ai": 24,
  gadgets: 35,
  "phone-cases": 45,
  accessories: 35,
};

const DEFAULT_CATEGORY_WEIGHTS_G = {
  "mini-pc": 1600,
  "edge-ai": 650,
  "local-ai": 2800,
  gadgets: 400,
  "phone-cases": 150,
  accessories: 600,
};

function parseArgs(argv) {
  const opts = {
    input: "",
    category: "mini-pc",
    top: 5,
    cnyRate: 5.05,
    chinaDomesticCny: 12,
    shippingThbPerKg: 180,
    customsPct: 7,
    gatewayPct: 3.6,
    marginPct: null,
    minPriceCny: null,
    maxPriceCny: null,
    tmallOnly: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--input" && next) {
      opts.input = next;
      i += 1;
    } else if (arg === "--category" && next) {
      opts.category = next;
      i += 1;
    } else if (arg === "--top" && next) {
      opts.top = Math.max(1, Number(next) || 5);
      i += 1;
    } else if (arg === "--cny-rate" && next) {
      opts.cnyRate = Number(next) || 5.05;
      i += 1;
    } else if (arg === "--margin-pct" && next) {
      opts.marginPct = Number(next);
      i += 1;
    } else if (arg === "--min-price" && next) {
      opts.minPriceCny = Number(next);
      i += 1;
    } else if (arg === "--max-price" && next) {
      opts.maxPriceCny = Number(next);
      i += 1;
    } else if (arg === "--tmall-only") {
      opts.tmallOnly = true;
    }
  }
  return opts;
}

function parseSalesCount(rawCount, salesText = "") {
  if (typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0) {
    return rawCount;
  }
  const text = String(salesText || "").replace(/,/g, "").trim();
  const wanMatch = /([0-9]+(?:\.[0-9]+)?)\s*万/.exec(text);
  if (wanMatch) {
    return Math.round(Number(wanMatch[1]) * 10000);
  }
  const numMatch = /([0-9]+)/.exec(text);
  return numMatch ? Number(numMatch[1]) : 0;
}

function inferShopTier(item) {
  const shopName = String(item.shop_name || "");
  const explicit = String(item.shop_level || "").toLowerCase();
  const isFlagship =
    Boolean(item.is_flagship) ||
    /官方旗舰店|旗舰店|品牌直营/.test(shopName) ||
    explicit === "tmall_flagship";
  const isTmall =
    Boolean(item.is_tmall) ||
    String(item.product_url || "").includes("tmall.com") ||
    String(item.shop_url || "").includes("tmall.com") ||
    explicit === "tmall" ||
    explicit === "tmall_flagship";

  if (isTmall && isFlagship) return "tmall_flagship";
  if (isTmall) return "tmall";
  if (explicit === "gold_crown" || /金冠/.test(explicit)) return "gold_crown";
  if (explicit === "blue_crown" || /皇冠/.test(explicit)) return "blue_crown";
  if (explicit === "diamond" || /钻/.test(explicit)) return "diamond";
  if (explicit === "heart" || /心/.test(explicit)) return "heart";
  return "unknown";
}

function computeTrustScore(item) {
  const tier = inferShopTier(item);
  const levelCount = Math.min(5, Math.max(1, Number(item.shop_level_count) || 1));

  let base = 35;
  let badge = "ร้านทั่วไป";
  let warning = null;

  switch (tier) {
    case "tmall_flagship":
      base = 100;
      badge = "🥇 Tmall Official Flagship";
      break;
    case "tmall":
      base = 88;
      badge = "🥇 Tmall";
      break;
    case "gold_crown":
      base = 80 + levelCount * 2;
      badge = `🥈 มงกุฎทอง ${levelCount} ดวง`;
      break;
    case "blue_crown":
      base = 68 + levelCount * 2;
      badge = `🥈 มงกุฎฟ้า ${levelCount} ดวง`;
      break;
    case "diamond":
      base = levelCount >= 3 ? 48 + levelCount * 2.5 : 38 + levelCount * 2;
      badge = `🥉 เพชร ${levelCount} ดวง`;
      break;
    case "heart":
      base = 14 + levelCount * 2;
      badge = `⚠️ หัวใจ ${levelCount} ดวง`;
      warning = "ร้านใหม่/ดาวน้อย ควรตรวจสอบรีวิวละเอียดก่อนสั่ง";
      break;
    default:
      base = 35;
      badge = "ร้านทั่วไป (ไม่พบระดับดาว)";
      break;
  }

  const dsrValues = [item.dsr_desc, item.dsr_service, item.dsr_logistics]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 5);
  const dsrAvg = dsrValues.length
    ? dsrValues.reduce((s, n) => s + n, 0) / dsrValues.length
    : null;

  let bonus = 0;
  if (dsrAvg !== null) {
    if (dsrAvg >= 4.8) bonus += 8;
    else if (dsrAvg >= 4.7) bonus += 4;
    else if (dsrAvg < 4.5) bonus -= 12;
  }

  const sales = parseSalesCount(item.sales_count, item.sales_text);
  if (sales >= 500) bonus += 6;
  else if (sales >= 100) bonus += 4;
  else if (sales >= 20) bonus += 2;

  if (item.repeat_buyer_text && /回头客|复购|好评/.test(String(item.repeat_buyer_text))) {
    bonus += 4;
  }

  const score = Math.max(0, Math.min(118, Math.round(base + bonus)));
  return {
    tier,
    score,
    badge,
    dsr_avg: dsrAvg !== null ? Number(dsrAvg.toFixed(2)) : null,
    is_trusted: score >= 55,
    warning,
  };
}

function isBaitTitle(titleZh = "") {
  const t = String(titleZh);
  return BAIT_TITLE_PATTERNS.some((kw) => t.includes(kw));
}

function estimateRetailThb(priceCny, opts) {
  const weightG = DEFAULT_CATEGORY_WEIGHTS_G[opts.category] ?? 600;
  const marginPct =
    opts.marginPct != null && Number.isFinite(opts.marginPct)
      ? opts.marginPct
      : DEFAULT_CATEGORY_MARGINS[opts.category] ?? 30;

  const productThb = (priceCny + opts.chinaDomesticCny) * opts.cnyRate;
  const freightThb = (weightG / 1000) * opts.shippingThbPerKg;
  const baseLanded = productThb + freightThb;
  const withBuffers =
    baseLanded * (1 + (opts.customsPct + opts.gatewayPct) / 100);
  const rawRetail = withBuffers / Math.max(0.15, 1 - marginPct / 100);
  // CASESINI end_90 rounding
  const rounded = Math.max(90, Math.ceil(rawRetail / 100) * 100 - 10);
  return Math.round(rounded);
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) {
    console.error("Error: --input <raw.json> is required");
    process.exit(1);
  }

  const raw = JSON.parse(
    fs.readFileSync(opts.input, "utf8").replace(/^\uFEFF/, "")
  );
  const items = Array.isArray(raw) ? raw : raw.items ?? [];

  const enriched = [];
  const seen = new Set();

  for (const item of items) {
    const priceCny = Number(item.price_cny);
    if (!Number.isFinite(priceCny) || priceCny <= 0) continue;

    const dedupeKey = String(item.item_id || item.product_url || item.title_zh);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const trust = computeTrustScore(item);
    if (opts.tmallOnly && trust.tier !== "tmall_flagship" && trust.tier !== "tmall") {
      continue;
    }
    if (opts.minPriceCny != null && priceCny < opts.minPriceCny) continue;
    if (opts.maxPriceCny != null && priceCny > opts.maxPriceCny) continue;

    const salesCount = parseSalesCount(item.sales_count, item.sales_text);
    enriched.push({
      item_id: item.item_id || null,
      title_zh: item.title_zh || "",
      title_th: item.title_th || null,
      price_cny: priceCny,
      est_retail_thb: estimateRetailThb(priceCny, opts),
      sales_count: salesCount,
      sales_text: item.sales_text || String(salesCount),
      shop_name: item.shop_name || "—",
      shop_url: item.shop_url || null,
      product_url: item.product_url || null,
      source_sort: item.source_sort || "sales",
      is_new_arrival: Boolean(item.is_new_arrival || item.source_sort === "new"),
      is_bait_title: isBaitTitle(item.title_zh),
      trust,
    });
  }

  // Median price anchored on non-bait sales items to reject deposit/accessory bait
  const salesPrices = enriched
    .filter((i) => !i.is_bait_title && (i.source_sort === "sales" || i.sales_count > 0))
    .map((i) => i.price_cny);
  const allValidPrices = enriched
    .filter((i) => !i.is_bait_title)
    .map((i) => i.price_cny);
  const refMedian = median(salesPrices.length ? salesPrices : allValidPrices);
  const baitPriceFloor =
    opts.minPriceCny != null ? opts.minPriceCny : refMedian * 0.35;

  const clean = enriched.filter((i) => !i.is_bait_title);

  const nonBaitPriceItems = clean.filter((i) => i.price_cny >= baitPriceFloor);
  const pool = nonBaitPriceItems.length ? nonBaitPriceItems : clean;

  // 1. Best Sellers: prioritize trusted stores (>=55), then sales velocity + trust tiebreak
  const bestSellers = [...pool]
    .sort((a, b) => {
      if (a.trust.is_trusted !== b.trust.is_trusted) {
        return a.trust.is_trusted ? -1 : 1;
      }
      if (b.sales_count !== a.sales_count) return b.sales_count - a.sales_count;
      return b.trust.score - a.trust.score;
    })
    .slice(0, opts.top);

  // 2. Lowest Price (Anti-Bait Verified): prioritize trusted stores first, then lowest CNY
  const lowestPrice = [...pool]
    .sort((a, b) => {
      if (a.trust.is_trusted !== b.trust.is_trusted) {
        return a.trust.is_trusted ? -1 : 1;
      }
      if (a.price_cny !== b.price_cny) return a.price_cny - b.price_cny;
      return b.trust.score - a.trust.score;
    })
    .slice(0, opts.top);

  // 3. Newest Arrivals: prefer items flagged new arrival, ranked by trust score then sales
  const newCandidates = clean.filter((i) => i.is_new_arrival);
  const newestArrivals = [...(newCandidates.length ? newCandidates : clean)]
    .sort((a, b) => {
      if (b.trust.score !== a.trust.score) return b.trust.score - a.trust.score;
      return b.sales_count - a.sales_count;
    })
    .slice(0, opts.top);

  const output = {
    meta: {
      total_input: items.length,
      total_clean: clean.length,
      bait_filtered_count: enriched.length - clean.length,
      median_price_cny: Number(refMedian.toFixed(2)),
      bait_price_floor_cny: Number(baitPriceFloor.toFixed(2)),
      category: opts.category,
      cny_rate: opts.cnyRate,
      top: opts.top,
    },
    best_sellers: bestSellers,
    lowest_price: lowestPrice,
    newest_arrivals: newestArrivals,
  };

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

main();
