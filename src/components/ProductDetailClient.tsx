"use client";

import React, { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Users,
  ChevronRight,
  Layers,
  Play,
  Truck,
} from "lucide-react";
import { Link, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
import { ProductVisual } from "./ProductVisual";
import { CATEGORY_CODES, formatDualPrice, type PublicProduct } from "./types";

interface ProductDetailClientProps {
  product: PublicProduct;
}

export function ProductDetailClient({ product }: ProductDetailClientProps) {
  const t = useTranslations("pdp");
  const tCommon = useTranslations("common");
  const tCat = useTranslations("categories");
  const tPlat = useTranslations("platforms");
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

  const activeVariant =
    variants.find((v) => v.id === selectedId) ?? initialVariant;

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

  const handleSelectVariant = (variantId: string) => {
    const target = variants.find((v) => v.id === variantId);
    if (!target) return;
    setSelectedId(target.id);
    setQty(Math.max(1, target.moq));
    if (target.hosted_image_url) {
      const idx = gallery.indexOf(target.hosted_image_url);
      if (idx >= 0) {
        setActiveImageIdx(idx);
        setShowVideo(false);
      }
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
                  src={product.video_url}
                  poster={gallery[0] ?? undefined}
                  controls
                  playsInline
                  preload="metadata"
                  className="h-full w-full bg-black object-contain"
                />
              ) : (
                <ProductVisual
                  src={currentImage}
                  alt={content.title}
                  category={product.category}
                  sku={activeVariant.sku}
                  stampLabel={tCommon("schematicStamp")}
                  priority
                />
              )}
            </div>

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
                      alt={`${content.title} thumbnail ${idx + 1}`}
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
              <span className="badge-spec text-[var(--ink-primary)]">
                {tPlat(product.source_platform)}
              </span>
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
            </div>

            {/* Variant Selector */}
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
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                          {vName}
                        </div>
                        <div className="mono-num flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                          <span>{variant.sku}</span>
                          {variant.moq > 1 ? (
                            <span className="text-[var(--accent-amber-text)]">
                              {tCommon("moq", { count: variant.moq })}
                            </span>
                          ) : null}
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
