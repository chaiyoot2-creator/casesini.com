import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft, Check, ExternalLink } from "lucide-react";
import { getPublishedProducts } from "../../_lib/catalog";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/components/navigation";
import { getSiteUrl } from "@/lib/env";
import {
  getArticleCoverAlt,
  getArticleLocalizedContent,
  getPublishedArticleBySlug,
} from "@/lib/content/articles";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import {
  buildArticleSchema,
  buildBreadcrumbSchema,
  buildFaqSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const guide = await getPublishedArticleBySlug(slug);
  if (!guide) {
    return { title: "Guide Not Found" };
  }
  const content = getArticleLocalizedContent(guide, safeLocale);
  return {
    title: content.metaTitle,
    description: content.metaDescription,
    alternates: buildLocaleAlternates(safeLocale, `/guides/${guide.slug}`),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: `/guides/${guide.slug}`,
      title: content.metaTitle,
      description: content.metaDescription,
      images: guide.cover_image_url ? [guide.cover_image_url] : undefined,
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

  const guide = await getPublishedArticleBySlug(slug);
  if (!guide) {
    notFound();
  }

  const tCommon = await getTranslations("common");
  const tSeo = await getTranslations("seoPages");
  const content = getArticleLocalizedContent(guide, safeLocale);
  const coverAlt = getArticleCoverAlt(guide, safeLocale);
  const siteUrl = getSiteUrl();
  const pageUrl = `${siteUrl}/${safeLocale}/guides/${guide.slug}`;

  const allProducts = await getPublishedProducts();
  const relatedProducts = guide.relatedProductSlugs
    .map((s) => allProducts.find((p) => p.slug === s))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const faqs = content.faqs ?? [];
  const comparisonRows = content.comparisonRows ?? [];

  const jsonLd: unknown[] = [
    buildArticleSchema({
      siteUrl,
      locale: safeLocale,
      slug: guide.slug,
      title: content.title,
      description: content.metaDescription,
      publishedAt: guide.publishedAt,
      updatedAt: guide.updatedAt,
      imageUrl: guide.cover_image_url,
      articleSection: content.tag,
    }),
    buildBreadcrumbSchema([
      { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
      { name: tSeo("guidesHeading"), url: `${siteUrl}/${safeLocale}/guides` },
      { name: content.title, url: pageUrl },
    ]),
  ];

  if (faqs.length > 0) {
    jsonLd.push(buildFaqSchema(faqs));
  }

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

      {/* Header + Cover + Direct Answer */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="badge-spec">{content.tag}</span>
          <span className="text-[var(--ink-subtle)]">{content.readingTime}</span>
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-bold leading-tight text-[var(--ink-primary)]">
          {content.title}
        </h1>

        {guide.cover_image_url ? (
          <figure className="surface-card overflow-hidden rounded-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={guide.cover_image_url}
              alt={coverAlt}
              className="aspect-[16/9] w-full object-cover"
            />
          </figure>
        ) : null}

        <div className="surface-card rounded-2xl border-[var(--accent-cyan-border)]/70 p-5 sm:p-6 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)]">
            {tSeo("directAnswerLabel")}
          </div>
          <p className="thai-copy text-sm sm:text-base leading-relaxed text-[var(--ink-primary)]">
            {content.directAnswer}
          </p>
        </div>
      </header>

      {/* Spec Comparison Table (Optional) */}
      {comparisonRows.length > 0 ? (
        <section className="surface-card overflow-hidden rounded-2xl">
          <div className="hairline-bottom px-5 py-4">
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {content.comparisonTitle || tSeo("specCol")}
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
                {comparisonRows.map((row) => (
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
      ) : null}

      {/* Sections */}
      <div className="space-y-6">
        {content.sections.map((section, idx) => (
          <section
            key={`${section.heading}-${idx}`}
            className="surface-card rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {section.heading}
            </h2>
            {section.image_url ? (
              <figure className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={section.image_url}
                  alt={section.image_alt?.trim() || section.heading}
                  className="max-h-[420px] w-full object-cover"
                />
                {section.image_alt ? (
                  <figcaption className="px-3 py-2 text-xs text-[var(--ink-subtle)]">
                    {section.image_alt}
                  </figcaption>
                ) : null}
              </figure>
            ) : null}
            <p className="thai-copy whitespace-pre-line text-sm leading-relaxed text-[var(--ink-muted)]">
              {section.body}
            </p>
            {section.bullets && section.bullets.length > 0 ? (
              <ul className="space-y-2 pt-1">
                {section.bullets.map((b, bIdx) => (
                  <li
                    key={`${bIdx}-${b}`}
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
      {faqs.length > 0 ? (
        <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
            {tSeo("guideFaqTitle")}
          </h2>
          <div className="space-y-3">
            {faqs.map((faq) => (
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
      ) : null}

      {/* Trusted News Source References */}
      {guide.sourceReferences.length > 0 ? (
        <section className="surface-elevated rounded-2xl p-5 sm:p-6 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
            {safeLocale === "th" ? "แหล่งข่าวอ้างอิง" : "Source References"}
          </h2>
          <ul className="space-y-2 text-xs sm:text-sm">
            {guide.sourceReferences
              .filter((ref) => {
                try {
                  const p = new URL(ref.url);
                  return p.protocol === "http:" || p.protocol === "https:";
                } catch {
                  return false;
                }
              })
              .map((ref) => (
              <li key={ref.url} className="flex items-start gap-2">
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cyan-text)]" />
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)] hover:underline"
                >
                  <span className="font-semibold">{ref.publisher}:</span>{" "}
                  {ref.title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
