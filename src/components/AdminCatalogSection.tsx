"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { formatMoney } from "@/lib/pricing";
import { PRODUCT_CATEGORIES } from "./types";
import type {
  ProductCategory,
  ProductStatus,
  ProductThMarketSummary,
  ThMarketVerdict,
} from "@/db/schema";

interface CatalogProductRow {
  id: string;
  slug: string;
  category: ProductCategory;
  status: ProductStatus;
  source_platform: string;
  auto_price_sync: boolean;
  last_price_synced_at?: string | null;
  th_market_status?: ThMarketVerdict;
  th_market_checked_at?: string | null;
  th_market_summary?: ProductThMarketSummary | null;
  eta_min_days: number;
  eta_max_days: number;
  th_content?: { title: string };
  en_content?: { title: string };
  variant_count: number;
  min_price_thb: number;
  max_price_thb: number;
  avg_margin_pct: number;
}

interface PaginationState {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_prev: boolean;
  has_next: boolean;
}

interface SummaryState {
  total: number;
  published: number;
  draft: number;
  archived: number;
  sync_enabled: number;
  sync_locked: number;
  th_more_expensive: number;
  th_cheaper: number;
  th_competitive: number;
  th_no_comparable: number;
  th_unchecked: number;
}

interface BulkPreviewRow {
  product_id: string;
  slug: string;
  title_th: string;
  title_en: string;
  old_status: ProductStatus;
  new_status: ProductStatus;
  old_category: ProductCategory;
  new_category: ProductCategory;
  old_auto_price_sync: boolean;
  new_auto_price_sync: boolean;
  old_eta: string;
  new_eta: string;
  old_min_thb: number;
  new_min_thb: number;
  old_avg_margin_pct: number;
  new_avg_margin_pct: number;
  changed_fields: string[];
}

interface BulkSkippedRow {
  product_id: string;
  slug: string;
  reason: string;
}

interface BulkPreviewResponse {
  ok: boolean;
  applied: boolean;
  matched_count: number;
  affected_count: number;
  unchanged_count: number;
  skipped_count: number;
  skipped: BulkSkippedRow[];
  previews: BulkPreviewRow[];
}

interface Props {
  locale: "th" | "en";
  refreshKey: number;
  onReviewProduct: (id: string) => void;
  onProductStatus: (id: string, status: ProductStatus) => Promise<void>;
  onToggleAutoSync: (id: string, nextValue: boolean) => Promise<void>;
  onBulkApplied: (message: string) => Promise<void>;
  onToast: (message: string, tone?: "success" | "error") => void;
}

const PLATFORMS = ["taobao", "tmall", "1688", "alibaba", "manual"] as const;

export function AdminCatalogSection({
  locale,
  refreshKey,
  onReviewProduct,
  onProductStatus,
  onToggleAutoSync,
  onBulkApplied,
  onToast,
}: Props) {
  const t = useTranslations("admin");

  // Query & filter state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [syncFilter, setSyncFilter] = useState<string>("");
  const [platformFilter, setPlatformFilter] = useState<string>("");
  const [thMarketFilter, setThMarketFilter] = useState<string>("");
  const [sortBy, setSortBy] = useState<string>("updated_desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Data state
  const [rows, setRows] = useState<CatalogProductRow[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    page: 1,
    page_size: 25,
    total: 0,
    total_pages: 1,
    has_prev: false,
    has_next: false,
  });
  const [summary, setSummary] = useState<SummaryState>({
    total: 0,
    published: 0,
    draft: 0,
    archived: 0,
    sync_enabled: 0,
    sync_locked: 0,
    th_more_expensive: 0,
    th_cheaper: 0,
    th_competitive: 0,
    th_no_comparable: 0,
    th_unchecked: 0,
  });
  const [loading, setLoading] = useState(true);
  const [localRefresh, setLocalRefresh] = useState(0);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());

  // Bulk operation form state
  const [bulkCategory, setBulkCategory] = useState<string>("");
  const [bulkRecalcPricing, setBulkRecalcPricing] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<string>("");
  const [bulkAutoSync, setBulkAutoSync] = useState<string>("");
  const [bulkEtaMin, setBulkEtaMin] = useState<string>("");
  const [bulkEtaMax, setBulkEtaMax] = useState<string>("");
  const [bulkWorking, setBulkWorking] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<BulkPreviewResponse | null>(
    null
  );

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelectAllMatching(false);
    setExcludedIds(new Set());
    setBulkPreview(null);
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedQuery((prev) => {
        if (prev !== next) {
          setPage(1);
          clearSelection();
        }
        return next;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, clearSelection]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("page_size", String(pageSize));
    params.set("sort", sortBy);
    if (debouncedQuery) params.set("query", debouncedQuery);
    if (statusFilter) params.set("status", statusFilter);
    if (categoryFilter) params.set("category", categoryFilter);
    if (syncFilter) params.set("auto_price_sync", syncFilter);
    if (platformFilter) params.set("platform", platformFilter);
    if (thMarketFilter) params.set("th_market_status", thMarketFilter);

    const load = async () => {
      try {
        const res = await fetch(`/api/admin/products?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to fetch catalog");
        const data = await res.json();
        if (!active) return;
        setRows(Array.isArray(data.products) ? data.products : []);
        if (data.pagination) setPagination(data.pagination);
        if (data.summary) setSummary(data.summary);
      } catch {
        if (active) onToast(t("catalogLoadError"), "error");
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [
    page,
    pageSize,
    sortBy,
    debouncedQuery,
    statusFilter,
    categoryFilter,
    syncFilter,
    platformFilter,
    thMarketFilter,
    refreshKey,
    localRefresh,
    onToast,
    t,
  ]);

  const isRowSelected = (id: string) =>
    selectAllMatching ? !excludedIds.has(id) : selectedIds.has(id);

  const selectedCount = selectAllMatching
    ? Math.max(0, pagination.total - excludedIds.size)
    : selectedIds.size;

  const allOnPageSelected =
    rows.length > 0 && rows.every((r) => isRowSelected(r.id));

  const handleToggleAllOnPage = () => {
    setBulkPreview(null);
    if (allOnPageSelected) {
      if (selectAllMatching) {
        const nextExcluded = new Set(excludedIds);
        for (const r of rows) nextExcluded.add(r.id);
        setExcludedIds(nextExcluded);
      } else {
        const next = new Set(selectedIds);
        for (const r of rows) next.delete(r.id);
        setSelectedIds(next);
      }
    } else {
      if (selectAllMatching) {
        const nextExcluded = new Set(excludedIds);
        for (const r of rows) nextExcluded.delete(r.id);
        setExcludedIds(nextExcluded);
      } else {
        const next = new Set(selectedIds);
        for (const r of rows) next.add(r.id);
        setSelectedIds(next);
      }
    }
  };

  const handleToggleRow = (id: string) => {
    setBulkPreview(null);
    if (selectAllMatching) {
      const next = new Set(excludedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setExcludedIds(next);
    } else {
      const next = new Set(selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setSelectedIds(next);
    }
  };

  const hasAnyFilter = Boolean(
    debouncedQuery ||
      statusFilter ||
      categoryFilter ||
      syncFilter ||
      platformFilter ||
      thMarketFilter
  );

  const resetAllFilters = () => {
    setSearchInput("");
    setDebouncedQuery("");
    setStatusFilter("");
    setCategoryFilter("");
    setSyncFilter("");
    setPlatformFilter("");
    setThMarketFilter("");
    setSortBy("updated_desc");
    setPage(1);
    clearSelection();
  };

  const buildBulkPayload = (dryRun: boolean) => {
    const operations: Record<string, unknown> = {};
    if (bulkStatus) operations.status = bulkStatus;
    if (bulkCategory) {
      operations.category = bulkCategory;
      operations.recalculate_pricing = bulkRecalcPricing;
    }
    if (bulkAutoSync === "true") operations.auto_price_sync = true;
    else if (bulkAutoSync === "false") operations.auto_price_sync = false;
    if (bulkEtaMin.trim()) operations.eta_min_days = Number(bulkEtaMin);
    if (bulkEtaMax.trim()) operations.eta_max_days = Number(bulkEtaMax);

    const selection = selectAllMatching
      ? {
          mode: "filter" as const,
          filter: {
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(categoryFilter ? { category: categoryFilter } : {}),
            ...(syncFilter === "true"
              ? { auto_price_sync: true }
              : syncFilter === "false"
                ? { auto_price_sync: false }
                : {}),
            ...(platformFilter ? { platform: platformFilter } : {}),
            ...(thMarketFilter ? { th_market_status: thMarketFilter } : {}),
            ...(debouncedQuery ? { query: debouncedQuery } : {}),
          },
          exclude_ids: Array.from(excludedIds),
        }
      : {
          mode: "ids" as const,
          product_ids: Array.from(selectedIds),
        };

    return { dry_run: dryRun, selection, operations };
  };

  const hasBulkOp = Boolean(
    bulkStatus ||
      bulkCategory ||
      bulkAutoSync ||
      bulkEtaMin.trim() ||
      bulkEtaMax.trim()
  );

  const handleRunBulk = async (dryRun: boolean) => {
    if (selectedCount === 0 || !hasBulkOp) return;
    setBulkWorking(true);
    try {
      const res = await fetch("/api/admin/products/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBulkPayload(dryRun)),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data?.error || t("bulkError"), "error");
        return;
      }

      if (dryRun) {
        setBulkPreview(data as BulkPreviewResponse);
      } else {
        setBulkPreview(null);
        setBulkCategory("");
        setBulkRecalcPricing(false);
        setBulkStatus("");
        setBulkAutoSync("");
        setBulkEtaMin("");
        setBulkEtaMax("");
        clearSelection();
        await onBulkApplied(
          t("bulkAppliedSuccess", { count: data.affected_count ?? 0 })
        );
        setLocalRefresh((n) => n + 1);
      }
    } catch {
      onToast(t("bulkError"), "error");
    } finally {
      setBulkWorking(false);
    }
  };

  const startItem =
    pagination.total === 0
      ? 0
      : (pagination.page - 1) * pagination.page_size + 1;
  const endItem = Math.min(
    pagination.page * pagination.page_size,
    pagination.total
  );

  return (
    <section className="surface-card overflow-hidden rounded-2xl">
      {/* Header + Quick Filter Pills */}
      <div className="hairline-bottom flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
            {t("productsTitle")}
          </h2>
          <span className="badge-spec mono-num">
            {pagination.total} / {summary.total}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("");
              setSyncFilter("");
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              !statusFilter && !syncFilter
                ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t("catalogAll")} ({summary.total})
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === "published" ? "" : "published");
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              statusFilter === "published"
                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Published ({summary.published})
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === "draft" ? "" : "draft");
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              statusFilter === "draft"
                ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Draft ({summary.draft})
          </button>
          <button
            type="button"
            onClick={() => {
              setSyncFilter(syncFilter === "true" ? "" : "true");
              setPage(1);
              clearSelection();
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              syncFilter === "true"
                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <RefreshCw className="h-3 w-3" />
            <span>
              {t("autoSyncOn")} ({summary.sync_enabled})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSyncFilter(syncFilter === "false" ? "" : "false");
              setPage(1);
              clearSelection();
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              syncFilter === "false"
                ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Lock className="h-3 w-3" />
            <span>
              {t("autoSyncOff")} ({summary.sync_locked})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setThMarketFilter(
                thMarketFilter === "more_expensive" ? "" : "more_expensive"
              );
              setPage(1);
              clearSelection();
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              thMarketFilter === "more_expensive"
                ? "border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] text-[var(--accent-rose-text)]"
                : summary.th_more_expensive > 0
                  ? "border-[var(--accent-rose-border)] bg-[var(--bg-subtle)] text-[var(--accent-rose-text)] hover:bg-[var(--accent-rose-soft)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            <span>
              {t("thMarketMoreExpensive")} ({summary.th_more_expensive})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setThMarketFilter(thMarketFilter === "cheaper" ? "" : "cheaper");
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              thMarketFilter === "cheaper"
                ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t("thMarketCheaper")} ({summary.th_cheaper})
          </button>
          <button
            type="button"
            onClick={() => {
              setThMarketFilter(
                thMarketFilter === "no_comparable" ? "" : "no_comparable"
              );
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              thMarketFilter === "no_comparable"
                ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t("thMarketNoComparableShort")} ({summary.th_no_comparable})
          </button>
          <button
            type="button"
            onClick={() => {
              setThMarketFilter(
                thMarketFilter === "unchecked" ? "" : "unchecked"
              );
              setPage(1);
              clearSelection();
            }}
            className={`rounded-full border px-2.5 py-1 font-semibold transition-colors ${
              thMarketFilter === "unchecked"
                ? "border-[var(--border-strong)] bg-[var(--bg-active-pill)] text-[var(--ink-primary)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t("thMarketUncheckedShort")} ({summary.th_unchecked})
          </button>
        </div>
      </div>

      {/* Search & Multi-Filter Toolbar */}
      <div className="hairline-bottom bg-[var(--bg-subtle)]/70 px-5 py-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("catalogSearchPlaceholder")}
              className="field-input py-2 pl-9 text-xs"
            />
          </div>

          <select
            aria-label={t("colCategory")}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
              clearSelection();
            }}
            className="field-input py-2 text-xs lg:col-span-2"
          >
            <option value="">{t("filterAllCategories")}</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label={t("colStatus")}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
              clearSelection();
            }}
            className="field-input py-2 text-xs lg:col-span-2"
          >
            <option value="">{t("filterAllStatuses")}</option>
            <option value="published">published</option>
            <option value="draft">draft</option>
            <option value="archived">archived</option>
          </select>

          <select
            aria-label={t("filterPlatform")}
            value={platformFilter}
            onChange={(e) => {
              setPlatformFilter(e.target.value);
              setPage(1);
              clearSelection();
            }}
            className="field-input py-2 text-xs lg:col-span-2"
          >
            <option value="">{t("filterAllPlatforms")}</option>
            {PLATFORMS.map((pf) => (
              <option key={pf} value={pf}>
                {pf}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 lg:col-span-2">
            <select
              aria-label={t("catalogSortLabel")}
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="field-input py-2 text-xs"
            >
              <option value="updated_desc">{t("sortUpdatedDesc")}</option>
              <option value="updated_asc">{t("sortUpdatedAsc")}</option>
              <option value="title_asc">{t("sortTitleAsc")}</option>
              <option value="sync_oldest">{t("sortSyncOldest")}</option>
              <option value="th_more_expensive_first">
                {t("sortThMoreExpensiveFirst")}
              </option>
            </select>
            {hasAnyFilter ? (
              <button
                type="button"
                onClick={resetAllFilters}
                title={t("filterReset")}
                className="btn-ghost btn-sm shrink-0 px-2"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Bulk Action Bar (Visible when >= 1 item is selected) */}
      {selectedCount > 0 ? (
        <div className="hairline-bottom bg-[var(--accent-amber-soft)]/50 px-5 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-amber-text)]">
                <Layers className="h-3.5 w-3.5" />
                {t("bulkSelectedCount", { count: selectedCount })}
              </span>

              {!selectAllMatching &&
              allOnPageSelected &&
              pagination.total > rows.length ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectAllMatching(true);
                    setExcludedIds(new Set());
                    setBulkPreview(null);
                  }}
                  className="text-xs font-semibold text-[var(--accent-cyan-text)] underline hover:opacity-80"
                >
                  {t("bulkSelectAllMatching", { total: pagination.total })}
                </button>
              ) : null}

              {selectAllMatching ? (
                <span className="badge-spec text-[11px]">
                  {t("bulkAllMatchingActive")}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={clearSelection}
              className="btn-ghost btn-sm text-xs"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t("bulkClearSelection")}</span>
            </button>
          </div>

          {/* Bulk Controls */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12 items-end">
            <div className="lg:col-span-3">
              <label
                htmlFor="bulk-cat"
                className="field-label text-[11px] mb-1"
              >
                {t("bulkMoveCategory")}
              </label>
              <select
                id="bulk-cat"
                value={bulkCategory}
                onChange={(e) => {
                  setBulkCategory(e.target.value);
                  setBulkPreview(null);
                }}
                className="field-input py-1.5 text-xs"
              >
                <option value="">{t("bulkNoChange")}</option>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="bulk-status"
                className="field-label text-[11px] mb-1"
              >
                {t("bulkChangeStatus")}
              </label>
              <select
                id="bulk-status"
                value={bulkStatus}
                onChange={(e) => {
                  setBulkStatus(e.target.value);
                  setBulkPreview(null);
                }}
                className="field-input py-1.5 text-xs"
              >
                <option value="">{t("bulkNoChange")}</option>
                <option value="published">published</option>
                <option value="draft">draft</option>
                <option value="archived">archived</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="bulk-sync"
                className="field-label text-[11px] mb-1"
              >
                {t("colPriceSync")}
              </label>
              <select
                id="bulk-sync"
                value={bulkAutoSync}
                onChange={(e) => {
                  setBulkAutoSync(e.target.value);
                  setBulkPreview(null);
                }}
                className="field-input py-1.5 text-xs"
              >
                <option value="">{t("bulkNoChange")}</option>
                <option value="true">{t("autoSyncOn")}</option>
                <option value="false">{t("autoSyncOff")}</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5 lg:col-span-2">
              <div>
                <label
                  htmlFor="bulk-eta-min"
                  className="field-label text-[11px] mb-1"
                >
                  ETA Min
                </label>
                <input
                  id="bulk-eta-min"
                  type="number"
                  min={1}
                  max={90}
                  value={bulkEtaMin}
                  onChange={(e) => {
                    setBulkEtaMin(e.target.value);
                    setBulkPreview(null);
                  }}
                  placeholder="7"
                  className="field-input mono-num py-1.5 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="bulk-eta-max"
                  className="field-label text-[11px] mb-1"
                >
                  ETA Max
                </label>
                <input
                  id="bulk-eta-max"
                  type="number"
                  min={1}
                  max={120}
                  value={bulkEtaMax}
                  onChange={(e) => {
                    setBulkEtaMax(e.target.value);
                    setBulkPreview(null);
                  }}
                  placeholder="15"
                  className="field-input mono-num py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 lg:col-span-3 lg:justify-end">
              <button
                type="button"
                disabled={bulkWorking || !hasBulkOp}
                onClick={() => void handleRunBulk(true)}
                className="btn-primary btn-sm w-full sm:w-auto"
              >
                {bulkWorking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                )}
                <span>{t("bulkPreviewBtn")}</span>
              </button>
            </div>
          </div>

          {bulkCategory ? (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={bulkRecalcPricing}
                onChange={(e) => {
                  setBulkRecalcPricing(e.target.checked);
                  setBulkPreview(null);
                }}
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-amber)]"
              />
              <span>{t("bulkRecalcPricingLabel")}</span>
            </label>
          ) : null}

          {/* Dry-Run Preview Card */}
          {bulkPreview ? (
            <div className="surface-card rounded-xl border border-[var(--border-strong)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {t("bulkPreviewTitle")}
                  </span>
                  <span className="badge-verified mono-num">
                    {t("bulkWillUpdate", { count: bulkPreview.affected_count })}
                  </span>
                  {bulkPreview.unchanged_count > 0 ? (
                    <span className="badge-spec mono-num">
                      {t("bulkUnchanged", {
                        count: bulkPreview.unchanged_count,
                      })}
                    </span>
                  ) : null}
                  {bulkPreview.skipped_count > 0 ? (
                    <span className="rounded-full border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-rose-text)] mono-num">
                      {t("bulkSkipped", { count: bulkPreview.skipped_count })}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkPreview(null)}
                    className="btn-ghost btn-sm text-xs"
                  >
                    {t("bulkCancelBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={bulkWorking || bulkPreview.affected_count === 0}
                    onClick={() => void handleRunBulk(false)}
                    className="btn-primary btn-sm text-xs"
                  >
                    {bulkWorking ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {t("bulkConfirmApplyBtn", {
                        count: bulkPreview.affected_count,
                      })}
                    </span>
                  </button>
                </div>
              </div>

              {bulkPreview.skipped.length > 0 ? (
                <div className="callout-rose space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>{t("bulkSkippedHeading")}</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {bulkPreview.skipped.slice(0, 10).map((s) => (
                      <li key={s.product_id} className="mono-num">
                        {s.slug}: {s.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {bulkPreview.previews.length > 0 ? (
                <div className="max-h-60 overflow-auto rounded-lg border border-[var(--border-hairline)]">
                  <table className="w-full text-left text-xs">
                    <thead className="hairline-bottom bg-[var(--bg-subtle)] text-[11px] uppercase text-[var(--ink-subtle)]">
                      <tr>
                        <th className="px-3 py-2">{t("colProduct")}</th>
                        <th className="px-3 py-2">{t("colCategory")}</th>
                        <th className="px-3 py-2">{t("colStatus")}</th>
                        <th className="px-3 py-2">{t("colPriceSync")}</th>
                        <th className="px-3 py-2">ETA</th>
                        <th className="px-3 py-2">{t("colPriceRange")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {bulkPreview.previews.map((item) => (
                        <tr key={item.product_id}>
                          <td className="px-3 py-2 max-w-[200px] truncate font-medium text-[var(--ink-primary)]">
                            {locale === "th" ? item.title_th : item.title_en}
                          </td>
                          <td className="px-3 py-2 mono-num">
                            {item.old_category !== item.new_category ? (
                              <span>
                                <span className="text-[var(--ink-subtle)] line-through">
                                  {item.old_category}
                                </span>{" "}
                                →{" "}
                                <span className="font-semibold text-[var(--accent-amber-text)]">
                                  {item.new_category}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[var(--ink-muted)]">
                                {item.old_category}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 mono-num">
                            {item.old_status !== item.new_status ? (
                              <span>
                                <span className="text-[var(--ink-subtle)] line-through">
                                  {item.old_status}
                                </span>{" "}
                                →{" "}
                                <span className="font-semibold text-[var(--accent-emerald-text)]">
                                  {item.new_status}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[var(--ink-muted)]">
                                {item.old_status}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 mono-num">
                            {item.old_auto_price_sync !==
                            item.new_auto_price_sync ? (
                              <span className="font-semibold text-[var(--accent-cyan-text)]">
                                {item.old_auto_price_sync ? "ON" : "OFF"} →{" "}
                                {item.new_auto_price_sync ? "ON" : "OFF"}
                              </span>
                            ) : (
                              <span className="text-[var(--ink-muted)]">
                                {item.old_auto_price_sync ? "ON" : "OFF"}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 mono-num">
                            {item.old_eta !== item.new_eta ? (
                              <span className="font-semibold text-[var(--accent-amber-text)]">
                                {item.old_eta} → {item.new_eta}
                              </span>
                            ) : (
                              <span className="text-[var(--ink-muted)]">
                                {item.old_eta}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 mono-num">
                            {item.old_min_thb !== item.new_min_thb ? (
                              <span className="font-semibold text-[var(--accent-amber-text)]">
                                {formatMoney(item.old_min_thb, "THB", locale)} →{" "}
                                {formatMoney(item.new_min_thb, "THB", locale)}
                              </span>
                            ) : (
                              <span className="text-[var(--ink-muted)]">
                                {formatMoney(item.old_min_thb, "THB", locale)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">
                  {t("bulkNoDiff")}
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="hairline-bottom bg-[var(--bg-subtle)] text-xs uppercase text-[var(--ink-subtle)]">
            <tr>
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label={t("bulkSelectPage")}
                  checked={allOnPageSelected}
                  onChange={handleToggleAllOnPage}
                  className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-amber)]"
                />
              </th>
              <th className="px-4 py-3">{t("colProduct")}</th>
              <th className="px-4 py-3">{t("colCategory")}</th>
              <th className="px-4 py-3">{t("colStatus")}</th>
              <th className="px-4 py-3">{t("colPriceSync")}</th>
              <th className="px-4 py-3">{t("colPriceRange")}</th>
              <th className="px-4 py-3">{t("colThMarket")}</th>
              <th className="px-4 py-3">{t("colMargin")}</th>
              <th className="px-4 py-3 text-right">{t("colActions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {loading ? (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-10 text-center text-sm text-[var(--ink-muted)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("catalogLoading")}
                  </span>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="px-4 py-10 text-center text-sm text-[var(--ink-muted)]"
                >
                  {t("catalogEmptyFiltered")}
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const title =
                  (locale === "th"
                    ? p.th_content?.title || p.en_content?.title
                    : p.en_content?.title || p.th_content?.title) ?? p.slug;
                const checked = isRowSelected(p.id);
                const syncEnabled = p.auto_price_sync ?? true;

                return (
                  <tr
                    key={p.id}
                    className={`transition-colors hover:bg-[var(--bg-elevated)]/60 ${
                      checked ? "bg-[var(--accent-amber-soft)]/25" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={title}
                        checked={checked}
                        onChange={() => handleToggleRow(p.id)}
                        className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-amber)]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="max-w-xs truncate font-medium text-[var(--ink-primary)]">
                        {title}
                      </div>
                      <div className="mono-num text-[11px] text-[var(--ink-subtle)]">
                        {p.source_platform} • {p.variant_count} SKUs •{" "}
                        {p.eta_min_days}–{p.eta_max_days}d • {p.slug}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge-spec">{p.category}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          p.status === "published"
                            ? "badge-verified"
                            : p.status === "draft"
                              ? "badge-preorder"
                              : "badge-spec"
                        }
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void onToggleAutoSync(p.id, !syncEnabled)}
                        title={syncEnabled ? t("autoSyncOn") : t("autoSyncOff")}
                        aria-pressed={syncEnabled}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          syncEnabled
                            ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)] hover:opacity-90"
                            : "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {syncEnabled ? (
                          <RefreshCw className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        <span>
                          {syncEnabled ? t("autoSyncOn") : t("autoSyncOff")}
                        </span>
                      </button>
                    </td>
                    <td className="mono-num px-4 py-3 text-xs text-[var(--ink-primary)]">
                      {formatMoney(p.min_price_thb, "THB", locale)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {(() => {
                        const mStatus = p.th_market_status ?? "unchecked";
                        const ms = p.th_market_summary;
                        if (mStatus === "more_expensive") {
                          return (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-rose-text)] mono-num">
                                <AlertTriangle className="h-3 w-3" />
                                {t("thMarketMoreExpensive")}
                                {ms?.worst_delta_pct != null
                                  ? ` +${ms.worst_delta_pct.toFixed(1)}%`
                                  : ""}
                              </span>
                              <div className="mono-num text-[10px] text-[var(--ink-subtle)]">
                                {ms
                                  ? `${t("thMarketSkusFlagged", {
                                      flagged: ms.more_expensive_count,
                                      total: ms.checked_variants,
                                    })}${ms.th_min_thb != null ? ` · ${t("thMarketVsMin")} ฿${ms.th_min_thb.toLocaleString("en-US")}` : ""}`
                                  : ""}
                              </div>
                            </div>
                          );
                        }
                        if (mStatus === "cheaper") {
                          return (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald-text)] mono-num">
                                {t("thMarketCheaper")}
                                {ms?.best_delta_pct != null
                                  ? ` ${ms.best_delta_pct.toFixed(1)}%`
                                  : ""}
                              </span>
                              {ms?.th_min_thb != null ? (
                                <div className="mono-num text-[10px] text-[var(--ink-subtle)]">
                                  {t("thMarketVsMin")} ฿
                                  {ms.th_min_thb.toLocaleString("en-US")}
                                </div>
                              ) : null}
                            </div>
                          );
                        }
                        if (mStatus === "competitive") {
                          return (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-cyan-text)]">
                                {t("thMarketCompetitive")}
                              </span>
                              {ms?.th_min_thb != null ? (
                                <div className="mono-num text-[10px] text-[var(--ink-subtle)]">
                                  {t("thMarketVsMin")} ฿
                                  {ms.th_min_thb.toLocaleString("en-US")}
                                </div>
                              ) : null}
                            </div>
                          );
                        }
                        if (mStatus === "no_comparable") {
                          return (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-cyan-text)]">
                              {t("thMarketNoComparable")}
                            </span>
                          );
                        }
                        return (
                          <span className="badge-spec text-[11px] text-[var(--ink-subtle)]">
                            {t("thMarketUnchecked")}
                          </span>
                        );
                      })()}
                    </td>
                    <td
                      className={`mono-num px-4 py-3 text-xs font-semibold ${
                        p.avg_margin_pct >= 25
                          ? "text-[var(--accent-emerald-text)]"
                          : p.avg_margin_pct >= 15
                            ? "text-[var(--accent-amber-text)]"
                            : "text-[var(--accent-rose-text)]"
                      }`}
                    >
                      {p.avg_margin_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onReviewProduct(p.id)}
                          className="btn-secondary btn-sm"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>{t("actionReviewEdit")}</span>
                        </button>
                        {p.status !== "published" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void onProductStatus(p.id, "published")
                            }
                            className="btn-primary btn-sm"
                          >
                            {t("actionPublish")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onProductStatus(p.id, "draft")}
                            className="btn-secondary btn-sm"
                          >
                            {t("actionUnpublish")}
                          </button>
                        )}
                        {p.status !== "archived" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void onProductStatus(p.id, "archived")
                            }
                            className="btn-ghost btn-sm"
                          >
                            {t("actionArchive")}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="hairline-top flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-subtle)]/50 px-5 py-3 text-xs text-[var(--ink-muted)]">
        <div className="mono-num">
          {t("catalogShowingRange", {
            start: startItem,
            end: endItem,
            total: pagination.total,
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5">
            <span>{t("catalogPerPage")}</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="field-input mono-num w-auto py-1 text-xs"
            >
              <option value={20}>20</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={!pagination.has_prev || loading}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              className="btn-secondary btn-sm px-2"
              aria-label={t("catalogPrevPage")}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="mono-num px-2 font-semibold text-[var(--ink-primary)]">
              {pagination.page} / {pagination.total_pages}
            </span>
            <button
              type="button"
              disabled={!pagination.has_next || loading}
              onClick={() =>
                setPage((prev) => Math.min(pagination.total_pages, prev + 1))
              }
              className="btn-secondary btn-sm px-2"
              aria-label={t("catalogNextPage")}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
