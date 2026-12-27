"use client";

import React, { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Save,
  Tag,
  X,
} from "lucide-react";
import { PRODUCT_CATEGORIES } from "./types";
import { formatMoney } from "@/lib/pricing";
import type {
  ProductCategory,
  ProductLocalizedContent,
  ProductStatus,
  StockStatus,
} from "@/db/schema";

interface ReviewVariant {
  id: string;
  sku: string;
  supplier_sku_id?: string | null;
  source_variant_name?: string | null;
  name_th: string;
  name_en: string;
  source_price: number;
  source_currency: "CNY" | "USD";
  price_thb: number;
  price_usd: number;
  est_margin_pct: number;
  override_thb: number | null;
  override_usd: number | null;
  stock_status: StockStatus;
}

interface ReviewProduct {
  id: string;
  slug: string;
  category: ProductCategory;
  status: ProductStatus;
  source_platform: string;
  source_url: string;
  eta_min_days: number;
  eta_max_days: number;
  th_content: ProductLocalizedContent;
  en_content: ProductLocalizedContent;
  images: string[];
  video_url: string | null;
  variants: ReviewVariant[];
}

interface VariantEditState {
  id: string;
  name_th: string;
  name_en: string;
  stock_status: StockStatus;
  override_thb: string;
  override_usd: string;
}

interface Props {
  productId: string | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

type ReviewTab = "media" | "seo" | "variants";

export function AdminProductReviewModal({
  productId,
  onClose,
  onSaved,
}: Props) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<ReviewProduct | null>(null);
  const [activeTab, setActiveTab] = useState<ReviewTab>("media");
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [seoLang, setSeoLang] = useState<"th" | "en">("th");

  // Editable fields
  const [category, setCategory] = useState<ProductCategory>("mini-pc");
  const [etaMin, setEtaMin] = useState(7);
  const [etaMax, setEtaMax] = useState(15);
  const [thContent, setThContent] = useState<ProductLocalizedContent | null>(
    null
  );
  const [enContent, setEnContent] = useState<ProductLocalizedContent | null>(
    null
  );
  const [variantEdits, setVariantEdits] = useState<VariantEditState[]>([]);

  useEffect(() => {
    if (!productId) return;
    let active = true;

    const loadProduct = async () => {
      try {
        const res = await fetch(
          `/api/admin/products/${encodeURIComponent(productId)}`
        );
        const d = await res.json();
        if (!res.ok) throw new Error(d?.error || "Failed to load product");
        const p = d.product as ReviewProduct;
        if (!active) return;
        setProduct(p);
        setCategory(p.category);
        setEtaMin(p.eta_min_days);
        setEtaMax(p.eta_max_days);
        setThContent({
          title: p.th_content?.title ?? "",
          meta_title: p.th_content?.meta_title ?? "",
          meta_description: p.th_content?.meta_description ?? "",
          intro: p.th_content?.intro ?? "",
          bullets: p.th_content?.bullets ?? [],
          specs: p.th_content?.specs ?? {},
          target_audience: p.th_content?.target_audience ?? "",
          keywords: p.th_content?.keywords ?? [],
        });
        setEnContent({
          title: p.en_content?.title ?? "",
          meta_title: p.en_content?.meta_title ?? "",
          meta_description: p.en_content?.meta_description ?? "",
          intro: p.en_content?.intro ?? "",
          bullets: p.en_content?.bullets ?? [],
          specs: p.en_content?.specs ?? {},
          target_audience: p.en_content?.target_audience ?? "",
          keywords: p.en_content?.keywords ?? [],
        });
        setVariantEdits(
          (p.variants ?? []).map((v) => ({
            id: v.id,
            name_th: v.name_th,
            name_en: v.name_en,
            stock_status: v.stock_status,
            override_thb: v.override_thb != null ? String(v.override_thb) : "",
            override_usd: v.override_usd != null ? String(v.override_usd) : "",
          }))
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load product"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProduct();

    return () => {
      active = false;
    };
  }, [productId]);

  if (!productId) return null;

  const currentSeo = seoLang === "th" ? thContent : enContent;
  const setCurrentSeo = (updater: (prev: ProductLocalizedContent) => ProductLocalizedContent) => {
    if (seoLang === "th") {
      setThContent((prev) => (prev ? updater(prev) : prev));
    } else {
      setEnContent((prev) => (prev ? updater(prev) : prev));
    }
  };

  const handleSave = async (nextAction?: "publish" | "unpublish") => {
    if (!product || !thContent || !enContent) return;
    setSaving(true);
    setError(null);
    try {
      const variantsPayload = variantEdits.map((ve) => {
        const thbNum = ve.override_thb.trim() ? Number(ve.override_thb) : null;
        const usdNum = ve.override_usd.trim() ? Number(ve.override_usd) : null;
        return {
          id: ve.id,
          name_th: ve.name_th.trim(),
          name_en: ve.name_en.trim(),
          stock_status: ve.stock_status,
          override_thb:
            thbNum != null && Number.isFinite(thbNum) && thbNum > 0
              ? thbNum
              : null,
          override_usd:
            usdNum != null && Number.isFinite(usdNum) && usdNum > 0
              ? usdNum
              : null,
        };
      });

      const res = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(nextAction ? { action: nextAction } : {}),
            category,
            eta_min_days: Number(etaMin) || 7,
            eta_max_days: Number(etaMax) || 15,
            th_content: thContent,
            en_content: enContent,
            variants: variantsPayload,
          }),
        }
      );

      const d = await res.json();
      if (!res.ok) {
        const details = Array.isArray(d?.problems)
          ? ` (${d.problems.join(", ")})`
          : "";
        throw new Error((d?.error || "Save failed") + details);
      }

      setProduct(d.product);
      const msg =
        nextAction === "publish"
          ? t("reviewPublishedOk")
          : nextAction === "unpublish"
            ? t("reviewUnpublishedOk")
            : t("reviewSavedOk");
      await onSaved(msg);
      if (nextAction === "publish") {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSaving(false);
    }
  };

  const images = product?.images ?? [];
  const activeImage = images[selectedImageIdx] ?? images[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={t("reviewModalTitle")}
    >
      <div
        className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="surface-card relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] shadow-2xl">
        {/* Header */}
        <div className="hairline-bottom flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--ink-primary)] truncate">
                {t("reviewModalTitle")}
              </h2>
              {product ? (
                <span
                  className={
                    product.status === "published"
                      ? "badge-verified"
                      : product.status === "draft"
                        ? "badge-preorder"
                        : "badge-spec"
                  }
                >
                  {product.status}
                </span>
              ) : null}
            </div>
            {product ? (
              <div className="mono-num text-xs text-[var(--ink-subtle)] truncate">
                {product.id} • /{locale}/products/{product.slug}
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {product?.status === "published" ? (
              <a
                href={`/${locale}/products/${product.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary btn-sm"
              >
                <span>{t("reviewOpenLive")}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost min-h-[36px] min-w-[36px] px-2"
              aria-label={tCommon("close")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="hairline-bottom flex gap-2 overflow-x-auto bg-[var(--bg-subtle)] px-5 py-2.5">
          {(
            [
              {
                id: "media",
                label: `${t("reviewTabMedia")} (${images.length}${product?.video_url ? "+1" : ""})`,
                Icon: ImageIcon,
              },
              { id: "seo", label: t("reviewTabSeo"), Icon: Tag },
              {
                id: "variants",
                label: `${t("reviewTabVariants")} (${variantEdits.length})`,
                Icon: Layers,
              },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === id
                  ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{tCommon("loading")}</span>
            </div>
          ) : error && !product ? (
            <div className="callout-rose text-sm">{error}</div>
          ) : product && thContent && enContent ? (
            <>
              {error ? <div className="callout-rose text-xs">{error}</div> : null}

              {/* TAB 1: Media, Video & Source */}
              {activeTab === "media" ? (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] aspect-[4/3] flex items-center justify-center">
                      {activeImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeImage}
                          alt={thContent.title}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">
                          No images uploaded
                        </span>
                      )}
                    </div>
                    {images.length > 1 ? (
                      <div className="grid grid-cols-5 gap-2">
                        {images.map((img, idx) => (
                          <button
                            key={img}
                            type="button"
                            onClick={() => setSelectedImageIdx(idx)}
                            className={`overflow-hidden rounded-lg border aspect-[4/3] bg-[var(--bg-subtle)] ${
                              idx === selectedImageIdx
                                ? "border-[var(--accent-amber)] ring-1 ring-[var(--accent-amber)]"
                                : "border-[var(--border-hairline)] opacity-75 hover:opacity-100"
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img}
                              alt={`Preview ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    {product.video_url ? (
                      <div className="surface-elevated rounded-xl p-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                          <Film className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                          <span>{t("reviewVideoHeading")}</span>
                        </div>
                        <video
                          src={product.video_url}
                          controls
                          preload="metadata"
                          className="w-full max-h-56 rounded-lg bg-black"
                        />
                      </div>
                    ) : null}

                    {/* Internal Supplier Source Box */}
                    <div className="rounded-xl border border-[var(--accent-rose-border)]/70 bg-[var(--accent-rose-soft)] p-4 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-rose-text)]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>{t("reviewSourceHeading")}</span>
                      </div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        Platform:{" "}
                        <span className="mono-num font-semibold text-[var(--ink-primary)]">
                          {product.source_platform}
                        </span>
                      </div>
                      {product.source_url ? (
                        <a
                          href={product.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline break-all"
                        >
                          <span>{t("openSupplier")}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                      ) : null}
                    </div>

                    {/* Quick Preview Summary */}
                    <div className="surface-elevated rounded-xl p-4 space-y-2 text-xs">
                      <div className="font-semibold text-[var(--ink-primary)]">
                        {thContent.title}
                      </div>
                      <p className="thai-copy leading-relaxed text-[var(--ink-muted)]">
                        {thContent.intro}
                      </p>
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        <span className="badge-spec">{category}</span>
                        <span className="badge-preorder">
                          ETA {etaMin}–{etaMax}d
                        </span>
                        <span className="badge-spec">
                          {product.variants.length} SKUs
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* TAB 2: TH / EN SEO & Copy Editor */}
              {activeTab === "seo" && currentSeo ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="rev-cat" className="field-label">
                        {t("colCategory")}
                      </label>
                      <select
                        id="rev-cat"
                        value={category}
                        onChange={(e) =>
                          setCategory(e.target.value as ProductCategory)
                        }
                        className="field-input"
                      >
                        {PRODUCT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="rev-eta-min" className="field-label">
                        ETA Min (Days)
                      </label>
                      <input
                        id="rev-eta-min"
                        type="number"
                        min={1}
                        max={90}
                        value={etaMin}
                        onChange={(e) => setEtaMin(Number(e.target.value))}
                        className="field-input mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="rev-eta-max" className="field-label">
                        ETA Max (Days)
                      </label>
                      <input
                        id="rev-eta-max"
                        type="number"
                        min={1}
                        max={120}
                        value={etaMax}
                        onChange={(e) => setEtaMax(Number(e.target.value))}
                        className="field-input mono-num"
                      />
                    </div>
                  </div>

                  {/* Language Switcher */}
                  <div className="flex items-center gap-2">
                    {(["th", "en"] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setSeoLang(lang)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold uppercase ${
                          seoLang === lang
                            ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {lang === "th" ? "TH ภาษาไทย" : "EN English"}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label htmlFor="rev-title" className="field-label">
                        Product Title ({seoLang.toUpperCase()})
                      </label>
                      <input
                        id="rev-title"
                        value={currentSeo.title}
                        onChange={(e) =>
                          setCurrentSeo((prev) => ({
                            ...prev,
                            title: e.target.value,
                          }))
                        }
                        className="field-input"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <label htmlFor="rev-mtitle" className="field-label">
                            Meta Title ({seoLang.toUpperCase()})
                          </label>
                          <span
                            className={`mono-num text-[11px] ${
                              currentSeo.meta_title.length <= 60
                                ? "text-[var(--accent-emerald-text)]"
                                : "text-[var(--accent-amber-text)]"
                            }`}
                          >
                            {currentSeo.meta_title.length}/60
                          </span>
                        </div>
                        <input
                          id="rev-mtitle"
                          value={currentSeo.meta_title}
                          onChange={(e) =>
                            setCurrentSeo((prev) => ({
                              ...prev,
                              meta_title: e.target.value,
                            }))
                          }
                          className="field-input"
                        />
                      </div>
                      <div>
                        <label htmlFor="rev-aud" className="field-label">
                          Target Audience ({seoLang.toUpperCase()})
                        </label>
                        <input
                          id="rev-aud"
                          value={currentSeo.target_audience}
                          onChange={(e) =>
                            setCurrentSeo((prev) => ({
                              ...prev,
                              target_audience: e.target.value,
                            }))
                          }
                          className="field-input"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label htmlFor="rev-mdesc" className="field-label">
                          Meta Description ({seoLang.toUpperCase()})
                        </label>
                        <span
                          className={`mono-num text-[11px] ${
                            currentSeo.meta_description.length >= 130 &&
                            currentSeo.meta_description.length <= 165
                              ? "text-[var(--accent-emerald-text)]"
                              : "text-[var(--accent-amber-text)]"
                          }`}
                        >
                          {currentSeo.meta_description.length}/160
                        </span>
                      </div>
                      <textarea
                        id="rev-mdesc"
                        rows={2}
                        value={currentSeo.meta_description}
                        onChange={(e) =>
                          setCurrentSeo((prev) => ({
                            ...prev,
                            meta_description: e.target.value,
                          }))
                        }
                        className="field-input"
                      />
                    </div>

                    <div>
                      <label htmlFor="rev-intro" className="field-label">
                        Description / Intro ({seoLang.toUpperCase()})
                      </label>
                      <textarea
                        id="rev-intro"
                        rows={3}
                        value={currentSeo.intro}
                        onChange={(e) =>
                          setCurrentSeo((prev) => ({
                            ...prev,
                            intro: e.target.value,
                          }))
                        }
                        className="field-input"
                      />
                    </div>

                    <div>
                      <label htmlFor="rev-bullets" className="field-label">
                        Highlights / Bullets (1 per line)
                      </label>
                      <textarea
                        id="rev-bullets"
                        rows={5}
                        value={currentSeo.bullets.join("\n")}
                        onChange={(e) =>
                          setCurrentSeo((prev) => ({
                            ...prev,
                            bullets: e.target.value
                              .split("\n")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="field-input"
                      />
                    </div>

                    <div>
                      <label htmlFor="rev-kw" className="field-label">
                        SEO Keywords (comma-separated)
                      </label>
                      <input
                        id="rev-kw"
                        value={currentSeo.keywords.join(", ")}
                        onChange={(e) =>
                          setCurrentSeo((prev) => ({
                            ...prev,
                            keywords: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="field-input"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {/* TAB 3: Variants & Pricing Overrides */}
              {activeTab === "variants" ? (
                <div className="space-y-3">
                  <p className="thai-copy text-xs text-[var(--ink-muted)]">
                    {t("reviewVariantsHint")}
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)]">
                    <table className="w-full text-left text-xs">
                      <thead className="hairline-bottom bg-[var(--bg-subtle)] uppercase text-[var(--ink-subtle)]">
                        <tr>
                          <th className="px-3 py-2.5">SKU / Variant</th>
                          <th className="px-3 py-2.5">Source Cost</th>
                          <th className="px-3 py-2.5">Retail THB / USD</th>
                          <th className="px-3 py-2.5">Margin</th>
                          <th className="px-3 py-2.5">Override THB</th>
                          <th className="px-3 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {product.variants.map((v, idx) => {
                          const edit = variantEdits[idx];
                          if (!edit) return null;
                          return (
                            <tr key={v.id}>
                              <td className="px-3 py-2.5 min-w-[220px]">
                                <div className="mono-num text-[11px] font-semibold text-[var(--accent-cyan-text)]">
                                  {v.sku}
                                </div>
                                <input
                                  value={edit.name_th}
                                  onChange={(e) =>
                                    setVariantEdits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx
                                          ? { ...row, name_th: e.target.value }
                                          : row
                                      )
                                    )
                                  }
                                  className="field-input mt-1 py-1 text-xs"
                                  aria-label={`TH name ${v.sku}`}
                                />
                              </td>
                              <td className="mono-num px-3 py-2.5 whitespace-nowrap text-[var(--ink-muted)]">
                                {v.source_currency === "USD" ? "$" : "¥"}
                                {v.source_price.toLocaleString("en-US")}
                              </td>
                              <td className="mono-num px-3 py-2.5 whitespace-nowrap">
                                <div className="font-semibold text-[var(--ink-primary)]">
                                  {formatMoney(v.price_thb, "THB", locale)}
                                </div>
                                <div className="text-[11px] text-[var(--ink-subtle)]">
                                  {formatMoney(v.price_usd, "USD", locale)}
                                </div>
                              </td>
                              <td
                                className={`mono-num px-3 py-2.5 font-semibold whitespace-nowrap ${
                                  v.est_margin_pct >= 25
                                    ? "text-[var(--accent-emerald-text)]"
                                    : v.est_margin_pct >= 15
                                      ? "text-[var(--accent-amber-text)]"
                                      : "text-[var(--accent-rose-text)]"
                                }`}
                              >
                                {v.est_margin_pct.toFixed(1)}%
                              </td>
                              <td className="px-3 py-2.5 w-32">
                                <input
                                  type="number"
                                  min={0}
                                  placeholder="Auto"
                                  value={edit.override_thb}
                                  onChange={(e) =>
                                    setVariantEdits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx
                                          ? {
                                              ...row,
                                              override_thb: e.target.value,
                                            }
                                          : row
                                      )
                                    )
                                  }
                                  className="field-input mono-num py-1 text-xs"
                                  aria-label={`Override THB ${v.sku}`}
                                />
                              </td>
                              <td className="px-3 py-2.5 w-32">
                                <select
                                  value={edit.stock_status}
                                  onChange={(e) =>
                                    setVariantEdits((prev) =>
                                      prev.map((row, i) =>
                                        i === idx
                                          ? {
                                              ...row,
                                              stock_status: e.target
                                                .value as StockStatus,
                                            }
                                          : row
                                      )
                                    )
                                  }
                                  className="field-input py-1 text-xs"
                                  aria-label={`Stock status ${v.sku}`}
                                >
                                  <option value="available">available</option>
                                  <option value="preorder">preorder</option>
                                  <option value="out_of_stock">
                                    out_of_stock
                                  </option>
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        {/* Sticky Footer Actions */}
        {product ? (
          <div className="hairline-top flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-subtle)] px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost btn-sm"
            >
              {tCommon("close")}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="btn-secondary btn-sm"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{t("reviewSaveBtn")}</span>
              </button>
              {product.status !== "published" ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave("publish")}
                  className="btn-primary btn-sm"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>{t("reviewApprovePublishBtn")}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave("unpublish")}
                  className="btn-secondary btn-sm"
                >
                  <span>{t("actionUnpublish")}</span>
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
