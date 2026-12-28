import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { StoreProviders } from "@/components/StoreProviders";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CartDrawer } from "@/components/CartDrawer";
import { FloatingChatWidget } from "@/components/FloatingChatWidget";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = (
    hasLocale(routing.locales, locale) ? locale : routing.defaultLocale
  ) as "th" | "en";
  const t = await getTranslations({ locale: safeLocale, namespace: "meta" });
  const title = t("siteTitle");
  const description = t("siteDescription");

  return {
    title: {
      default: title,
      template: "%s | CASESINI",
    },
    description,
    alternates: buildLocaleAlternates(safeLocale, ""),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: "",
      title,
      description,
    }),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <StoreProviders>
        <div className="flex min-h-screen flex-col">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn-primary"
          >
            {locale === "th" ? "ข้ามไปยังเนื้อหาหลัก" : "Skip to main content"}
          </a>
          <Navbar />
          <main id="main-content" className="flex-1">{children}</main>
          <Footer />
          <CartDrawer />
          <FloatingChatWidget />
        </div>
      </StoreProviders>
    </NextIntlClientProvider>
  );
}
