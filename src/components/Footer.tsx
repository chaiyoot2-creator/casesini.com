"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Clock, ShieldCheck, CreditCard, ArrowRight, BellRing } from "lucide-react";
import { Link } from "./navigation";
import { PRODUCT_CATEGORIES } from "./types";

export function Footer() {
  const t = useTranslations("footer");
  const tCat = useTranslations("categories");
  const tNav = useTranslations("nav");

  return (
    <footer className="hairline-top mt-16 bg-[var(--bg-subtle)]">
      <div className="container-lab py-12">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)]"
                aria-hidden="true"
              >
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--accent-cyan)]" />
              </span>
              <span className="font-display text-lg font-bold tracking-[0.08em] text-[var(--ink-primary)]">
                CASESINI
              </span>
            </Link>
            <p className="thai-copy mt-4 max-w-sm text-sm text-[var(--ink-muted)]">
              {t("tagline")}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="badge-preorder">
                <Clock className="h-3.5 w-3.5" />
                {t("trustPreorder")}
              </span>
              <span className="badge-verified">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("trustQc")}
              </span>
              <span className="badge-spec">
                <CreditCard className="h-3.5 w-3.5" />
                {t("trustPayments")}
              </span>
            </div>
          </div>

          {/* Categories */}
          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
              {t("categoriesHeading")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {PRODUCT_CATEGORIES.map((cat) => (
                <li key={cat}>
                  <Link
                    href={`/category/${cat}`}
                    className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                  >
                    {tCat(cat)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support / Orders */}
          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
              {t("supportHeading")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link
                  href="/products"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {tNav("allProducts")}
                </Link>
              </li>
              <li>
                <Link
                  href="/guides"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {tNav("guides")}
                </Link>
              </li>
              <li>
                <Link
                  href="/track"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {tNav("trackOrder")}
                </Link>
              </li>
              <li>
                <Link
                  href="/checkout"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {tNav("cart")}
                </Link>
              </li>
              <li>
                <Link
                  href="/admin"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {tNav("admin")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Pre-Order Tracking & Alerts Card */}
          <div className="lg:col-span-4">
            <div className="surface-card rounded-xl border-[var(--border-strong)] p-5">
              <div className="flex items-center gap-2">
                <span className="badge-verified">
                  <BellRing className="h-3.5 w-3.5" />
                  {t("trackCardBadge")}
                </span>
              </div>
              <p className="thai-copy mt-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                {t("trackCardDesc")}
              </p>
              <Link
                href="/track"
                className="btn-secondary btn-sm mt-4 inline-flex items-center gap-1.5"
              >
                <span>{t("trackCardCta")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="hairline-top mt-10 flex flex-col gap-2 pt-6 text-xs text-[var(--ink-subtle)] sm:flex-row sm:items-center sm:justify-between">
          <p>{t("rights", { year: new Date().getFullYear() })}</p>
          <p>{t("domainNote")}</p>
        </div>
      </div>
    </footer>
  );
}
