"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Link2,
  Loader2,
  LogOut,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Shield,
  ShoppingBag,
  Truck,
  User,
} from "lucide-react";
import { Link, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
import { PreorderStepper, type TimelineEventItem } from "./PreorderStepper";
import { FacebookIcon, GoogleIcon, LineIcon } from "./SocialBrandIcons";
import { formatMoney } from "@/lib/pricing";
import type {
  Currency,
  FulfillmentStage,
  OAuthProvider,
  ShippingAddress,
} from "@/db/schema";
import type { ConfiguredOAuthMap } from "@/lib/oauth";

interface AccountOrderItem {
  sku: string;
  slug: string | null;
  title_snapshot: string;
  qty: number;
  unit_price: number;
  currency: Currency;
}

interface AccountOrder {
  id: string;
  order_number: string;
  created_at: string;
  updated_at: string;
  currency: Currency;
  subtotal: number;
  shipping_fee: number;
  total_amount: number;
  payment_provider: "paysolutions" | "paypal";
  payment_status: "pending" | "paid" | "failed" | "expired" | "refunded";
  fulfillment_stage: FulfillmentStage;
  tracking_number: string | null;
  carrier: string | null;
  line_linked: boolean;
  line_bind_url: string | null;
  eta_min_days: number;
  eta_max_days: number;
  shipping_address: ShippingAddress;
  items: AccountOrderItem[];
  timeline: TimelineEventItem[];
}

interface OrderSummary {
  total: number;
  awaiting_payment: number;
  in_progress: number;
  delivered: number;
}

interface OAuthAccountInfo {
  provider: OAuthProvider;
  provider_email: string | null;
  provider_name: string | null;
  created_at: string;
}

type DashboardTab = "orders" | "profile" | "security";
type OrderFilter = "all" | "awaiting_payment" | "in_progress" | "delivered";

const COUNTRIES = [
  { code: "TH", labelTh: "ไทย (TH)", labelEn: "Thailand (TH)" },
  { code: "SG", labelTh: "สิงคโปร์ (SG)", labelEn: "Singapore (SG)" },
  { code: "US", labelTh: "สหรัฐอเมริกา (US)", labelEn: "United States (US)" },
  { code: "JP", labelTh: "ญี่ปุ่น (JP)", labelEn: "Japan (JP)" },
  { code: "GB", labelTh: "สหราชอาณาจักร (GB)", labelEn: "United Kingdom (GB)" },
  { code: "AU", labelTh: "ออสเตรเลีย (AU)", labelEn: "Australia (AU)" },
] as const;

export function AccountDashboardClient({
  configuredOAuth,
}: {
  configuredOAuth: ConfiguredOAuthMap;
}) {
  const t = useTranslations("account");
  const tStages = useTranslations("stages");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const { customer, refreshCustomer, showToast } = useStore();

  const [tab, setTab] = useState<DashboardTab>("orders");
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [summary, setSummary] = useState<OrderSummary>({
    total: 0,
    awaiting_payment: 0,
    in_progress: 0,
    delivered: 0,
  });
  const [oauthAccounts, setOauthAccounts] = useState<OAuthAccountInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);

  // Claim guest order form
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimOrderNum, setClaimOrderNum] = useState("");
  const [claimContact, setClaimContact] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  // Profile & Address form
  const [profName, setProfName] = useState("");
  const [profPhone, setProfPhone] = useState("");
  const [addrCountry, setAddrCountry] = useState("TH");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrLine2, setAddrLine2] = useState("");
  const [addrDistrict, setAddrDistrict] = useState("");
  const [addrProvince, setAddrProvince] = useState("");
  const [addrPostal, setAddrPostal] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Security password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    const [meRes, ordersRes] = await Promise.all([
      fetch("/api/account/me", { cache: "no-store" }),
      fetch("/api/account/orders", { cache: "no-store" }),
    ]);

    if (meRes.status === 401 || ordersRes.status === 401) {
      return { unauthorized: true as const };
    }

    const meData = await meRes.json();
    if (!meData?.authenticated || !meData?.customer) {
      return { unauthorized: true as const };
    }

    const ordData = ordersRes.ok ? await ordersRes.json() : null;
    return { unauthorized: false as const, meData, ordData };
  }, []);

  const applyDashboardData = useCallback(
    (
      meData: {
        customer: {
          name?: string;
          phone?: string | null;
          has_password?: boolean;
          default_shipping_address?: ShippingAddress | null;
        };
        oauth_accounts?: OAuthAccountInfo[];
      },
      ordData: { orders?: AccountOrder[]; summary?: OrderSummary } | null
    ) => {
      const c = meData.customer;
      setProfName(c.name ?? "");
      setProfPhone(c.phone ?? "");
      setHasPassword(Boolean(c.has_password));
      setOauthAccounts(
        Array.isArray(meData.oauth_accounts) ? meData.oauth_accounts : []
      );

      if (c.default_shipping_address) {
        setAddrCountry(c.default_shipping_address.country_code ?? "TH");
        setAddrLine1(c.default_shipping_address.line1 ?? "");
        setAddrLine2(c.default_shipping_address.line2 ?? "");
        setAddrDistrict(c.default_shipping_address.district ?? "");
        setAddrProvince(c.default_shipping_address.province ?? "");
        setAddrPostal(c.default_shipping_address.postal_code ?? "");
      }

      if (ordData) {
        const list: AccountOrder[] = Array.isArray(ordData.orders)
          ? ordData.orders
          : [];
        setOrders(list);
        if (ordData.summary) setSummary(ordData.summary);
        if (list.length > 0) {
          setExpandedOrderId((prev) => prev ?? list[0].id);
        }
      }
    },
    []
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchDashboardData();
      if (res.unauthorized) {
        router.replace("/login");
        return;
      }
      applyDashboardData(res.meData, res.ordData);
    } catch {
      showToast(t("errorGeneric"), "error");
    } finally {
      setLoading(false);
    }
  }, [applyDashboardData, fetchDashboardData, router, showToast, t]);

  useEffect(() => {
    let active = true;
    fetchDashboardData()
      .then((res) => {
        if (!active) return;
        if (res.unauthorized) {
          router.replace("/login");
          return;
        }
        applyDashboardData(res.meData, res.ordData);
      })
      .catch(() => {
        if (active) showToast(t("errorGeneric"), "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyDashboardData, fetchDashboardData, router, showToast, t]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshCustomer();
    showToast(t("toastSignedOut"), "info");
    router.replace("/login");
  };

  const handleCopyTracking = async (tracking: string) => {
    try {
      await navigator.clipboard.writeText(tracking);
      setCopiedTracking(tracking);
      showToast(t("trackingCopied"), "success");
      window.setTimeout(() => setCopiedTracking(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleClaimOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    if (!claimOrderNum.trim() || !claimContact.trim()) {
      setClaimError(t("claimFieldsRequired"));
      return;
    }
    setClaiming(true);
    try {
      const res = await fetch("/api/account/orders/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_number: claimOrderNum.trim(),
          contact: claimContact.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClaimError(data?.error || t("claimFailed"));
        return;
      }
      showToast(t("claimSuccess", { orderNumber: data.order_number }), "success");
      setClaimOrderNum("");
      setClaimContact("");
      setClaimOpen(false);
      await loadDashboard();
    } catch {
      setClaimError(t("claimFailed"));
    } finally {
      setClaiming(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const hasAddress = Boolean(addrLine1.trim() && addrProvince.trim() && addrPostal.trim());
      const payload = {
        name: profName.trim(),
        phone: profPhone.trim() || null,
        default_shipping_address: hasAddress
          ? {
              line1: addrLine1.trim(),
              line2: addrLine2.trim() || undefined,
              district: addrDistrict.trim(),
              province: addrProvince.trim(),
              postal_code: addrPostal.trim(),
              country_code: addrCountry,
            }
          : null,
      };
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || t("errorGeneric"), "error");
        return;
      }
      await refreshCustomer();
      showToast(t("profileSaved"), "success");
    } catch {
      showToast(t("errorGeneric"), "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast(t("errorPasswordLength"), "error");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(hasPassword ? { current_password: currentPassword } : {}),
          new_password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || t("errorGeneric"), "error");
        return;
      }
      setHasPassword(true);
      setCurrentPassword("");
      setNewPassword("");
      showToast(t("passwordUpdated"), "success");
    } catch {
      showToast(t("errorGeneric"), "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const getConnectHref = (provider: OAuthProvider) => {
    const params = new URLSearchParams({
      locale,
      next: `/${locale}/account`,
    });
    return `/api/auth/oauth/${provider}?${params.toString()}`;
  };

  const filteredOrders = orders.filter((o) => {
    if (filter === "all") return true;
    if (filter === "awaiting_payment") return o.fulfillment_stage === "awaiting_payment";
    if (filter === "delivered") return o.fulfillment_stage === "delivered";
    return (
      o.fulfillment_stage !== "awaiting_payment" &&
      o.fulfillment_stage !== "delivered"
    );
  });

  const displayName = profName || customer?.name || t("memberFallbackName");
  const initials = displayName.trim().slice(0, 2).toUpperCase();

  const paymentStatusBadge = (status: AccountOrder["payment_status"]) => {
    if (status === "paid") return "badge-verified";
    if (status === "pending") return "badge-preorder";
    return "badge-danger";
  };

  return (
    <div className="container-lab py-8 sm:py-10 space-y-6">
      {/* Top Member Profile Header */}
      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {customer?.avatar_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={customer.avatar_url}
                alt={displayName}
                className="h-14 w-14 rounded-full border border-[var(--border-strong)] object-cover shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] font-display text-lg font-bold text-[var(--accent-cyan-text)]">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ink-primary)] truncate">
                  {displayName}
                </h1>
                {oauthAccounts.map((oa) => (
                  <span key={oa.provider} className="badge-spec uppercase text-[10px]">
                    {oa.provider}
                  </span>
                ))}
              </div>
              <p className="mt-0.5 text-sm text-[var(--ink-muted)] truncate">
                {customer?.email || t("noEmailHint")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/products" className="btn-primary btn-sm">
              <ShoppingBag className="h-4 w-4" />
              <span>{t("shopCatalog")}</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary btn-sm"
            >
              <LogOut className="h-4 w-4" />
              <span>{t("signOut")}</span>
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-[var(--border-hairline)] pt-5">
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("kpiTotal")}</div>
            <div className="mono-num mt-1 text-2xl font-bold text-[var(--ink-primary)]">
              {summary.total}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("kpiPending")}</div>
            <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-amber-text)]">
              {summary.awaiting_payment}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("kpiInProgress")}</div>
            <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-cyan-text)]">
              {summary.in_progress}
            </div>
          </div>
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="text-xs text-[var(--ink-muted)]">{t("kpiDelivered")}</div>
            <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-emerald-text)]">
              {summary.delivered}
            </div>
          </div>
        </div>
      </section>

      {/* Dashboard Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("dashboardTabsLabel")}
          className="surface-elevated inline-flex flex-wrap items-center gap-1 rounded-xl p-1"
        >
          {(
            [
              { id: "orders", icon: Package, label: t("tabOrders") },
              { id: "profile", icon: MapPin, label: t("tabProfile") },
              { id: "security", icon: Shield, label: t("tabSecurity") },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
                tab === id
                  ? "bg-[var(--bg-active-pill)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {tab === "orders" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setClaimOpen((v) => !v)}
              className="btn-secondary btn-sm"
            >
              <Plus className="h-4 w-4" />
              <span>{t("claimOrderBtn")}</span>
            </button>
            <button
              type="button"
              onClick={loadDashboard}
              className="btn-ghost btn-sm"
              aria-label={t("refreshOrders")}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        ) : null}
      </div>

      {/* TAB 1: ORDERS */}
      {tab === "orders" ? (
        <section className="space-y-4">
          {/* Optional Inline Guest Order Claim Box */}
          {claimOpen ? (
            <form
              onSubmit={handleClaimOrder}
              className="surface-card rounded-2xl border-[var(--accent-cyan-border)] p-5 space-y-4"
            >
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                  {t("claimTitle")}
                </h2>
                <p className="thai-copy mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t("claimDesc")}
                </p>
              </div>
              {claimError ? (
                <div role="alert" className="callout-rose flex items-center gap-2 text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-rose-text)]" />
                  <span>{claimError}</span>
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label htmlFor="claim-order-num" className="field-label">
                    {t("claimOrderLabel")}
                  </label>
                  <input
                    id="claim-order-num"
                    value={claimOrderNum}
                    onChange={(e) => setClaimOrderNum(e.target.value)}
                    placeholder="CSN-202612-123456"
                    className="field-input mono-num"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label htmlFor="claim-contact" className="field-label">
                    {t("claimContactLabel")}
                  </label>
                  <input
                    id="claim-contact"
                    value={claimContact}
                    onChange={(e) => setClaimContact(e.target.value)}
                    placeholder={t("claimContactPlaceholder")}
                    className="field-input"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={claiming}
                    className="btn-primary w-full"
                  >
                    {claiming ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      t("claimSubmit")
                    )}
                  </button>
                </div>
              </div>
            </form>
          ) : null}

          {/* Order Status Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "all", label: `${t("filterAll")} (${summary.total})` },
                {
                  id: "awaiting_payment",
                  label: `${t("filterPending")} (${summary.awaiting_payment})`,
                },
                {
                  id: "in_progress",
                  label: `${t("filterInProgress")} (${summary.in_progress})`,
                },
                {
                  id: "delivered",
                  label: `${t("filterDelivered")} (${summary.delivered})`,
                },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                aria-pressed={filter === pill.id}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === pill.id
                    ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Orders List */}
          {loading ? (
            <div className="surface-card flex items-center justify-center gap-2 rounded-2xl p-12 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-cyan-text)]" />
              <span>{t("loadingOrders")}</span>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="surface-card rounded-2xl p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--ink-muted)]">
                <Package className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                  {t("emptyOrdersTitle")}
                </h2>
                <p className="thai-copy text-sm text-[var(--ink-muted)]">
                  {t("emptyOrdersDesc")}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                <Link href="/products" className="btn-primary btn-sm">
                  <span>{t("shopCatalog")}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setClaimOpen(true)}
                  className="btn-secondary btn-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t("claimOrderBtn")}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const isOpen = expandedOrderId === order.id;
                const stageKey =
                  order.fulfillment_stage === "in_transit"
                    ? "china_warehouse"
                    : order.fulfillment_stage;
                return (
                  <article
                    key={order.id}
                    className="surface-card overflow-hidden rounded-2xl"
                  >
                    {/* Order Summary Row */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedOrderId(isOpen ? null : order.id)
                      }
                      aria-expanded={isOpen}
                      className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left transition-colors hover:bg-[var(--bg-elevated)]/40"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="mono-num text-base font-bold text-[var(--ink-primary)]">
                            {order.order_number}
                          </span>
                          <span className={paymentStatusBadge(order.payment_status)}>
                            {t(`paymentStatus.${order.payment_status}`)}
                          </span>
                          <span className="badge-mcp">
                            {tStages(`${stageKey}.label`)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {new Date(order.created_at).toLocaleDateString(
                              locale === "th" ? "th-TH" : "en-US",
                              {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              }
                            )}
                          </span>
                          <span>•</span>
                          <span>
                            {t("itemCount", {
                              count: order.items.reduce((s, i) => s + i.qty, 0),
                            })}
                          </span>
                          <span>•</span>
                          <span>
                            ETA {order.eta_min_days}–{order.eta_max_days}d
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="mono-num text-lg font-bold text-[var(--accent-amber-text)]">
                            {formatMoney(order.total_amount, order.currency, locale)}
                          </div>
                          <div className="text-[11px] uppercase text-[var(--ink-subtle)]">
                            {order.payment_provider}
                          </div>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-5 w-5 text-[var(--ink-muted)]" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-[var(--ink-muted)]" />
                        )}
                      </div>
                    </button>

                    {/* Expanded Live Order Detail + 6-Stage Stepper */}
                    {isOpen ? (
                      <div className="border-t border-[var(--border-hairline)] p-5 space-y-6 bg-[var(--bg-subtle)]/40">
                        {/* 6-Stage Live Stepper */}
                        <PreorderStepper
                          currentStage={order.fulfillment_stage}
                          events={order.timeline}
                        />

                        {/* Tracking & LINE Alert Strip */}
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="surface-card rounded-xl p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
                                <Truck className="h-4 w-4 text-[var(--accent-cyan-text)]" />
                                <span>{t("domesticTracking")}</span>
                              </div>
                              {order.tracking_number ? (
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <span className="mono-num text-sm font-bold text-[var(--ink-primary)]">
                                    {order.tracking_number}
                                  </span>
                                  {order.carrier ? (
                                    <span className="badge-spec">{order.carrier}</span>
                                  ) : null}
                                </div>
                              ) : (
                                <p className="mt-1 text-xs text-[var(--ink-subtle)]">
                                  {t("trackingPending")}
                                </p>
                              )}
                            </div>
                            {order.tracking_number ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyTracking(order.tracking_number!)
                                }
                                className="btn-secondary btn-sm shrink-0"
                              >
                                {copiedTracking === order.tracking_number ? (
                                  <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>{t("copyBtn")}</span>
                              </button>
                            ) : null}
                          </div>

                          <div className="surface-card rounded-xl p-4 flex items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
                                <BellRing className="h-4 w-4 text-[var(--accent-emerald-text)]" />
                                <span>{t("lineAlertsLabel")}</span>
                              </div>
                              <p className="mt-1 text-xs text-[var(--ink-subtle)]">
                                {order.line_linked
                                  ? t("lineAlertsConnected")
                                  : t("lineAlertsHint")}
                              </p>
                            </div>
                            {order.line_linked ? (
                              <span className="badge-verified shrink-0">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t("connectedBadge")}
                              </span>
                            ) : order.line_bind_url ? (
                              <a
                                href={order.line_bind_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary btn-sm shrink-0"
                              >
                                <LineIcon className="h-4 w-4" />
                                <span>{t("bindLineBtn")}</span>
                              </a>
                            ) : null}
                          </div>
                        </div>

                        {/* Items & Shipping Address */}
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                          <div className="surface-card rounded-xl p-4 lg:col-span-8 space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
                              {t("itemsHeading")}
                            </h3>
                            <ul className="divide-y divide-[var(--border-hairline)]">
                              {order.items.map((it) => (
                                <li
                                  key={`${order.id}-${it.sku}`}
                                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                                >
                                  <div className="min-w-0">
                                    {it.slug ? (
                                      <Link
                                        href={`/products/${it.slug}`}
                                        className="font-medium text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)] line-clamp-1"
                                      >
                                        {it.title_snapshot}
                                      </Link>
                                    ) : (
                                      <div className="font-medium text-[var(--ink-primary)] line-clamp-1">
                                        {it.title_snapshot}
                                      </div>
                                    )}
                                    <div className="mono-num text-xs text-[var(--ink-subtle)]">
                                      {it.sku} • ×{it.qty}
                                    </div>
                                  </div>
                                  <span className="mono-num font-semibold text-[var(--ink-primary)] shrink-0">
                                    {formatMoney(
                                      it.unit_price * it.qty,
                                      it.currency,
                                      locale
                                    )}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="surface-card rounded-xl p-4 lg:col-span-4 space-y-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-subtle)]">
                              {t("shippingHeading")}
                            </h3>
                            <p className="thai-copy text-xs leading-relaxed text-[var(--ink-primary)]">
                              {order.shipping_address.line1}
                              {order.shipping_address.line2
                                ? `, ${order.shipping_address.line2}`
                                : ""}
                              <br />
                              {[
                                order.shipping_address.district,
                                order.shipping_address.province,
                                order.shipping_address.postal_code,
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              <br />
                              {order.shipping_address.country_code}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: PROFILE & DEFAULT SHIPPING ADDRESS */}
      {tab === "profile" ? (
        <form
          onSubmit={handleSaveProfile}
          className="surface-card rounded-2xl p-6 space-y-6 max-w-2xl"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {t("profileHeading")}
            </h2>
            <p className="thai-copy mt-1 text-xs text-[var(--ink-muted)]">
              {t("profileDesc")}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="field-label">
                {t("fieldName")}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                <input
                  id="prof-name"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="field-input pl-10"
                />
              </div>
            </div>
            <div>
              <label htmlFor="prof-phone" className="field-label">
                {t("fieldPhone")}
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                placeholder="081-234-5678"
                className="field-input"
              />
            </div>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              {t("defaultAddressHeading")}
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="addr-country" className="field-label">
                  {t("fieldCountry")}
                </label>
                <select
                  id="addr-country"
                  value={addrCountry}
                  onChange={(e) => setAddrCountry(e.target.value)}
                  className="field-input"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {locale === "th" ? c.labelTh : c.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="addr-postal" className="field-label">
                  {t("fieldPostal")}
                </label>
                <input
                  id="addr-postal"
                  value={addrPostal}
                  onChange={(e) => setAddrPostal(e.target.value)}
                  placeholder="10110"
                  className="field-input mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="addr-line1" className="field-label">
                  {t("fieldLine1")}
                </label>
                <input
                  id="addr-line1"
                  value={addrLine1}
                  onChange={(e) => setAddrLine1(e.target.value)}
                  placeholder={t("placeholderLine1")}
                  className="field-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="addr-line2" className="field-label">
                  {t("fieldLine2")}
                </label>
                <input
                  id="addr-line2"
                  value={addrLine2}
                  onChange={(e) => setAddrLine2(e.target.value)}
                  placeholder={t("placeholderLine2")}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="addr-district" className="field-label">
                  {t("fieldDistrict")}
                </label>
                <input
                  id="addr-district"
                  value={addrDistrict}
                  onChange={(e) => setAddrDistrict(e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="addr-province" className="field-label">
                  {t("fieldProvince")}
                </label>
                <input
                  id="addr-province"
                  value={addrProvince}
                  onChange={(e) => setAddrProvince(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="btn-primary"
          >
            {savingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            <span>{t("saveProfileBtn")}</span>
          </button>
        </form>
      ) : null}

      {/* TAB 3: CONNECTED SOCIAL ACCOUNTS & SECURITY */}
      {tab === "security" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Connected OAuth Providers */}
          <div className="surface-card rounded-2xl p-6 space-y-4 lg:col-span-7">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                {t("connectedSocialHeading")}
              </h2>
              <p className="thai-copy mt-1 text-xs text-[var(--ink-muted)]">
                {t("connectedSocialDesc")}
              </p>
            </div>

            <div className="space-y-3">
              {(
                [
                  {
                    provider: "google" as const,
                    title: "Google",
                    icon: <GoogleIcon className="h-5 w-5" />,
                  },
                  {
                    provider: "line" as const,
                    title: "LINE",
                    icon: <LineIcon className="h-5 w-5" />,
                  },
                  {
                    provider: "facebook" as const,
                    title: "Facebook",
                    icon: <FacebookIcon className="h-5 w-5" />,
                  },
                ] as const
              ).map(({ provider, title, icon }) => {
                const linked = oauthAccounts.find((a) => a.provider === provider);
                const ready = configuredOAuth[provider];
                return (
                  <div
                    key={provider}
                    className="surface-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {icon}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink-primary)]">
                          {title}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] truncate">
                          {linked
                            ? linked.provider_email || linked.provider_name || t("connectedBadge")
                            : ready
                              ? t("notConnected")
                              : t("oauthSetupBadge")}
                        </div>
                      </div>
                    </div>

                    {linked ? (
                      <span className="badge-verified">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("connectedBadge")}
                      </span>
                    ) : ready ? (
                      <a
                        href={getConnectHref(provider)}
                        className="btn-secondary btn-sm"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>{t("connectBtn")}</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          showToast(
                            t("oauthNotConfiguredError", {
                              provider: provider.toUpperCase(),
                            }),
                            "warning"
                          )
                        }
                        className="btn-secondary btn-sm"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>{t("connectBtn")}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Password Setup / Change */}
          <form
            onSubmit={handleUpdatePassword}
            className="surface-card rounded-2xl p-6 space-y-4 lg:col-span-5"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                {hasPassword ? t("changePasswordHeading") : t("setPasswordHeading")}
              </h2>
              <p className="thai-copy mt-1 text-xs text-[var(--ink-muted)]">
                {t("passwordDesc")}
              </p>
            </div>

            {hasPassword ? (
              <div>
                <label htmlFor="sec-cur-pw" className="field-label">
                  {t("fieldCurrentPassword")}
                </label>
                <input
                  id="sec-cur-pw"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="field-input"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="sec-new-pw" className="field-label">
                {t("fieldNewPassword")}
              </label>
              <input
                id="sec-new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t("placeholderPassword")}
                className="field-input"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="btn-primary w-full"
            >
              {savingPassword ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Shield className="h-4 w-4" />
              )}
              <span>
                {hasPassword ? t("updatePasswordBtn") : t("setPasswordBtn")}
              </span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
