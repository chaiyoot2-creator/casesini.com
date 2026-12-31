import React from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  ArrowRight,
  BellRing,
  Bot,
  Check,
  Clock,
  Cpu,
  CreditCard,
  Gauge,
  Layers,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Truck,
  Wallet,
  Cable,
  PackageCheck,
} from "lucide-react";
import { getPublishedProducts } from "./_lib/catalog";
import { Link } from "@/components/navigation";
import { ProductCard } from "@/components/ProductCard";
import { ProductVisual } from "@/components/ProductVisual";
import { CATEGORY_VISUAL_IMAGES, HERO_SHOWCASE_IMAGE } from "@/lib/category-visuals";
import { INSTALLMENT_PLANS } from "@/lib/installments";
import { CUSTOMER_WORKFLOW_STAGES, PRODUCT_CATEGORIES } from "@/components/types";
import { formatMoney } from "@/lib/pricing";
import { getSiteUrl } from "@/lib/env";
import {
  getArticleLocalizedContent,
  getPublishedArticles,
} from "@/lib/content/articles";
import {
  buildOrganizationSchema,
  buildWebSiteSchema,
  serializeJsonLd,
} from "@/lib/seo/schema";
import type { ProductCategory } from "@/db/schema";

export const dynamic = "force-dynamic";

const CATEGORY_ICONS: Record<ProductCategory, React.ComponentType<{ className?: string }>> = {
  "mini-pc": Cpu,
  "edge-ai": Gauge,
  "local-ai": Layers,
  "ai-companions": Sparkles,
  "ai-robotics": Bot,
  gadgets: Terminal,
  "phone-cases": Smartphone,
  accessories: Cable,
};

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

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const t = await getTranslations("home");
  const tCat = await getTranslations("categories");
  const tCatDesc = await getTranslations("categoryDescriptions");
  const tStages = await getTranslations("stages");
  const tCommon = await getTranslations("common");

  const products = await getPublishedProducts();
  const flagship =
    products.find((p) => p.category === "local-ai") ??
    products.find((p) => p.category === "mini-pc") ??
    products[0];

  const flagshipContent = flagship
    ? safeLocale === "th"
      ? flagship.th_content
      : flagship.en_content
    : null;
  const flagshipVariant = flagship?.variants[0];
  const siteUrl = getSiteUrl();
  const guides = (await getPublishedArticles()).slice(0, 3);
  const homeJsonLd = [
    buildOrganizationSchema(siteUrl),
    buildWebSiteSchema(siteUrl, safeLocale),
  ];

  return (
    <div className="container-lab space-y-14 py-8 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(homeJsonLd) }}
      />
      {/* 1. Bento Hero */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Primary Flagship Tile */}
        <div className="surface-card tech-grid-bg tech-radial-bg relative overflow-hidden rounded-2xl p-6 sm:p-7 lg:col-span-7 flex flex-col justify-between gap-5">
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-preorder">
                <Clock className="h-3.5 w-3.5" />
                {t("heroEyebrow")}
              </span>
              <span className="badge-spec text-[var(--accent-cyan-text)]">
                {t("flagshipLabel")}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[40px] font-bold leading-[1.22] text-balance text-[var(--ink-primary)]">
              {t("heroTitle")}
            </h1>

            <p className="thai-copy max-w-2xl text-sm sm:text-[15px] leading-relaxed text-[var(--ink-muted)]">
              {t("heroSubtitle")}
            </p>
          </div>

          {flagship && flagshipContent && flagshipVariant ? (
            <div className="surface-elevated overflow-hidden rounded-xl border border-[var(--border-strong)]">
              <div className="grid grid-cols-1 sm:grid-cols-12 items-center">
                <div className="h-48 sm:h-44 sm:col-span-5 border-b sm:border-b-0 sm:border-r border-[var(--border-hairline)]">
                  <ProductVisual
                    src={flagship.images[0] ?? flagshipVariant.hosted_image_url}
                    alt={flagshipContent.title}
                    category={flagship.category}
                    sku={flagshipVariant.sku}
                    stampLabel={`${flagship.eta_min_days}–${flagship.eta_max_days}d`}
                    priority
                  />
                </div>
                <div className="p-4 sm:col-span-7 space-y-2.5">
                  <div className="line-clamp-1 text-sm font-semibold text-[var(--ink-primary)]">
                    {flagshipContent.title}
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="mono-num text-xl font-bold text-[var(--accent-amber-text)]">
                      {formatMoney(flagshipVariant.price_thb, "THB", safeLocale)}
                    </span>
                    <span className="mono-num text-xs text-[var(--ink-muted)]">
                      {tCommon("approx")}{" "}
                      {formatMoney(flagshipVariant.price_usd, "USD", safeLocale)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/products/${flagship.slug}`}
                      className="btn-primary btn-sm"
                    >
                      <span>{t("heroCtaPrimary")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link href="/products" className="btn-secondary btn-sm">
                      {t("heroCtaSecondary")}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Link href="/products" className="btn-primary">
                  <span>{t("heroCtaSecondary")}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/guides" className="btn-secondary">
                  <span>{t("viewAllGuides")}</span>
                </Link>
              </div>

              <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] aspect-[16/9]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={HERO_SHOWCASE_IMAGE}
                  alt={t("heroTitle")}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-3 pt-8">
                  {(
                    [
                      "50 TOPS NPU",
                      "128GB UNIFIED",
                      "OCuLink 64Gbps",
                      "600D ARAMID",
                    ] as const
                  ).map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--ink-primary)] backdrop-blur-xs"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Bento Column */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* 7-15d Pre-Order Trust Strip */}
          <div className="surface-card flex-1 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("trustCardTitle")}
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <div className="surface-elevated rounded-xl p-3">
                  <div className="mono-num text-xl font-bold text-[var(--accent-amber-text)]">
                    {t("trustEtaValue")}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)]">
                    {t("trustEtaLabel")}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-3">
                  <div className="mono-num text-xl font-bold text-[var(--accent-emerald-text)]">
                    {t("trustQcValue")}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)]">
                    {t("trustQcLabel")}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-3">
                  <div className="mono-num text-xl font-bold text-[var(--accent-cyan-text)]">
                    {t("trustTrackValue")}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)]">
                    {t("trustTrackLabel")}
                  </div>
                </div>
              </div>

              <ul className="mt-4 space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
                {(["trustPoint1", "trustPoint2", "trustPoint3", "trustPoint4"] as const).map(
                  (key) => (
                    <li
                      key={key}
                      className="flex items-start gap-2.5 text-xs text-[var(--ink-muted)]"
                    >
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                        <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                      </span>
                      <span className="thai-copy leading-relaxed text-[var(--ink-primary)]/90">
                        {t(key)}
                      </span>
                    </li>
                  )
                )}
              </ul>
            </div>
            <Link
              href="/track"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
            >
              <Truck className="h-4 w-4" />
              <span>{t("trustTrackLink")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Live Alerts & Tracking Card */}
          <div className="surface-card rounded-2xl border-[var(--accent-emerald-border)]/70 p-5 sm:p-6 space-y-3">
            <span className="badge-verified">
              <BellRing className="h-3.5 w-3.5" />
              {t("alertsCardBadge")}
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              {t("alertsCardTitle")}
            </h2>
            <p className="thai-copy text-xs text-[var(--ink-muted)]">
              {t("alertsCardDesc")}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="badge-spec">
                {t("alertsCardTag")}
              </span>
              <Link
                href="/track"
                className="text-xs font-semibold text-[var(--accent-amber-text)] hover:underline"
              >
                {t("alertsCardCta")} →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 1.5. Installment Financing Promo Banner */}
      <section className="surface-card relative overflow-hidden rounded-2xl border-[var(--accent-amber-border)] p-6 sm:p-7">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-5">
            <span className="badge-preorder">
              <CreditCard className="h-3.5 w-3.5" />
              {t("installmentBannerBadge")}
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-bold leading-snug text-[var(--ink-primary)]">
              {t("installmentBannerTitle")}
            </h2>
            <p className="thai-copy text-xs sm:text-sm leading-relaxed text-[var(--ink-muted)]">
              {t("installmentBannerDesc")}
            </p>
            <div className="pt-1">
              <Link href="/products" className="btn-primary btn-sm">
                <span>{t("installmentBannerCta")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="surface-elevated rounded-xl border border-[var(--border-strong)] p-4">
                <div className="text-xs font-semibold text-[var(--accent-cyan-text)]">
                  {t("installmentTier10Title")}
                </div>
                <p className="thai-copy mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                  {t("installmentTier10Banks")}
                </p>
              </div>
              <div className="surface-elevated rounded-xl border border-[var(--accent-amber-border)] p-4">
                <div className="text-xs font-semibold text-[var(--accent-amber-text)]">
                  {t("installmentTier36Title")}
                </div>
                <p className="thai-copy mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                  {t("installmentTier36Banks")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {INSTALLMENT_PLANS.map((bank) => (
                <span
                  key={bank.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: bank.accentColor }}
                  />
                  <span>{safeLocale === "th" ? bank.nameTh : bank.nameEn}</span>
                  <span className="mono-num text-[10px] text-[var(--ink-subtle)]">
                    {bank.monthlyRatePct}% · {bank.maxMonths}m
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Category Bento Grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
              {t("categoriesHeading")}
            </h2>
            <p className="thai-copy mt-1 text-sm text-[var(--ink-muted)]">
              {t("categoriesSub")}
            </p>
          </div>
          <Link
            href="/products"
            className="text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
          >
            {t("viewAll")} →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat];
            const count = products.filter((p) => p.category === cat).length;
            return (
              <Link
                key={cat}
                href={`/category/${cat}`}
                className="surface-card-interactive group flex flex-col overflow-hidden rounded-2xl"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={CATEGORY_VISUAL_IMAGES[cat]}
                    alt={tCat(cat)}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                  <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2.5 py-1.5 text-[var(--accent-cyan-text)] backdrop-blur-xs">
                    <Icon className="h-3.5 w-3.5" />
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--ink-primary)] uppercase">
                      {cat}
                    </span>
                  </div>
                  {count > 0 ? (
                    <span className="mono-num pointer-events-none absolute top-3 right-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)] backdrop-blur-xs">
                      {count}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-amber-text)]">
                      {tCat(cat)}
                    </h3>
                    <p className="thai-copy mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {tCatDesc(cat)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 pt-1 text-xs font-semibold text-[var(--accent-amber-text)]">
                    <span>{t("viewAll")}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Products Grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
              {t("featuredHeading")}
            </h2>
            <p className="thai-copy mt-1 text-sm text-[var(--ink-muted)]">
              {t("featuredSub")}
            </p>
          </div>
          <Link
            href="/products"
            className="text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
          >
            {t("viewAll")} →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.slice(0, 6).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* 4. 6-Stage How Pre-Order Works */}
      <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            {t("howTitle")}
          </h2>
          <p className="thai-copy mt-1.5 text-sm text-[var(--ink-muted)]">
            {t("howSub")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {CUSTOMER_WORKFLOW_STAGES.map((stage, idx) => (
            <div key={stage} className="surface-elevated rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="stepper-node stepper-node-active h-7 w-7 text-[11px]">
                  0{idx + 1}
                </span>
                <span className="text-sm font-semibold text-[var(--ink-primary)]">
                  {tStages(`${stage}.label`)}
                </span>
              </div>
              <p className="thai-copy text-xs text-[var(--ink-muted)]">
                {tStages(`${stage}.desc`)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4.5 Buying Guides & Comparisons (GEO / AEO) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
              {t("guidesHeading")}
            </h2>
            <p className="thai-copy mt-1 text-sm text-[var(--ink-muted)]">
              {t("guidesSub")}
            </p>
          </div>
          <Link
            href="/guides"
            className="text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
          >
            {t("viewAllGuides")} →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {guides.map((guide) => {
            const gContent = getArticleLocalizedContent(guide, safeLocale);
            return (
              <Link
                key={guide.slug}
                href={`/guides/${guide.slug}`}
                className="surface-card-interactive group flex flex-col justify-between gap-3 rounded-xl p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="badge-spec">{gContent.tag}</span>
                    <span className="text-[var(--ink-subtle)]">
                      {gContent.readingTime}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold leading-snug text-[var(--ink-primary)] group-hover:text-[var(--accent-amber-text)]">
                    {gContent.title}
                  </h3>
                  <p className="thai-copy line-clamp-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                    {gContent.directAnswer}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-amber-text)]">
                  <span>{t("readGuide")}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 5. Payment Trust Strip */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
          <ShieldCheck className="h-5 w-5 text-[var(--accent-emerald-text)]" />
          <span>{t("paymentStripTitle")}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-elevated flex items-center gap-3 rounded-xl px-4 py-3 text-xs font-medium text-[var(--ink-primary)]">
            <QrCode className="h-4.5 w-4.5 shrink-0 text-[var(--accent-amber-text)]" />
            <span>{t("paymentPromptpay")}</span>
          </div>
          <div className="surface-elevated flex items-center gap-3 rounded-xl px-4 py-3 text-xs font-medium text-[var(--ink-primary)]">
            <CreditCard className="h-4.5 w-4.5 shrink-0 text-[var(--accent-cyan-text)]" />
            <span>{t("paymentCards")}</span>
          </div>
          <div className="surface-elevated flex items-center gap-3 rounded-xl px-4 py-3 text-xs font-medium text-[var(--ink-primary)]">
            <Wallet className="h-4.5 w-4.5 shrink-0 text-[var(--accent-emerald-text)]" />
            <span>{t("paymentWallet")}</span>
          </div>
          <div className="surface-elevated flex items-center gap-3 rounded-xl px-4 py-3 text-xs font-medium text-[var(--ink-primary)]">
            <PackageCheck className="h-4.5 w-4.5 shrink-0 text-[var(--accent-cyan-text)]" />
            <span>{t("paymentPaypal")}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
