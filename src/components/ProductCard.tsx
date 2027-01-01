"use client";

import React, { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock, CreditCard, Plus, Check, ShieldCheck } from "lucide-react";
import { Link } from "./navigation";
import { useStore } from "./StoreProviders";
import { ProductVisual } from "./ProductVisual";
import { formatMoney } from "@/lib/pricing";
import { getInstallmentHighlights } from "@/lib/installments";
import { extractPrioritizedTopSpecs } from "@/lib/benchmarks";
import {
  CATEGORY_CODES,
  formatDualPrice,
  type PublicProduct,
} from "./types";

interface ProductCardProps {
  product: PublicProduct;
}

export function ProductCard({ product }: ProductCardProps) {
  const tCommon = useTranslations("common");
  const tPdp = useTranslations("pdp");
  const locale = useLocale() as "th" | "en";
  const { currency, addItem, showToast } = useStore();
  const [justAdded, setJustAdded] = useState(false);

  const content = locale === "th" ? product.th_content : product.en_content;
  const sortedVariants = [...product.variants].sort(
    (a, b) => a.sort_order - b.sort_order
  );
  const firstAvailable =
    sortedVariants.find((v) => v.stock_status !== "out_of_stock") ??
    sortedVariants[0];

  const minPriceThb = sortedVariants.reduce(
    (min, v) => Math.min(min, v.price_thb),
    firstAvailable?.price_thb ?? 0
  );
  const minPriceUsd = sortedVariants.reduce(
    (min, v) => Math.min(min, v.price_usd),
    firstAvailable?.price_usd ?? 0
  );
  const prices = formatDualPrice(minPriceThb, minPriceUsd, currency, locale);
  const installment = getInstallmentHighlights(minPriceThb);
  const topSpecs = extractPrioritizedTopSpecs(content.specs, product.category, 3);
  const primaryImage =
    product.images[0] ?? firstAvailable?.hosted_image_url ?? null;
  const primaryAlt =
    (primaryImage && content.image_alts?.[primaryImage]?.trim()) ||
    content.title;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!firstAvailable || firstAvailable.stock_status === "out_of_stock") return;

    addItem(
      {
        variant_id: firstAvailable.id,
        product_id: product.id,
        slug: product.slug,
        sku: firstAvailable.sku,
        category: product.category,
        title_th: product.th_content.title,
        title_en: product.en_content.title,
        variant_name_th: firstAvailable.name_th,
        variant_name_en: firstAvailable.name_en,
        image_url: primaryImage,
        price_thb: firstAvailable.price_thb,
        price_usd: firstAvailable.price_usd,
        eta_min_days: product.eta_min_days,
        eta_max_days: product.eta_max_days,
      },
      1
    );
    setJustAdded(true);
    showToast(`${tCommon("addedToCart")}: ${firstAvailable.sku}`, "success");
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <article className="surface-card-interactive group flex flex-col overflow-hidden rounded-xl">
      <Link
        href={`/products/${product.slug}`}
        className="relative aspect-[4/3] w-full overflow-hidden hairline-bottom bg-[var(--bg-subtle)]"
      >
        <ProductVisual
          src={primaryImage}
          alt={primaryAlt}
          category={product.category}
          sku={firstAvailable?.sku}
          stampLabel={tCommon("schematicStamp")}
        />
        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span className="badge-preorder">
            <Clock className="h-3 w-3" />
            {tCommon("preorderShort", {
              min: product.eta_min_days,
              max: product.eta_max_days,
            })}
          </span>
          {product.category === "lab-outlet" ? (
            <span className="badge-verified bg-[var(--bg-badge-overlay)] backdrop-blur-xs">
              <ShieldCheck className="h-3 w-3" />
              {tCommon("refurbishedBadge")}
            </span>
          ) : null}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5">
          <span className="badge-spec bg-[var(--bg-badge-overlay)] inline-flex backdrop-blur-xs">
            {CATEGORY_CODES[product.category]}
          </span>
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <Link href={`/products/${product.slug}`} className="block">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-[1.45] text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-amber-text)]">
            {content.title}
          </h3>
        </Link>

        {topSpecs.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {topSpecs.map((spec, idx) => (
              <span key={idx} className="badge-spec max-w-full truncate">
                {spec}
              </span>
            ))}
          </div>
        ) : null}

        <div className="hairline-top mt-auto flex items-end justify-between gap-2 pt-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <div className="mono-num text-lg font-bold text-[var(--ink-primary)]">
                {prices.primary}
              </div>
              {firstAvailable?.compare_at_thb &&
              firstAvailable.compare_at_thb > firstAvailable.price_thb ? (
                <span className="mono-num text-xs text-[var(--ink-subtle)] line-through">
                  {formatDualPrice(
                    firstAvailable.compare_at_thb,
                    firstAvailable.compare_at_usd ?? firstAvailable.price_usd,
                    currency,
                    locale
                  ).primary}
                </span>
              ) : null}
            </div>
            <div className="mono-num text-xs text-[var(--ink-muted)]">
              {tCommon("approx")} {prices.secondary}
            </div>
            {installment.eligible ? (
              <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber-text)]">
                <CreditCard className="h-3 w-3 shrink-0" />
                <span>
                  {tPdp("installmentCardBadge", {
                    monthly: formatMoney(installment.lowestMonthlyThb, "THB", locale),
                  })}
                </span>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={!firstAvailable || firstAvailable.stock_status === "out_of_stock"}
            className={`${
              justAdded
                ? "btn min-h-[40px] px-3 text-xs border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]"
                : "btn-secondary min-h-[40px] px-3 text-xs"
            } shrink-0`}
            aria-label={tCommon("addToCart")}
          >
            {justAdded ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>{tCommon("addedToCart")}</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                <span>{tCommon("addToCart")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
