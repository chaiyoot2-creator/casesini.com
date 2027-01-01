#!/usr/bin/env node
/**
 * Multi-Platform Trust-First Scorer, Anti-Bait Price Filter & CASESINI THB Estimator
 * for `/taobao search` across Taobao, Tmall, 1688, Alibaba, and AliExpress.
 *
 * Usage:
 *   node score-results.mjs --input raw.json [--category mini-pc] [--top 5]
 *                          [--platforms taobao,tmall,1688,alibaba,aliexpress]
 *                          [--cny-rate 5.05] [--usd-rate 35.5] [--margin-pct 28]
 *                          [--verified-only] [--tmall-only]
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
  "deposit only",
  "shipping fee link",
  "extra fee",
  "price difference",
  "difference link",
  "vip link",
  "custom link",
];

const DEFAULT_CATEGORY_MARGINS = {
  "mini-pc": 26,
  "edge-ai": 28,
  "local-ai": 24,
  "lab-outlet": 20,
  "ai-companions": 28,
  "ai-robotics": 18,
  gadgets: 35,
  "phone-cases": 45,
  accessories: 35,
};

const DEFAULT_CATEGORY_WEIGHTS_G = {
  "mini-pc": 1600,
  "edge-ai": 650,
  "local-ai": 2800,
  "lab-outlet": 1400,
  "ai-companions": 1200,
  "ai-robotics": 5500,
  gadgets: 400,
  "phone-cases": 150,
  accessories: 600,
};

const PLATFORM_LABELS = {
  tmall: "Tmall",
  taobao: "Taobao",
  "1688": "1688",
  alibaba: "Alibaba",
  aliexpress: "AliExpress",
};

function parseArgs(argv) {
  const opts = {
    input: "",
    category: "mini-pc",
    top: 5,
    cnyRate: 5.05,
    usdRate: 35.5,
    chinaDomesticCny: 12,
    shippingThbPerKg: 180,
    customsPct: 7,
    gatewayPct: 3.6,
    marginPct: null,
    minPriceThb: null,
    maxPriceThb: null,
    minPriceOrig: null,
    maxPriceOrig: null,
    tmallOnly: false,
    verifiedOnly: false,
    platforms: null,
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
    } else if (arg === "--usd-rate" && next) {
      opts.usdRate = Number(next) || 35.5;
      i += 1;
    } else if (arg === "--margin-pct" && next) {
      opts.marginPct = Number(next);
      i += 1;
    } else if (arg === "--min-price" && next) {
      opts.minPriceOrig = Number(next);
      i += 1;
    } else if (arg === "--max-price" && next) {
      opts.maxPriceOrig = Number(next);
      i += 1;
    } else if (arg === "--min-price-thb" && next) {
      opts.minPriceThb = Number(next);
      i += 1;
    } else if (arg === "--max-price-thb" && next) {
      opts.maxPriceThb = Number(next);
      i += 1;
    } else if (arg === "--platforms" && next) {
      opts.platforms = new Set(
        next
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
      i += 1;
    } else if (arg === "--tmall-only") {
      opts.tmallOnly = true;
    } else if (arg === "--verified-only") {
      opts.verifiedOnly = true;
    }
  }
  return opts;
}

function detectPlatform(item) {
  const explicit = String(item.platform || "").toLowerCase().trim();
  const url = `${item.product_url || ""} ${item.shop_url || ""}`.toLowerCase();
  if (explicit === "1688" || url.includes("1688.com")) return "1688";
  if (explicit === "alibaba" || url.includes("alibaba.com")) return "alibaba";
  if (explicit === "aliexpress" || url.includes("aliexpress.com"))
    return "aliexpress";
  if (explicit === "tmall" || Boolean(item.is_tmall) || url.includes("tmall.com"))
    return "tmall";
  return "taobao";
}

function detectCurrency(item, platform) {
  const explicit = String(item.currency || item.source_currency || "")
    .toUpperCase()
    .trim();
  if (explicit === "CNY" || explicit === "RMB") return "CNY";
  if (explicit === "USD") return "USD";
  if (item.price_usd != null && item.price_cny == null) return "USD";
  if (item.price_cny != null && item.price_usd == null) return "CNY";
  return platform === "alibaba" || platform === "aliexpress" ? "USD" : "CNY";
}

function extractUnitPrice(item, currency) {
  const raw =
    item.price ??
    (currency === "USD" ? item.price_usd : item.price_cny) ??
    item.price_cny ??
    item.price_usd;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseSalesCount(rawCount, salesText = "") {
  if (typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0) {
    return rawCount;
  }
  const text = String(salesText || "").replace(/,/g, "").trim();
  const wanMatch = /([0-9]+(?:\.[0-9]+)?)\s*万/.exec(text);
  if (wanMatch) return Math.round(Number(wanMatch[1]) * 10000);
  const kMatch = /([0-9]+(?:\.[0-9]+)?)\s*[kK]\+?/.exec(text);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const numMatch = /([0-9]+)/.exec(text);
  return numMatch ? Number(numMatch[1]) : 0;
}

function computeTaobaoTmallTrust(item, platform) {
  const shopName = String(item.shop_name || "");
  const explicit = String(item.shop_level || "").toLowerCase();
  const levelCount = Math.min(5, Math.max(1, Number(item.shop_level_count) || 1));
  const isFlagship =
    Boolean(item.is_flagship) ||
    /官方旗舰店|旗舰店|品牌直营/.test(shopName) ||
    explicit === "tmall_flagship";

  let tier = "unknown";
  let base = 35;
  let badge = "ร้านทั่วไป";
  let warning = null;

  if (platform === "tmall" && isFlagship) {
    tier = "tmall_flagship";
    base = 100;
    badge = "🥇 Tmall Official Flagship";
  } else if (platform === "tmall") {
    tier = "tmall";
    base = 88;
    badge = "🥇 Tmall";
  } else if (explicit === "gold_crown" || /金冠/.test(explicit)) {
    tier = "gold_crown";
    base = 80 + levelCount * 2;
    badge = `🥈 มงกุฎทอง ${levelCount} ดวง`;
  } else if (explicit === "blue_crown" || /皇冠/.test(explicit)) {
    tier = "blue_crown";
    base = 68 + levelCount * 2;
    badge = `🥈 มงกุฎฟ้า ${levelCount} ดวง`;
  } else if (explicit === "diamond" || /钻/.test(explicit)) {
    tier = "diamond";
    base = levelCount >= 3 ? 48 + levelCount * 2.5 : 38 + levelCount * 2;
    badge = `🥉 เพชร ${levelCount} ดวง`;
  } else if (explicit === "heart" || /心/.test(explicit)) {
    tier = "heart";
    base = 14 + levelCount * 2;
    badge = `⚠️ หัวใจ ${levelCount} ดวง`;
    warning = "ร้านใหม่/ดาวน้อย ควรตรวจรีวิวก่อนสั่ง";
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
    rating_summary: dsrAvg !== null ? `DSR ${dsrAvg.toFixed(2)}` : null,
    is_trusted: score >= 55,
    is_top_tier: score >= 80,
    warning,
  };
}

function compute1688Trust(item) {
  const shopName = String(item.shop_name || "");
  const isSuperFactory =
    Boolean(item.is_super_factory) || /超级工厂/.test(shopName);
  const isPowerMerchant =
    Boolean(item.is_power_merchant) || /实力商家/.test(shopName);
  const years = Number(item.years_active) || 0;
  const repeatPct = Number(item.repeat_rate_pct) || 0;

  let tier = "standard_1688";
  let base = 50;
  let badge = "🥉 ร้าน 1688";
  let warning = null;

  if (isSuperFactory) {
    tier = "super_factory";
    base = 98;
    badge = "🥇 1688 超级工厂 (Super Factory)";
  } else if (isPowerMerchant) {
    tier = "power_merchant";
    base = 90;
    badge = "🥇 1688 实力商家 (Power Merchant)";
  } else if (years >= 3) {
    tier = "chengxintong_established";
    base = 72 + Math.min(12, years);
    badge = `🥈 1688 诚信通 ${years} ปี`;
  } else if (years > 0 && years < 1) {
    tier = "new_1688";
    base = 30;
    badge = "⚠️ 1688 ร้านใหม่ (<1 ปี)";
    warning = "โรงงาน/ร้านเปิดใหม่ ควรสั่งตัวอย่างตรวจ QC ก่อนสั่งจำนวนมาก";
  }

  let bonus = 0;
  if (repeatPct >= 35) bonus += 10;
  else if (repeatPct >= 20) bonus += 6;
  const sales = parseSalesCount(item.sales_count, item.sales_text);
  if (sales >= 500) bonus += 6;
  else if (sales >= 50) bonus += 3;

  const score = Math.max(0, Math.min(118, Math.round(base + bonus)));
  const ratingParts = [];
  if (years > 0) ratingParts.push(`${years}y`);
  if (repeatPct > 0) ratingParts.push(`ซื้อซ้ำ ${repeatPct}%`);

  return {
    tier,
    score,
    badge,
    rating_summary: ratingParts.length ? ratingParts.join(" · ") : null,
    is_trusted: score >= 55,
    is_top_tier: score >= 82,
    warning,
  };
}

function computeAlibabaTrust(item) {
  const isVerified = Boolean(item.is_verified_supplier);
  const tradeAssurance = Boolean(item.trade_assurance);
  const years = Number(item.years_active) || 0;
  const rating = Number(item.rating) || 0;

  let tier = "unverified_alibaba";
  let base = 32;
  let badge = "⚠️ Alibaba Unverified";
  let warning = "ยังไม่พบป้าย Verified Supplier / Trade Assurance";

  if (isVerified && tradeAssurance) {
    tier = "verified_supplier";
    base = 96;
    badge = "🥇 Alibaba Verified + Trade Assurance";
    warning = null;
  } else if (isVerified) {
    tier = "verified_supplier";
    base = 88;
    badge = "🥇 Alibaba Verified Supplier";
    warning = null;
  } else if (tradeAssurance && years >= 2) {
    tier = "trade_assurance";
    base = 76;
    badge = `🥈 Alibaba Trade Assurance (${years} ปี)`;
    warning = null;
  } else if (tradeAssurance) {
    tier = "trade_assurance";
    base = 66;
    badge = "🥉 Alibaba Trade Assurance";
    warning = null;
  }

  let bonus = 0;
  if (rating >= 4.8) bonus += 8;
  else if (rating >= 4.6) bonus += 5;
  else if (rating > 0 && rating < 4.3) bonus -= 12;
  if (years >= 5) bonus += 6;
  else if (years >= 3) bonus += 3;

  const score = Math.max(0, Math.min(118, Math.round(base + bonus)));
  const ratingParts = [];
  if (rating > 0) ratingParts.push(`${rating.toFixed(1)}★`);
  if (years > 0) ratingParts.push(`${years} yrs`);

  return {
    tier,
    score,
    badge,
    rating_summary: ratingParts.length ? ratingParts.join(" · ") : null,
    is_trusted: score >= 55,
    is_top_tier: score >= 82,
    warning,
  };
}

function computeAliExpressTrust(item) {
  const shopName = String(item.shop_name || "");
  const isOfficial =
    Boolean(item.is_official_store) || /official store|brand\+/i.test(shopName);
  const isChoice = Boolean(item.is_choice);
  const rating = Number(item.rating) || 0;
  const feedbackPct = Number(item.positive_feedback_pct) || 0;

  let tier = "standard_aliexpress";
  let base = 42;
  let badge = "ร้าน AliExpress ทั่วไป";
  let warning = null;

  if (isOfficial) {
    tier = "official_store";
    base = 94;
    badge = isChoice
      ? "🥇 AliExpress Official + Choice"
      : "🥇 AliExpress Official Store";
  } else if (isChoice) {
    tier = "choice";
    base = 82;
    badge = "🥈 AliExpress Choice";
  } else if (feedbackPct >= 96 || rating >= 4.7) {
    tier = "high_rated_aliexpress";
    base = 68;
    badge = "🥉 AliExpress คะแนนสูง";
  } else if (feedbackPct > 0 && feedbackPct < 93) {
    tier = "low_rated_aliexpress";
    base = 25;
    badge = `⚠️ Feedback ${feedbackPct}%`;
    warning = "คะแนนร้านต่ำกว่า 93% ควรเลี่ยง";
  }

  let bonus = 0;
  if (rating >= 4.8) bonus += 8;
  else if (rating >= 4.6) bonus += 4;
  else if (rating > 0 && rating < 4.3) bonus -= 12;
  if (feedbackPct >= 97) bonus += 5;
  const sales = parseSalesCount(item.sales_count, item.sales_text);
  if (sales >= 500) bonus += 6;
  else if (sales >= 100) bonus += 4;

  const score = Math.max(0, Math.min(118, Math.round(base + bonus)));
  const ratingParts = [];
  if (rating > 0) ratingParts.push(`${rating.toFixed(1)}★`);
  if (feedbackPct > 0) ratingParts.push(`${feedbackPct}% pos`);

  return {
    tier,
    score,
    badge,
    rating_summary: ratingParts.length ? ratingParts.join(" · ") : null,
    is_trusted: score >= 55,
    is_top_tier: score >= 80,
    warning,
  };
}

function computeTrustScore(item, platform) {
  if (platform === "1688") return compute1688Trust(item);
  if (platform === "alibaba") return computeAlibabaTrust(item);
  if (platform === "aliexpress") return computeAliExpressTrust(item);
  return computeTaobaoTmallTrust(item, platform);
}

function isBaitTitle(title = "") {
  const lower = String(title).toLowerCase();
  return BAIT_TITLE_PATTERNS.some((kw) => lower.includes(kw));
}

function toBaseThb(unitPrice, currency, opts) {
  return currency === "USD"
    ? unitPrice * opts.usdRate
    : unitPrice * opts.cnyRate;
}

function estimateRetailThb(unitPrice, currency, opts) {
  const weightG = DEFAULT_CATEGORY_WEIGHTS_G[opts.category] ?? 600;
  const marginPct =
    opts.marginPct != null && Number.isFinite(opts.marginPct)
      ? opts.marginPct
      : DEFAULT_CATEGORY_MARGINS[opts.category] ?? 30;

  const domesticThb = opts.chinaDomesticCny * opts.cnyRate;
  const productThb = toBaseThb(unitPrice, currency, opts) + domesticThb;
  const freightThb = (weightG / 1000) * opts.shippingThbPerKg;
  const baseLanded = productThb + freightThb;
  const withBuffers =
    baseLanded * (1 + (opts.customsPct + opts.gatewayPct) / 100);
  const rawRetail = withBuffers / Math.max(0.15, 1 - marginPct / 100);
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
    const platform = detectPlatform(item);
    if (opts.platforms && !opts.platforms.has(platform)) continue;

    const currency = detectCurrency(item, platform);
    const unitPrice = extractUnitPrice(item, currency);
    if (unitPrice == null) continue;

    const titleOrig = item.title_orig || item.title_zh || item.title_en || "";
    const dedupeKey = `${platform}:${item.item_id || item.product_url || titleOrig}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const trust = computeTrustScore(item, platform);
    if (opts.tmallOnly && platform !== "tmall") continue;
    if (opts.verifiedOnly && !trust.is_top_tier) continue;

    const unitPriceThb = toBaseThb(unitPrice, currency, opts);
    if (opts.minPriceOrig != null && unitPrice < opts.minPriceOrig) continue;
    if (opts.maxPriceOrig != null && unitPrice > opts.maxPriceOrig) continue;
    if (opts.minPriceThb != null && unitPriceThb < opts.minPriceThb) continue;
    if (opts.maxPriceThb != null && unitPriceThb > opts.maxPriceThb) continue;

    const salesCount = parseSalesCount(item.sales_count, item.sales_text);
    const moq = Math.max(1, Number(item.moq) || 1);

    enriched.push({
      platform,
      platform_label: PLATFORM_LABELS[platform] || platform,
      item_id: item.item_id || null,
      title_orig: titleOrig,
      title_th: item.title_th || null,
      price: unitPrice,
      currency,
      unit_price_thb: Math.round(unitPriceThb),
      est_retail_thb: estimateRetailThb(unitPrice, currency, opts),
      moq,
      tier_summary: item.tier_summary || null,
      sales_count: salesCount,
      sales_text: item.sales_text || String(salesCount),
      shop_name: item.shop_name || "—",
      shop_url: item.shop_url || null,
      product_url: item.product_url || null,
      source_sort: item.source_sort || "sales",
      is_new_arrival: Boolean(item.is_new_arrival || item.source_sort === "new"),
      is_bait_title: isBaitTitle(titleOrig),
      trust,
    });
  }

  // Normalize anti-bait floor in THB so CNY and USD platforms are compared fairly
  const salesThb = enriched
    .filter((i) => !i.is_bait_title && (i.source_sort === "sales" || i.sales_count > 0))
    .map((i) => i.unit_price_thb);
  const allCleanThb = enriched
    .filter((i) => !i.is_bait_title)
    .map((i) => i.unit_price_thb);
  const refMedianThb = median(salesThb.length ? salesThb : allCleanThb);
  const baitFloorThb =
    opts.minPriceThb != null ? opts.minPriceThb : refMedianThb * 0.35;

  const clean = enriched.filter((i) => !i.is_bait_title);
  const nonBaitPriceItems = clean.filter((i) => i.unit_price_thb >= baitFloorThb);
  const pool = nonBaitPriceItems.length ? nonBaitPriceItems : clean;

  // Adaptive slicing: if enough trusted items exist, avoid padding with untrusted items
  const selectAdaptive = (sorted) => {
    const trusted = sorted.filter((i) => i.trust.is_trusted);
    if (trusted.length >= Math.min(3, opts.top)) {
      return trusted.slice(0, opts.top);
    }
    return sorted.slice(0, opts.top);
  };

  // 1. Best Sellers: trusted stores first, then sales velocity + trust score
  const bestSellers = selectAdaptive(
    [...pool].sort((a, b) => {
      if (a.trust.is_trusted !== b.trust.is_trusted) {
        return a.trust.is_trusted ? -1 : 1;
      }
      if (b.sales_count !== a.sales_count) return b.sales_count - a.sales_count;
      return b.trust.score - a.trust.score;
    })
  );

  // 2. Lowest Price (Cross-Platform Normalized in THB): trusted stores first, then lowest landed unit price
  const lowestPrice = selectAdaptive(
    [...pool].sort((a, b) => {
      if (a.trust.is_trusted !== b.trust.is_trusted) {
        return a.trust.is_trusted ? -1 : 1;
      }
      if (a.unit_price_thb !== b.unit_price_thb) {
        return a.unit_price_thb - b.unit_price_thb;
      }
      return b.trust.score - a.trust.score;
    })
  );

  // 3. Newest Arrivals: prefer items flagged new arrival, ranked by trust then sales
  const newCandidates = pool.filter((i) => i.is_new_arrival);
  const newestArrivals = selectAdaptive(
    [...(newCandidates.length ? newCandidates : pool)].sort((a, b) => {
      if (b.trust.score !== a.trust.score) return b.trust.score - a.trust.score;
      return b.sales_count - a.sales_count;
    })
  );

  const platformsFound = Array.from(new Set(pool.map((i) => i.platform)));

  const output = {
    meta: {
      total_input: items.length,
      total_clean: clean.length,
      total_qualified: pool.length,
      bait_filtered_count: enriched.length - pool.length,
      platforms_found: platformsFound,
      median_unit_price_thb: Math.round(refMedianThb),
      bait_floor_thb: Math.round(baitFloorThb),
      category: opts.category,
      cny_rate: opts.cnyRate,
      usd_rate: opts.usdRate,
      top: opts.top,
    },
    best_sellers: bestSellers,
    lowest_price: lowestPrice,
    newest_arrivals: newestArrivals,
  };

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

main();
