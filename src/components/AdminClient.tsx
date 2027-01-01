"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  Boxes,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Newspaper,
  RefreshCw,
  Send,
  Terminal,
  TrendingUp,
  Truck,
  X,
  AlertTriangle,
} from "lucide-react";
import { useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
const AdminPanelSkeleton = () => (
  <div className="skeleton-shimmer h-64 rounded-2xl" />
);

const AdminProcurementPanel = dynamic(
  () => import("./AdminProcurementPanel").then((m) => m.AdminProcurementPanel),
  { ssr: false, loading: AdminPanelSkeleton }
);
const AdminProductReviewModal = dynamic(
  () =>
    import("./AdminProductReviewModal").then((m) => m.AdminProductReviewModal),
  { ssr: false, loading: AdminPanelSkeleton }
);
const AdminContentPanel = dynamic(
  () => import("./AdminContentPanel").then((m) => m.AdminContentPanel),
  { ssr: false, loading: AdminPanelSkeleton }
);
const AdminPlerdyPanel = dynamic(
  () => import("./AdminPlerdyPanel").then((m) => m.AdminPlerdyPanel),
  { ssr: false, loading: AdminPanelSkeleton }
);
import { PREORDER_STAGES, PRODUCT_CATEGORIES } from "./types";
import { formatMoney } from "@/lib/pricing";
import type { FulfillmentStage, PreorderStage, ProductStatus, ShippingAddress } from "@/db/schema";

type AdminTab = "overview" | "fx" | "procurement" | "orders" | "content";

interface OverviewData {
  products?: {
    total?: number;
    draft?: number;
    published?: number;
    archived?: number;
  };
  orders?: {
    total?: number;
    by_payment_status?: Record<string, number>;
    by_fulfillment_stage?: Record<string, number>;
  };
  batches?: {
    total?: number;
    active?: number;
  };
  revenue?: {
    paid_thb?: number;
    paid_usd?: number;
    paid_orders_count?: number;
  };
}

interface AdminProductItem {
  id: string;
  slug: string;
  category: string;
  status: ProductStatus;
  source_platform: string;
  auto_price_sync?: boolean;
  last_price_synced_at?: string | null;
  title_th?: string;
  title_en?: string;
  th_content?: { title: string };
  en_content?: { title: string };
  variant_count?: number;
  variants?: Array<{
    price_thb: string | number;
    price_usd: string | number;
    est_margin_pct: string | number;
  }>;
  min_price_thb?: number;
  max_price_thb?: number;
  avg_margin_pct?: number;
}

interface FxRuleData {
  cny_to_thb: number;
  usd_to_thb: number;
  china_domestic_cny: number;
  shipping_thb_per_kg: number;
  customs_vat_buffer_pct: number;
  gateway_fee_buffer_pct: number;
  rounding_thb: "nearest_10" | "end_90";
  category_margins: Record<string, number>;
  category_default_weights_g: Record<string, number>;
}

interface FxDiffRow {
  sku: string;
  old_price_thb?: number;
  new_price_thb?: number;
  old_thb?: number;
  new_thb?: number;
  old_price_usd?: number;
  new_price_usd?: number;
  old_usd?: number;
  new_usd?: number;
  est_margin_pct?: number;
}

interface AdminOrderDetailItem {
  id: string;
  sku: string;
  title_snapshot: string;
  qty: number;
  unit_price?: number;
  currency?: "THB" | "USD";
  source_url?: string | null;
  source_variant_name?: string | null;
}

interface AdminOrderItem {
  id: string;
  order_number: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  shipping_address?: ShippingAddress | null;
  items?: AdminOrderDetailItem[];
  payment_provider: string;
  payment_status: string;
  fulfillment_stage: FulfillmentStage;
  currency: "THB" | "USD";
  total_amount: string | number;
  tracking_number?: string | null;
  carrier?: string | null;
  batch_id?: string | null;
  line_user_id?: string | null;
  created_at: string;
}

interface NotificationLogView {
  id: string;
  order_id: string;
  order_number: string;
  stage: string;
  channel: "email" | "line_oa";
  recipient: string | null;
  status: "sent" | "mock_sent" | "skipped" | "failed";
  subject_or_title: string | null;
  payload_preview: string | null;
  error_message: string | null;
  created_at: string;
}

interface NotificationConfigView {
  email_configured: boolean;
  line_configured: boolean;
  line_oa_id: string | null;
}

interface SeoHealthView {
  site_url: string;
  is_public_host: boolean;
  published_products_count: number;
  category_pages_count: number;
  guides_count: number;
  indexnow_configured: boolean;
  google_verification_configured: boolean;
  bing_verification_configured: boolean;
  endpoints: {
    robots: string;
    sitemap: string;
    llms: string;
    llms_full: string;
    product_feed: string;
    indexnow_key: string;
  };
}

export interface AdminClientProps {
  plerdy?: {
    enabled: boolean;
    suid: number | null;
  };
}

export function AdminClient({ plerdy }: AdminClientProps) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tStages = useTranslations("stages");
  const tCat = useTranslations("categories");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useStore();

  const initialTab = (searchParams.get("tab") as AdminTab) || "overview";
  const [tab, setTab] = useState<AdminTab>(
    ["overview", "fx", "procurement", "orders", "content"].includes(initialTab)
      ? initialTab
      : "overview"
  );

  // Auth state
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState<{
    id: string;
    email: string;
    name: string;
    role: string;
  } | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Change password modal state
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Ops data
  const [loadingData, setLoadingData] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [products, setProducts] = useState<AdminProductItem[]>([]);
  const [fx, setFx] = useState<FxRuleData | null>(null);
  const [respectOverrides, setRespectOverrides] = useState(true);
  const [fxDiffs, setFxDiffs] = useState<FxDiffRow[] | null>(null);
  const [fxWorking, setFxWorking] = useState(false);
  const [orders, setOrders] = useState<AdminOrderItem[]>([]);
  const [notifyLogs, setNotifyLogs] = useState<NotificationLogView[]>([]);
  const [notifyConfig, setNotifyConfig] = useState<NotificationConfigView | null>(null);
  const [resendingOrderId, setResendingOrderId] = useState<string | null>(null);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [copiedPublicMcp, setCopiedPublicMcp] = useState(false);
  const [seoHealth, setSeoHealth] = useState<SeoHealthView | null>(null);
  const [pingingIndexNow, setPingingIndexNow] = useState(false);
  const [lastIndexNowMessage, setLastIndexNowMessage] = useState<string | null>(
    null
  );
  const [reviewingProductId, setReviewingProductId] = useState<string | null>(
    null
  );

  // Order advance modal
  const [advancingOrder, setAdvancingOrder] = useState<AdminOrderItem | null>(
    null
  );
  const [nextStage, setNextStage] = useState<PreorderStage>("ordered");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [noteTh, setNoteTh] = useState("");
  const [noteEn, setNoteEn] = useState("");
  const [advancingBusy, setAdvancingBusy] = useState(false);

  // Order search, filter, detail drawer & editable tracking
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStageFilter, setOrderStageFilter] = useState<string>("all");
  const [viewingOrder, setViewingOrder] = useState<AdminOrderItem | null>(null);
  const [editTrackingNumber, setEditTrackingNumber] = useState("");
  const [editCarrier, setEditCarrier] = useState("");
  const [editTrackingNotify, setEditTrackingNotify] = useState(false);
  const [editTrackingBusy, setEditTrackingBusy] = useState(false);

  const openOrderDetail = (ord: AdminOrderItem) => {
    setViewingOrder(ord);
    setEditTrackingNumber(ord.tracking_number ?? "");
    setEditCarrier(ord.carrier ?? "");
    setEditTrackingNotify(false);
  };

  const formatShippingLabel = (ord: AdminOrderItem): string => {
    const addr = ord.shipping_address;
    const addrLines = addr
      ? [
          addr.line1,
          addr.line2,
          addr.district,
          `${addr.province} ${addr.postal_code}`.trim(),
          addr.country_code,
        ]
          .filter(Boolean)
          .join(", ")
      : "";
    return [
      ord.customer_name || "",
      ord.customer_phone ? `โทร: ${ord.customer_phone}` : "",
      addrLines,
      `Order: ${ord.order_number}`,
    ]
      .filter(Boolean)
      .join("\n");
  };

  const handleSaveTrackingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingOrder) return;
    setEditTrackingBusy(true);
    try {
      const res = await fetch(`/api/admin/orders/${viewingOrder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tracking_number: editTrackingNumber.trim() || undefined,
          carrier: editCarrier.trim() || undefined,
          notify_customer: editTrackingNotify,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || "Update tracking failed", "error");
        return;
      }
      showToast(
        locale === "th"
          ? `อัปเดตเลขพัสดุ ${viewingOrder.order_number} เรียบร้อย`
          : `Tracking updated for ${viewingOrder.order_number}`,
        "success"
      );
      setViewingOrder((prev) =>
        prev
          ? {
              ...prev,
              tracking_number: data.tracking_number ?? prev.tracking_number,
              carrier: data.carrier ?? prev.carrier,
            }
          : null
      );
      await loadAll();
    } catch {
      showToast("Update tracking failed", "error");
    } finally {
      setEditTrackingBusy(false);
    }
  };

  const filteredOrders = orders.filter((ord) => {
    if (orderStageFilter !== "all" && ord.fulfillment_stage !== orderStageFilter) {
      return false;
    }
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      ord.order_number,
      ord.customer_name ?? "",
      ord.customer_email ?? "",
      ord.customer_phone ?? "",
      ord.tracking_number ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const changeTab = (next: AdminTab) => {
    setTab(next);
    router.replace(`/admin?tab=${next}`, { scroll: false });
  };

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [ovRes, prRes, fxRes, ordRes, ntfRes, seoRes] = await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/products"),
        fetch("/api/admin/fx"),
        fetch("/api/admin/orders"),
        fetch("/api/admin/notifications"),
        fetch("/api/admin/seo/indexnow"),
      ]);

      if (ovRes.status === 401) {
        setAuthenticated(false);
        return;
      }

      if (ovRes.ok) setOverview(await ovRes.json());
      if (prRes.ok) {
        const d = await prRes.json();
        setProducts(Array.isArray(d) ? d : d.products ?? []);
      }
      if (fxRes.ok) {
        const d = await fxRes.json();
        const rule = d.fx ?? d.rules ?? d;
        setFx({
          cny_to_thb: Number(rule.cny_to_thb ?? 5.05),
          usd_to_thb: Number(rule.usd_to_thb ?? 35.5),
          china_domestic_cny: Number(rule.china_domestic_cny ?? 12),
          shipping_thb_per_kg: Number(rule.shipping_thb_per_kg ?? 180),
          customs_vat_buffer_pct: Number(rule.customs_vat_buffer_pct ?? 7),
          gateway_fee_buffer_pct: Number(rule.gateway_fee_buffer_pct ?? 3.6),
          rounding_thb:
            rule.rounding_thb === "nearest_10" ? "nearest_10" : "end_90",
          category_margins: rule.category_margins ?? {},
          category_default_weights_g: rule.category_default_weights_g ?? {},
        });
      }
      if (ordRes.ok) {
        const d = await ordRes.json();
        setOrders(Array.isArray(d) ? d : d.orders ?? []);
      }
      if (ntfRes.ok) {
        const d = await ntfRes.json();
        setNotifyLogs(d.logs ?? []);
        setNotifyConfig(d.config ?? null);
      }
      if (seoRes.ok) {
        setSeoHealth(await seoRes.json());
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch("/api/admin/session");
        if (res.ok) {
          const d = await res.json();
          if (d.authenticated) {
            setAuthenticated(true);
            setAdminUser(d.admin ?? null);
            await loadAll();
          }
        }
      } finally {
        setCheckingSession(false);
      }
    };
    void check();
  }, [loadAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailInput.trim(),
          password: passwordInput,
        }),
      });
      if (!res.ok) {
        setLoginError(t("loginError"));
        return;
      }
      const d = await res.json();
      setAuthenticated(true);
      setAdminUser(d.admin ?? null);
      setPasswordInput("");
      await loadAll();
    } catch {
      setLoginError(t("loginError"));
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setAdminUser(null);
    setOverview(null);
    setProducts([]);
    setOrders([]);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError(t("passwordTooShort"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t("passwordMismatch"));
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      if (!res.ok) {
        setPasswordError(t("passwordUpdateFailed"));
        return;
      }
      setPasswordModalOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast(t("passwordUpdated"), "success");
    } catch {
      setPasswordError(t("passwordUpdateFailed"));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleProductStatus = async (id: string, status: ProductStatus) => {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      showToast("Failed to update product status", "error");
      return;
    }
    showToast(`Updated status → ${status}`, "success");
    await loadAll();
  };

  const handleToggleAutoSync = async (id: string, nextValue: boolean) => {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auto_price_sync: nextValue }),
    });
    if (!res.ok) {
      showToast(t("autoSyncToggleError"), "error");
      return;
    }
    showToast(
      nextValue ? t("autoSyncToggleOkOn") : t("autoSyncToggleOkOff"),
      "success"
    );
    await loadAll();
  };

  const handleSaveFx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fx) return;
    setFxWorking(true);
    try {
      const res = await fetch("/api/admin/fx", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fx),
      });
      if (!res.ok) {
        showToast("Failed to save FX rules", "error");
        return;
      }
      showToast("FX rules saved", "success");
    } finally {
      setFxWorking(false);
    }
  };

  const handleRecalculate = async (dryRun: boolean) => {
    setFxWorking(true);
    try {
      const res = await fetch("/api/admin/fx/recalculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dry_run: dryRun,
          respect_overrides: respectOverrides,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d?.error || "Recalculation failed", "error");
        return;
      }
      setFxDiffs(d.diffs ?? []);
      showToast(
        dryRun
          ? `Dry-run: ${(d.diffs ?? []).length} variant diffs`
          : `Applied to ${d.affected_variants ?? (d.diffs ?? []).length} variants`,
        "success"
      );
      if (!dryRun) await loadAll();
    } finally {
      setFxWorking(false);
    }
  };

  const handleResendNotification = async (orderId: string) => {
    setResendingOrderId(orderId);
    try {
      const res = await fetch("/api/admin/notifications/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId }),
      });
      if (!res.ok) {
        showToast("Failed to resend notification", "error");
        return;
      }
      showToast(t("notifyResentOk"), "success");
      await loadAll();
    } finally {
      setResendingOrderId(null);
    }
  };

  const openAdvanceModal = (order: AdminOrderItem) => {
    const idx = PREORDER_STAGES.indexOf(order.fulfillment_stage as PreorderStage);
    const suggested =
      idx >= 0 && idx < PREORDER_STAGES.length - 1
        ? PREORDER_STAGES[idx + 1]
        : "ordered";
    setAdvancingOrder(order);
    setNextStage(suggested);
    setCarrier(order.carrier ?? "");
    setTrackingNumber(order.tracking_number ?? "");
    setNoteTh("");
    setNoteEn("");
  };

  const handleAdvanceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advancingOrder) return;
    setAdvancingBusy(true);
    try {
      const res = await fetch("/api/admin/orders/advance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: advancingOrder.id,
          next_stage: nextStage,
          carrier: carrier.trim() || undefined,
          tracking_number: trackingNumber.trim() || undefined,
          note_th: noteTh.trim() || undefined,
          note_en: noteEn.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d?.error || "Stage advance rejected", "error");
        return;
      }
      showToast(`${advancingOrder.order_number} → ${nextStage}`, "success");
      setAdvancingOrder(null);
      await loadAll();
    } finally {
      setAdvancingBusy(false);
    }
  };

  const primarySiteUrl =
    seoHealth?.site_url && !seoHealth.site_url.includes("localhost")
      ? seoHealth.site_url
      : "https://casesini.com";

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        casesini: {
          serverUrl: `${primarySiteUrl}/api/mcp`,
          headers: {
            Authorization: "Bearer <CASESINI_MCP_ADMIN_TOKEN>",
          },
        },
      },
    },
    null,
    2
  );

  const publicMcpUrl = `${primarySiteUrl}/api/mcp/public`;

  const handleCopyMcp = async () => {
    try {
      await navigator.clipboard.writeText(mcpSnippet);
      setCopiedMcp(true);
      window.setTimeout(() => setCopiedMcp(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handlePingIndexNow = async () => {
    setPingingIndexNow(true);
    try {
      const res = await fetch("/api/admin/seo/indexnow", { method: "POST" });
      const d = await res.json();
      const msg = d?.message || "IndexNow ping completed";
      setLastIndexNowMessage(msg);
      showToast(msg, d?.ok ? "success" : "error");
    } catch {
      showToast("Failed to ping IndexNow", "error");
    } finally {
      setPingingIndexNow(false);
    }
  };

  const handleCopyPublicMcp = async () => {
    try {
      const url =
        typeof window !== "undefined"
          ? `${window.location.origin}/api/mcp/public`
          : publicMcpUrl;
      await navigator.clipboard.writeText(url);
      setCopiedPublicMcp(true);
      window.setTimeout(() => setCopiedPublicMcp(false), 1800);
    } catch {
      // Ignore
    }
  };

  if (checkingSession) {
    return <div className="skeleton-shimmer h-[420px] rounded-2xl" />;
  }

  // Login Gate
  if (!authenticated) {
    return (
      <div className="surface-card mx-auto max-w-md rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--ink-primary)]">
              {t("loginTitle")}
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              CASESINI Ops Console
            </p>
          </div>
        </div>
        <p className="thai-copy text-sm text-[var(--ink-muted)]">
          {t("loginDesc")}
        </p>
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="field-label">
              {t("emailLabel")}
            </label>
            <input
              id="admin-email"
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder={t("emailPlaceholder")}
              className="field-input"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="field-label">
              {t("passwordLabel")}
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={t("passwordPlaceholder")}
                className="field-input pr-11"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--ink-subtle)] hover:text-[var(--ink-primary)]"
                aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                title={showPassword ? t("hidePassword") : t("showPassword")}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          {loginError ? (
            <div className="callout-rose flex items-center gap-2 text-xs">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent-rose-text)]" />
              <span>{loginError}</span>
            </div>
          ) : null}
          <button
            type="submit"
            disabled={loginLoading || !emailInput.trim() || !passwordInput}
            className="btn-primary w-full"
          >
            {loginLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t("loggingIn")}</span>
              </>
            ) : (
              <span>{t("loginCta")}</span>
            )}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: "overview", label: t("tabOverview"), Icon: LayoutDashboard },
              { id: "fx", label: t("tabFx"), Icon: TrendingUp },
              { id: "procurement", label: t("tabProcurement"), Icon: Boxes },
              { id: "orders", label: t("tabOrders"), Icon: Truck },
              { id: "content", label: t("tabContent"), Icon: Newspaper },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => changeTab(id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-4 text-sm font-semibold transition-colors ${
                tab === id
                  ? "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {adminUser ? (
            <span className="badge-spec hidden sm:inline-flex">
              {adminUser.email}
            </span>
          ) : null}
          {adminUser ? (
            <button
              type="button"
              onClick={() => {
                setPasswordError(null);
                setPasswordModalOpen(true);
              }}
              className="btn-secondary btn-sm"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{t("changePassword")}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loadingData}
            className="btn-secondary btn-sm"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`}
            />
            <span>{t("refresh")}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="btn-ghost btn-sm"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t("logout")}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Overview & Products */}
      {tab === "overview" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--ink-muted)]">
                {t("kpiPendingProc")}
              </div>
              <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-amber-text)]">
                {overview?.orders?.by_fulfillment_stage?.pending_procurement ?? 0}
              </div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--ink-muted)]">
                {t("kpiBatches")}
              </div>
              <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-cyan-text)]">
                {overview?.batches?.active ?? 0}
              </div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--ink-muted)]">
                {t("kpiPublished")}
              </div>
              <div className="mono-num mt-1 text-2xl font-bold text-[var(--accent-emerald-text)]">
                {overview?.products?.published ?? 0}
                <span className="ml-1.5 text-xs font-normal text-[var(--ink-subtle)]">
                  / {overview?.products?.total ?? products.length}
                </span>
              </div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--ink-muted)]">
                {t("kpiRevenueThb")}
              </div>
              <div className="mono-num mt-1 text-2xl font-bold text-[var(--ink-primary)]">
                {formatMoney(overview?.revenue?.paid_thb ?? 0, "THB", locale)}
              </div>
            </div>
          </div>

          <AdminPlerdyPanel plerdy={plerdy} locale={locale} />

          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="hairline-bottom px-5 py-4">
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("productsTitle")}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="hairline-bottom bg-[var(--bg-subtle)] text-xs uppercase text-[var(--ink-subtle)]">
                  <tr>
                    <th className="px-4 py-3">{t("colProduct")}</th>
                    <th className="px-4 py-3">{t("colCategory")}</th>
                    <th className="px-4 py-3">{t("colStatus")}</th>
                    <th className="px-4 py-3">{t("colPriceSync")}</th>
                    <th className="px-4 py-3">{t("colPriceRange")}</th>
                    <th className="px-4 py-3">{t("colMargin")}</th>
                    <th className="px-4 py-3 text-right">{t("colActions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {products.map((p) => {
                    const title =
                      p.title_th ??
                      p.th_content?.title ??
                      p.title_en ??
                      p.en_content?.title ??
                      p.slug;
                    const vList = p.variants ?? [];
                    const minThb =
                      p.min_price_thb ??
                      (vList.length
                        ? Math.min(...vList.map((v) => Number(v.price_thb)))
                        : 0);
                    const avgMargin =
                      p.avg_margin_pct ??
                      (vList.length
                        ? vList.reduce(
                            (s, v) => s + Number(v.est_margin_pct),
                            0
                          ) / vList.length
                        : 0);

                    return (
                      <tr key={p.id} className="hover:bg-[var(--bg-elevated)]/60">
                        <td className="px-4 py-3">
                          <div className="max-w-xs truncate font-medium text-[var(--ink-primary)]">
                            {title}
                          </div>
                          <div className="mono-num text-[11px] text-[var(--ink-subtle)]">
                            {p.source_platform} • {p.slug}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="badge-spec">{p.category}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              p.status === "published"
                                ? "badge-verified"
                                : p.status === "draft"
                                  ? "badge-preorder"
                                  : "badge-spec"
                            }
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {(() => {
                            const syncEnabled = p.auto_price_sync ?? true;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleToggleAutoSync(p.id, !syncEnabled)
                                }
                                title={
                                  syncEnabled
                                    ? t("autoSyncOn")
                                    : t("autoSyncOff")
                                }
                                aria-pressed={syncEnabled}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  syncEnabled
                                    ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)] hover:opacity-90"
                                    : "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                                }`}
                              >
                                {syncEnabled ? (
                                  <RefreshCw className="h-3 w-3" />
                                ) : (
                                  <Lock className="h-3 w-3" />
                                )}
                                <span>
                                  {syncEnabled
                                    ? t("autoSyncOn")
                                    : t("autoSyncOff")}
                                </span>
                              </button>
                            );
                          })()}
                        </td>
                        <td className="mono-num px-4 py-3 text-xs text-[var(--ink-primary)]">
                          {formatMoney(minThb, "THB", locale)}
                        </td>
                        <td
                          className={`mono-num px-4 py-3 text-xs font-semibold ${
                            avgMargin >= 25
                              ? "text-[var(--accent-emerald-text)]"
                              : avgMargin >= 15
                                ? "text-[var(--accent-amber-text)]"
                                : "text-[var(--accent-rose-text)]"
                          }`}
                        >
                          {avgMargin.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReviewingProductId(p.id)}
                              className="btn-secondary btn-sm"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>{t("actionReviewEdit")}</span>
                            </button>
                            {p.status !== "published" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleProductStatus(p.id, "published")
                                }
                                className="btn-primary btn-sm"
                              >
                                {t("actionPublish")}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleProductStatus(p.id, "draft")
                                }
                                className="btn-secondary btn-sm"
                              >
                                {t("actionUnpublish")}
                              </button>
                            )}
                            {p.status !== "archived" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleProductStatus(p.id, "archived")
                                }
                                className="btn-ghost btn-sm"
                              >
                                {t("actionArchive")}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: FX & Margins */}
      {tab === "fx" && fx ? (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveFx}
            className="surface-card rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                {t("fxTitle")}
              </h2>
              <p className="thai-copy mt-1 text-sm text-[var(--ink-muted)]">
                {t("fxDesc")}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  { key: "cny_to_thb", label: t("fxCny"), step: "0.01" },
                  { key: "usd_to_thb", label: t("fxUsd"), step: "0.05" },
                  {
                    key: "china_domestic_cny",
                    label: t("fxDomestic"),
                    step: "1",
                  },
                  {
                    key: "shipping_thb_per_kg",
                    label: t("fxShipKg"),
                    step: "10",
                  },
                  {
                    key: "customs_vat_buffer_pct",
                    label: t("fxCustoms"),
                    step: "0.5",
                  },
                  {
                    key: "gateway_fee_buffer_pct",
                    label: t("fxGateway"),
                    step: "0.1",
                  },
                ] as const
              ).map(({ key, label, step }) => (
                <div key={key}>
                  <label htmlFor={`fx-${key}`} className="field-label">
                    {label}
                  </label>
                  <input
                    id={`fx-${key}`}
                    type="number"
                    step={step}
                    value={fx[key]}
                    onChange={(e) =>
                      setFx({ ...fx, [key]: Number(e.target.value) })
                    }
                    className="field-input mono-num"
                  />
                </div>
              ))}
              <div>
                <label htmlFor="fx-rounding" className="field-label">
                  {t("fxRounding")}
                </label>
                <select
                  id="fx-rounding"
                  value={fx.rounding_thb}
                  onChange={(e) =>
                    setFx({
                      ...fx,
                      rounding_thb: e.target.value as "nearest_10" | "end_90",
                    })
                  }
                  className="field-input mono-num"
                >
                  <option value="end_90">end_90 (e.g. 1,290)</option>
                  <option value="nearest_10">nearest_10 (e.g. 1,280)</option>
                </select>
              </div>
            </div>

            {/* Category Target Net Margins (%) & Default Weights (g) */}
            <div className="hairline-top pt-5 space-y-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                  {t("fxCatMarginsTitle")}
                </h3>
                <p className="thai-copy mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t("fxCatMarginsDesc")}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {PRODUCT_CATEGORIES.map((cat) => (
                  <div
                    key={cat}
                    className="surface-elevated rounded-xl border border-[var(--border-hairline)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ink-primary)]">
                        {tCat(cat)}
                      </span>
                      <span className="mono-num text-[11px] text-[var(--ink-subtle)]">
                        {cat}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor={`fx-margin-${cat}`}
                          className="field-label text-[11px]"
                        >
                          {t("fxCatMarginLabel")}
                        </label>
                        <input
                          id={`fx-margin-${cat}`}
                          type="number"
                          min={0}
                          max={85}
                          step="1"
                          value={fx.category_margins[cat] ?? 20}
                          onChange={(e) =>
                            setFx({
                              ...fx,
                              category_margins: {
                                ...fx.category_margins,
                                [cat]: Math.min(
                                  85,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              },
                            })
                          }
                          className="field-input mono-num py-1.5 text-sm font-semibold text-[var(--accent-emerald-text)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`fx-weight-${cat}`}
                          className="field-label text-[11px]"
                        >
                          {t("fxCatWeightLabel")}
                        </label>
                        <input
                          id={`fx-weight-${cat}`}
                          type="number"
                          min={1}
                          max={100000}
                          step="50"
                          value={fx.category_default_weights_g[cat] ?? 500}
                          onChange={(e) =>
                            setFx({
                              ...fx,
                              category_default_weights_g: {
                                ...fx.category_default_weights_g,
                                [cat]: Math.max(
                                  1,
                                  Math.round(Number(e.target.value) || 1)
                                ),
                              },
                            })
                          }
                          className="field-input mono-num py-1.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-muted)]">
                <input
                  type="checkbox"
                  checked={respectOverrides}
                  onChange={(e) => setRespectOverrides(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-amber)]"
                />
                <span>{t("fxRespectOverrides")}</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={fxWorking}
                className="btn-secondary"
              >
                {t("fxSaveBtn")}
              </button>
              <button
                type="button"
                disabled={fxWorking}
                onClick={() => void handleRecalculate(true)}
                className="btn-secondary"
              >
                {t("fxDryRunBtn")}
              </button>
              <button
                type="button"
                disabled={fxWorking}
                onClick={() => void handleRecalculate(false)}
                className="btn-primary"
              >
                {t("fxApplyBtn")}
              </button>
            </div>
          </form>

          {fxDiffs ? (
            <section className="surface-card overflow-hidden rounded-2xl">
              <div className="hairline-bottom px-5 py-4">
                <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                  {t("fxDiffTitle")} ({fxDiffs.length})
                </h3>
              </div>
              {fxDiffs.length === 0 ? (
                <p className="p-6 text-sm text-[var(--ink-muted)]">
                  {t("fxNoChanges")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="hairline-bottom bg-[var(--bg-subtle)] uppercase text-[var(--ink-subtle)]">
                      <tr>
                        <th className="px-4 py-2.5">SKU</th>
                        <th className="px-4 py-2.5">Old THB</th>
                        <th className="px-4 py-2.5">New THB</th>
                        <th className="px-4 py-2.5">Old USD</th>
                        <th className="px-4 py-2.5">New USD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)] mono-num">
                      {fxDiffs.map((row) => (
                        <tr key={row.sku}>
                          <td className="px-4 py-2.5 text-[var(--ink-primary)]">
                            {row.sku}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--ink-muted)]">
                            {row.old_price_thb ?? row.old_thb ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-[var(--accent-amber-text)]">
                            {row.new_price_thb ?? row.new_thb ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--ink-muted)]">
                            {row.old_price_usd ?? row.old_usd ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-[var(--accent-cyan-text)]">
                            {row.new_price_usd ?? row.new_usd ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: Procurement & Batches (Zero-Miss 4-Step Workflow) */}
      {tab === "procurement" ? (
        <AdminProcurementPanel
          onReloadAll={loadAll}
          onOpenAdvanceOrder={(ord) => openAdvanceModal(ord)}
        />
      ) : null}

      {/* TAB 5: SEO News & Content Studio */}
      {tab === "content" ? (
        <AdminContentPanel
          products={products.map((p) => ({
            slug: p.slug,
            title:
              locale === "th"
                ? p.title_th || p.th_content?.title || p.slug
                : p.title_en || p.en_content?.title || p.slug,
            category: p.category,
          }))}
          onToast={showToast}
        />
      ) : null}

      {/* TAB 4: Orders & MCP */}
      {tab === "orders" ? (
        <div className="space-y-6">
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="hairline-bottom flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("ordersTitle")}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder={
                    locale === "th"
                      ? "ค้นหาเลขออเดอร์ / ชื่อ / เบอร์ / Tracking..."
                      : "Search order, name, phone, tracking..."
                  }
                  className="field-input min-w-[220px] py-1.5 text-xs"
                />
                <select
                  value={orderStageFilter}
                  onChange={(e) => setOrderStageFilter(e.target.value)}
                  className="field-input w-auto py-1.5 text-xs"
                >
                  <option value="all">
                    {locale === "th" ? "ทุกสถานะ" : "All stages"}
                  </option>
                  {[
                    "awaiting_payment",
                    "pending_procurement",
                    "ordered",
                    "china_warehouse",
                    "in_transit",
                    "arrived_th",
                    "shipped",
                    "delivered",
                  ].map((st) => (
                    <option key={st} value={st}>
                      {tStages(`${st}.short`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="hairline-bottom bg-[var(--bg-subtle)] text-xs uppercase text-[var(--ink-subtle)]">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Tracking</th>
                    <th className="px-4 py-3 text-right">{t("colActions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="px-4 py-3">
                        <div className="mono-num font-semibold text-[var(--ink-primary)]">
                          {ord.order_number}
                        </div>
                        {ord.customer_name ? (
                          <div className="text-xs text-[var(--ink-muted)]">
                            {ord.customer_name}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            ord.payment_status === "paid"
                              ? "badge-verified"
                              : ord.payment_status === "failed"
                                ? "badge-danger"
                                : "badge-preorder"
                          }
                        >
                          {ord.payment_status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="badge-mcp">
                            {tStages(`${ord.fulfillment_stage}.short`)}
                          </span>
                          {ord.line_user_id ? (
                            <span className="badge-verified text-[10px]">
                              <MessageCircle className="h-3 w-3" />
                              LINE
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="mono-num px-4 py-3 text-xs text-[var(--ink-primary)]">
                        {formatMoney(ord.total_amount, ord.currency, locale)}
                      </td>
                      <td className="mono-num px-4 py-3 text-xs text-[var(--ink-muted)]">
                        {ord.tracking_number || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openOrderDetail(ord)}
                            className="btn-ghost btn-sm min-h-[32px] px-2 text-xs"
                            title={locale === "th" ? "ดูรายละเอียดและที่อยู่จัดส่ง" : "View details & shipping label"}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{locale === "th" ? "ที่อยู่" : "Details"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResendNotification(ord.id)}
                            disabled={resendingOrderId === ord.id}
                            className="btn-ghost btn-sm min-h-[32px] px-2 text-xs"
                            title={t("notifyResendBtn")}
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>{t("notifyResendBtn")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdvanceModal(ord)}
                            disabled={ord.fulfillment_stage === "delivered"}
                            className="btn-secondary btn-sm"
                          >
                            {t("advanceBtn")}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Customer Notifications (Email & LINE OA) */}
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="hairline-bottom flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                  {t("notifySectionTitle")}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  {t("notifySectionDesc")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span
                  className={
                    notifyConfig?.email_configured
                      ? "badge-verified"
                      : "badge-preorder"
                  }
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>
                    {notifyConfig?.email_configured
                      ? t("notifyEmailReady")
                      : t("notifyEmailMock")}
                  </span>
                </span>
                <span
                  className={
                    notifyConfig?.line_configured
                      ? "badge-verified"
                      : "badge-preorder"
                  }
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>
                    {notifyConfig?.line_configured
                      ? t("notifyLineReady")
                      : t("notifyLineMock")}
                  </span>
                </span>
              </div>
            </div>
            <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-5 py-2.5 text-xs mono-num text-[var(--ink-muted)]">
              {t("notifyWebhookLabel")}:{" "}
              <span className="text-[var(--ink-primary)]">
                {`${primarySiteUrl}/api/webhooks/line`}
              </span>
            </div>
            {notifyLogs.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--ink-muted)]">
                {t("notifyEmpty")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="hairline-bottom bg-[var(--bg-subtle)] uppercase text-[var(--ink-subtle)]">
                    <tr>
                      <th className="px-4 py-2.5">Order</th>
                      <th className="px-4 py-2.5">Stage</th>
                      <th className="px-4 py-2.5">Channel</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {notifyLogs.slice(0, 20).map((log) => (
                      <tr key={log.id}>
                        <td className="mono-num px-4 py-2.5 font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                          {log.order_number}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="badge-spec">
                            {tStages(`${log.stage}.short`)}
                          </span>
                        </td>
                        <td className="mono-num px-4 py-2.5 whitespace-nowrap">
                          {log.channel === "email" ? "Email" : "LINE OA"}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={
                              log.status === "sent"
                                ? "badge-verified"
                                : log.status === "failed"
                                  ? "badge-danger"
                                  : log.status === "mock_sent"
                                    ? "badge-mcp"
                                    : "badge-spec"
                            }
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--ink-muted)]">
                          {log.subject_or_title || log.error_message || log.payload_preview || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* SEO & AI Discovery Health Panel */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <span className="badge-verified">
                  <Globe className="h-3.5 w-3.5" />
                  {t("seoPanelBadge")}
                </span>
                <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                  {t("seoPanelTitle")}
                </h3>
                <p className="thai-copy max-w-2xl text-xs leading-relaxed text-[var(--ink-muted)]">
                  {t("seoPanelDesc")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePingIndexNow()}
                disabled={pingingIndexNow}
                className="btn-primary btn-sm shrink-0"
              >
                {pingingIndexNow ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{t("seoPingIndexNowBtn")}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {t("seoStatProducts")}
                </div>
                <div className="mono-num mt-1 text-lg font-bold text-[var(--ink-primary)]">
                  {seoHealth?.published_products_count ?? 0}
                </div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {t("seoStatGuides")}
                </div>
                <div className="mono-num mt-1 text-lg font-bold text-[var(--accent-cyan-text)]">
                  {seoHealth?.guides_count ?? 0}
                </div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">
                  IndexNow
                </div>
                <div className="mt-1">
                  <span
                    className={
                      seoHealth?.indexnow_configured
                        ? "badge-verified"
                        : "badge-preorder"
                    }
                  >
                    {seoHealth?.indexnow_configured
                      ? t("seoStatusReady")
                      : t("seoStatusNeedsKey")}
                  </span>
                </div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Search Console / Bing
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <span
                    className={
                      seoHealth?.google_verification_configured
                        ? "badge-verified"
                        : "badge-spec"
                    }
                  >
                    GSC
                  </span>
                  <span
                    className={
                      seoHealth?.bing_verification_configured
                        ? "badge-verified"
                        : "badge-spec"
                    }
                  >
                    Bing
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { label: "/robots.txt", href: "/robots.txt" },
                  { label: "/sitemap.xml", href: "/sitemap.xml" },
                  { label: "/llms.txt", href: "/llms.txt" },
                  { label: "/llms-full.txt", href: "/llms-full.txt" },
                  { label: "/feed/products.xml", href: "/feed/products.xml" },
                ] as const
              ).map((ep) => (
                <a
                  key={ep.href}
                  href={ep.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary btn-sm mono-num text-xs"
                >
                  <span>{ep.label}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ))}
              <a
                href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(
                  primarySiteUrl
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost btn-sm text-xs text-[var(--accent-amber-text)]"
              >
                <span>{t("seoRichResultsLink")}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {lastIndexNowMessage ? (
              <p className="mono-num text-xs text-[var(--accent-cyan-text)]">
                {lastIndexNowMessage}
              </p>
            ) : null}
          </section>

          {/* Consolidated Admin & Public MCP Hub */}
          <section className="surface-card tech-grid-bg rounded-2xl p-5 sm:p-6 space-y-5">
            {/* Part 1: Admin MCP */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <span className="badge-mcp">
                    <Terminal className="h-3.5 w-3.5" />
                    {t("mcpAdminBadge")}
                  </span>
                  <h3 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                    {t("mcpTitle")}
                  </h3>
                  <p className="thai-copy max-w-2xl text-sm text-[var(--ink-muted)]">
                    {t("mcpDesc")}
                  </p>
                  <p className="thai-copy max-w-2xl text-xs text-[var(--accent-cyan-text)]">
                    {t("mcpAdminBenefits")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMcp}
                  className="btn-secondary btn-sm shrink-0"
                >
                  {copiedMcp ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
                      <span>{tCommon("copied")}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>{t("mcpCopyConfig")}</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="mono-num overflow-x-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-4 text-xs leading-relaxed text-[var(--accent-cyan-text)]">
                {mcpSnippet}
              </pre>
            </div>

            {/* Part 2: Public Read-Only MCP (Moved from Storefront) */}
            <div className="surface-elevated rounded-xl border border-[var(--accent-cyan-border)]/60 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="badge-mcp">
                    <Terminal className="h-3.5 w-3.5" />
                    {t("mcpPublicBadge")}
                  </span>
                  <h4 className="font-display text-sm font-semibold text-[var(--ink-primary)]">
                    {t("mcpPublicTitle")}
                  </h4>
                  <p className="thai-copy max-w-2xl text-xs leading-relaxed text-[var(--ink-muted)]">
                    {t("mcpPublicDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPublicMcp}
                  className="btn-secondary btn-sm shrink-0"
                >
                  {copiedPublicMcp ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
                      <span>{tCommon("copied")}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>{t("mcpPublicCopyBtn")}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2">
                <span className="text-[11px] text-[var(--ink-subtle)]">
                  {t("mcpPublicNote")}:
                </span>
                <code className="mono-num truncate text-xs text-[var(--accent-cyan-text)]">
                  {publicMcpUrl}
                </code>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    "store_search_catalog",
                    "store_get_product",
                    "store_track_preorder",
                  ] as const
                ).map((toolName) => (
                  <code
                    key={toolName}
                    className="badge-spec mono-num text-[11px]"
                  >
                    {toolName}
                  </code>
                ))}
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-[var(--accent-emerald-border)]/60 bg-[var(--accent-emerald-soft)] px-3 py-2 text-xs text-[var(--accent-emerald-text)]">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="thai-copy leading-relaxed">
                  {t("mcpPublicPrivacy")}
                </span>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* Product Review & Edit Modal */}
      {reviewingProductId ? (
        <AdminProductReviewModal
          key={reviewingProductId}
          productId={reviewingProductId}
          onClose={() => setReviewingProductId(null)}
          onSaved={async (msg) => {
            showToast(msg, "success");
            await loadAll();
          }}
        />
      ) : null}

      {/* Advance Order Stage Modal */}
      {advancingOrder ? (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("advanceModalTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setAdvancingOrder(null)}
          />
          <form
            onSubmit={handleAdvanceOrder}
            className="surface-card relative w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">
                  {t("advanceModalTitle")}
                </h3>
                <p className="mono-num text-xs text-[var(--accent-amber-text)]">
                  {advancingOrder.order_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdvancingOrder(null)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-2"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label htmlFor="adv-stage" className="field-label">
                {t("advanceNextStage")}
              </label>
              <select
                id="adv-stage"
                value={nextStage}
                onChange={(e) => setNextStage(e.target.value as PreorderStage)}
                className="field-input mono-num"
              >
                {(() => {
                  const normalizedCurrent =
                    advancingOrder.fulfillment_stage === "in_transit"
                      ? "china_warehouse"
                      : advancingOrder.fulfillment_stage;
                  const currentIdx = PREORDER_STAGES.indexOf(
                    normalizedCurrent as PreorderStage
                  );
                  const forwardStages =
                    currentIdx >= 0
                      ? PREORDER_STAGES.slice(currentIdx + 1)
                      : PREORDER_STAGES;
                  const list =
                    forwardStages.length > 0 ? forwardStages : PREORDER_STAGES;
                  return list.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage} — {tStages(`${stage}.label`)}
                    </option>
                  ));
                })()}
              </select>
            </div>

            {nextStage === "shipped" ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adv-carrier" className="field-label">
                    {t("advanceCarrier")}
                  </label>
                  <input
                    id="adv-carrier"
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    placeholder="Kerry / Flash / DHL"
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="adv-track" className="field-label">
                    {t("advanceTracking")}
                  </label>
                  <input
                    id="adv-track"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    className="field-input mono-num"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="adv-note-th" className="field-label">
                {t("advanceNoteTh")}
              </label>
              <input
                id="adv-note-th"
                value={noteTh}
                onChange={(e) => setNoteTh(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="adv-note-en" className="field-label">
                {t("advanceNoteEn")}
              </label>
              <input
                id="adv-note-en"
                value={noteEn}
                onChange={(e) => setNoteEn(e.target.value)}
                className="field-input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdvancingOrder(null)}
                className="btn-secondary"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={advancingBusy}
                className="btn-primary"
              >
                {advancingBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>{t("advanceSubmit")}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Change Password Modal */}
      {passwordModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("changePasswordTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setPasswordModalOpen(false)}
          />
          <form
            onSubmit={handleChangePassword}
            className="surface-card relative z-10 w-full max-w-md rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                {t("changePasswordTitle")}
              </h2>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-1"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label htmlFor="cur-pw" className="field-label">
                {t("currentPasswordLabel")}
              </label>
              <input
                id="cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="field-input"
                autoComplete="current-password"
                required
              />
            </div>
            <div>
              <label htmlFor="new-pw" className="field-label">
                {t("newPasswordLabel")}
              </label>
              <input
                id="new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="field-input"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div>
              <label htmlFor="confirm-pw" className="field-label">
                {t("confirmPasswordLabel")}
              </label>
              <input
                id="confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="field-input"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            {passwordError ? (
              <div className="callout-rose text-xs">{passwordError}</div>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                className="btn-secondary"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="submit"
                disabled={passwordBusy}
                className="btn-primary"
              >
                {passwordBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                <span>{tCommon("save")}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Order Detail & Shipping Label Modal */}
      {viewingOrder ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setViewingOrder(null)}
          />
          <div className="surface-card relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ink-primary)] mono-num">
                  {viewingOrder.order_number}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  {viewingOrder.customer_name} • {viewingOrder.customer_email || "—"} •{" "}
                  {viewingOrder.customer_phone || "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingOrder(null)}
                className="btn-ghost min-h-[36px] min-w-[36px] px-1"
                aria-label={tCommon("close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="surface-elevated rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase text-[var(--ink-subtle)]">
                  {locale === "th" ? "ที่อยู่จัดส่ง (ป้ายพัสดุ)" : "Shipping Address"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(formatShippingLabel(viewingOrder));
                    showToast(
                      locale === "th" ? "คัดลอกที่อยู่จัดส่งแล้ว" : "Shipping label copied",
                      "success"
                    );
                  }}
                  className="btn-secondary btn-sm"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{locale === "th" ? "คัดลอกป้ายพัสดุ" : "Copy Label"}</span>
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--ink-primary)]">
                {formatShippingLabel(viewingOrder) || "—"}
              </pre>
            </div>

            {viewingOrder.items && viewingOrder.items.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase text-[var(--ink-subtle)]">
                  {locale === "th" ? "รายการสินค้า" : "Order Items"}
                </h3>
                <ul className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)]">
                  {viewingOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink-primary)] truncate">
                          {item.title_snapshot}
                        </div>
                        <div className="mono-num text-[11px] text-[var(--ink-muted)]">
                          {item.sku} • ×{item.qty}
                        </div>
                      </div>
                      {item.source_url ? (
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-ghost btn-sm shrink-0 text-[var(--accent-cyan-text)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{locale === "th" ? "ลิงก์ซื้อ" : "Buy Link"}</span>
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {viewingOrder.payment_status === "paid" ? (
              <form
                onSubmit={handleSaveTrackingEdit}
                className="surface-elevated rounded-xl p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold uppercase text-[var(--ink-subtle)]">
                  {locale === "th"
                    ? "แก้ไขเลขพัสดุในประเทศ / ขนส่ง"
                    : "Edit Domestic Tracking / Carrier"}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="field-label">
                      {locale === "th" ? "บริษัทขนส่ง" : "Carrier"}
                    </label>
                    <input
                      type="text"
                      value={editCarrier}
                      onChange={(e) => setEditCarrier(e.target.value)}
                      placeholder="Flash Express / Kerry / Thailand Post"
                      className="field-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="field-label">
                      {locale === "th" ? "เลขพัสดุ" : "Tracking Number"}
                    </label>
                    <input
                      type="text"
                      value={editTrackingNumber}
                      onChange={(e) => setEditTrackingNumber(e.target.value)}
                      placeholder="TH0123456789"
                      className="field-input mono-num text-xs"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                  <input
                    type="checkbox"
                    checked={editTrackingNotify}
                    onChange={(e) => setEditTrackingNotify(e.target.checked)}
                  />
                  <span>
                    {locale === "th"
                      ? "แจ้งเตือนลูกค้าทาง Email / LINE OA ด้วย"
                      : "Notify customer via Email / LINE OA"}
                  </span>
                </label>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={editTrackingBusy}
                    className="btn-primary btn-sm"
                  >
                    {editTrackingBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    <span>
                      {locale === "th" ? "บันทึกเลขพัสดุ" : "Save Tracking"}
                    </span>
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
