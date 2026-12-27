import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TrackClient } from "@/components/TrackClient";
import { NOINDEX_ROBOTS } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "meta" });
  return { title: t("trackTitle"), robots: NOINDEX_ROBOTS };
}

export default async function TrackPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ orderNumber?: string; contact?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale === "en" ? "en" : "th");
  const t = await getTranslations("track");

  return (
    <div className="container-lab py-8 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[var(--ink-primary)]">
          {t("title")}
        </h1>
        <p className="thai-copy mt-2 max-w-2xl text-sm text-[var(--ink-muted)]">
          {t("subtitle")}
        </p>
      </div>
      <TrackClient
        initialOrderNumber={sp.orderNumber ?? ""}
        initialContact={sp.contact ?? ""}
      />
    </div>
  );
}
