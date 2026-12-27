"use client";

import React, { Suspense, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { ShoppingBag, Menu, X, Shield, PackageSearch, Sun, Moon, BookOpen, User } from "lucide-react";
import { Link, usePathname, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";

interface NavCategoryItem {
  href: string;
  label: string;
  key: string;
}

function NavCategoryLinksStatic({
  items,
  activeKey,
}: {
  items: NavCategoryItem[];
  activeKey?: string | null;
}) {
  return (
    <>
      {items.map((item) => {
        const active = activeKey === item.key;
        return (
          <Link
            key={item.key}
            href={item.href}
            className={`rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
              active
                ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

function NavCategoryLinksActive({
  items,
  pathname,
}: {
  items: NavCategoryItem[];
  pathname: string;
}) {
  const searchParams = useSearchParams();
  let activeKey: string | null = null;
  if (pathname === "/products") {
    activeKey = searchParams.get("category");
  } else if (pathname.startsWith("/category/")) {
    activeKey = pathname.replace("/category/", "").split("/")[0] || null;
  }
  return <NavCategoryLinksStatic items={items} activeKey={activeKey} />;
}

export function Navbar() {
  const t = useTranslations("nav");
  const locale = useLocale() as "th" | "en";
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, currency, setCurrency, cartCount, setCartOpen, hydrated, customer } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);

  // Keep SSR and first client render 100% identical before localStorage hydrates
  const displayCartCount = hydrated ? cartCount : 0;
  const displayCurrency = hydrated ? currency : "THB";
  const displayTheme = hydrated ? theme : "dark";

  const navCategories: NavCategoryItem[] = [
    { href: "/category/mini-pc", label: t("miniPc"), key: "mini-pc" },
    { href: "/category/edge-ai", label: t("edgeAi"), key: "edge-ai" },
    { href: "/category/local-ai", label: t("localAi"), key: "local-ai" },
    { href: "/category/gadgets", label: t("gadgets"), key: "gadgets" },
    { href: "/category/phone-cases", label: t("phoneCases"), key: "phone-cases" },
  ];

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
        <div className="container-lab flex h-full items-center justify-between gap-3">
          {/* Left: Wordmark + Desktop Nav */}
          <div className="flex items-center gap-6 min-w-0">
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
              className="flex items-center gap-2.5 shrink-0 rounded-md focus-visible:outline-2"
            >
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

            <nav
              aria-label="Main navigation"
              className="hidden lg:flex items-center gap-1"
            >
              <Suspense fallback={<NavCategoryLinksStatic items={navCategories} />}>
                <NavCategoryLinksActive items={navCategories} pathname={pathname} />
              </Suspense>
              <Link
                href="/guides"
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                  pathname.startsWith("/guides")
                    ? "bg-[var(--bg-elevated)] text-[var(--accent-cyan-text)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <BookOpen className="h-4 w-4" />
                <span>{t("guides")}</span>
              </Link>
              <Link
                href={hydrated && customer ? "/account" : "/login"}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[var(--accent-cyan-text)] hover:bg-[var(--bg-elevated)]"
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
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                  pathname.startsWith("/track")
                    ? "bg-[var(--bg-elevated)] text-[var(--accent-amber-text)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <PackageSearch className="h-4 w-4" />
                <span>{t("trackOrder")}</span>
              </Link>
            </nav>
          </div>

          {/* Right: Locale, Currency, Admin, Cart */}
          <div className="flex items-center gap-2 shrink-0">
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
                  className={`min-h-[34px] rounded-md px-2.5 font-mono text-xs font-semibold uppercase transition-colors ${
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
                  className={`mono-num min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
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
              className="surface-elevated inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2.5 text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
              aria-label={displayTheme === "dark" ? t("switchToLight") : t("switchToDark")}
              title={displayTheme === "dark" ? t("switchToLight") : t("switchToDark")}
            >
              {displayTheme === "dark" ? (
                <Sun className="h-4.5 w-4.5" />
              ) : (
                <Moon className="h-4.5 w-4.5" />
              )}
            </button>

            {/* Member Account / Sign In Link */}
            <Link
              href={hydrated && customer ? "/account" : "/login"}
              className={`surface-elevated inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] ${
                pathname.startsWith("/account") || pathname.startsWith("/login") || pathname.startsWith("/register")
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
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <User className="h-4 w-4 text-[var(--accent-cyan-text)]" />
              )}
              <span className="hidden sm:inline max-w-[96px] truncate">
                {hydrated && customer
                  ? customer.name.split(" ")[0]
                  : t("signIn")}
              </span>
            </Link>

            {/* Admin Link */}
            <Link
              href="/admin"
              className="btn-ghost hidden xl:inline-flex min-h-[44px] px-2.5 text-xs"
              aria-label={t("admin")}
              title={t("admin")}
            >
              <Shield className="h-4 w-4" />
              <span>{t("admin")}</span>
            </Link>

            {/* Cart Trigger */}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="surface-elevated relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 hover:border-[var(--border-strong)] transition-colors"
              aria-label={t("cartCount", { count: displayCartCount })}
            >
              <ShoppingBag className="h-4.5 w-4.5 text-[var(--ink-primary)]" />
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
          <aside className="surface-card absolute inset-y-0 left-0 flex w-[84vw] max-w-xs flex-col rounded-none border-r border-[var(--border-strong)] p-5 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <span className="font-display text-lg font-bold tracking-[0.08em]">
                CASESINI
              </span>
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
              {navCategories.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/category/accessories"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              >
                {t("accessories")}
              </Link>
              <Link
                href="/guides"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-[var(--accent-cyan-text)] hover:bg-[var(--bg-elevated)]"
              >
                <BookOpen className="h-4 w-4" />
                <span>{t("guides")}</span>
              </Link>
              <div className="hairline-top my-3" />
              <Link
                href={hydrated && customer ? "/account" : "/login"}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[var(--accent-cyan-text)] hover:bg-[var(--bg-elevated)]"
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
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-[var(--accent-amber-text)] hover:bg-[var(--bg-elevated)]"
              >
                <PackageSearch className="h-4 w-4" />
                <span>{t("trackOrder")}</span>
              </Link>
              <Link
                href="/admin"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              >
                <Shield className="h-4 w-4" />
                <span>{t("admin")}</span>
              </Link>
            </nav>

            <div className="mt-auto space-y-3 pt-6 hairline-top">
              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--ink-subtle)]">
                  {displayTheme === "dark" ? t("switchToLight") : t("switchToDark")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => displayTheme !== "light" && toggleTheme()}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold ${
                      displayTheme === "light"
                        ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                        : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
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
                        : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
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
                          : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {loc === "th" ? "TH ไทย" : "EN English"}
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
                          : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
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
