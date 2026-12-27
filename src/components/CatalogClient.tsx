"use client";

import React, { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, RotateCcw, PackageOpen } from "lucide-react";
import { ProductCard } from "./ProductCard";
import { PRODUCT_CATEGORIES, type PublicProduct } from "./types";
import { useRouter } from "./navigation";
import type { ProductCategory } from "@/db/schema";

interface CatalogClientProps {
  products: PublicProduct[];
}

type SortMode = "featured" | "price-asc" | "price-desc" | "newest";

export function CatalogClient({ products }: CatalogClientProps) {
  const t = useTranslations("catalog");
  const tCat = useTranslations("categories");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialCategory = searchParams.get("category") ?? "all";
  const initialQuery = searchParams.get("q") ?? "";
  const initialSort = (searchParams.get("sort") as SortMode) || "featured";

  const [category, setCategory] = useState<string>(
    PRODUCT_CATEGORIES.includes(initialCategory as ProductCategory)
      ? initialCategory
      : "all"
  );
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<SortMode>(
    ["featured", "price-asc", "price-desc", "newest"].includes(initialSort)
      ? initialSort
      : "featured"
  );

  // Sync local filter state when URL search params change (e.g. Back/Forward or nav links)
  const spCat = searchParams.get("category") ?? "all";
  const spQ = searchParams.get("q") ?? "";
  const spSort = (searchParams.get("sort") as SortMode) || "featured";
  const normalizedSpCat = PRODUCT_CATEGORIES.includes(spCat as ProductCategory)
    ? spCat
    : "all";
  const normalizedSpSort: SortMode = [
    "featured",
    "price-asc",
    "price-desc",
    "newest",
  ].includes(spSort)
    ? spSort
    : "featured";

  const [prevSearchKey, setPrevSearchKey] = useState(
    `${normalizedSpCat}|${spQ}|${normalizedSpSort}`
  );
  const currentSearchKey = `${normalizedSpCat}|${spQ}|${normalizedSpSort}`;
  if (currentSearchKey !== prevSearchKey) {
    setPrevSearchKey(currentSearchKey);
    setCategory(normalizedSpCat);
    setQuery(spQ);
    setSort(normalizedSpSort);
  }

  const syncUrl = (nextCat: string, nextQ: string, nextSort: SortMode) => {
    const params = new URLSearchParams();
    if (nextCat && nextCat !== "all") params.set("category", nextCat);
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextSort !== "featured") params.set("sort", nextSort);
    const qs = params.toString();
    router.replace(qs ? `/products?${qs}` : "/products", { scroll: false });
  };

  const handleCategoryChange = (next: string) => {
    setCategory(next);
    syncUrl(next, query, sort);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    syncUrl(category, val, sort);
  };

  const handleSortChange = (next: SortMode) => {
    setSort(next);
    syncUrl(category, query, next);
  };

  const handleReset = () => {
    setCategory("all");
    setQuery("");
    setSort("featured");
    router.replace("/products", { scroll: false });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!q) return true;
      const content = locale === "th" ? p.th_content : p.en_content;
      const haystack = [
        p.slug,
        p.category,
        content.title,
        content.intro,
        ...content.keywords,
        ...Object.values(content.specs),
        ...p.variants.map((v) => `${v.sku} ${v.name_th} ${v.name_en}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    const minPrice = (p: PublicProduct) =>
      p.variants.reduce((m, v) => Math.min(m, v.price_thb), Infinity);

    if (sort === "price-asc") {
      return [...list].sort((a, b) => minPrice(a) - minPrice(b));
    }
    if (sort === "price-desc") {
      return [...list].sort((a, b) => minPrice(b) - minPrice(a));
    }
    if (sort === "newest") {
      return [...list].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }
    return list;
  }, [products, category, query, sort, locale]);

  return (
    <div className="space-y-6">
      {/* Category Pills */}
      <div
        role="tablist"
        aria-label="Product categories"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={category === "all"}
          onClick={() => handleCategoryChange("all")}
          className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors ${
            category === "all"
              ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          }`}
        >
          {tCat("all")}
        </button>
        {PRODUCT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            onClick={() => handleCategoryChange(cat)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors ${
              category === cat
                ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {tCat(cat)}
          </button>
        ))}
      </div>

      {/* Search & Sort Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-xl">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="field-input pl-10"
          />
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="mono-num text-xs text-[var(--ink-muted)] whitespace-nowrap">
            {t("resultCount", { count: filtered.length })}
          </span>
          <div className="relative inline-flex items-center">
            <SlidersHorizontal className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--ink-subtle)]" />
            <select
              value={sort}
              onChange={(e) => handleSortChange(e.target.value as SortMode)}
              aria-label={t("sortLabel")}
              className="field-input min-w-[180px] pl-9 text-sm"
            >
              <option value="featured">{t("sortFeatured")}</option>
              <option value="price-asc">{t("sortPriceAsc")}</option>
              <option value="price-desc">{t("sortPriceDesc")}</option>
              <option value="newest">{t("sortNewest")}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Grid or Empty State */}
      {filtered.length === 0 ? (
        <div className="surface-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <div className="surface-elevated mb-4 flex h-14 w-14 items-center justify-center rounded-2xl">
            <PackageOpen className="h-6 w-6 text-[var(--ink-subtle)]" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
            {t("emptyTitle")}
          </h2>
          <p className="thai-copy mt-2 max-w-md text-sm text-[var(--ink-muted)]">
            {t("emptyDesc")}
          </p>
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary mt-6"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{tCommon("reset")}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
