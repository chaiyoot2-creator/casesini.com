"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Clock, ShieldCheck, CreditCard, ArrowRight, BellRing } from "lucide-react";
import { Link } from "./navigation";
import { VISIBLE_PRODUCT_CATEGORIES } from "./types";
import { BrandLogo } from "./BrandLogo";
import {
  FacebookIcon,
  LineIcon,
  WhatsAppIcon,
} from "./FloatingChatWidget";
import { SOCIAL_CHAT_CHANNELS } from "@/lib/social-channels";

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
            <Link href="/" className="inline-flex items-center" aria-label="CASESINI Home">
              <BrandLogo size="md" />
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
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {SOCIAL_CHAT_CHANNELS.map((ch) => (
                <a
                  key={ch.id}
                  href={ch.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                >
                  <span
                    className="flex h-4 w-4 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: ch.brandBg }}
                  >
                    {ch.id === "line" ? (
                      <LineIcon className="h-2.5 w-2.5" />
                    ) : ch.id === "facebook" ? (
                      <FacebookIcon className="h-2.5 w-2.5" />
                    ) : (
                      <WhatsAppIcon className="h-2.5 w-2.5" />
                    )}
                  </span>
                  <span>
                    {ch.id === "line"
                      ? "LINE"
                      : ch.id === "facebook"
                      ? "Facebook"
                      : "WhatsApp"}
                  </span>
                </a>
              ))}
            </div>
          </div>

          {/* Categories */}
          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
              {t("categoriesHeading")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {VISIBLE_PRODUCT_CATEGORIES.map((cat) => (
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
                  href="/about"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {t("aboutLink")}
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  {t("contactLink")}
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
          <div className="space-y-1">
            <p>{t("rights", { year: new Date().getFullYear() })}</p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {t("companyLine")}
            </p>
          </div>
          <p>{t("domainNote")}</p>
        </div>
      </div>
    </footer>
  );
}
