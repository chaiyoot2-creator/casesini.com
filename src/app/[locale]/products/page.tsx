import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getPublishedProducts } from "../_lib/catalog";
import { CatalogClient } from "@/components/CatalogClient";
import { getSiteUrl } from "@/lib/env";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import {
  buildBreadcrumbSchema,
  buildCollectionSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "meta" });
  const title = t("catalogTitle");
  const description = t("catalogDescription");
  return {
    title,
    description,
    alternates: buildLocaleAlternates(safeLocale, "/products"),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: "/products",
      title,
      description,
    }),
  };
}

export default async function ProductsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const t = await getTranslations("catalog");
  const tCommon = await getTranslations("common");
  const products = await getPublishedProducts();
  const siteUrl = getSiteUrl();

  const jsonLd = [
    buildCollectionSchema({
      siteUrl,
      locale: safeLocale,
      name: t("title"),
      description: t("subtitle"),
      url: `${siteUrl}/${safeLocale}/products`,
      products,
    }),
    buildBreadcrumbSchema([
      { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
      { name: t("title"), url: `${siteUrl}/${safeLocale}/products` },
    ]),
  ];

  return (
    <div className="container-lab py-8 sm:py-10 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <div>
        <h1 className="font-display text-3xl font-bold text-[var(--ink-primary)]">
          {t("title")}
        </h1>
        <p className="thai-copy mt-2 max-w-2xl text-sm text-[var(--ink-muted)]">
          {t("subtitle")}
        </p>
      </div>

      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="skeleton-shimmer h-[360px] rounded-xl" />
            ))}
          </div>
        }
      >
        <CatalogClient products={products} />
      </Suspense>
    </div>
  );
}
