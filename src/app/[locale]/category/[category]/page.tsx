import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, Check, BookOpen, ShieldCheck } from "lucide-react";
import { getPublishedProductsByCategory } from "../../_lib/catalog";
import { ProductCard } from "@/components/ProductCard";
import { CATEGORY_VISUAL_IMAGES } from "@/lib/category-visuals";
import { Link } from "@/components/navigation";
import {
  VISIBLE_PRODUCT_CATEGORIES,
  isHiddenStorefrontCategory,
} from "@/components/types";
import { getSiteUrl } from "@/lib/env";
import {
  getCategorySeo,
  isValidCategory,
} from "@/lib/seo/categories";
import {
  getArticleLocalizedContent,
  getPublishedArticles,
} from "@/lib/content/articles";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbSchema,
  buildCollectionSchema,
  buildFaqSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; category: string }>;
}): Promise<Metadata> {
  const { locale, category } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  if (!isValidCategory(category) || isHiddenStorefrontCategory(category)) {
    return {
      title: "Category Not Found",
      robots: { index: false, follow: false },
    };
  }
  const seo = getCategorySeo(category, safeLocale);
  return {
    title: seo.metaTitle,
    description: seo.metaDescription,
    alternates: buildLocaleAlternates(safeLocale, `/category/${category}`),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: `/category/${category}`,
      title: seo.metaTitle,
      description: seo.metaDescription,
    }),
  };
}

export default async function CategoryLandingPage({
  params,
}: {
  params: Promise<{ locale: string; category: string }>;
}) {
  const { locale, category } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  if (!isValidCategory(category) || isHiddenStorefrontCategory(category)) {
    notFound();
  }

  const tCommon = await getTranslations("common");
  const tSeo = await getTranslations("seoPages");
  const seo = getCategorySeo(category, safeLocale);
  const categoryProducts = await getPublishedProductsByCategory(category);
  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}/${safeLocale}/category/${category}`;

  const relatedGuides = (await getPublishedArticles(category)).slice(0, 3);

  const jsonLd = [
    buildCollectionSchema({
      siteUrl,
      locale: safeLocale,
      name: seo.h1,
      description: seo.metaDescription,
      url: pageUrl,
      products: categoryProducts,
    }),
    buildBreadcrumbSchema([
      { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
      {
        name: tSeo("catalogLabel"),
        url: `${siteUrl}/${safeLocale}/products`,
      },
      { name: seo.name, url: pageUrl },
    ]),
    buildFaqSchema(seo.faqs),
  ];

  return (
    <div className="container-lab py-8 sm:py-10 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-subtle)]"
      >
        <Link href="/" className="hover:text-[var(--ink-primary)]">
          {tCommon("home")}
        </Link>
        <span>/</span>
        <Link href="/products" className="hover:text-[var(--ink-primary)]">
          {tSeo("catalogLabel")}
        </Link>
        <span>/</span>
        <span className="text-[var(--ink-primary)]">{seo.name}</span>
      </nav>

      {/* Hero Header */}
      <header className="surface-card overflow-hidden rounded-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="p-6 sm:p-8 space-y-4 lg:col-span-7 flex flex-col justify-center">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-preorder">{tCommon("preorderBadge")}</span>
              {category === "lab-outlet" ? (
                <span className="badge-verified">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {tCommon("refurbishedBadge")}
                </span>
              ) : null}
              <span className="badge-spec">
                {tSeo("categoryCount", { count: categoryProducts.length })}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink-primary)]">
              {seo.h1}
            </h1>
            <p className="thai-copy max-w-3xl text-sm leading-relaxed text-[var(--ink-muted)]">
              {seo.intro}
            </p>

            {/* Category Switcher Pills */}
            <div className="flex flex-wrap gap-2 pt-2">
              {VISIBLE_PRODUCT_CATEGORIES.map((cat) => {
                const label = getCategorySeo(cat, safeLocale).name;
                const active = cat === category;
                return (
                  <Link
                    key={cat}
                    href={`/category/${cat}`}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="relative aspect-[4/3] lg:aspect-auto lg:min-h-[260px] lg:col-span-5 border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={CATEGORY_VISUAL_IMAGES[category]}
              alt={seo.name}
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </header>

      {/* Product Grid */}
      <section className="space-y-4">
        {categoryProducts.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {categoryProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="surface-card rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm text-[var(--ink-muted)]">
              {tSeo("emptyCategory")}
            </p>
            <Link href="/products" className="btn-secondary btn-sm inline-flex">
              {tCommon("backToCatalog")}
            </Link>
          </div>
        )}
      </section>

      {/* Buying Checklist + Related Guides */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-card rounded-2xl p-6 space-y-4 lg:col-span-7">
          <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
            {tSeo("buyingChecklistTitle", { category: seo.name })}
          </h2>
          <ul className="space-y-3">
            {seo.checklist.map((tip) => (
              <li
                key={tip}
                className="flex items-start gap-2.5 text-sm text-[var(--ink-muted)]"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                </span>
                <span className="thai-copy leading-relaxed text-[var(--ink-primary)]/90">
                  {tip}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="surface-card rounded-2xl p-6 space-y-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent-cyan-text)]" />
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {tSeo("relatedGuidesTitle")}
            </h2>
          </div>
          <div className="space-y-3">
            {relatedGuides.map((guide) => {
              const gContent = getArticleLocalizedContent(guide, safeLocale);
              return (
                <Link
                  key={guide.slug}
                  href={`/guides/${guide.slug}`}
                  className="surface-elevated block rounded-xl p-4 transition-colors hover:border-[var(--accent-amber-border)] border border-transparent space-y-1.5"
                >
                  <div className="text-sm font-semibold text-[var(--ink-primary)]">
                    {gContent.title}
                  </div>
                  <p className="thai-copy line-clamp-2 text-xs text-[var(--ink-muted)]">
                    {gContent.directAnswer}
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-amber-text)]">
                    <span>{tSeo("readGuideCta")}</span>
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {/* Category FAQs (matches FAQPage JSON-LD) */}
      <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-5">
        <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
          {tSeo("categoryFaqTitle", { category: seo.name })}
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {seo.faqs.map((faq) => (
            <div
              key={faq.question}
              className="surface-elevated rounded-xl p-4 space-y-2"
            >
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {faq.question}
              </h3>
              <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
