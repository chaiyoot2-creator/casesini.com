import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthClient } from "@/components/AuthClient";
import { getCustomerFromServerCookies } from "@/lib/customer-auth";
import { getConfiguredOAuthProviders } from "@/lib/oauth";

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
    title: t("registerTitle"),
    robots: { index: false, follow: false },
  };
}

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; provider?: string; next?: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const session = await getCustomerFromServerCookies();
  if (session) {
    redirect(`/${safeLocale}/account`);
  }

  const sp = await searchParams;
  return (
    <AuthClient
      initialMode="register"
      configuredOAuth={getConfiguredOAuthProviders()}
      initialError={sp.error ?? null}
      initialErrorProvider={sp.provider ?? null}
      nextPath={sp.next ?? null}
    />
  );
}
