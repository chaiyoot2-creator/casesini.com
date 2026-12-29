import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ResetPasswordClient } from "@/components/ResetPasswordClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "account" });
  return {
    title: t("resetPasswordTitle"),
    robots: { index: false, follow: false },
  };
}

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale === "en" ? "en" : "th");

  return (
    <Suspense
      fallback={
        <div className="container-lab py-14 text-center text-sm text-[var(--ink-muted)]">
          Loading...
        </div>
      }
    >
      <ResetPasswordClient />
    </Suspense>
  );
}
