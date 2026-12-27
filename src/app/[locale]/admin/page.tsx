import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminClient } from "@/components/AdminClient";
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
  return { title: t("adminTitle"), robots: NOINDEX_ROBOTS };
}

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale === "en" ? "en" : "th");
  const t = await getTranslations("admin");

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
      <Suspense fallback={<div className="skeleton-shimmer h-[420px] rounded-2xl" />}>
        <AdminClient />
      </Suspense>
    </div>
  );
}
