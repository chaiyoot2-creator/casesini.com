import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckoutSuccessClient } from "@/components/CheckoutSuccessClient";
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
  return { title: t("checkoutTitle"), robots: NOINDEX_ROBOTS };
}

export default async function CheckoutSuccessPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale === "en" ? "en" : "th");

  return (
    <div className="container-lab py-10 sm:py-14">
      <Suspense fallback={null}>
        <CheckoutSuccessClient />
      </Suspense>
    </div>
  );
}
