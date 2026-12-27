import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AccountDashboardClient } from "@/components/AccountDashboardClient";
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
    title: t("dashboardTitle"),
    robots: { index: false, follow: false },
  };
}

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const session = await getCustomerFromServerCookies();
  if (!session) {
    redirect(`/${safeLocale}/login?next=/${safeLocale}/account`);
  }

  return (
    <AccountDashboardClient
      configuredOAuth={getConfiguredOAuthProviders()}
    />
  );
}
