"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Cable,
  ChevronDown,
  Cpu,
  Gauge,
  Layers,
  Menu,
  Moon,
  PackageSearch,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  User,
  X,
} from "lucide-react";
import { Link, usePathname, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
import { BrandLogo } from "./BrandLogo";
import { isHiddenStorefrontCategory } from "./types";

interface NavCategoryItem {
  href: string;
  label: string;
  key: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function Navbar() {
  const t = useTranslations("nav");
  const tCatDesc = useTranslations("categoryDescriptions");
  const locale = useLocale() as "th" | "en";
  const pathname = usePathname();
  const router = useRouter();
  const {
    theme,
    toggleTheme,
    currency,
    setCurrency,
    cartCount,
    setCartOpen,
    hydrated,
    customer,
  } = useStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const catDropdownRef = useRef<HTMLDivElement>(null);

  // Keep SSR and first client render 100% identical before localStorage hydrates
  const displayCartCount = hydrated ? cartCount : 0;
  const displayCurrency = hydrated ? currency : "THB";
  const displayTheme = hydrated ? theme : "dark";

  const navCategories: NavCategoryItem[] = (
    [
      { href: "/category/mini-pc", label: t("miniPc"), key: "mini-pc", icon: Cpu },
      { href: "/category/edge-ai", label: t("edgeAi"), key: "edge-ai", icon: Gauge },
      { href: "/category/local-ai", label: t("localAi"), key: "local-ai", icon: Layers },
      { href: "/category/lab-outlet", label: t("labOutlet"), key: "lab-outlet", icon: ShieldCheck },
      { href: "/category/ai-companions", label: t("aiCompanions"), key: "ai-companions", icon: Sparkles },
      { href: "/category/ai-robotics", label: t("aiRobotics"), key: "ai-robotics", icon: Bot },
      { href: "/category/gadgets", label: t("gadgets"), key: "gadgets", icon: Terminal },
      { href: "/category/phone-cases", label: t("phoneCases"), key: "phone-cases", icon: Smartphone },
      { href: "/category/accessories", label: t("accessories"), key: "accessories", icon: Cable },
    ] satisfies NavCategoryItem[]
  ).filter((item) => !isHiddenStorefrontCategory(item.key));

  const isCatalogActive =
    pathname === "/products" || pathname.startsWith("/category/");

  useEffect(() => {
    if (!catOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        catDropdownRef.current &&
        !catDropdownRef.current.contains(e.target as Node)
      ) {
        setCatOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCatOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [catOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleSwitchLocale = (nextLocale: "th" | "en") => {
    if (nextLocale === locale) return;
    const qs =
      typeof window !== "undefined"
        ? window.location.search.replace(/^\?/, "")
        : "";
    const target = qs ? `${pathname}?${qs}` : pathname;
    router.replace(target, { locale: nextLocale });
    setMenuOpen(false);
  };

  return (
    <>
      <header className="surface-glass hairline-bottom sticky top-0 z-40 h-16">
        <div className="container-lab flex h-full items-center justify-between gap-4">
          {/* Left: Mobile Menu + Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="btn-ghost -ml-2 min-h-[44px] min-w-[44px] px-2 lg:hidden"
              aria-label={t("openMenu")}
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link
              href="/"
              className="flex items-center shrink-0 rounded-md focus-visible:outline-2"
              aria-label="CASESINI Home"
            >
              <BrandLogo size="md" />
            </Link>
          </div>

          {/* Center: Clean, Spacious Desktop Navigation (never crowds or wraps) */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {/* Categories Dropdown */}
            <div ref={catDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setCatOpen((v) => !v)}
                aria-expanded={catOpen}
                aria-haspopup="true"
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  isCatalogActive || catOpen
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>{t("categories")}</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    catOpen ? "rotate-180 text-[var(--accent-amber-text)]" : ""
                  }`}
                />
              </button>

              {catOpen ? (
                <div className="surface-card absolute top-full left-0 mt-2 w-[520px] rounded-2xl border border-[var(--border-strong)] p-3 shadow-2xl">
                  <div className="grid grid-cols-2 gap-1.5">
                    {navCategories.map((item) => {
                      const Icon = item.icon;
                      const active = pathname === item.href;
                      return (
                        <Link
                          key={item.key}
                          href={item.href}
                          onClick={() => setCatOpen(false)}
                          className={`group flex items-start gap-3 rounded-xl p-3 transition-colors ${
                            active
                              ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                              : "hover:bg-[var(--bg-elevated)]"
                          }`}
                        >
                          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-cyan-text)] group-hover:border-[var(--accent-cyan-border)]">
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-amber-text)]">
                              {item.label}
                            </span>
                            <span className="thai-copy mt-0.5 line-clamp-1 block text-[11px] text-[var(--ink-muted)]">
                              {tCatDesc(item.key as "mini-pc")}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 border-t border-[var(--border-hairline)] pt-2.5">
                    <Link
                      href="/products"
                      onClick={() => setCatOpen(false)}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-[var(--accent-amber-text)] transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <span>{t("allProducts")}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ) : null}
            </div>

            <Link
              href="/products"
              className={`inline-flex h-10 items-center rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                pathname === "/products"
                  ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("allProducts")}
            </Link>

            <Link
              href="/guides"
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                pathname.startsWith("/guides")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent-cyan-text)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              <span>{t("guides")}</span>
            </Link>

            <Link
              href="/track"
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                pathname.startsWith("/track")
                  ? "bg-[var(--bg-elevated)] text-[var(--accent-amber-text)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <PackageSearch className="h-4 w-4 shrink-0" />
              <span>{t("trackOrder")}</span>
            </Link>
          </nav>

          {/* Right: Compact Utility Controls, Member Account & Cart */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Locale Switcher */}
            <div
              role="group"
              aria-label={t("switchLanguage")}
              className="surface-elevated hidden sm:inline-flex items-center rounded-lg p-0.5"
            >
              {(["th", "en"] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => handleSwitchLocale(loc)}
                  aria-pressed={locale === loc}
                  className={`min-h-[32px] rounded-md px-2 font-mono text-xs font-semibold uppercase whitespace-nowrap transition-colors ${
                    locale === loc
                      ? "bg-[var(--bg-active-pill)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>

            {/* Currency Switcher */}
            <div
              role="group"
              aria-label={t("switchCurrency")}
              className="surface-elevated hidden md:inline-flex items-center rounded-lg p-0.5"
            >
              {(["THB", "USD"] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  aria-pressed={displayCurrency === cur}
                  className={`mono-num min-h-[32px] rounded-md px-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    displayCurrency === cur
                      ? "bg-[var(--bg-active-pill)] text-[var(--accent-amber-text)] shadow-xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {cur === "THB" ? "฿ THB" : "$ USD"}
                </button>
              ))}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="surface-elevated inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
              aria-label={
                displayTheme === "dark"
                  ? t("switchToLight")
                  : t("switchToDark")
              }
              title={
                displayTheme === "dark"
                  ? t("switchToLight")
                  : t("switchToDark")
              }
            >
              {displayTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Member Account / Sign In */}
            <Link
              href={hydrated && customer ? "/account" : "/login"}
              className={`surface-elevated inline-flex h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors hover:border-[var(--border-strong)] ${
                pathname.startsWith("/account") ||
                pathname.startsWith("/login") ||
                pathname.startsWith("/register")
                  ? "border-[var(--accent-cyan-border)] text-[var(--accent-cyan-text)]"
                  : "text-[var(--ink-primary)]"
              }`}
              aria-label={hydrated && customer ? t("account") : t("signIn")}
            >
              {hydrated && customer?.avatar_url ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={customer.avatar_url}
                  alt={customer.name}
                  className="h-5 w-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <User className="h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
              )}
              <span className="hidden sm:inline max-w-[92px] truncate">
                {hydrated && customer
                  ? customer.name.split(" ")[0]
                  : t("signIn")}
              </span>
            </Link>

            {/* Subtle Icon-Only Admin Link on Desktop */}
            <Link
              href="/admin"
              className="surface-elevated hidden xl:inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
              aria-label={t("admin")}
              title={t("admin")}
            >
              <Shield className="h-4 w-4" />
            </Link>

            {/* Cart Trigger */}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="surface-elevated relative inline-flex h-10 min-w-[40px] items-center justify-center rounded-lg px-2.5 hover:border-[var(--border-strong)] transition-colors"
              aria-label={t("cartCount", { count: displayCartCount })}
            >
              <ShoppingBag className="h-4 w-4 text-[var(--ink-primary)]" />
              {displayCartCount > 0 ? (
                <span className="mono-num ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent-amber)] px-1.5 text-[11px] font-bold text-[var(--ink-inverse)]">
                  {displayCartCount}
                </span>
              ) : null}
              <span role="status" aria-atomic="true" className="sr-only">
                {t("cartCount", { count: displayCartCount })}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {menuOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="surface-card absolute inset-y-0 left-0 flex w-[84vw] max-w-xs flex-col rounded-none border-r border-[var(--border-strong)] p-5 shadow-2xl overflow-y-auto">
            <div className="mb-6 flex items-center justify-between">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="btn-ghost min-h-[44px] min-w-[44px] px-2"
                aria-label={t("closeMenu")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex flex-col gap-1">
              <Link
                href="/products"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
              >
                {t("allProducts")}
              </Link>
              {navCategories.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--accent-cyan-text)]" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <Link
                href="/guides"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[var(--accent-cyan-text)] hover:bg-[var(--bg-elevated)]"
              >
                <BookOpen className="h-4 w-4" />
                <span>{t("guides")}</span>
              </Link>
              <div className="hairline-top my-3" />
              <Link
                href={hydrated && customer ? "/account" : "/login"}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold text-[var(--accent-cyan-text)] hover:bg-[var(--bg-elevated)]"
              >
                <User className="h-4 w-4" />
                <span>
                  {hydrated && customer
                    ? `${t("account")} (${customer.name.split(" ")[0]})`
                    : t("signIn")}
                </span>
              </Link>
              <Link
                href="/track"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-[var(--accent-amber-text)] hover:bg-[var(--bg-elevated)]"
              >
                <PackageSearch className="h-4 w-4" />
                <span>{t("trackOrder")}</span>
              </Link>
              <Link
                href="/admin"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              >
                <Shield className="h-4 w-4" />
                <span>{t("admin")}</span>
              </Link>
            </nav>

            <div className="mt-auto space-y-3 pt-6 hairline-top">
              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--ink-subtle)]">
                  {displayTheme === "dark"
                    ? t("switchToLight")
                    : t("switchToDark")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => displayTheme !== "light" && toggleTheme()}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold ${
                      displayTheme === "light"
                        ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                        : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    <span>{t("themeLight")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => displayTheme !== "dark" && toggleTheme()}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold ${
                      displayTheme === "dark"
                        ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                        : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    <span>{t("themeDark")}</span>
                  </button>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--ink-subtle)]">
                  {t("switchLanguage")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["th", "en"] as const).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => handleSwitchLocale(loc)}
                      className={`min-h-[44px] rounded-lg border font-mono text-xs font-semibold uppercase ${
                        locale === loc
                          ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]"
                          : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {loc === "th" ? "ไทย (TH)" : "English (EN)"}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--ink-subtle)]">
                  {t("switchCurrency")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["THB", "USD"] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setCurrency(cur)}
                      className={`mono-num min-h-[44px] rounded-lg border text-xs font-semibold ${
                        displayCurrency === cur
                          ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                          : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {cur === "THB" ? "฿ THB" : "$ USD"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
