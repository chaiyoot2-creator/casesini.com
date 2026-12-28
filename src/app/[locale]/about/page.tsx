import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  CreditCard,
  Globe2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { Link } from "@/components/navigation";
import { PRODUCT_CATEGORIES } from "@/components/types";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import { getSiteUrl } from "@/lib/env";
import { serializeJsonLd } from "@/lib/seo/schema";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const t = await getTranslations({ locale: safeLocale, namespace: "aboutPage" });

  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: buildLocaleAlternates(safeLocale, "/about"),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: "/about",
      title: t("metaTitle"),
      description: t("metaDescription"),
    }),
  };
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const t = await getTranslations("aboutPage");
  const tCat = await getTranslations("categories");
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: t("metaTitle"),
    description: t("metaDescription"),
    url: `${siteUrl}/${safeLocale}/about`,
    mainEntity: {
      "@type": "Organization",
      name: "CASESINI",
      legalName: "ห้างหุ้นส่วนจำกัด 888 อินเตอร์เทรด (888 Intertrade Limited Partnership)",
      url: siteUrl,
      email: "casesini1@gmail.com",
      telephone: "+66-65-585-6858",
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

  const pillars = [
    {
      key: "pillar1",
      icon: Cpu,
      tone: "text-[var(--accent-cyan-text)] bg-[var(--accent-cyan-soft)]",
    },
    {
      key: "pillar2",
      icon: ShieldCheck,
      tone: "text-[var(--accent-emerald-text)] bg-[var(--accent-emerald-soft)]",
    },
    {
      key: "pillar3",
      icon: CreditCard,
      tone: "text-[var(--accent-amber-text)] bg-[var(--accent-amber-soft)]",
    },
    {
      key: "pillar4",
      icon: Truck,
      tone: "text-[var(--accent-cyan-text)] bg-[var(--accent-cyan-soft)]",
    },
  ] as const;

  const stats = [
    { value: "7–15d", label: t("statEta") },
    { value: "100%", label: t("statQc") },
    { value: "6-Step", label: t("statTracking") },
    { value: "36 Mo", label: t("statInstallment") },
  ];

  return (
    <div className="container-lab space-y-12 py-8 sm:py-12">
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

      {/* Hero Section */}
      <section className="surface-card tech-grid-bg tech-radial-bg relative overflow-hidden rounded-2xl p-6 sm:p-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <span className="badge-spec text-[var(--accent-cyan-text)]">
              <Sparkles className="h-3.5 w-3.5" />
              {t("heroBadge")}
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-balance text-[var(--ink-primary)]">
              {t("heroTitle")}
            </h1>
            <p className="thai-copy text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              {t("heroLead")}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/products" className="btn-primary">
                <span>{t("ctaCatalog")}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/contact" className="btn-secondary">
                <span>{t("ctaContact")}</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-5">
            {stats.map((s) => (
              <div
                key={s.label}
                className="surface-elevated rounded-xl border border-[var(--border-strong)] p-4"
              >
                <div className="mono-num text-2xl font-bold text-[var(--accent-amber-text)]">
                  {s.value}
                </div>
                <div className="mt-1 text-xs leading-snug text-[var(--ink-muted)]">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Story & Global Sourcing Promise */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="surface-card rounded-2xl p-6 sm:p-8 lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-cyan-text)]">
            <Globe2 className="h-4 w-4" />
            <span>{t("storyEyebrow")}</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            {t("storyTitle")}
          </h2>
          <p className="thai-copy text-sm leading-relaxed text-[var(--ink-muted)]">
            {t("storyP1")}
          </p>
          <p className="thai-copy text-sm leading-relaxed text-[var(--ink-muted)]">
            {t("storyP2")}
          </p>
          <ul className="space-y-2.5 pt-2">
            {(["promise1", "promise2", "promise3"] as const).map((k) => (
              <li key={k} className="flex items-start gap-2.5 text-sm text-[var(--ink-primary)]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-emerald-text)]" />
                <span className="thai-copy">{t(k)}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Legal Entity & Trust Card */}
        <div className="surface-card rounded-2xl border-[var(--accent-emerald-border)]/70 p-6 sm:p-8 lg:col-span-5 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <span className="badge-verified">
              <Building2 className="h-3.5 w-3.5" />
              {t("entityBadge")}
            </span>
            <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
              {t("entityName")}
            </h2>
            <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
              {t("entityDesc")}
            </p>
            <dl className="space-y-3 border-t border-[var(--border-hairline)] pt-4 text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-amber-text)]" />
                <dd className="thai-copy text-xs leading-relaxed text-[var(--ink-primary)]">
                  {t("entityAddress")}
                </dd>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
                <dd>
                  <a
                    href="tel:+66655856858"
                    className="mono-num text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]"
                  >
                    065-585-6858
                  </a>
                </dd>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-[var(--accent-emerald-text)]" />
                <dd>
                  <a
                    href="mailto:casesini1@gmail.com"
                    className="mono-num text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]"
                  >
                    casesini1@gmail.com
                  </a>
                </dd>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                <dd className="text-xs text-[var(--ink-muted)]">{t("entityHours")}</dd>
              </div>
            </dl>
          </div>
          <Link href="/contact" className="btn-secondary w-full justify-center">
            <span>{t("entityCta")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* 4 Core Pillars */}
      <section className="space-y-5">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            {t("pillarsHeading")}
          </h2>
          <p className="thai-copy text-sm text-[var(--ink-muted)]">
            {t("pillarsSub")}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map(({ key, icon: Icon, tone }) => (
            <div
              key={key}
              className="surface-card rounded-2xl p-5 space-y-3"
            >
              <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t(`${key}Title`)}
              </h3>
              <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
                {t(`${key}Desc`)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6 Categories Quick Explore */}
      <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ink-primary)]">
              {t("categoriesHeading")}
            </h2>
            <p className="thai-copy mt-1 text-xs sm:text-sm text-[var(--ink-muted)]">
              {t("categoriesSub")}
            </p>
          </div>
          <Link
            href="/products"
            className="text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
          >
            {t("ctaCatalog")} →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {PRODUCT_CATEGORIES.map((cat) => (
            <Link
              key={cat}
              href={`/category/${cat}`}
              className="surface-elevated rounded-xl border border-[var(--border-hairline)] px-4 py-3 text-center text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-amber-border)] hover:text-[var(--accent-amber-text)]"
            >
              {tCat(cat)}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
