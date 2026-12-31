import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getPublishedProducts } from "./_lib/catalog";
import { HomeLandingLegacy } from "@/components/HomeLandingLegacy";
import { HomeLandingModern } from "@/components/HomeLandingModern";
import { getSiteUrl } from "@/lib/env";
import { getPublishedArticles } from "@/lib/content/articles";
import {
  buildOrganizationSchema,
  buildWebSiteSchema,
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
  return {
    title: { absolute: t("siteTitle") },
    description: t("siteDescription"),
  };
}

function resolveHomeVariant(searchParams?: {
  design?: string | string[];
  preview?: string | string[];
}): "modern" | "legacy" {
  const pickFirst = (value: string | string[] | undefined): string | undefined =>
    Array.isArray(value) ? value[0] : value;

  const rawParam = (
    pickFirst(searchParams?.design) ?? pickFirst(searchParams?.preview)
  )
    ?.trim()
    .toLowerCase();

  if (rawParam === "legacy" || rawParam === "modern") {
    return rawParam;
  }

  return process.env.NEXT_PUBLIC_HOME_VARIANT?.trim().toLowerCase() === "legacy"
    ? "legacy"
    : "modern";
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{
    design?: string | string[];
    preview?: string | string[];
  }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const variant = resolveHomeVariant(resolvedSearchParams);

  const [products, allGuides] = await Promise.all([
    getPublishedProducts(),
    getPublishedArticles(),
  ]);
  const guides = allGuides.slice(0, 3);
  const siteUrl = getSiteUrl();
  const homeJsonLd = [
    buildOrganizationSchema(siteUrl),
    buildWebSiteSchema(siteUrl, safeLocale),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(homeJsonLd) }}
      />
      {variant === "legacy" ? (
        <HomeLandingLegacy
          locale={safeLocale}
          products={products}
          guides={guides}
        />
      ) : (
        <HomeLandingModern
          locale={safeLocale}
          products={products}
          guides={guides}
        />
      )}
    </>
  );
}
