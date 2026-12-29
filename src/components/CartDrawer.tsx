"use client";

import React, { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { X, Plus, Minus, Trash2, ShoppingBag, Clock, ArrowRight } from "lucide-react";
import { useStore } from "./StoreProviders";
import { ProductVisual } from "./ProductVisual";
import { formatDualPrice } from "./types";
import { Link } from "./navigation";
import { resolveWholesaleUnitPrice } from "@/lib/pricing";
import { MAX_CART_QTY_PER_VARIANT } from "@/lib/payments/shipping";

export function CartDrawer() {
  const t = useTranslations("cart");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";
  const {
    cart,
    cartCount,
    currency,
    subtotalThb,
    subtotalUsd,
    updateQty,
    removeItem,
    cartOpen,
    setCartOpen,
  } = useStore();

  useEffect(() => {
    if (!cartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cartOpen, setCartOpen]);

  if (!cartOpen) return null;

  const subtotal = formatDualPrice(subtotalThb, subtotalUsd, currency, locale);
  const freeShipThreshold = currency === "THB" ? 2000 : 60;
  const currentSubtotal = currency === "THB" ? subtotalThb : subtotalUsd;
  const freeUnlocked = currentSubtotal >= freeShipThreshold;
  const thresholdFormatted =
    currency === "THB" ? "฿2,000" : "$60";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
    >
      <div
        className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
        onClick={() => setCartOpen(false)}
      />

      <aside className="surface-card relative flex h-full w-full max-w-md flex-col rounded-none border-l border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <div className="hairline-bottom flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[var(--accent-amber-text)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
              {t("title")}
            </h2>
            <span className="badge-spec mono-num">
              {t("itemCount", { count: cartCount })}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            className="btn-ghost min-h-[44px] min-w-[44px] px-2"
            aria-label={tCommon("close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <div className="surface-elevated mb-4 flex h-14 w-14 items-center justify-center rounded-2xl">
                <ShoppingBag className="h-6 w-6 text-[var(--ink-subtle)]" />
              </div>
              <h3 className="text-base font-semibold text-[var(--ink-primary)]">
                {t("emptyTitle")}
              </h3>
              <p className="thai-copy mt-2 max-w-xs text-sm text-[var(--ink-muted)]">
                {t("emptyDesc")}
              </p>
              <Link
                href="/products"
                onClick={() => setCartOpen(false)}
                className="btn-primary mt-6"
              >
                {t("exploreCta")}
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Pre-order reminder */}
              <div className="callout-amber flex items-start gap-2.5 text-xs">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-amber-text)]" />
                <p className="thai-copy text-[var(--ink-primary)]">
                  {t("preorderReminder")}
                </p>
              </div>

              <ul className="space-y-3">
                {cart.map((item) => {
                  const title = locale === "th" ? item.title_th : item.title_en;
                  const variantName =
                    locale === "th" ? item.variant_name_th : item.variant_name_en;
                  const thbUnit = resolveWholesaleUnitPrice({
                    qty: item.qty,
                    basePriceThb: item.price_thb,
                    basePriceUsd: item.price_usd,
                    tiers: item.tier_prices,
                    currency: "THB",
                  }).unitPrice;
                  const usdUnit = resolveWholesaleUnitPrice({
                    qty: item.qty,
                    basePriceThb: item.price_thb,
                    basePriceUsd: item.price_usd,
                    tiers: item.tier_prices,
                    currency: "USD",
                  }).unitPrice;
                  const minQty = Math.max(1, item.moq ?? 1);
                  const linePrices = formatDualPrice(
                    thbUnit * item.qty,
                    usdUnit * item.qty,
                    currency,
                    locale
                  );
                  return (
                    <li
                      key={item.variant_id}
                      className="surface-elevated flex gap-3 rounded-xl p-3"
                    >
                      <Link
                        href={`/products/${item.slug}?sku=${encodeURIComponent(item.sku)}`}
                        onClick={() => setCartOpen(false)}
                        className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border-hairline)]"
                      >
                        <ProductVisual
                          src={item.image_url}
                          alt={title}
                          category={item.category}
                          stampLabel={`${item.eta_min_days}–${item.eta_max_days}d`}
                        />
                      </Link>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/products/${item.slug}?sku=${encodeURIComponent(item.sku)}`}
                            onClick={() => setCartOpen(false)}
                            className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]"
                          >
                            {title}
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeItem(item.variant_id)}
                            className="rounded p-1 text-[var(--ink-subtle)] hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose-text)]"
                            aria-label={tCommon("remove")}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                          {variantName}
                        </p>
                        <p className="mono-num mt-0.5 text-[11px] text-[var(--ink-subtle)]">
                          {item.sku}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                            <button
                              type="button"
                              disabled={item.qty <= minQty}
                              onClick={() => updateQty(item.variant_id, item.qty - 1)}
                              className="flex h-8 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="mono-num min-w-[28px] text-center text-xs font-semibold">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              disabled={item.qty >= MAX_CART_QTY_PER_VARIANT}
                              onClick={() => updateQty(item.variant_id, item.qty + 1)}
                              className="flex h-8 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="text-right">
                            <div className="mono-num text-sm font-bold text-[var(--ink-primary)]">
                              {linePrices.primary}
                            </div>
                            <div className="mono-num text-[11px] text-[var(--ink-subtle)]">
                              {tCommon("approx")} {linePrices.secondary}
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        {cart.length > 0 ? (
          <div className="hairline-top space-y-3 bg-[var(--bg-subtle)] px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <p
              className={`text-xs ${
                freeUnlocked
                  ? "text-[var(--accent-emerald-text)]"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {freeUnlocked
                ? t("freeShippingUnlocked")
                : t("shippingNote", { threshold: thresholdFormatted })}
            </p>
            <div className="flex items-end justify-between">
              <span className="text-sm font-medium text-[var(--ink-muted)]">
                {t("subtotal")}
              </span>
              <div className="text-right">
                <div className="mono-num text-xl font-bold text-[var(--ink-primary)]">
                  {subtotal.primary}
                </div>
                <div className="mono-num text-xs text-[var(--ink-muted)]">
                  {tCommon("approx")} {subtotal.secondary}
                </div>
              </div>
            </div>
            <Link
              href="/checkout"
              onClick={() => setCartOpen(false)}
              className="btn-primary w-full"
            >
              <span>{t("checkoutCta")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
