import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  ArrowRight,
  Building2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Headphones,
  Mail,
  MapPin,
  PackageSearch,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { Link } from "@/components/navigation";
import {
  FacebookIcon,
  LineIcon,
  WhatsAppIcon,
} from "@/components/FloatingChatWidget";
import { SOCIAL_CHAT_CHANNELS } from "@/lib/social-channels";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import { getSiteUrl } from "@/lib/env";
import { serializeJsonLd } from "@/lib/seo/schema";

const GOOGLE_MAPS_QUERY = encodeURIComponent(
  "288 หมู่ 8 ต.เมืองพาน อ.พาน จ.เชียงราย 57120"
);
const GOOGLE_MAPS_LINK = `https://www.google.com/maps/search/?api=1&query=${GOOGLE_MAPS_QUERY}`;
const GOOGLE_MAPS_EMBED = `https://maps.google.com/maps?q=${GOOGLE_MAPS_QUERY}&z=15&output=embed`;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "contactPage" });

  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: buildLocaleAlternates(safeLocale, "/contact"),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: "/contact",
      title: t("metaTitle"),
      description: t("metaDescription"),
    }),
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const t = await getTranslations("contactPage");
  const tChat = await getTranslations("chatWidget");
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: t("metaTitle"),
    description: t("metaDescription"),
    url: `${siteUrl}/${safeLocale}/contact`,
    mainEntity: {
      "@type": "LocalBusiness",
      name: "CASESINI — หจก. 888 อินเตอร์เทรด",
      legalName: "ห้างหุ้นส่วนจำกัด 888 อินเตอร์เทรด (888 Intertrade Limited Partnership)",
      url: siteUrl,
      email: "casesini1@gmail.com",
      telephone: "+66-65-585-6858",
      openingHours: "Mo-Su 09:00-22:00",
      address: {
        "@type": "PostalAddress",
        streetAddress: "288 หมู่ 8 ต.เมืองพาน อ.พาน",
        addressLocality: "Phan",
        addressRegion: "Chiang Rai",
        postalCode: "57120",
        addressCountry: "TH",
      },
      sameAs: [
        "https://www.facebook.com/casesini",
        "https://lin.ee/ytiGk2H",
      ],
    },
  };

  const helpTopics = [
    {
      key: "topic1",
      icon: Headphones,
      href: "https://lin.ee/ytiGk2H",
      external: true,
    },
    {
      key: "topic2",
      icon: PackageSearch,
      href: "/track",
      external: false,
    },
    {
      key: "topic3",
      icon: CreditCard,
      href: "/products",
      external: false,
    },
    {
      key: "topic4",
      icon: FileText,
      href: "mailto:casesini1@gmail.com?subject=B2B%20Quotation%20Request%20-%20CASESINI",
      external: true,
    },
  ] as const;

  return (
    <div className="container-lab space-y-10 py-8 sm:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[var(--ink-subtle)]">
        <Link href="/" className="hover:text-[var(--ink-primary)]">
          {t("breadcrumbHome")}
        </Link>
        <span>/</span>
        <span className="text-[var(--ink-primary)]">{t("breadcrumbCurrent")}</span>
      </nav>

      {/* Hero Header */}
      <section className="surface-card tech-grid-bg tech-radial-bg rounded-2xl p-6 sm:p-10 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge-verified">
            <Clock className="h-3.5 w-3.5" />
            {t("hoursBadge")}
          </span>
          <span className="badge-spec text-[var(--accent-cyan-text)]">
            {t("entityBadge")}
          </span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-[var(--ink-primary)]">
          {t("heroTitle")}
        </h1>
        <p className="thai-copy max-w-2xl text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
          {t("heroLead")}
        </p>
      </section>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Instant Chat Channels + Quick Support Topics */}
        <div className="space-y-6 lg:col-span-7">
          <section className="surface-card rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                {t("chatHeading")}
              </h2>
              <p className="thai-copy mt-1 text-xs sm:text-sm text-[var(--ink-muted)]">
                {t("chatSub")}
              </p>
            </div>

            <div className="space-y-3">
              {SOCIAL_CHAT_CHANNELS.map((ch) => (
                <a
                  key={ch.id}
                  href={ch.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated-hover)]"
                >
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white shadow-sm transition-transform group-hover:scale-105"
                    style={{ backgroundColor: ch.brandBg }}
                  >
                    {ch.id === "line" ? (
                      <LineIcon className="h-6 w-6" />
                    ) : ch.id === "facebook" ? (
                      <FacebookIcon className="h-6 w-6" />
                    ) : (
                      <WhatsAppIcon className="h-6 w-6" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[var(--ink-primary)]">
                        {tChat(`channels.${ch.id}.name`)}
                      </span>
                      {ch.recommended ? (
                        <span className="rounded-full bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald-text)]">
                          {tChat("recommendedBadge")}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {tChat(`channels.${ch.id}.desc`)}
                    </p>
                    <p className="mono-num mt-1 text-[11px] text-[var(--ink-subtle)]">
                      {ch.handle}
                    </p>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-[var(--ink-subtle)] group-hover:text-[var(--ink-primary)]" />
                </a>
              ))}
            </div>
          </section>

          {/* Quick Help Topics */}
          <section className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
              {t("topicsHeading")}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {helpTopics.map(({ key, icon: Icon, href, external }) => {
                const inner = (
                  <>
                    <div className="flex items-center justify-between">
                      <Icon className="h-4.5 w-4.5 text-[var(--accent-amber-text)]" />
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-subtle)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--ink-primary)]" />
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-[var(--ink-primary)]">
                      {t(`${key}Title`)}
                    </div>
                    <p className="thai-copy mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {t(`${key}Desc`)}
                    </p>
                  </>
                );

                return external ? (
                  <a
                    key={key}
                    href={href}
                    target={href.startsWith("mailto:") ? undefined : "_blank"}
                    rel={href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                    className="surface-elevated group block rounded-xl border border-[var(--border-hairline)] p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    {inner}
                  </a>
                ) : (
                  <Link
                    key={key}
                    href={href}
                    className="surface-elevated group block rounded-xl border border-[var(--border-hairline)] p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    {inner}
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Official Registered Office, Phone, Email & Map */}
        <div className="space-y-6 lg:col-span-5">
          <section className="surface-card rounded-2xl border-[var(--border-strong)] p-6 space-y-5">
            <div className="space-y-2">
              <span className="badge-preorder">
                <Building2 className="h-3.5 w-3.5" />
                {t("officeBadge")}
              </span>
              <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                {t("companyName")}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {t("companyLegalSub")}
              </p>
            </div>

            <div className="space-y-4 border-t border-[var(--border-hairline)] pt-4">
              {/* Address */}
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]">
                  <MapPin className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-subtle)]">
                    {t("addressLabel")}
                  </div>
                  <p className="thai-copy mt-0.5 text-sm leading-relaxed text-[var(--ink-primary)]">
                    {t("addressValue")}
                  </p>
                </div>
              </div>

              {/* Phone */}
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]">
                  <Phone className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-subtle)]">
                    {t("phoneLabel")}
                  </div>
                  <a
                    href="tel:+66655856858"
                    className="mono-num mt-0.5 inline-block text-base font-bold text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]"
                  >
                    065-585-6858
                  </a>
                </div>
              </div>

              {/* Email */}
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                  <Mail className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-subtle)]">
                    {t("emailLabel")}
                  </div>
                  <a
                    href="mailto:casesini1@gmail.com"
                    className="mono-num mt-0.5 inline-block text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]"
                  >
                    casesini1@gmail.com
                  </a>
                </div>
              </div>

              {/* Hours */}
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--ink-muted)]">
                  <Clock className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--ink-subtle)]">
                    {t("hoursLabel")}
                  </div>
                  <p className="mt-0.5 text-sm text-[var(--ink-primary)]">
                    {t("hoursValue")}
                  </p>
                </div>
              </div>
            </div>

            {/* Map Embed */}
            <div className="space-y-2.5 pt-1">
              <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                <iframe
                  title={t("mapTitle")}
                  src={GOOGLE_MAPS_EMBED}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-52 w-full border-0"
                />
              </div>
              <a
                href={GOOGLE_MAPS_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary btn-sm w-full justify-center"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>{t("openMapCta")}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </section>

          <div className="surface-card flex items-start gap-3 rounded-2xl p-4 text-xs text-[var(--ink-muted)]">
            <ShieldCheck className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[var(--accent-emerald-text)]" />
            <p className="thai-copy leading-relaxed">{t("trustNote")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
