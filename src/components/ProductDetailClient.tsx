"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  Captions,
  Check,
  Clock,
  Cpu,
  CreditCard,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Users,
  ChevronRight,
  Layers,
  Play,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { Link, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
import { ProductVisual } from "./ProductVisual";
import { ProductBenchmarkSection } from "./ProductBenchmarkSection";
import { evaluateVariantSnapshot } from "@/lib/cpu-reference";
import {
  CATEGORY_CODES,
  formatDualPrice,
  type PublicProduct,
  type PublicVariant,
} from "./types";
import { formatMoney } from "@/lib/pricing";
import {
  getInstallmentHighlights,
  INSTALLMENT_PLANS,
} from "@/lib/installments";

const PRIMARY_AXIS_KEYS = ["edition", "model", "version", "color"] as const;
const SECONDARY_AXIS_KEYS = ["config", "storage", "ram_ssd", "capacity", "size"] as const;

function getColorSwatchHex(color?: string): string | null {
  if (!color) return null;
  const c = color.toLowerCase();
  if (c.includes("glacier") || c.includes("ice blue")) return "#60a5fa";
  if (c.includes("blue") || c.includes("ฟ้า") || c.includes("น้ำเงิน")) return "#3b82f6";
  if (c.includes("titanium") || c.includes("space gray") || c.includes("gunmetal") || c.includes("เทา")) return "#71717a";
  if (c.includes("avocado") || c.includes("อะโวคาโด")) return "#84a955";
  if (c.includes("emerald") || c.includes("มรกต")) return "#10b981";
  if (c.includes("green") || c.includes("เขียว")) return "#22c55e";
  if (c.includes("silver") || c.includes("เงิน")) return "#cbd5e1";
  if (c.includes("black") || c.includes("ดำ") || c.includes("obsidian")) return "#18181b";
  if (c.includes("white") || c.includes("ขาว")) return "#f8fafc";
  if (c.includes("gold") || c.includes("ทอง")) return "#eab308";
  if (c.includes("red") || c.includes("แดง")) return "#ef4444";
  return null;
}

function formatShortConfigPill(raw: string, locale: "th" | "en"): { main: string; sub?: string } {
  const trimmed = raw.trim();
  if (/^barebone/i.test(trimmed)) {
    return {
      main: "Barebone",
      sub: locale === "th" ? "ไม่รวม RAM/SSD" : "No RAM/SSD",
    };
  }
  const compact = trimmed
    .replace(/\s*RAM\s*\+\s*/i, " + ")
    .replace(/\s*SSD$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return { main: compact };
}

interface PrimaryGroupInfo {
  value: string;
  thumbnail: string | null;
  color: string | null;
  specChips: string[];
  minPriceThb: number;
  minPriceUsd: number;
  hasAvailable: boolean;
}

function buildMultiAxisModel(variants: PublicVariant[]) {
  if (variants.length < 3) return null;

  let primaryKey: string | null = null;
  for (const key of PRIMARY_AXIS_KEYS) {
    const vals = variants.map((v) => v.attributes?.[key]?.trim() || "");
    if (vals.every(Boolean) && new Set(vals).size >= 2) {
      primaryKey = key;
      break;
    }
  }
  if (!primaryKey) return null;

  let secondaryKey: string | null = null;
  for (const key of SECONDARY_AXIS_KEYS) {
    if (key === primaryKey) continue;
    const vals = variants.map((v) => v.attributes?.[key]?.trim() || "");
    if (vals.every(Boolean) && new Set(vals).size >= 2) {
      secondaryKey = key;
      break;
    }
  }
  if (!secondaryKey) return null;

  const primaryOrder: string[] = [];
  const primaryMap = new Map<string, PublicVariant[]>();
  const secondaryOrder: string[] = [];

  for (const v of variants) {
    const pVal = v.attributes[primaryKey].trim();
    const sVal = v.attributes[secondaryKey].trim();
    if (!primaryMap.has(pVal)) {
      primaryMap.set(pVal, []);
      primaryOrder.push(pVal);
    }
    primaryMap.get(pVal)!.push(v);
    if (!secondaryOrder.includes(sVal)) {
      secondaryOrder.push(sVal);
    }
  }

  const primaryGroups: PrimaryGroupInfo[] = primaryOrder.map((pVal) => {
    const groupVars = primaryMap.get(pVal)!;
    const availableVars = groupVars.filter((v) => v.stock_status !== "out_of_stock");
    const priceSource = availableVars.length > 0 ? availableVars : groupVars;
    const cheapest = priceSource.reduce((best, cur) =>
      cur.price_thb < best.price_thb ? cur : best
    );
    const rep = groupVars[0];
    const attrs = rep.attributes || {};
    const chipKeys = ["cpu", "memory_type", "network", "storage_slots", "wifi"];
    const specChips: string[] = [];
    for (const ck of chipKeys) {
      const val = attrs[ck]?.trim();
      if (val && !pVal.toLowerCase().includes(val.toLowerCase())) {
        specChips.push(val);
      }
    }
    return {
      value: pVal,
      thumbnail: groupVars.find((v) => v.hosted_image_url)?.hosted_image_url ?? null,
      color: primaryKey === "color" ? null : attrs.color?.trim() || null,
      specChips,
      minPriceThb: cheapest.price_thb,
      minPriceUsd: cheapest.price_usd,
      hasAvailable: availableVars.length > 0,
    };
  });

  return {
    primaryKey,
    secondaryKey,
    primaryGroups,
    secondaryValues: secondaryOrder,
  };
}

interface ProductDetailClientProps {
  product: PublicProduct;
}

export function ProductDetailClient({ product }: ProductDetailClientProps) {
  const t = useTranslations("pdp");
  const tCommon = useTranslations("common");
  const tCat = useTranslations("categories");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currency, addItem, setCartOpen, showToast } = useStore();

  const content = locale === "th" ? product.th_content : product.en_content;
  const variants = useMemo(
    () => [...product.variants].sort((a, b) => a.sort_order - b.sort_order),
    [product.variants]
  );

  const requestedSku = searchParams.get("sku");
  const initialVariant =
    variants.find((v) => v.sku === requestedSku) ??
    variants.find((v) => v.stock_status !== "out_of_stock") ??
    variants[0];

  const [selectedId, setSelectedId] = useState(initialVariant?.id ?? "");
  const [qty, setQty] = useState(Math.max(1, initialVariant?.moq ?? 1));
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const subTh = product.video_subtitles?.th ?? null;
  const subEn = product.video_subtitles?.en ?? null;
  const hasSubtitles = Boolean(subTh || subEn);
  const [subtitleLang, setSubtitleLang] = useState<"off" | "th" | "en">(() => {
    if (locale === "th" && subTh) return "th";
    if (locale === "en" && subEn) return "en";
    if (subTh) return "th";
    if (subEn) return "en";
    return "off";
  });
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const syncTextTracks = React.useCallback(
    (lang: "off" | "th" | "en") => {
      const video = videoRef.current;
      if (!video || !video.textTracks) return;
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i];
        track.mode =
          lang !== "off" && track.language === lang ? "showing" : "disabled";
      }
    },
    []
  );

  useEffect(() => {
    if (showVideo) {
      syncTextTracks(subtitleLang);
    }
  }, [showVideo, subtitleLang, syncTextTracks]);

  const activeVariant =
    variants.find((v) => v.id === selectedId) ?? initialVariant;

  const multiAxis = useMemo(() => buildMultiAxisModel(variants), [variants]);
  const variantSnapshot = useMemo(
    () => evaluateVariantSnapshot(product, activeVariant, locale),
    [product, activeVariant, locale]
  );

  const gallery = useMemo(() => {
    const imgs: string[] = [...product.images];
    if (
      activeVariant?.hosted_image_url &&
      !imgs.includes(activeVariant.hosted_image_url)
    ) {
      imgs.unshift(activeVariant.hosted_image_url);
    }
    return imgs;
  }, [product.images, activeVariant]);

  const currentImage = gallery[activeImageIdx] ?? gallery[0] ?? null;
  const getImageAlt = (url: string | null, fallback: string) =>
    (url && content.image_alts?.[url]?.trim()) || fallback;

  const handleSelectVariant = (variantId: string) => {
    const target = variants.find((v) => v.id === variantId);
    if (!target) return;
    setSelectedId(target.id);
    setQty(Math.max(1, target.moq));
    if (target.hosted_image_url) {
      const baseIdx = product.images.indexOf(target.hosted_image_url);
      setActiveImageIdx(baseIdx >= 0 ? baseIdx : 0);
      setShowVideo(false);
    }
    router.replace(
      `/products/${product.slug}?sku=${encodeURIComponent(target.sku)}`,
      { scroll: false }
    );
  };

  if (!activeVariant) {
    return null;
  }

  const prices = formatDualPrice(
    activeVariant.price_thb,
    activeVariant.price_usd,
    currency,
    locale
  );
  const lineTotal = formatDualPrice(
    activeVariant.price_thb * qty,
    activeVariant.price_usd * qty,
    currency,
    locale
  );
  const isOutOfStock = activeVariant.stock_status === "out_of_stock";

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    addItem(
      {
        variant_id: activeVariant.id,
        product_id: product.id,
        slug: product.slug,
        sku: activeVariant.sku,
        category: product.category,
        title_th: product.th_content.title,
        title_en: product.en_content.title,
        variant_name_th: activeVariant.name_th,
        variant_name_en: activeVariant.name_en,
        image_url: currentImage,
        price_thb: activeVariant.price_thb,
        price_usd: activeVariant.price_usd,
        eta_min_days: product.eta_min_days,
        eta_max_days: product.eta_max_days,
        moq: activeVariant.moq,
        tier_prices: activeVariant.tier_prices,
      },
      qty
    );
    setJustAdded(true);
    showToast(`${tCommon("addedToCart")}: ${activeVariant.sku} × ${qty}`, "success");
    setCartOpen(true);
    window.setTimeout(() => setJustAdded(false), 1400);
  };

  const specEntries = Object.entries(content.specs).filter(
    ([, val]) => typeof val === "string" && val.trim().length > 0
  );

  return (
    <div className="pb-24 lg:pb-0">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-muted)]"
      >
        <Link href="/" className="hover:text-[var(--ink-primary)]">
          {tCommon("home")}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-subtle)]" />
        <Link
          href={`/products?category=${product.category}`}
          className="hover:text-[var(--ink-primary)]"
        >
          {tCat(product.category)}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-subtle)]" />
        <span className="truncate max-w-[240px] text-[var(--ink-primary)]">
          {content.title}
        </span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Visual Gallery + Highlights + Specs */}
        <div className="space-y-8 lg:col-span-7">
          <div className="space-y-3">
            <div className="surface-card aspect-[4/3] w-full overflow-hidden rounded-2xl">
              {showVideo && product.video_url ? (
                <video
                  ref={videoRef}
                  src={product.video_url}
                  poster={gallery[0] ?? undefined}
                  controls
                  playsInline
                  preload="metadata"
                  crossOrigin="anonymous"
                  onLoadedMetadata={() => syncTextTracks(subtitleLang)}
                  className="h-full w-full bg-black object-contain"
                >
                  {subTh ? (
                    <track
                      kind="subtitles"
                      srcLang="th"
                      label={t("subtitlesTh")}
                      src={subTh}
                      default={subtitleLang === "th"}
                    />
                  ) : null}
                  {subEn ? (
                    <track
                      kind="subtitles"
                      srcLang="en"
                      label={t("subtitlesEn")}
                      src={subEn}
                      default={subtitleLang === "en"}
                    />
                  ) : null}
                </video>
              ) : (
                <ProductVisual
                  src={currentImage}
                  alt={getImageAlt(currentImage, content.title)}
                  category={product.category}
                  sku={activeVariant.sku}
                  stampLabel={tCommon("schematicStamp")}
                  priority
                />
              )}
            </div>

            {showVideo && product.video_url && hasSubtitles ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-muted)]">
                  <Captions className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                  {t("subtitlesLabel")}
                </span>
                <div className="inline-flex items-center gap-1" role="group" aria-label={t("subtitlesLabel")}>
                  <button
                    type="button"
                    onClick={() => setSubtitleLang("off")}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      subtitleLang === "off"
                        ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] ring-1 ring-[var(--border-strong)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {t("subtitlesOff")}
                  </button>
                  {subTh ? (
                    <button
                      type="button"
                      onClick={() => setSubtitleLang("th")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        subtitleLang === "th"
                          ? "bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)] ring-1 ring-[var(--accent-cyan)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {t("subtitlesTh")}
                    </button>
                  ) : null}
                  {subEn ? (
                    <button
                      type="button"
                      onClick={() => setSubtitleLang("en")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        subtitleLang === "en"
                          ? "bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)] ring-1 ring-[var(--accent-cyan)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {t("subtitlesEn")}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {gallery.length > 1 || product.video_url ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {gallery.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => {
                      setShowVideo(false);
                      setActiveImageIdx(idx);
                    }}
                    className={`h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                      !showVideo && idx === activeImageIdx
                        ? "border-[var(--accent-amber)]"
                        : "border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={getImageAlt(url, `${content.title} thumbnail ${idx + 1}`)}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
                {product.video_url ? (
                  <button
                    type="button"
                    onClick={() => setShowVideo(true)}
                    className={`inline-flex h-16 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 bg-[var(--bg-elevated)] text-[10px] font-semibold transition-colors ${
                      showVideo
                        ? "border-[var(--accent-cyan)] text-[var(--accent-cyan-text)]"
                        : "border-[var(--border-hairline)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                    }`}
                    aria-label="Play product video"
                  >
                    <Play className="h-4 w-4" />
                    <span>VIDEO</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Desktop Highlights & Specs */}
          <div className="hidden lg:block space-y-6">
            <section className="surface-card rounded-2xl p-6">
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                {t("highlightsTitle")}
              </h2>
              <p className="thai-copy mt-3 text-sm text-[var(--ink-muted)]">
                {content.intro}
              </p>
              <ul className="mt-5 space-y-3">
                {content.bullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span className="thai-copy text-[var(--ink-primary)]">
                      {bullet}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <ProductBenchmarkSection
              product={product}
              activeVariant={activeVariant}
              onSelectVariant={handleSelectVariant}
            />

            {specEntries.length > 0 ? (
              <section className="surface-card overflow-hidden rounded-2xl">
                <div className="hairline-bottom px-6 py-4">
                  <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                    {t("specsTitle")}
                  </h2>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2">
                  {specEntries.map(([key, val]) => (
                    <div
                      key={key}
                      className="border-b border-r border-[var(--border-hairline)] px-6 py-3.5"
                    >
                      <dt className="font-mono text-xs uppercase tracking-wider text-[var(--ink-subtle)]">
                        {key.replaceAll("_", " ")}
                      </dt>
                      <dd className="mono-num mt-1 text-sm font-medium text-[var(--ink-primary)]">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {content.target_audience ? (
              <section className="surface-elevated flex items-start gap-3.5 rounded-2xl p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                    {t("audienceTitle")}
                  </h3>
                  <p className="thai-copy mt-1 text-sm text-[var(--ink-muted)]">
                    {content.target_audience}
                  </p>
                </div>
              </section>
            ) : null}
          </div>
        </div>

        {/* Right: Sticky Purchase Module */}
        <div className="lg:col-span-5">
          <div className="surface-card rounded-2xl p-5 sm:p-6 lg:sticky lg:top-[88px] space-y-5">
            {/* Status Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-preorder">
                <Clock className="h-3.5 w-3.5" />
                {tCommon("preorderShort", {
                  min: product.eta_min_days,
                  max: product.eta_max_days,
                })}
              </span>
              <span className="badge-spec">
                {CATEGORY_CODES[product.category]}
              </span>
              {product.category === "lab-outlet" ? (
                <span className="badge-verified">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {tCommon("refurbishedBadge")}
                </span>
              ) : null}
              <span
                className={
                  activeVariant.stock_status === "out_of_stock"
                    ? "badge-danger"
                    : activeVariant.stock_status === "available"
                      ? "badge-verified"
                      : "badge-mcp"
                }
              >
                {activeVariant.stock_status === "out_of_stock"
                  ? tCommon("outOfStock")
                  : activeVariant.stock_status === "available"
                    ? tCommon("available")
                    : tCommon("preorder")}
              </span>
            </div>

            <div>
              <h1 className="font-display text-2xl font-bold leading-snug text-[var(--ink-primary)]">
                {content.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--ink-subtle)]">
                <span className="mono-num">
                  {t("skuLabel")}: {activeVariant.sku}
                </span>
                <span>•</span>
                <span>{t("variantCount", { count: variants.length })}</span>
              </div>
            </div>

            {/* Price Block */}
            <div className="surface-elevated rounded-xl p-4">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="mono-num text-3xl font-bold text-[var(--ink-primary)]">
                  {prices.primary}
                </span>
                {activeVariant.compare_at_thb &&
                activeVariant.compare_at_thb > activeVariant.price_thb ? (
                  <span className="mono-num text-base text-[var(--ink-subtle)] line-through">
                    {formatDualPrice(
                      activeVariant.compare_at_thb,
                      activeVariant.compare_at_usd ?? activeVariant.price_usd,
                      currency,
                      locale
                    ).primary}
                  </span>
                ) : null}
                <span className="mono-num text-sm text-[var(--ink-muted)]">
                  {tCommon("approx")} {prices.secondary}
                </span>
              </div>
              <p className="thai-copy mt-1.5 text-xs text-[var(--ink-muted)]">
                {t("priceNote")}
              </p>
              {activeVariant.weight_estimated ? (
                <p className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                  {t("weightEstimatedNote")}
                </p>
              ) : null}

              {(() => {
                const inst = getInstallmentHighlights(activeVariant.price_thb);
                if (!inst.eligible) return null;
                return (
                  <div className="mt-3 rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-amber-text)]">
                      <CreditCard className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {t("installmentFrom", {
                          monthly: formatMoney(inst.lowestMonthlyThb, "THB", locale),
                        })}
                      </span>
                    </div>
                    <p className="thai-copy mt-1 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      {t("installmentDetail", {
                        tenMo: formatMoney(inst.tenMonthKbankThb, "THB", locale),
                      })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {INSTALLMENT_PLANS.map((bank) => (
                        <span
                          key={bank.id}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-primary)]"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: bank.accentColor }}
                          />
                          {bank.shortLabel}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Variant Selector — Auto 2-Step Flagship Selector or Compact Single-Axis */}
            {multiAxis ? (
              <div className="space-y-4">
                {/* Step 1: Model / Edition */}
                <div className="space-y-2">
                  <label className="field-label flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Cpu className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                      <span>{t("selectModelLabel")}</span>
                    </span>
                    <span className="mono-num text-[11px] font-normal text-[var(--ink-subtle)]">
                      {multiAxis.primaryGroups.length}
                    </span>
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {multiAxis.primaryGroups.map((group) => {
                      const activePrimary =
                        activeVariant.attributes?.[multiAxis.primaryKey]?.trim() || "";
                      const activeSecondary =
                        activeVariant.attributes?.[multiAxis.secondaryKey]?.trim() || "";
                      const isSelected = activePrimary === group.value;
                      const minPrice = formatDualPrice(
                        group.minPriceThb,
                        group.minPriceUsd,
                        currency,
                        locale
                      );
                      const swatchHex = getColorSwatchHex(group.color ?? undefined);

                      const handleSelectPrimary = () => {
                        const candidates = variants.filter(
                          (v) => v.attributes?.[multiAxis.primaryKey]?.trim() === group.value
                        );
                        const exactMatch = candidates.find(
                          (v) =>
                            v.attributes?.[multiAxis.secondaryKey]?.trim() === activeSecondary &&
                            v.stock_status !== "out_of_stock"
                        );
                        const firstAvailable = candidates.find(
                          (v) => v.stock_status !== "out_of_stock"
                        );
                        const target = exactMatch ?? firstAvailable ?? candidates[0];
                        if (target) handleSelectVariant(target.id);
                      };

                      return (
                        <button
                          key={group.value}
                          type="button"
                          onClick={handleSelectPrimary}
                          aria-pressed={isSelected}
                          className={`group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                            isSelected
                              ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] shadow-xs"
                              : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--border-hover)]"
                          } ${!group.hasAvailable ? "opacity-55" : ""}`}
                        >
                          {group.thumbnail ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={group.thumbnail}
                              alt={group.value}
                              className="h-11 w-11 shrink-0 rounded-lg border border-[var(--border-hairline)] object-cover"
                            />
                          ) : null}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold leading-snug text-[var(--ink-primary)]">
                                {group.value}
                              </span>
                              {group.color ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                                  {swatchHex ? (
                                    <span
                                      className="h-2 w-2 rounded-full border border-black/15"
                                      style={{ backgroundColor: swatchHex }}
                                    />
                                  ) : null}
                                  <span>{group.color}</span>
                                </span>
                              ) : null}
                            </div>

                            {group.specChips.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-[var(--ink-muted)]">
                                {group.specChips.map((chip, idx) => (
                                  <React.Fragment key={chip}>
                                    {idx > 0 ? (
                                      <span className="text-[var(--ink-subtle)]">·</span>
                                    ) : null}
                                    <span>{chip}</span>
                                  </React.Fragment>
                                ))}
                              </div>
                            ) : null}
                          </div>

                          <div className="shrink-0 text-right">
                            <div className="mono-num text-xs font-bold text-[var(--ink-primary)]">
                              {t("startingFrom", { price: minPrice.primary })}
                            </div>
                            {isSelected ? (
                              <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--accent-amber-text)]">
                                <Check className="h-3 w-3" />
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: RAM / SSD or CPU / Package Grid (only shows options belonging to active model) */}
                {(() => {
                  const activePrimary =
                    activeVariant.attributes?.[multiAxis.primaryKey]?.trim() || "";
                  const activeSecondary =
                    activeVariant.attributes?.[multiAxis.secondaryKey]?.trim() || "";
                  const visibleEntries = multiAxis.secondaryValues
                    .map((sVal) => ({
                      sVal,
                      matched: variants.find(
                        (v) =>
                          v.attributes?.[multiAxis.primaryKey]?.trim() === activePrimary &&
                          v.attributes?.[multiAxis.secondaryKey]?.trim() === sVal
                      ),
                    }))
                    .filter(
                      (entry): entry is { sVal: string; matched: PublicVariant } =>
                        Boolean(entry.matched)
                    );
                  const distinctCpusInStep2 = new Set(
                    visibleEntries
                      .map((e) => e.matched.attributes?.cpu?.trim() || "")
                      .filter(Boolean)
                  ).size;

                  return (
                    <div className="space-y-2">
                      <label className="field-label flex items-center gap-1.5">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                        <span>
                          {distinctCpusInStep2 > 1
                            ? t("selectCpuPackageLabel")
                            : multiAxis.secondaryKey === "config" ||
                                multiAxis.secondaryKey === "storage" ||
                                multiAxis.secondaryKey === "ram_ssd"
                              ? t("selectConfigLabel")
                              : t("selectAxisSecondary")}
                        </span>
                      </label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {visibleEntries.map(({ sVal, matched }) => {
                          const isSelected = activeSecondary === sVal;
                          const disabled = matched.stock_status === "out_of_stock";
                          const pill = formatShortConfigPill(sVal, locale);
                          const pillPrice = formatDualPrice(
                            matched.price_thb,
                            matched.price_usd,
                            currency,
                            locale
                          ).primary;

                          return (
                            <button
                              key={sVal}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleSelectVariant(matched.id)}
                              aria-pressed={isSelected}
                              className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-all ${
                                disabled
                                  ? "cursor-not-allowed border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-45"
                                  : isSelected
                                    ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] shadow-xs"
                                    : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--border-hover)]"
                              }`}
                            >
                              <span
                                className={`text-xs font-bold leading-tight text-[var(--ink-primary)] ${
                                  disabled ? "line-through" : ""
                                }`}
                              >
                                {pill.main}
                              </span>
                              {pill.sub ? (
                                <span className="text-[10px] leading-tight text-[var(--ink-subtle)]">
                                  {pill.sub}
                                </span>
                              ) : null}
                              <span
                                className={`mono-num mt-0.5 text-[11px] font-semibold ${
                                  disabled
                                    ? "text-[var(--ink-subtle)]"
                                    : isSelected
                                      ? "text-[var(--accent-amber-text)]"
                                      : "text-[var(--ink-muted)]"
                                }`}
                              >
                                {disabled ? t("notAvailableForModel") : pillPrice}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Selected Option Full Spec Summary */}
                {(() => {
                  const a = activeVariant.attributes || {};
                  const summaryRows: Array<{ label: string; value: string }> = [];
                  if (a.cpu) summaryRows.push({ label: t("attrCpu"), value: a.cpu });
                  if (a.config) summaryRows.push({ label: t("attrConfig"), value: a.config });
                  if (a.memory_type)
                    summaryRows.push({ label: t("attrMemory"), value: a.memory_type });
                  if (a.network)
                    summaryRows.push({ label: t("attrNetwork"), value: a.network });
                  if (a.storage_slots)
                    summaryRows.push({ label: t("attrStorage"), value: a.storage_slots });
                  if (a.wifi) summaryRows.push({ label: t("attrWifi"), value: a.wifi });
                  if (a.color) summaryRows.push({ label: t("attrColor"), value: a.color });
                  if (a.extras) summaryRows.push({ label: t("attrExtras"), value: a.extras });

                  if (summaryRows.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)]">
                          {t("selectedSpecSummary")}
                        </span>
                        <span className="mono-num text-[11px] text-[var(--ink-subtle)]">
                          {activeVariant.sku}
                        </span>
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                        {summaryRows.map((row) => (
                          <div key={row.label} className="min-w-0">
                            <dt className="text-[10px] text-[var(--ink-subtle)]">
                              {row.label}
                            </dt>
                            <dd className="font-medium leading-snug text-[var(--ink-primary)]">
                              {row.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      {variantSnapshot.compactSummaryLine ? (
                        <div className="hairline-top pt-2 flex flex-wrap items-center gap-1.5">
                          <span className="badge-mcp text-[10px] py-0.5 px-2">
                            {t("perfQuickPreviewLabel")}
                          </span>
                          <span className="mono-num text-[11px] font-semibold text-[var(--ink-primary)]">
                            {variantSnapshot.compactSummaryLine}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="field-label flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                  <span>{t("variantsLabel")}</span>
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {variants.map((variant) => {
                    const isSelected = variant.id === activeVariant.id;
                    const disabled = variant.stock_status === "out_of_stock";
                    const vName = locale === "th" ? variant.name_th : variant.name_en;
                    const vPrice = formatDualPrice(
                      variant.price_thb,
                      variant.price_usd,
                      currency,
                      locale
                    );
                    const vChips = Object.entries(variant.attributes || {})
                      .filter(([, val]) => Boolean(val?.trim()))
                      .slice(0, 4)
                      .map(([, val]) => val.trim());

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => handleSelectVariant(variant.id)}
                        disabled={disabled}
                        aria-pressed={isSelected}
                        className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          disabled
                            ? "cursor-not-allowed border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-50 line-through"
                            : isSelected
                              ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]"
                              : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--border-hover)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {variant.hosted_image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={variant.hosted_image_url}
                              alt={vName}
                              className="h-10 w-10 shrink-0 rounded-lg border border-[var(--border-hairline)] object-cover"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold leading-snug text-[var(--ink-primary)]">
                              {vName}
                            </div>
                            <div className="mono-num mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--ink-muted)]">
                              <span>{variant.sku}</span>
                              {vChips.length > 0 ? (
                                <span className="font-sans text-[var(--ink-subtle)]">
                                  · {vChips.join(" · ")}
                                </span>
                              ) : null}
                              {variant.moq > 1 ? (
                                <span className="text-[var(--accent-amber-text)]">
                                  {tCommon("moq", { count: variant.moq })}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <span className="mono-num shrink-0 text-sm font-bold text-[var(--ink-primary)]">
                          {vPrice.primary}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* MOQ / Tier Pricing (Alibaba) */}
            {activeVariant.tier_prices && activeVariant.tier_prices.length > 0 ? (
              <div className="surface-elevated rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[var(--accent-cyan-text)]">
                  {t("tierPricingTitle")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {activeVariant.tier_prices.map((tier) => {
                    const tierFormatted = formatDualPrice(
                      tier.unit_price_thb ?? activeVariant.price_thb,
                      tier.unit_price_usd ?? activeVariant.price_usd,
                      currency,
                      locale
                    );
                    return (
                      <div
                        key={tier.min_qty}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2"
                      >
                        <div className="mono-num text-[11px] text-[var(--ink-muted)]">
                          {t("tierUnit", { qty: tier.min_qty })}
                        </div>
                        <div className="mono-num text-sm font-bold text-[var(--ink-primary)]">
                          {tierFormatted.primary}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Prominent Pre-Order 7-15d QC Callout */}
            <div className="callout-amber space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--accent-amber-text)]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  {t("preorderCalloutTitle", {
                    min: product.eta_min_days,
                    max: product.eta_max_days,
                  })}
                </span>
              </div>
              <p className="thai-copy text-xs text-[var(--ink-primary)]">
                {t("preorderCalloutBody")}
              </p>
              <Link
                href="/track"
                className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[var(--accent-amber-text)] hover:underline"
              >
                <Truck className="h-3.5 w-3.5" />
                <span>{t("viewTrackHint")}</span>
              </Link>
            </div>

            {/* Qty + Primary CTA */}
            <div className="flex items-center gap-3">
              <div className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                <button
                  type="button"
                  onClick={() =>
                    setQty((prev) => Math.max(activeVariant.moq || 1, prev - 1))
                  }
                  className="flex h-11 w-11 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="mono-num min-w-[36px] text-center text-sm font-semibold">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.min(99, prev + 1))}
                  className="flex h-11 w-11 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  aria-label="Increase quantity"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isOutOfStock}
                className="btn-primary flex-1"
              >
                {justAdded ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>{tCommon("addedToCart")}</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="h-4 w-4" />
                    <span className="mono-num">
                      {isOutOfStock
                        ? t("unavailable")
                        : t("addToCartWithPrice", { price: lineTotal.primary })}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Highlights & Specs */}
      <div className="mt-8 space-y-6 lg:hidden">
        <section className="surface-card rounded-2xl p-5">
          <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
            {t("highlightsTitle")}
          </h2>
          <p className="thai-copy mt-2 text-sm text-[var(--ink-muted)]">
            {content.intro}
          </p>
          <ul className="mt-4 space-y-2.5">
            {content.bullets.map((bullet, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span className="thai-copy text-[var(--ink-primary)]">
                  {bullet}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <ProductBenchmarkSection
          product={product}
          activeVariant={activeVariant}
          onSelectVariant={handleSelectVariant}
        />

        {specEntries.length > 0 ? (
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="hairline-bottom px-5 py-3.5">
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("specsTitle")}
              </h2>
            </div>
            <dl className="divide-y divide-[var(--border-hairline)]">
              {specEntries.map(([key, val]) => (
                <div key={key} className="px-5 py-3">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-subtle)]">
                    {key.replaceAll("_", " ")}
                  </dt>
                  <dd className="mono-num mt-0.5 text-sm font-medium text-[var(--ink-primary)]">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {content.target_audience ? (
          <section className="surface-elevated flex items-start gap-3 rounded-2xl p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]">
              <Users className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {t("audienceTitle")}
              </h3>
              <p className="thai-copy mt-1 text-xs text-[var(--ink-muted)]">
                {content.target_audience}
              </p>
            </div>
          </section>
        ) : null}
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="safe-bottom-bar flex items-center justify-between gap-3 lg:hidden">
        <div className="min-w-0">
          <div className="mono-num text-lg font-bold text-[var(--ink-primary)]">
            {lineTotal.primary}
          </div>
          <div className="mono-num text-[11px] text-[var(--ink-muted)]">
            {activeVariant.sku}
          </div>
        </div>
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={isOutOfStock}
          className="btn-primary shrink-0 px-5"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>{tCommon("addToCart")}</span>
        </button>
      </div>
    </div>
  );
}
