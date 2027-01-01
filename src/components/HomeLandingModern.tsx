import React from "react";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Bot,
  Cable,
  Check,
  Clock,
  Cpu,
  CreditCard,
  Gauge,
  Layers,
  PackageCheck,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Truck,
  Wallet,
} from "lucide-react";
import { Link } from "@/components/navigation";
import { ProductCard } from "@/components/ProductCard";
import { ProductVisual } from "@/components/ProductVisual";
import {
  HeroEntrance,
  PipelineReveal,
  ScrollReveal,
  SpotlightSurface,
  TelemetryPulse,
} from "@/components/HomeMotionPrimitives";
import type { HomeLandingProps } from "@/components/HomeLandingLegacy";
import {
  CATEGORY_VISUAL_IMAGES,
  HERO_SHOWCASE_IMAGE,
} from "@/lib/category-visuals";
import {
  INSTALLMENT_PLANS,
  getInstallmentHighlights,
} from "@/lib/installments";
import {
  CATEGORY_CODES,
  CUSTOMER_WORKFLOW_STAGES,
  VISIBLE_PRODUCT_CATEGORIES,
  extractTopSpecs,
} from "@/components/types";
import { formatMoney } from "@/lib/pricing";
import { getArticleLocalizedContent } from "@/lib/content/articles";
import type { ProductCategory } from "@/db/schema";

const CATEGORY_ICONS: Record<
  ProductCategory,
  React.ComponentType<{ className?: string }>
> = {
  "mini-pc": Cpu,
  "edge-ai": Gauge,
  "local-ai": Layers,
  "lab-outlet": ShieldCheck,
  "ai-companions": Sparkles,
  "ai-robotics": Bot,
  gadgets: Terminal,
  "phone-cases": Smartphone,
  accessories: Cable,
};

function getStageNodeToneClass(idx: number): string {
  if (idx <= 1) {
    return "border-[var(--accent-cyan-border)] bg-[var(--bg-surface)] text-[var(--accent-cyan-text)]";
  }
  if (idx <= 3) {
    return "border-[var(--accent-amber-border)] bg-[var(--bg-surface)] text-[var(--accent-amber-text)]";
  }
  return "border-[var(--accent-emerald-border)] bg-[var(--bg-surface)] text-[var(--accent-emerald-text)]";
}

export async function HomeLandingModern({
  locale,
  products,
  guides,
}: HomeLandingProps) {
  const t = await getTranslations("home");
  const tCat = await getTranslations("categories");
  const tCatDesc = await getTranslations("categoryDescriptions");
  const tStages = await getTranslations("stages");
  const tCommon = await getTranslations("common");
  const tPdp = await getTranslations("pdp");

  const flagship =
    products.find((p) => p.category === "local-ai") ??
    products.find((p) => p.category === "mini-pc") ??
    products[0];

  const flagshipContent = flagship
    ? locale === "th"
      ? flagship.th_content
      : flagship.en_content
    : null;
  const flagshipVariant = flagship?.variants[0];
  const flagshipSpecs = flagshipContent
    ? extractTopSpecs(flagshipContent.specs, 3)
    : [];
  const flagshipInstallment = flagshipVariant
    ? getInstallmentHighlights(flagshipVariant.price_thb)
    : null;
  const flagshipPrimaryImage =
    flagship?.images[0] ?? flagshipVariant?.hosted_image_url ?? null;
  const flagshipPrimaryAlt =
    (flagshipPrimaryImage &&
      flagshipContent?.image_alts?.[flagshipPrimaryImage]?.trim()) ||
    flagshipContent?.title ||
    t("heroTitle");

  return (
    <div className="pb-16 sm:pb-20">
      {/* 1. Open Editorial Hero Stage + Flagship Pedestal + Unified Telemetry Ribbon */}
      <section className="lab-hero-stage border-b border-[var(--border-hairline)]">
        <div className="container-lab space-y-8 py-9 sm:py-12 lg:space-y-10 lg:py-14">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left Editorial Column */}
            <div className="space-y-5 lg:col-span-6 lg:space-y-6">
              <HeroEntrance step={0}>
                <span className="inline-flex items-center gap-2.5 rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-amber-text)]">
                  <TelemetryPulse tone="amber" size="sm" />
                  <span>{t("heroEyebrow")}</span>
                </span>
              </HeroEntrance>

              <HeroEntrance step={1}>
                <h1
                  className={`font-display text-3xl font-bold text-balance text-[var(--ink-primary)] sm:text-4xl lg:text-[46px] ${
                    locale === "th"
                      ? "leading-[1.24]"
                      : "leading-[1.12] tracking-[-0.02em]"
                  }`}
                >
                  {t("heroTitle")}
                </h1>
              </HeroEntrance>

              <HeroEntrance step={2}>
                <p className="thai-copy max-w-xl text-sm leading-relaxed text-[var(--ink-muted)] sm:text-base">
                  {t("heroSubtitle")}
                </p>
              </HeroEntrance>

              <HeroEntrance step={3}>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {flagship && flagshipContent && flagshipVariant ? (
                    <>
                      <Link
                        href={`/products/${flagship.slug}`}
                        className="btn-primary group px-6"
                      >
                        <span>{t("heroCtaPrimary")}</span>
                        <ArrowRight className="lab-arrow-nudge h-4 w-4 group-hover:translate-x-0.5" />
                      </Link>
                      <Link href="/products" className="btn-secondary px-5">
                        {t("heroCtaSecondary")}
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link href="/products" className="btn-primary group px-6">
                        <span>{t("heroCtaSecondary")}</span>
                        <ArrowRight className="lab-arrow-nudge h-4 w-4 group-hover:translate-x-0.5" />
                      </Link>
                      <Link href="/guides" className="btn-secondary px-5">
                        {t("viewAllGuides")}
                      </Link>
                    </>
                  )}

                  <Link
                    href="/track"
                    className="group inline-flex min-h-[44px] items-center gap-1.5 px-2 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:text-[var(--accent-amber-text)] sm:text-sm"
                  >
                    <Truck className="h-4 w-4 text-[var(--accent-amber-text)]" />
                    <span>{t("trustTrackLink")}</span>
                    <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </HeroEntrance>
            </div>

            {/* Right Flagship Hardware Pedestal */}
            <div className="lg:col-span-6">
              <HeroEntrance step={2}>
                <SpotlightSurface
                  tone="cyan"
                  interactive
                  className="surface-card group overflow-hidden rounded-2xl"
                >
                  {flagship && flagshipContent && flagshipVariant ? (
                    <>
                      <Link
                        href={`/products/${flagship.slug}`}
                        className="relative block aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                      >
                        <ProductVisual
                          src={flagshipPrimaryImage}
                          alt={flagshipPrimaryAlt}
                          category={flagship.category}
                          sku={flagshipVariant.sku}
                          stampLabel={`${flagship.eta_min_days}–${flagship.eta_max_days}d`}
                          priority
                        />
                        <div className="pointer-events-none absolute top-3.5 left-3.5 flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[var(--accent-cyan-text)] backdrop-blur-sm">
                          <span>{t("flagshipLabel")}</span>
                        </div>
                        <div className="pointer-events-none absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] backdrop-blur-sm">
                          <Clock className="h-3 w-3 text-[var(--accent-amber-text)]" />
                          <span className="mono-num">
                            {tCommon("preorderShort", {
                              min: flagship.eta_min_days,
                              max: flagship.eta_max_days,
                            })}
                          </span>
                        </div>
                      </Link>

                      <div className="space-y-4 p-5 sm:p-6">
                        <div className="space-y-2.5">
                          <Link
                            href={`/products/${flagship.slug}`}
                            className="block"
                          >
                            <h2 className="font-display line-clamp-2 text-lg font-bold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-amber-text)] sm:text-xl">
                              {flagshipContent.title}
                            </h2>
                          </Link>

                          {flagshipSpecs.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {flagshipSpecs.map((spec, idx) => (
                                <span
                                  key={idx}
                                  className="badge-spec max-w-full truncate"
                                >
                                  {spec}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-baseline gap-2.5">
                              <span className="mono-num text-2xl font-bold text-[var(--accent-amber-text)]">
                                {formatMoney(
                                  flagshipVariant.price_thb,
                                  "THB",
                                  locale
                                )}
                              </span>
                              <span className="mono-num text-xs text-[var(--ink-muted)]">
                                {tCommon("approx")}{" "}
                                {formatMoney(
                                  flagshipVariant.price_usd,
                                  "USD",
                                  locale
                                )}
                              </span>
                            </div>
                            {flagshipInstallment?.eligible ? (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
                                <CreditCard className="h-3 w-3 shrink-0 text-[var(--accent-amber-text)]" />
                                <span>
                                  {tPdp("installmentFrom", {
                                    monthly: formatMoney(
                                      flagshipInstallment.lowestMonthlyThb,
                                      "THB",
                                      locale
                                    ),
                                  })}
                                </span>
                              </div>
                            ) : null}
                          </div>

                          <Link
                            href={`/products/${flagship.slug}`}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-amber-border)] hover:text-[var(--accent-amber-text)]"
                          >
                            <span>{tCommon("viewDetails")}</span>
                            <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-0.5" />
                          </Link>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={HERO_SHOWCASE_IMAGE}
                          alt={t("heroTitle")}
                          loading="eager"
                          decoding="async"
                          className="lab-media-zoom h-full w-full object-cover group-hover:scale-[1.03]"
                        />
                        <div className="pointer-events-none absolute top-3.5 left-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[var(--accent-cyan-text)] backdrop-blur-sm">
                          {t("flagshipLabel")}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 p-4 sm:px-5">
                        {(
                          [
                            "50 TOPS NPU",
                            "128GB UNIFIED",
                            "OCuLink 64Gbps",
                            "600D ARAMID",
                          ] as const
                        ).map((chip) => (
                          <span key={chip} className="badge-spec">
                            {chip}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </SpotlightSurface>
              </HeroEntrance>
            </div>
          </div>

          {/* Unified Trust Telemetry Ribbon */}
          <HeroEntrance step={4}>
            <div className="surface-card overflow-hidden rounded-2xl">
              <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* Inline Telemetry Readouts (No Nested Cards) */}
                <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] lg:col-span-7">
                  <div className="px-4 py-4 sm:px-6 sm:py-5">
                    <div className="mono-num text-lg font-bold text-[var(--accent-amber-text)] sm:text-2xl">
                      {t("trustEtaValue")}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)] sm:text-xs">
                      {t("trustEtaLabel")}
                    </div>
                  </div>
                  <div className="px-4 py-4 sm:px-6 sm:py-5">
                    <div className="mono-num text-lg font-bold text-[var(--accent-emerald-text)] sm:text-2xl">
                      {t("trustQcValue")}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)] sm:text-xs">
                      {t("trustQcLabel")}
                    </div>
                  </div>
                  <div className="px-4 py-4 sm:px-6 sm:py-5">
                    <div className="mono-num text-lg font-bold text-[var(--accent-cyan-text)] sm:text-2xl">
                      {t("trustTrackValue")}
                    </div>
                    <div className="mt-1 text-[11px] leading-snug text-[var(--ink-muted)] sm:text-xs">
                      {t("trustTrackLabel")}
                    </div>
                  </div>
                </div>

                {/* Live Alerts & Order Tracking Panel */}
                <div className="flex flex-col justify-center gap-2.5 px-5 py-4 sm:px-6 sm:py-5 lg:col-span-5">
                  <div className="flex items-center gap-2.5">
                    <TelemetryPulse tone="emerald" size="sm" />
                    <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)] sm:text-[15px]">
                      {t("alertsCardTitle")}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="badge-spec">{t("alertsCardTag")}</span>
                    <Link
                      href="/track"
                      className="group inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-amber-text)] hover:underline"
                    >
                      <span>{t("alertsCardCta")}</span>
                      <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Trust Assurances Footer Strip */}
              <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 px-5 py-3.5 sm:px-6">
                <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
                  {(
                    [
                      "trustPoint1",
                      "trustPoint2",
                      "trustPoint3",
                      "trustPoint4",
                    ] as const
                  ).map((key) => (
                    <li
                      key={key}
                      className="flex items-start gap-2 text-xs text-[var(--ink-muted)]"
                    >
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                        <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                      </span>
                      <span className="thai-copy leading-relaxed text-[var(--ink-primary)]/90">
                        {t(key)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </HeroEntrance>
        </div>
      </section>

      {/* Main Content Rhythm */}
      <div className="container-lab space-y-16 pt-12 sm:pt-16 lg:space-y-20">
        {/* 2. Installment Financing Highlight */}
        <ScrollReveal as="section">
          <SpotlightSurface
            tone="amber"
            className="surface-card rounded-2xl border-[var(--accent-amber-border)] p-6 sm:p-8"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center lg:gap-8">
              <div className="space-y-3.5 lg:col-span-5">
                <span className="badge-preorder">
                  <CreditCard className="h-3.5 w-3.5" />
                  {t("installmentBannerBadge")}
                </span>
                <h2 className="font-display text-xl font-bold leading-snug text-[var(--ink-primary)] sm:text-2xl">
                  {t("installmentBannerTitle")}
                </h2>
                <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm">
                  {t("installmentBannerDesc")}
                </p>
                <div className="pt-1">
                  <Link href="/products" className="btn-primary btn-sm group">
                    <span>{t("installmentBannerCta")}</span>
                    <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>

              <div className="space-y-4 lg:col-span-7">
                <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-cyan-text)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-cyan)]"
                        aria-hidden="true"
                      />
                      <span>{t("installmentTier10Title")}</span>
                    </div>
                    <p className="thai-copy mt-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {t("installmentTier10Banks")}
                    </p>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-amber-text)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-amber)]"
                        aria-hidden="true"
                      />
                      <span>{t("installmentTier36Title")}</span>
                    </div>
                    <p className="thai-copy mt-2 text-xs leading-relaxed text-[var(--ink-muted)]">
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
                        aria-hidden="true"
                      />
                      <span>
                        {locale === "th" ? bank.nameTh : bank.nameEn}
                      </span>
                      <span className="mono-num text-[10px] text-[var(--ink-subtle)]">
                        {bank.monthlyRatePct}% · {bank.maxMonths}m
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </SpotlightSurface>
        </ScrollReveal>

        {/* 3. 8-Category Matrix (4x2 Desktop Grid) */}
        <section className="space-y-6">
          <ScrollReveal className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-[28px]">
                {t("categoriesHeading")}
              </h2>
              <p className="thai-copy mt-1.5 text-sm text-[var(--ink-muted)]">
                {t("categoriesSub")}
              </p>
            </div>
            <Link
              href="/products"
              className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
            >
              <span>{t("viewAll")}</span>
              <ArrowRight className="lab-arrow-nudge h-4 w-4 group-hover:translate-x-0.5" />
            </Link>
          </ScrollReveal>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
            {VISIBLE_PRODUCT_CATEGORIES.map((cat, idx) => {
              const Icon = CATEGORY_ICONS[cat];
              const count = products.filter((p) => p.category === cat).length;
              return (
                <ScrollReveal
                  key={cat}
                  delayMs={Math.min(idx * 45, 280)}
                  className="h-full"
                >
                  <SpotlightSurface
                    tone="cyan"
                    interactive
                    className="surface-card group flex h-full flex-col overflow-hidden rounded-2xl"
                  >
                    <Link
                      href={`/category/${cat}`}
                      className="flex h-full flex-col"
                    >
                      <div className="relative aspect-[16/11] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={CATEGORY_VISUAL_IMAGES[cat]}
                          alt={tCat(cat)}
                          loading="lazy"
                          decoding="async"
                          className="lab-media-zoom h-full w-full object-cover group-hover:scale-[1.04]"
                        />
                        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2.5 py-1 text-[var(--accent-cyan-text)] backdrop-blur-sm">
                          <Icon className="h-3.5 w-3.5" />
                          <span className="font-mono text-[10px] font-semibold tracking-wider text-[var(--ink-primary)] uppercase">
                            {CATEGORY_CODES[cat]}
                          </span>
                        </div>
                        {count > 0 ? (
                          <span className="mono-num pointer-events-none absolute top-3 right-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-badge-overlay)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-primary)] backdrop-blur-sm">
                            {count}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div>
                          <h3 className="font-display text-base font-semibold text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-amber-text)]">
                            {tCat(cat)}
                          </h3>
                          <p className="thai-copy mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                            {tCatDesc(cat)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 pt-0.5 text-xs font-semibold text-[var(--accent-amber-text)]">
                          <span>{t("viewAll")}</span>
                          <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-1" />
                        </div>
                      </div>
                    </Link>
                  </SpotlightSurface>
                </ScrollReveal>
              );
            })}
          </div>
        </section>

        {/* 4. Featured Pre-Orders */}
        <section className="space-y-6">
          <ScrollReveal className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-[28px]">
                {t("featuredHeading")}
              </h2>
              <p className="thai-copy mt-1.5 text-sm text-[var(--ink-muted)]">
                {t("featuredSub")}
              </p>
            </div>
            <Link
              href="/products"
              className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
            >
              <span>{t("viewAll")}</span>
              <ArrowRight className="lab-arrow-nudge h-4 w-4 group-hover:translate-x-0.5" />
            </Link>
          </ScrollReveal>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.slice(0, 6).map((product, idx) => (
              <ScrollReveal
                key={product.id}
                delayMs={Math.min(idx * 55, 275)}
                className="h-full"
              >
                <div className="lab-card-lift h-full rounded-xl [&>article]:h-full">
                  <ProductCard product={product} />
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* 5. Animated 6-Stage Pre-Order Pipeline */}
        <ScrollReveal as="section">
          <div className="surface-card space-y-8 rounded-2xl p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-[28px]">
                  {t("howTitle")}
                </h2>
                <p className="thai-copy mt-1.5 text-sm text-[var(--ink-muted)]">
                  {t("howSub")}
                </p>
              </div>
              <Link
                href="/track"
                className="group inline-flex items-center gap-2 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-emerald-text)] transition-colors hover:border-[var(--accent-emerald)]"
              >
                <TelemetryPulse tone="emerald" size="sm" />
                <span>{t("trustTrackLink")}</span>
                <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-0.5" />
              </Link>
            </div>

            <PipelineReveal>
              {/* Desktop horizontal beam aligned from node 01 center to node 06 center */}
              <div
                className="pointer-events-none absolute top-[15px] right-[calc((100%-5rem)/6-1rem)] left-4 z-0 hidden lg:block"
                aria-hidden="true"
              >
                <div className="lab-pipeline-rail w-full" />
              </div>

              {/* Mobile vertical beam aligned through node centers */}
              <div
                className="pointer-events-none absolute top-4 bottom-4 left-[15px] z-0 lg:hidden"
                aria-hidden="true"
              >
                <div className="lab-pipeline-rail-vertical h-full" />
              </div>

              <ol className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-6 lg:gap-4">
                {CUSTOMER_WORKFLOW_STAGES.map((stage, idx) => (
                  <li
                    key={stage}
                    className="relative flex items-start gap-4 lg:flex-col lg:items-start lg:gap-3.5"
                  >
                    <span
                      className={`mono-num relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ring-4 ring-[var(--bg-surface)] ${getStageNodeToneClass(
                        idx
                      )}`}
                    >
                      0{idx + 1}
                    </span>
                    <div className="min-w-0 space-y-1 pt-0.5 lg:pt-0">
                      <div className="text-sm font-semibold leading-snug text-[var(--ink-primary)]">
                        {tStages(`${stage}.label`)}
                      </div>
                      <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
                        {tStages(`${stage}.desc`)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </PipelineReveal>
          </div>
        </ScrollReveal>

        {/* 6. Buying Guides & Comparisons (GEO / AEO) */}
        <section className="space-y-6">
          <ScrollReveal className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-[28px]">
                {t("guidesHeading")}
              </h2>
              <p className="thai-copy mt-1.5 text-sm text-[var(--ink-muted)]">
                {t("guidesSub")}
              </p>
            </div>
            <Link
              href="/guides"
              className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-amber-text)] hover:underline"
            >
              <span>{t("viewAllGuides")}</span>
              <ArrowRight className="lab-arrow-nudge h-4 w-4 group-hover:translate-x-0.5" />
            </Link>
          </ScrollReveal>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {guides.map((guide, idx) => {
              const gContent = getArticleLocalizedContent(guide, locale);
              return (
                <ScrollReveal
                  key={guide.slug}
                  delayMs={idx * 65}
                  className="h-full"
                >
                  <SpotlightSurface
                    tone="neutral"
                    interactive
                    className="surface-card group flex h-full flex-col rounded-2xl"
                  >
                    <Link
                      href={`/guides/${guide.slug}`}
                      className="flex h-full flex-col justify-between gap-4 p-5 sm:p-6"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="badge-spec">{gContent.tag}</span>
                          <span className="mono-num text-[var(--ink-subtle)]">
                            {gContent.readingTime}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold leading-snug text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-amber-text)]">
                          {gContent.title}
                        </h3>
                        <p className="thai-copy line-clamp-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                          {gContent.directAnswer}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-amber-text)]">
                        <span>{t("readGuide")}</span>
                        <ArrowRight className="lab-arrow-nudge h-3.5 w-3.5 group-hover:translate-x-1" />
                      </span>
                    </Link>
                  </SpotlightSurface>
                </ScrollReveal>
              );
            })}
          </div>
        </section>

        {/* 7. Payment Trust Strip */}
        <ScrollReveal as="section">
          <div className="surface-card overflow-hidden rounded-2xl">
            <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--accent-emerald-text)]" />
              <h2 className="font-display text-sm font-semibold text-[var(--ink-primary)] sm:text-base">
                {t("paymentStripTitle")}
              </h2>
            </div>
            <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              <div className="flex items-center gap-3 px-5 py-4 text-xs font-medium text-[var(--ink-primary)] sm:border-r sm:border-b sm:border-[var(--border-hairline)] sm:px-6 lg:border-r-0 lg:border-b-0">
                <QrCode className="h-4.5 w-4.5 shrink-0 text-[var(--accent-amber-text)]" />
                <span className="thai-copy leading-snug">
                  {t("paymentPromptpay")}
                </span>
              </div>
              <div className="flex items-center gap-3 px-5 py-4 text-xs font-medium text-[var(--ink-primary)] sm:border-b sm:border-[var(--border-hairline)] sm:px-6 lg:border-b-0">
                <CreditCard className="h-4.5 w-4.5 shrink-0 text-[var(--accent-cyan-text)]" />
                <span className="thai-copy leading-snug">
                  {t("paymentCards")}
                </span>
              </div>
              <div className="flex items-center gap-3 px-5 py-4 text-xs font-medium text-[var(--ink-primary)] sm:border-r sm:border-[var(--border-hairline)] sm:px-6 lg:border-r-0">
                <Wallet className="h-4.5 w-4.5 shrink-0 text-[var(--accent-emerald-text)]" />
                <span className="thai-copy leading-snug">
                  {t("paymentWallet")}
                </span>
              </div>
              <div className="flex items-center gap-3 px-5 py-4 text-xs font-medium text-[var(--ink-primary)] sm:px-6">
                <PackageCheck className="h-4.5 w-4.5 shrink-0 text-[var(--accent-cyan-text)]" />
                <span className="thai-copy leading-snug">
                  {t("paymentPaypal")}
                </span>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}
