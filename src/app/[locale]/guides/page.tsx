import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, BookOpen } from "lucide-react";
import { Link } from "@/components/navigation";
import { PRODUCT_CATEGORIES } from "@/components/types";
import { getSiteUrl } from "@/lib/env";
import {
  getArticleCoverAlt,
  getArticleLocalizedContent,
  getPublishedArticles,
} from "@/lib/content/articles";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbSchema, serializeJsonLd } from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "meta" });
  const title = t("guidesTitle");
  const description = t("guidesDescription");
  return {
    title,
    description,
    alternates: buildLocaleAlternates(safeLocale, "/guides"),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: "/guides",
      title,
      description,
    }),
  };
}

export default async function GuidesIndexPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const { locale } = await params;
  const { category } = await searchParams;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const activeCategory =
    category && PRODUCT_CATEGORIES.includes(category as (typeof PRODUCT_CATEGORIES)[number])
      ? category
      : undefined;

  const tCommon = await getTranslations("common");
  const tCat = await getTranslations("categories");
  const tSeo = await getTranslations("seoPages");
  const guides = await getPublishedArticles(activeCategory);
  const siteUrl = getSiteUrl();

  const breadcrumbJsonLd = buildBreadcrumbSchema([
    { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
    { name: tSeo("guidesHeading"), url: `${siteUrl}/${safeLocale}/guides` },
  ]);

  return (
    <div className="container-lab py-8 sm:py-10 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      <header className="space-y-3">
        <span className="badge-spec inline-flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 text-[var(--accent-cyan-text)]" />
          {tSeo("guidesEyebrow")}
        </span>
        <h1 className="font-display text-3xl font-bold text-[var(--ink-primary)]">
          {tSeo("guidesHeading")}
        </h1>
        <p className="thai-copy max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          {tSeo("guidesSubtitle")}
        </p>

        {/* Category filter pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Link
            href="/guides"
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              !activeCategory
                ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {tCat("all")}
          </Link>
          {PRODUCT_CATEGORIES.map((cat) => (
            <Link
              key={cat}
              href={`/guides?category=${cat}`}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCategory === cat
                  ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {tCat(cat)}
            </Link>
          ))}
        </div>
      </header>

      {guides.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
          {safeLocale === "th"
            ? "ยังไม่มีบทความในหมวดหมู่นี้"
            : "No published articles in this category yet."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {guides.map((guide) => {
            const content = getArticleLocalizedContent(guide, safeLocale);
            const coverAlt = getArticleCoverAlt(guide, safeLocale);
            return (
              <Link
                key={guide.slug}
                href={`/guides/${guide.slug}`}
                className="surface-card-interactive group flex flex-col justify-between overflow-hidden rounded-2xl"
              >
                <div>
                  {guide.cover_image_url ? (
                    <div className="aspect-[16/9] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={guide.cover_image_url}
                        alt={coverAlt}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : null}

                  <div className="space-y-3 p-6">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="badge-spec">{content.tag}</span>
                      <span className="text-[var(--ink-subtle)]">
                        {content.readingTime}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-bold leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent-amber-text)]">
                      {content.title}
                    </h2>
                    <p className="thai-copy line-clamp-4 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {content.directAnswer}
                    </p>
                  </div>
                </div>
                <div className="px-6 pb-6">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-amber-text)]">
                    <span>{tSeo("readGuideCta")}</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
