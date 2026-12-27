import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, BookOpen } from "lucide-react";
import { Link } from "@/components/navigation";
import { getSiteUrl } from "@/lib/env";
import { getAllGuides, getGuideContent } from "@/lib/seo/guides";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbSchema, serializeJsonLd } from "@/lib/seo/schema";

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
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const tCommon = await getTranslations("common");
  const tSeo = await getTranslations("seoPages");
  const guides = getAllGuides();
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
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {guides.map((guide) => {
          const content = getGuideContent(guide, safeLocale);
          return (
            <Link
              key={guide.slug}
              href={`/guides/${guide.slug}`}
              className="surface-card-interactive group flex flex-col justify-between gap-4 rounded-2xl p-6"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="badge-spec">{content.tag}</span>
                  <span className="text-[var(--ink-subtle)]">
                    {content.readingTime}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent-amber-text)]">
                  {content.title}
                </h2>
                <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
                  {content.directAnswer}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-amber-text)]">
                <span>{tSeo("readGuideCta")}</span>
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
