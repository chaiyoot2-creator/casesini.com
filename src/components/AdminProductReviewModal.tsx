"use client";

import React, { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  Save,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PRODUCT_CATEGORIES } from "./types";
import { formatMoney } from "@/lib/pricing";
import {
  buildVariantThMarketCompare,
  suggestCompetitivePriceThb,
} from "@/lib/th-market";
import type {
  ProductCategory,
  ProductLocalizedContent,
  ProductStatus,
  ProductThMarketSummary,
  StockStatus,
  ThMarketCompareData,
  ThMarketCondition,
  ThMarketSourceType,
  ThMarketVerdict,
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
  th_market_compare?: ThMarketCompareData | null;
}

interface ReviewProduct {
  id: string;
  slug: string;
  category: ProductCategory;
  status: ProductStatus;
  source_platform: string;
  source_url: string;
  auto_price_sync?: boolean;
  last_price_synced_at?: string | null;
  th_market_status?: ThMarketVerdict;
  th_market_checked_at?: string | null;
  th_market_summary?: ProductThMarketSummary | null;
  eta_min_days: number;
  eta_max_days: number;
  th_content: ProductLocalizedContent;
  en_content: ProductLocalizedContent;
  images: string[];
  video_url: string | null;
  variants: ReviewVariant[];
}

interface CompListingDraft {
  source_name: string;
  source_type: ThMarketSourceType;
  price_thb: string;
  url: string;
  seller_note: string;
}

interface ThMarketPatchDraft {
  condition: ThMarketCondition;
  no_comparable: boolean;
  listings: CompListingDraft[];
  note: string;
}

interface VariantEditState {
  id: string;
  name_th: string;
  name_en: string;
  stock_status: StockStatus;
  override_thb: string;
  override_usd: string;
  th_market_dirty?: boolean;
  th_market_cleared?: boolean;
  th_market_patch?: ThMarketPatchDraft | null;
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
  const [autoPriceSync, setAutoPriceSync] = useState(true);
  const [etaMin, setEtaMin] = useState(7);
  const [etaMax, setEtaMax] = useState(15);
  const [thContent, setThContent] = useState<ProductLocalizedContent | null>(
    null
  );
  const [enContent, setEnContent] = useState<ProductLocalizedContent | null>(
    null
  );
  const [variantEdits, setVariantEdits] = useState<VariantEditState[]>([]);
  const [imagesState, setImagesState] = useState<string[]>([]);
  const [videoUrlState, setVideoUrlState] = useState<string | null>(null);
  const [seoFilenameHint, setSeoFilenameHint] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [editingCompIdx, setEditingCompIdx] = useState<number | null>(null);
  const [compDraft, setCompDraft] = useState<ThMarketPatchDraft | null>(null);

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
        setAutoPriceSync(p.auto_price_sync ?? true);
        setEtaMin(p.eta_min_days);
        setEtaMax(p.eta_max_days);
        setImagesState(p.images ?? []);
        setVideoUrlState(p.video_url ?? null);
        setSeoFilenameHint(`${p.slug}-${String((p.images?.length ?? 0) + 1).padStart(2, "0")}`);
        setThContent({
          title: p.th_content?.title ?? "",
          meta_title: p.th_content?.meta_title ?? "",
          meta_description: p.th_content?.meta_description ?? "",
          intro: p.th_content?.intro ?? "",
          bullets: p.th_content?.bullets ?? [],
          specs: p.th_content?.specs ?? {},
          target_audience: p.th_content?.target_audience ?? "",
          keywords: p.th_content?.keywords ?? [],
          image_alts: { ...(p.th_content?.image_alts ?? {}) },
          ...(p.th_content?.benchmarks ? { benchmarks: p.th_content.benchmarks } : {}),
          ...(p.th_content?.ai_profile ? { ai_profile: p.th_content.ai_profile } : {}),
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
          image_alts: { ...(p.en_content?.image_alts ?? {}) },
          ...(p.en_content?.benchmarks ? { benchmarks: p.en_content.benchmarks } : {}),
          ...(p.en_content?.ai_profile ? { ai_profile: p.en_content.ai_profile } : {}),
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

  const updateImageAlt = (lang: "th" | "en", url: string, altText: string) => {
    const setter = lang === "th" ? setThContent : setEnContent;
    setter((prev) => {
      if (!prev) return prev;
      const nextAlts = { ...(prev.image_alts ?? {}) };
      if (altText.trim()) {
        nextAlts[url] = altText;
      } else {
        delete nextAlts[url];
      }
      return { ...prev, image_alts: nextAlts };
    });
  };

  const handleUploadImageFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length || !product) return;

    setUploadingMedia(true);
    setError(null);
    try {
      const addedUrls: string[] = [];
      let counter = imagesState.length + 1;
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const hint =
          files.length === 1 && seoFilenameHint.trim()
            ? seoFilenameHint.trim()
            : `${product.slug}-${String(counter).padStart(2, "0")}`;
        fd.append("filename_hint", hint);

        const res = await fetch("/api/admin/media", {
          method: "POST",
          body: fd,
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d?.error || "Failed to upload image");
        addedUrls.push(d.url);
        counter += 1;
      }

      const nextImages = [...imagesState, ...addedUrls];
      setImagesState(nextImages);
      setSelectedImageIdx(nextImages.length - 1);
      setSeoFilenameHint(
        `${product.slug}-${String(nextImages.length + 1).padStart(2, "0")}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadImageFromUrl = async () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed || !product) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const hint =
        seoFilenameHint.trim() ||
        `${product.slug}-${String(imagesState.length + 1).padStart(2, "0")}`;
      const res = await fetch("/api/admin/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed, filename_hint: hint }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d?.error || "Failed to mirror image URL");
      const nextImages = [...imagesState, d.url];
      setImagesState(nextImages);
      setSelectedImageIdx(nextImages.length - 1);
      setImageUrlInput("");
      setSeoFilenameHint(
        `${product.slug}-${String(nextImages.length + 1).padStart(2, "0")}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to mirror image URL"
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadVideoFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !product) return;

    setUploadingMedia(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("filename_hint", `${product.slug}-demo`);
      const res = await fetch("/api/admin/media", {
        method: "POST",
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d?.error || "Failed to upload video");
      setVideoUrlState(d.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload video");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteImage = (idx: number) => {
    const targetUrl = imagesState[idx];
    const nextImages = imagesState.filter((_, i) => i !== idx);
    setImagesState(nextImages);
    setSelectedImageIdx((prev) =>
      nextImages.length === 0 ? 0 : Math.min(prev, nextImages.length - 1)
    );
    if (targetUrl) {
      updateImageAlt("th", targetUrl, "");
      updateImageAlt("en", targetUrl, "");
    }
  };

  const handleMoveImage = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= imagesState.length) return;
    const copy = [...imagesState];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setImagesState(copy);
    setSelectedImageIdx(target);
  };

  const handleSetCoverImage = (idx: number) => {
    if (idx <= 0 || idx >= imagesState.length) return;
    const copy = [...imagesState];
    const [moved] = copy.splice(idx, 1);
    copy.unshift(moved);
    setImagesState(copy);
    setSelectedImageIdx(0);
  };

  const openCompEditor = (idx: number) => {
    const v = product?.variants[idx];
    const edit = variantEdits[idx];
    if (!v || !edit) return;
    if (edit.th_market_patch) {
      setCompDraft({
        ...edit.th_market_patch,
        listings: edit.th_market_patch.listings.map((l) => ({ ...l })),
      });
    } else if (v.th_market_compare && !edit.th_market_cleared) {
      const c = v.th_market_compare;
      setCompDraft({
        condition: c.condition,
        no_comparable: c.status === "no_comparable",
        listings:
          c.listings.length > 0
            ? c.listings.map((l) => ({
                source_name: l.source_name,
                source_type: l.source_type,
                price_thb: String(l.price_thb),
                url: l.url ?? "",
                seller_note: l.seller_note ?? "",
              }))
            : [
                {
                  source_name: "",
                  source_type: "retail_web",
                  price_thb: "",
                  url: "",
                  seller_note: "",
                },
              ],
        note: c.note ?? "",
      });
    } else {
      setCompDraft({
        condition: product.category === "lab-outlet" ? "used" : "new",
        no_comparable: false,
        listings: [
          {
            source_name: "",
            source_type: "retail_web",
            price_thb: "",
            url: "",
            seller_note: "",
          },
        ],
        note: "",
      });
    }
    setEditingCompIdx(idx);
  };

  const applyCompDraft = () => {
    if (editingCompIdx == null || !compDraft) return;
    const validListings = compDraft.listings.filter(
      (l) => l.source_name.trim() && Number(l.price_thb) > 0
    );
    const normalized: ThMarketPatchDraft = {
      condition: compDraft.condition,
      no_comparable: compDraft.no_comparable || validListings.length === 0,
      listings: compDraft.no_comparable ? [] : validListings,
      note: compDraft.note.trim(),
    };
    setVariantEdits((prev) =>
      prev.map((row, i) =>
        i === editingCompIdx
          ? {
              ...row,
              th_market_dirty: true,
              th_market_cleared: false,
              th_market_patch: normalized,
            }
          : row
      )
    );
    setEditingCompIdx(null);
    setCompDraft(null);
  };

  const markVariantNoComp = (idx: number) => {
    const defaultCond: ThMarketCondition =
      product?.category === "lab-outlet" ? "used" : "new";
    setVariantEdits((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              th_market_dirty: true,
              th_market_cleared: false,
              th_market_patch: {
                condition:
                  row.th_market_patch?.condition ??
                  product?.variants[idx]?.th_market_compare?.condition ??
                  defaultCond,
                no_comparable: true,
                listings: [],
                note: row.th_market_patch?.note ?? "",
              },
            }
          : row
      )
    );
  };

  const clearVariantComp = (idx: number) => {
    setVariantEdits((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              th_market_dirty: true,
              th_market_cleared: true,
              th_market_patch: null,
            }
          : row
      )
    );
    if (editingCompIdx === idx) {
      setEditingCompIdx(null);
      setCompDraft(null);
    }
  };

  const getEffectiveVariantCompare = (
    v: ReviewVariant,
    edit: VariantEditState
  ): ThMarketCompareData | null => {
    const ovNum = edit.override_thb.trim() ? Number(edit.override_thb) : null;
    const ourPrice =
      ovNum != null && Number.isFinite(ovNum) && ovNum > 0
        ? ovNum
        : v.price_thb;
    if (edit.th_market_cleared) return null;
    if (edit.th_market_patch) {
      return buildVariantThMarketCompare({
        our_price_thb: ourPrice,
        condition: edit.th_market_patch.condition,
        no_comparable: edit.th_market_patch.no_comparable,
        listings: edit.th_market_patch.listings
          .filter((l) => l.source_name.trim() && Number(l.price_thb) > 0)
          .map((l) => ({
            source_name: l.source_name.trim(),
            source_type: l.source_type,
            price_thb: Number(l.price_thb),
            url: l.url.trim() || null,
            condition: edit.th_market_patch!.condition,
            seller_note: l.seller_note.trim() || null,
          })),
        note: edit.th_market_patch.note || null,
      });
    }
    if (!v.th_market_compare) return null;
    return buildVariantThMarketCompare({
      our_price_thb: ourPrice,
      condition: v.th_market_compare.condition,
      no_comparable: v.th_market_compare.status === "no_comparable",
      listings: v.th_market_compare.listings,
      searched_channels: v.th_market_compare.searched_channels,
      note: v.th_market_compare.note ?? null,
      checked_at: v.th_market_compare.checked_at,
    });
  };

  const handleHideAllOverpriced = () => {
    if (!product) return;
    setVariantEdits((prev) =>
      prev.map((row, i) => {
        const v = product.variants[i];
        if (!v) return row;
        const cmp = getEffectiveVariantCompare(v, row);
        if (cmp?.status === "more_expensive") {
          return { ...row, stock_status: "out_of_stock" };
        }
        return row;
      })
    );
    setActiveTab("variants");
  };

  const handleSave = async (
    nextAction?: "publish" | "unpublish" | "archive"
  ) => {
    if (!product || !thContent || !enContent) return;
    setSaving(true);
    setError(null);
    try {
      const variantsPayload = variantEdits.map((ve) => {
        const thbNum = ve.override_thb.trim() ? Number(ve.override_thb) : null;
        const usdNum = ve.override_usd.trim() ? Number(ve.override_usd) : null;
        const base: Record<string, unknown> = {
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
        if (ve.th_market_dirty) {
          if (ve.th_market_cleared || !ve.th_market_patch) {
            base.th_market_compare = null;
          } else {
            base.th_market_compare = {
              condition: ve.th_market_patch.condition,
              no_comparable: ve.th_market_patch.no_comparable,
              listings: ve.th_market_patch.listings
                .filter((l) => l.source_name.trim() && Number(l.price_thb) > 0)
                .map((l) => ({
                  source_name: l.source_name.trim(),
                  source_type: l.source_type,
                  price_thb: Number(l.price_thb),
                  url: l.url.trim() || null,
                  condition: ve.th_market_patch!.condition,
                  seller_note: l.seller_note.trim() || null,
                })),
              note: ve.th_market_patch.note || null,
            };
          }
        }
        return base;
      });

      const res = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(nextAction ? { action: nextAction } : {}),
            category,
            auto_price_sync: autoPriceSync,
            eta_min_days: Number(etaMin) || 7,
            eta_max_days: Number(etaMax) || 15,
            th_content: thContent,
            en_content: enContent,
            images: imagesState,
            video_url: videoUrlState,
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

      const savedProduct = d.product as ReviewProduct;
      setProduct(savedProduct);
      setVariantEdits(
        (savedProduct.variants ?? []).map((v) => ({
          id: v.id,
          name_th: v.name_th,
          name_en: v.name_en,
          stock_status: v.stock_status,
          override_thb: v.override_thb != null ? String(v.override_thb) : "",
          override_usd: v.override_usd != null ? String(v.override_usd) : "",
        }))
      );
      setEditingCompIdx(null);
      setCompDraft(null);
      const msg =
        nextAction === "publish"
          ? t("reviewPublishedOk")
          : nextAction === "unpublish"
            ? t("reviewUnpublishedOk")
            : nextAction === "archive"
              ? t("reviewArchivedOk")
              : t("reviewSavedOk");
      await onSaved(msg);
      if (nextAction === "publish" || nextAction === "archive") {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSaving(false);
    }
  };

  const images = imagesState;
  const activeImage = images[selectedImageIdx] ?? images[0] ?? null;
  const safeSelectedIdx =
    images.length === 0 ? 0 : Math.min(selectedImageIdx, images.length - 1);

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

        {/* TH Market Decision Banner */}
        {product && product.th_market_status && product.th_market_status !== "unchecked" ? (
          <div className="hairline-bottom px-5 py-3">
            {product.th_market_status === "more_expensive" ? (
              <div className="callout-rose flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">
                      {t("thMarketBannerMoreExpensiveTitle", {
                        count:
                          product.th_market_summary?.more_expensive_count ?? 1,
                      })}
                    </div>
                    <div className="opacity-90">
                      {t("thMarketBannerMoreExpensiveDesc", {
                        delta:
                          product.th_market_summary?.worst_delta_pct != null
                            ? `+${product.th_market_summary.worst_delta_pct.toFixed(1)}%${
                                product.th_market_summary.worst_delta_thb !=
                                null
                                  ? ` (+฿${product.th_market_summary.worst_delta_thb.toLocaleString("en-US")})`
                                  : ""
                              }`
                            : "—",
                      })}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("variants")}
                    className="btn-secondary btn-sm text-[11px]"
                  >
                    {t("thMarketJumpToVariants")}
                  </button>
                  <button
                    type="button"
                    onClick={handleHideAllOverpriced}
                    className="btn-secondary btn-sm text-[11px]"
                  >
                    {t("thMarketHideAllOverpriced")}
                  </button>
                </div>
              </div>
            ) : product.th_market_status === "no_comparable" ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-cyan-text)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <div>
                  <span className="font-semibold">
                    {t("thMarketBannerNoCompTitle")}
                  </span>{" "}
                  <span className="opacity-90">
                    — {t("thMarketBannerNoCompDesc")}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-emerald-text)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <div>
                  <span className="font-semibold">
                    {t("thMarketBannerCheaperTitle")}
                  </span>{" "}
                  <span className="opacity-90">
                    — {t("thMarketBannerCheaperDesc")}
                    {product.th_market_summary?.th_min_thb != null
                      ? ` (${t("thMarketVsMin")} ฿${product.th_market_summary.th_min_thb.toLocaleString("en-US")})`
                      : ""}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {/* Sub-tabs */}
        <div className="hairline-bottom flex gap-2 overflow-x-auto bg-[var(--bg-subtle)] px-5 py-2.5">
          {(
            [
              {
                id: "media",
                label: `${t("reviewTabMedia")} (${images.length}${videoUrlState ? "+1" : ""})`,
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

              {/* TAB 1: Media, Video, Alt Text & SEO Filename Manager */}
              {activeTab === "media" ? (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    {/* Active Image Preview */}
                    <div className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] aspect-[4/3] flex items-center justify-center relative">
                      {activeImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeImage}
                          alt={
                            thContent.image_alts?.[activeImage] ||
                            thContent.title
                          }
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">
                          {t("reviewNoImages")}
                        </span>
                      )}
                      {activeImage && safeSelectedIdx === 0 ? (
                        <span className="badge-verified absolute top-2.5 left-2.5">
                          <Star className="h-3 w-3" />
                          {t("reviewCoverBadge")}
                        </span>
                      ) : null}
                    </div>

                    {/* Selected Image Actions & SEO Alt Text */}
                    {activeImage ? (
                      <div className="surface-elevated rounded-xl border border-[var(--border-hairline)] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <code className="mono-num truncate text-[11px] text-[var(--accent-cyan-text)] max-w-[280px] sm:max-w-[360px]">
                            {activeImage}
                          </code>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {safeSelectedIdx > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSetCoverImage(safeSelectedIdx)
                                }
                                className="btn-secondary btn-sm px-2 text-xs"
                              >
                                <Star className="h-3 w-3" />
                                <span>{t("reviewSetCover")}</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={safeSelectedIdx === 0}
                              onClick={() =>
                                handleMoveImage(safeSelectedIdx, -1)
                              }
                              className="btn-ghost btn-sm px-2"
                              aria-label="Move image left"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={safeSelectedIdx >= images.length - 1}
                              onClick={() =>
                                handleMoveImage(safeSelectedIdx, 1)
                              }
                              className="btn-ghost btn-sm px-2"
                              aria-label="Move image right"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteImage(safeSelectedIdx)}
                              className="btn-ghost btn-sm px-2 text-[var(--accent-rose-text)] hover:bg-[var(--accent-rose-soft)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t("reviewDeleteImage")}</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="img-alt-th"
                              className="field-label text-[11px]"
                            >
                              {t("reviewAltThLabel")}
                            </label>
                            <input
                              id="img-alt-th"
                              value={thContent.image_alts?.[activeImage] ?? ""}
                              onChange={(e) =>
                                updateImageAlt("th", activeImage, e.target.value)
                              }
                              placeholder={thContent.title}
                              className="field-input py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="img-alt-en"
                              className="field-label text-[11px]"
                            >
                              {t("reviewAltEnLabel")}
                            </label>
                            <input
                              id="img-alt-en"
                              value={enContent.image_alts?.[activeImage] ?? ""}
                              onChange={(e) =>
                                updateImageAlt("en", activeImage, e.target.value)
                              }
                              placeholder={enContent.title}
                              className="field-input py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* Thumbnail Strip */}
                    {images.length > 0 ? (
                      <div className="grid grid-cols-5 gap-2">
                        {images.map((img, idx) => (
                          <div key={`${img}-${idx}`} className="relative group">
                            <button
                              type="button"
                              onClick={() => setSelectedImageIdx(idx)}
                              className={`w-full overflow-hidden rounded-lg border aspect-[4/3] bg-[var(--bg-subtle)] ${
                                idx === safeSelectedIdx
                                  ? "border-[var(--accent-amber)] ring-1 ring-[var(--accent-amber)]"
                                  : "border-[var(--border-hairline)] opacity-80 hover:opacity-100"
                              }`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img}
                                alt={
                                  thContent.image_alts?.[img] ||
                                  `Preview ${idx + 1}`
                                }
                                className="h-full w-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteImage(idx)}
                              className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white opacity-0 transition-opacity group-hover:opacity-100"
                              aria-label={`${t("reviewDeleteImage")} ${idx + 1}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {/* Add Image Box (Upload File or Mirror URL with SEO Filename) */}
                    <div className="surface-elevated rounded-xl border border-[var(--border-strong)] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--ink-primary)]">
                          {t("reviewAddImageHeading")}
                        </span>
                        <span className="mono-num text-[11px] text-[var(--ink-subtle)]">
                          JPG / PNG / WebP / AVIF (≤10MB)
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="seo-filename-hint"
                          className="field-label text-[11px]"
                        >
                          {t("reviewSeoFilenameLabel")}
                        </label>
                        <input
                          id="seo-filename-hint"
                          value={seoFilenameHint}
                          onChange={(e) => setSeoFilenameHint(e.target.value)}
                          placeholder={`${product.slug}-06-angle`}
                          className="field-input mono-num py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="btn-primary btn-sm cursor-pointer">
                          {uploadingMedia ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>{t("reviewUploadFileBtn")}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            multiple
                            disabled={uploadingMedia}
                            onChange={(e) => void handleUploadImageFile(e)}
                            className="sr-only"
                          />
                        </label>

                        <div className="flex flex-1 min-w-[200px] items-center gap-1.5">
                          <input
                            type="url"
                            value={imageUrlInput}
                            onChange={(e) => setImageUrlInput(e.target.value)}
                            placeholder="https://... (URL รูปภาพ)"
                            className="field-input py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={uploadingMedia || !imageUrlInput.trim()}
                            onClick={() => void handleUploadImageFromUrl()}
                            className="btn-secondary btn-sm shrink-0"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            <span>{t("reviewAddUrlBtn")}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    {/* Video Player + Upload / Remove */}
                    <div className="surface-elevated rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                          <Film className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
                          <span>{t("reviewVideoHeading")}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="btn-secondary btn-sm cursor-pointer px-2 text-xs">
                            <Upload className="h-3 w-3" />
                            <span>{t("reviewUploadVideoBtn")}</span>
                            <input
                              type="file"
                              accept="video/mp4,video/webm"
                              disabled={uploadingMedia}
                              onChange={(e) => void handleUploadVideoFile(e)}
                              className="sr-only"
                            />
                          </label>
                          {videoUrlState ? (
                            <button
                              type="button"
                              onClick={() => setVideoUrlState(null)}
                              className="btn-ghost btn-sm px-2 text-xs text-[var(--accent-rose-text)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      {videoUrlState ? (
                        <video
                          src={videoUrlState}
                          controls
                          preload="metadata"
                          className="w-full max-h-56 rounded-lg bg-black"
                        />
                      ) : (
                        <p className="text-xs text-[var(--ink-subtle)]">
                          {t("reviewNoVideo")}
                        </p>
                      )}
                    </div>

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

                      <div className="pt-2 mt-2 border-t border-[var(--accent-rose-border)]/40 space-y-1.5">
                        <label
                          htmlFor="rev-auto-price-sync"
                          className="flex items-start gap-2.5 cursor-pointer text-xs text-[var(--ink-primary)]"
                        >
                          <input
                            id="rev-auto-price-sync"
                            type="checkbox"
                            checked={autoPriceSync}
                            onChange={(e) => setAutoPriceSync(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-emerald)]"
                          />
                          <span className="font-medium leading-snug">
                            {t("reviewAutoSyncLabel")}
                          </span>
                        </label>
                        <p className="pl-6.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                          {t("reviewAutoSyncHint")}
                        </p>
                      </div>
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="thai-copy text-xs text-[var(--ink-muted)]">
                      {t("reviewVariantsHint")}
                    </p>
                    {product.variants.some((v, i) => {
                      const e = variantEdits[i];
                      return (
                        e &&
                        e.stock_status !== "out_of_stock" &&
                        getEffectiveVariantCompare(v, e)?.status ===
                          "more_expensive"
                      );
                    }) ? (
                      <button
                        type="button"
                        onClick={handleHideAllOverpriced}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent-rose-text)] hover:opacity-90"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>{t("thMarketHideAllOverpriced")}</span>
                      </button>
                    ) : null}
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)]">
                    <table className="w-full text-left text-xs">
                      <thead className="hairline-bottom bg-[var(--bg-subtle)] uppercase text-[var(--ink-subtle)]">
                        <tr>
                          <th className="px-3 py-2.5">SKU / Variant</th>
                          <th className="px-3 py-2.5">Source Cost</th>
                          <th className="px-3 py-2.5">Retail THB / USD</th>
                          <th className="px-3 py-2.5">{t("colThMarket")}</th>
                          <th className="px-3 py-2.5">Margin</th>
                          <th className="px-3 py-2.5">Override THB</th>
                          <th className="px-3 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {product.variants.map((v, idx) => {
                          const edit = variantEdits[idx];
                          if (!edit) return null;
                          const effCmp = getEffectiveVariantCompare(v, edit);
                          const isEditingThis = editingCompIdx === idx;
                          return (
                            <React.Fragment key={v.id}>
                              <tr>
                                <td className="px-3 py-2.5 min-w-[200px]">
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
                                <td className="px-3 py-2.5 min-w-[220px]">
                                  {!effCmp ? (
                                    <div className="space-y-1.5">
                                      <span className="badge-spec text-[10px] text-[var(--ink-subtle)]">
                                        {t("thMarketUnchecked")}
                                      </span>
                                      <div className="flex flex-wrap gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openCompEditor(idx)}
                                          className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-cyan-border)]"
                                        >
                                          {t("thMarketAddComp")}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => markVariantNoComp(idx)}
                                          className="rounded border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-cyan-text)] hover:opacity-90"
                                        >
                                          {t("thMarketMarkNoComp")}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                                          {effCmp.condition === "used"
                                            ? t("thMarketConditionUsed")
                                            : t("thMarketConditionNew")}
                                        </span>
                                        {effCmp.status === "more_expensive" ? (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose-text)] mono-num">
                                            {t("thMarketMoreExpensive")}{" "}
                                            {effCmp.delta_pct != null
                                              ? `+${effCmp.delta_pct.toFixed(1)}%`
                                              : ""}
                                          </span>
                                        ) : effCmp.status === "cheaper" ? (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-text)] mono-num">
                                            {t("thMarketCheaper")}{" "}
                                            {effCmp.delta_pct != null
                                              ? `${effCmp.delta_pct.toFixed(1)}%`
                                              : ""}
                                          </span>
                                        ) : effCmp.status === "competitive" ? (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-cyan-text)] mono-num">
                                            {t("thMarketCompetitive")}
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-cyan-text)]">
                                            {t("thMarketNoComparable")}
                                          </span>
                                        )}
                                      </div>

                                      {effCmp.th_min_thb != null ? (
                                        <div className="mono-num text-[10px] text-[var(--ink-muted)]">
                                          {t("thMarketRangeLabel")}: ฿
                                          {effCmp.th_min_thb.toLocaleString(
                                            "en-US"
                                          )}
                                          {effCmp.th_max_thb != null &&
                                          effCmp.th_max_thb !==
                                            effCmp.th_min_thb
                                            ? `–฿${effCmp.th_max_thb.toLocaleString("en-US")}`
                                            : ""}
                                          {effCmp.delta_thb != null
                                            ? ` (${effCmp.delta_thb > 0 ? "+" : ""}฿${effCmp.delta_thb.toLocaleString("en-US")})`
                                            : ""}
                                        </div>
                                      ) : null}

                                      {effCmp.listings.length > 0 ? (
                                        <div className="space-y-0.5">
                                          {effCmp.listings
                                            .slice(0, 3)
                                            .map((l, li) => (
                                              <div
                                                key={`${v.id}-l-${li}`}
                                                className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--ink-subtle)]"
                                              >
                                                <span className="uppercase font-semibold">
                                                  {l.source_type === "social"
                                                    ? "Social"
                                                    : l.source_type ===
                                                        "ecommerce"
                                                      ? "E-com"
                                                      : "Web"}
                                                </span>
                                                {l.url ? (
                                                  <a
                                                    href={l.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-0.5 text-[var(--accent-cyan-text)] hover:underline"
                                                  >
                                                    <span>{l.source_name}</span>
                                                    <ExternalLink className="h-2.5 w-2.5" />
                                                  </a>
                                                ) : (
                                                  <span>{l.source_name}</span>
                                                )}
                                                <span className="mono-num font-semibold text-[var(--ink-primary)]">
                                                  ฿
                                                  {l.price_thb.toLocaleString(
                                                    "en-US"
                                                  )}
                                                </span>
                                              </div>
                                            ))}
                                        </div>
                                      ) : null}

                                      <div className="flex flex-wrap gap-1 pt-0.5">
                                        {effCmp.status === "more_expensive" &&
                                        effCmp.th_min_thb != null ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const suggested =
                                                  suggestCompetitivePriceThb(
                                                    effCmp.th_min_thb!
                                                  );
                                                setVariantEdits((prev) =>
                                                  prev.map((row, i) =>
                                                    i === idx
                                                      ? {
                                                          ...row,
                                                          override_thb:
                                                            String(suggested),
                                                        }
                                                      : row
                                                  )
                                                );
                                              }}
                                              className="rounded border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-amber-text)] hover:opacity-90"
                                            >
                                              {t("thMarketMatchThPrice")}
                                            </button>
                                            {edit.stock_status !==
                                            "out_of_stock" ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setVariantEdits((prev) =>
                                                    prev.map((row, i) =>
                                                      i === idx
                                                        ? {
                                                            ...row,
                                                            stock_status:
                                                              "out_of_stock",
                                                          }
                                                        : row
                                                    )
                                                  )
                                                }
                                                className="rounded border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose-text)] hover:opacity-90"
                                              >
                                                {t("thMarketHideSku")}
                                              </button>
                                            ) : null}
                                          </>
                                        ) : null}
                                        <button
                                          type="button"
                                          onClick={() => openCompEditor(idx)}
                                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                        >
                                          {t("thMarketEditComp")}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => clearVariantComp(idx)}
                                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--ink-subtle)] hover:text-[var(--accent-rose-text)]"
                                        >
                                          {t("thMarketClearComp")}
                                        </button>
                                      </div>
                                    </div>
                                  )}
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
                                <td className="px-3 py-2.5 w-28">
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
                              {isEditingThis && compDraft ? (
                                <tr className="bg-[var(--bg-subtle)]/80">
                                  <td colSpan={7} className="px-4 py-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center gap-3 text-xs">
                                      <select
                                        value={compDraft.condition}
                                        onChange={(e) =>
                                          setCompDraft({
                                            ...compDraft,
                                            condition: e.target
                                              .value as ThMarketCondition,
                                          })
                                        }
                                        className="field-input w-auto py-1 text-xs"
                                      >
                                        <option value="new">
                                          {t("thMarketConditionNew")}
                                        </option>
                                        <option value="used">
                                          {t("thMarketConditionUsed")}
                                        </option>
                                      </select>
                                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[var(--accent-cyan-text)]">
                                        <input
                                          type="checkbox"
                                          checked={compDraft.no_comparable}
                                          onChange={(e) =>
                                            setCompDraft({
                                              ...compDraft,
                                              no_comparable: e.target.checked,
                                            })
                                          }
                                          className="h-4 w-4 accent-[var(--accent-cyan)]"
                                        />
                                        <span>{t("thMarketMarkNoComp")}</span>
                                      </label>
                                    </div>

                                    {!compDraft.no_comparable ? (
                                      <div className="space-y-2">
                                        {compDraft.listings.map((row, ri) => (
                                          <div
                                            key={ri}
                                            className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                                          >
                                            <input
                                              placeholder={t(
                                                "thMarketSourceName"
                                              )}
                                              value={row.source_name}
                                              onChange={(e) =>
                                                setCompDraft({
                                                  ...compDraft,
                                                  listings:
                                                    compDraft.listings.map(
                                                      (x, xi) =>
                                                        xi === ri
                                                          ? {
                                                              ...x,
                                                              source_name:
                                                                e.target.value,
                                                            }
                                                          : x
                                                    ),
                                                })
                                              }
                                              className="field-input py-1 text-xs sm:col-span-3"
                                            />
                                            <select
                                              aria-label={t(
                                                "thMarketSourceType"
                                              )}
                                              value={row.source_type}
                                              onChange={(e) =>
                                                setCompDraft({
                                                  ...compDraft,
                                                  listings:
                                                    compDraft.listings.map(
                                                      (x, xi) =>
                                                        xi === ri
                                                          ? {
                                                              ...x,
                                                              source_type: e
                                                                .target
                                                                .value as ThMarketSourceType,
                                                            }
                                                          : x
                                                    ),
                                                })
                                              }
                                              className="field-input py-1 text-xs sm:col-span-2"
                                            >
                                              <option value="retail_web">
                                                retail_web
                                              </option>
                                              <option value="ecommerce">
                                                ecommerce
                                              </option>
                                              <option value="social">
                                                social
                                              </option>
                                              <option value="other">
                                                other
                                              </option>
                                            </select>
                                            <input
                                              type="number"
                                              min={1}
                                              placeholder={t(
                                                "thMarketPriceThb"
                                              )}
                                              value={row.price_thb}
                                              onChange={(e) =>
                                                setCompDraft({
                                                  ...compDraft,
                                                  listings:
                                                    compDraft.listings.map(
                                                      (x, xi) =>
                                                        xi === ri
                                                          ? {
                                                              ...x,
                                                              price_thb:
                                                                e.target.value,
                                                            }
                                                          : x
                                                    ),
                                                })
                                              }
                                              className="field-input mono-num py-1 text-xs sm:col-span-2"
                                            />
                                            <input
                                              placeholder={t("thMarketUrl")}
                                              value={row.url}
                                              onChange={(e) =>
                                                setCompDraft({
                                                  ...compDraft,
                                                  listings:
                                                    compDraft.listings.map(
                                                      (x, xi) =>
                                                        xi === ri
                                                          ? {
                                                              ...x,
                                                              url: e.target
                                                                .value,
                                                            }
                                                          : x
                                                    ),
                                                })
                                              }
                                              className="field-input py-1 text-xs sm:col-span-4"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setCompDraft({
                                                  ...compDraft,
                                                  listings:
                                                    compDraft.listings.filter(
                                                      (_, xi) => xi !== ri
                                                    ),
                                                })
                                              }
                                              className="btn-ghost btn-sm px-2 text-[var(--accent-rose-text)] sm:col-span-1"
                                              aria-label="Remove listing"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        ))}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCompDraft({
                                              ...compDraft,
                                              listings: [
                                                ...compDraft.listings,
                                                {
                                                  source_name: "",
                                                  source_type: "retail_web",
                                                  price_thb: "",
                                                  url: "",
                                                  seller_note: "",
                                                },
                                              ],
                                            })
                                          }
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-cyan-text)] hover:underline"
                                        >
                                          <Plus className="h-3 w-3" />
                                          <span>{t("thMarketAddRow")}</span>
                                        </button>
                                      </div>
                                    ) : null}

                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <input
                                        placeholder={t("thMarketNote")}
                                        value={compDraft.note}
                                        onChange={(e) =>
                                          setCompDraft({
                                            ...compDraft,
                                            note: e.target.value,
                                          })
                                        }
                                        className="field-input max-w-md py-1 text-xs"
                                      />
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingCompIdx(null);
                                            setCompDraft(null);
                                          }}
                                          className="btn-ghost btn-sm text-xs"
                                        >
                                          {t("thMarketCancelEdit")}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={applyCompDraft}
                                          className="btn-primary btn-sm text-xs"
                                        >
                                          {t("thMarketApplyEdit")}
                                        </button>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              ) : null}
                            </React.Fragment>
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
              {product.status !== "archived" ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave("archive")}
                  className="btn-ghost btn-sm text-[var(--accent-rose-text)]"
                >
                  <span>{t("thMarketArchiveBtn")}</span>
                </button>
              ) : null}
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
