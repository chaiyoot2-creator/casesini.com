import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft, Check } from "lucide-react";
import { getPublishedProducts } from "../../_lib/catalog";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/components/navigation";
import { getSiteUrl } from "@/lib/env";
import {
  getAllGuides,
  getGuideBySlug,
  getGuideContent,
} from "@/lib/seo/guides";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import {
  buildArticleSchema,
  buildBreadcrumbSchema,
  buildFaqSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return getAllGuides().map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const guide = getGuideBySlug(slug);
  if (!guide) {
    return { title: "Guide Not Found" };
  }
  const content = getGuideContent(guide, safeLocale);
  return {
    title: content.metaTitle,
    description: content.metaDescription,
    alternates: buildLocaleAlternates(safeLocale, `/guides/${guide.slug}`),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: `/guides/${guide.slug}`,
      title: content.metaTitle,
      description: content.metaDescription,
      type: "article",
    }),
  };
}

export default async function GuideDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const guide = getGuideBySlug(slug);
  if (!guide) {
    notFound();
  }

  const tCommon = await getTranslations("common");
  const tSeo = await getTranslations("seoPages");
  const content = getGuideContent(guide, safeLocale);
  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}/${safeLocale}/guides/${guide.slug}`;

  const allProducts = await getPublishedProducts();
  const relatedProducts = guide.relatedProductSlugs
    .map((s) => allProducts.find((p) => p.slug === s))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const jsonLd = [
    buildArticleSchema({
      siteUrl,
      locale: safeLocale,
      slug: guide.slug,
      title: content.title,
      description: content.metaDescription,
      publishedAt: guide.publishedAt,
      updatedAt: guide.updatedAt,
    }),
    buildBreadcrumbSchema([
      { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
      { name: tSeo("guidesHeading"), url: `${siteUrl}/${safeLocale}/guides` },
      { name: content.title, url: pageUrl },
    ]),
    buildFaqSchema(content.faqs),
  ];

  return (
    <article className="container-lab py-8 sm:py-10 space-y-10 max-w-5xl">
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
        <Link href="/guides" className="hover:text-[var(--ink-primary)]">
          {tSeo("guidesHeading")}
        </Link>
        <span>/</span>
        <span className="truncate text-[var(--ink-primary)]">{content.tag}</span>
      </nav>

      {/* Header + Direct Answer */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="badge-spec">{content.tag}</span>
          <span className="text-[var(--ink-subtle)]">{content.readingTime}</span>
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-[var(--ink-primary)]">
          {content.title}
        </h1>

        <div className="surface-card rounded-2xl border-[var(--accent-cyan-border)]/70 p-5 sm:p-6 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)]">
            {tSeo("directAnswerLabel")}
          </div>
          <p className="thai-copy text-sm sm:text-base leading-relaxed text-[var(--ink-primary)]">
            {content.directAnswer}
          </p>
        </div>
      </header>

      {/* Spec Comparison Table */}
      <section className="surface-card overflow-hidden rounded-2xl">
        <div className="hairline-bottom px-5 py-4">
          <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
            {content.comparisonTitle}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="hairline-bottom bg-[var(--bg-subtle)] text-xs uppercase text-[var(--ink-subtle)]">
              <tr>
                <th className="px-4 py-3">{tSeo("specCol")}</th>
                <th className="px-4 py-3 text-[var(--accent-amber-text)]">
                  {content.comparisonColA}
                </th>
                <th className="px-4 py-3 text-[var(--accent-cyan-text)]">
                  {content.comparisonColB}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {content.comparisonRows.map((row) => (
                <tr key={row.spec}>
                  <td className="px-4 py-3 font-medium text-[var(--ink-primary)] whitespace-nowrap">
                    {row.spec}
                  </td>
                  <td className="thai-copy px-4 py-3 text-xs sm:text-sm text-[var(--ink-muted)]">
                    {row.colA}
                  </td>
                  <td className="thai-copy px-4 py-3 text-xs sm:text-sm text-[var(--ink-muted)]">
                    {row.colB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sections */}
      <div className="space-y-6">
        {content.sections.map((section) => (
          <section
            key={section.heading}
            className="surface-card rounded-2xl p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {section.heading}
            </h2>
            <p className="thai-copy text-sm leading-relaxed text-[var(--ink-muted)]">
              {section.body}
            </p>
            {section.bullets && section.bullets.length > 0 ? (
              <ul className="space-y-2 pt-1">
                {section.bullets.map((b) => (
                  <li
                    key={b}
                    className="flex items-start gap-2.5 text-sm text-[var(--ink-primary)]/90"
                  >
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                    <span className="thai-copy leading-relaxed">{b}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>

      {/* Live Referenced Products */}
      {relatedProducts.length > 0 ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
            {tSeo("referencedHardwareTitle")}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {relatedProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      ) : null}

      {/* FAQs (matches FAQPage JSON-LD) */}
      <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
          {tSeo("guideFaqTitle")}
        </h2>
        <div className="space-y-3">
          {content.faqs.map((faq) => (
            <div
              key={faq.question}
              className="surface-elevated rounded-xl p-4 space-y-1.5"
            >
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {faq.question}
              </h3>
              <p className="thai-copy text-xs sm:text-sm leading-relaxed text-[var(--ink-muted)]">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div>
        <Link
          href="/guides"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{tSeo("backToGuides")}</span>
        </Link>
      </div>
    </article>
  );
}
