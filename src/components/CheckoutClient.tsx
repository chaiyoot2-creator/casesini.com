"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import { Link } from "./navigation";
import { useStore } from "./StoreProviders";
import { formatDualPrice } from "./types";
import {
  clearCheckoutDraft,
  hasAnyDraftContent,
  loadCheckoutDraft,
  saveCheckoutDraft,
} from "@/lib/checkout-draft";
import { formatMoney, resolveWholesaleUnitPrice } from "@/lib/pricing";
import { calculateShippingFee } from "@/lib/payments/shipping";
import type { Currency } from "@/db/schema";

type PaymentProvider = "paysolutions" | "paypal";
type PaySolutionsChannel = "promptpay" | "full" | "installment" | "truewallet";

interface PromptPayData {
  image: string;
  expiredate: string;
  orderNo: string;
  referenceNo: string;
  total: number | string;
}

interface HostedCheckoutData {
  action: string;
  fields: Record<string, string>;
}

interface CreatedOrderState {
  order: {
    id: string;
    order_number: string;
    currency: Currency;
    subtotal: number;
    shipping_fee: number;
    total_amount: number;
    payment_provider: PaymentProvider;
    payment_ref: string;
    eta_min_days: number;
    eta_max_days: number;
  };
  payment: {
    provider: PaymentProvider;
    channel?: PaySolutionsChannel;
    promptpay?: PromptPayData;
    hosted_checkout?: HostedCheckoutData;
    paypal?: {
      order_id: string;
      status: string;
      approve_url?: string | null;
      mock?: boolean;
    };
  };
  currency_lock?: {
    locked: boolean;
    reason: string | null;
    requested_currency: Currency;
    effective_currency: Currency;
  };
  mock_mode: boolean;
}

const COUNTRIES = [
  { code: "TH", key: "countryTH" },
  { code: "SG", key: "countrySG" },
  { code: "US", key: "countryUS" },
  { code: "JP", key: "countryJP" },
  { code: "GB", key: "countryGB" },
  { code: "AU", key: "countryOther" },
] as const;

interface CheckoutClientProps {
  paypalEnabled?: boolean;
  paypalEnv?: "sandbox" | "live";
}

export function CheckoutClient({
  paypalEnabled = true,
  paypalEnv = "live",
}: CheckoutClientProps) {
  const t = useTranslations("checkout");
  const tCart = useTranslations("cart");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";
  const searchParams = useSearchParams();
  const paypalCancelled = searchParams.get("cancelled") === "1";
  const {
    cart,
    currency,
    subtotalThb,
    subtotalUsd,
    clearCart,
    hydrated,
    showToast,
    customer,
  } = useStore();

  // Customer & shipping form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [countryCode, setCountryCode] = useState("TH");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [district, setDistrict] = useState("");
  const [province, setProvince] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [rememberOnDevice, setRememberOnDevice] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [restoredFromMemory, setRestoredFromMemory] = useState(false);
  const [prefilledCustomerId, setPrefilledCustomerId] = useState<string | null>(
    null
  );

  // Payment choice
  const [provider, setProvider] = useState<PaymentProvider>("paysolutions");
  const [channel, setChannel] = useState<PaySolutionsChannel>("promptpay");

  // Restore temporary sessionStorage draft (or opt-in localStorage) once on client hydration
  if (hydrated && !draftHydrated) {
    setDraftHydrated(true);
    const { draft, rememberedInLocal } = loadCheckoutDraft();
    if (rememberedInLocal) {
      setRememberOnDevice(true);
    }
    if (draft) {
      if (!name && draft.name) setName(draft.name);
      if (!email && draft.email) setEmail(draft.email);
      if (!phone && draft.phone) setPhone(draft.phone);
      if (draft.countryCode) setCountryCode(draft.countryCode);
      if (!line1 && draft.line1) setLine1(draft.line1);
      if (!line2 && draft.line2) setLine2(draft.line2);
      if (!district && draft.district) setDistrict(draft.district);
      if (!province && draft.province) setProvince(draft.province);
      if (!postalCode && draft.postalCode) setPostalCode(draft.postalCode);
      if (draft.provider) setProvider(draft.provider);
      if (draft.channel) setChannel(draft.channel);
      setRestoredFromMemory(true);
    }
  }

  // Auto-fill checkout fields from logged-in member profile once (fills empty fields only)
  if (customer && prefilledCustomerId !== customer.id) {
    setPrefilledCustomerId(customer.id);
    if (!name && customer.name) setName(customer.name);
    if (!email && customer.email) setEmail(customer.email);
    if (!phone && customer.phone) setPhone(customer.phone);
    if (customer.default_shipping_address) {
      const addr = customer.default_shipping_address;
      if (countryCode === "TH" && addr.country_code) {
        setCountryCode(addr.country_code);
      }
      if (!line1 && addr.line1) setLine1(addr.line1);
      if (!line2 && addr.line2) setLine2(addr.line2);
      if (!district && addr.district) setDistrict(addr.district);
      if (!province && addr.province) setProvince(addr.province);
      if (!postalCode && addr.postal_code) setPostalCode(addr.postal_code);
    }
  }

  // Submission & flow state
  const [submitting, setSubmitting] = useState(false);
  const [redirectingPayPal, setRedirectingPayPal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderState | null>(null);
  const [paidOrder, setPaidOrder] = useState<{
    order_number: string;
    total_amount: number | string;
    currency: Currency;
  } | null>(null);

  // QR modal state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(900);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const hostedFormRef = useRef<HTMLFormElement | null>(null);

  // Effective currency per provider + TH domestic PayPal lock rule
  const isThDomestic = countryCode.toUpperCase() === "TH";
  const effectiveCurrency: Currency =
    provider === "paysolutions"
      ? "THB"
      : isThDomestic
        ? "THB"
        : currency;

  const paypalLockedToThb =
    provider === "paypal" && isThDomestic && currency !== "THB";

  const subtotalEffective =
    effectiveCurrency === "THB" ? subtotalThb : subtotalUsd;

  const shippingFee = useMemo(() => {
    if (cart.length === 0) return 0;
    return calculateShippingFee(subtotalEffective, effectiveCurrency, countryCode);
  }, [cart.length, subtotalEffective, effectiveCurrency, countryCode]);

  const totalEffective = subtotalEffective + shippingFee;
  const displayTotal = formatMoney(totalEffective, effectiveCurrency, locale);

  // Persist temporary form draft to sessionStorage (and opt-in localStorage)
  useEffect(() => {
    if (!draftHydrated || paidOrder) return;
    saveCheckoutDraft(
      {
        name,
        email,
        phone,
        countryCode,
        line1,
        line2,
        district,
        province,
        postalCode,
        provider,
        channel,
      },
      rememberOnDevice
    );
  }, [
    draftHydrated,
    paidOrder,
    name,
    email,
    phone,
    countryCode,
    line1,
    line2,
    district,
    province,
    postalCode,
    provider,
    channel,
    rememberOnDevice,
  ]);

  const hasFilledForm = hasAnyDraftContent({
    name,
    email,
    phone,
    countryCode,
    line1,
    line2,
    district,
    province,
    postalCode,
  });

  const handleClearForm = () => {
    setName("");
    setEmail("");
    setPhone("");
    setCountryCode("TH");
    setLine1("");
    setLine2("");
    setDistrict("");
    setProvince("");
    setPostalCode("");
    setRememberOnDevice(false);
    setRestoredFromMemory(false);
    clearCheckoutDraft({ keepRemembered: false });
    showToast(t("formClearedToast"), "info");
  };

  // PromptPay QR countdown timer (handles both ISO and "YYYY-MM-DD HH:mm:ss" Bangkok format)
  useEffect(() => {
    if (!qrModalOpen || !createdOrder?.payment.promptpay?.expiredate) return;
    const rawExpire = createdOrder.payment.promptpay.expiredate.trim();
    const normalizedExpire = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawExpire)
      ? `${rawExpire.replace(" ", "T")}+07:00`
      : rawExpire;
    const parsedMs = new Date(normalizedExpire).getTime();
    const expireMs = Number.isFinite(parsedMs) ? parsedMs : Date.now() + 15 * 60 * 1000;

    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((expireMs - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [qrModalOpen, createdOrder]);

  // Auto-poll GET /api/orders/status while QR modal is open
  useEffect(() => {
    if (!qrModalOpen || !createdOrder || paidOrder || secondsLeft === 0) return;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/orders/status?orderNumber=${encodeURIComponent(
            createdOrder.order.order_number
          )}&ref=${encodeURIComponent(createdOrder.order.payment_ref)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.payment_status === "paid") {
          setQrModalOpen(false);
          setPaidOrder({
            order_number: data.order_number,
            total_amount: data.total_amount,
            currency: data.currency,
          });
          clearCheckoutDraft({ keepRemembered: true });
          clearCart();
          showToast(t("successTitle"), "success");
        }
      } catch {
        // Ignore transient poll errors
      }
    };
    const interval = window.setInterval(() => void poll(), 4000);
    return () => window.clearInterval(interval);
  }, [qrModalOpen, createdOrder, paidOrder, secondsLeft, clearCart, showToast, t]);

  // Auto-submit hosted PaySolutions form when ready
  useEffect(() => {
    if (
      createdOrder?.payment.hosted_checkout &&
      hostedFormRef.current
    ) {
      hostedFormRef.current.submit();
    }
  }, [createdOrder]);

  const formatCountdown = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const handleCreateOrder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    if (!consent) {
      setFormError(t("consentRequired"));
      return;
    }

    if (cart.length === 0) {
      setFormError(t("emptyTitle"));
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        items: cart.map((item) => ({
          variant_id: item.variant_id,
          qty: item.qty,
        })),
        customer_name: name.trim(),
        customer_email: email.trim(),
        customer_phone: phone.trim(),
        shipping_address: {
          line1: line1.trim(),
          line2: line2.trim() || undefined,
          district: district.trim(),
          province: province.trim(),
          postal_code: postalCode.trim(),
          country_code: countryCode.toUpperCase(),
        },
        currency: effectiveCurrency,
        payment_provider: provider,
        paysolutions_channel: provider === "paysolutions" ? channel : undefined,
        preorder_consent: true,
        locale,
      };

      const res = await fetch("/api/checkout/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data?.error || t("errorGeneric"));
        return;
      }

      const orderState = data as CreatedOrderState;
      setCreatedOrder(orderState);

      if (orderState.payment.promptpay) {
        setQrModalOpen(true);
      } else if (
        orderState.payment.paypal?.approve_url &&
        !orderState.mock_mode
      ) {
        setRedirectingPayPal(true);
        window.location.assign(orderState.payment.paypal.approve_url);
      }
    } catch {
      setFormError(t("errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatusNow = async () => {
    if (!createdOrder) return;
    setCheckingStatus(true);
    try {
      const res = await fetch(
        `/api/orders/status?orderNumber=${encodeURIComponent(
          createdOrder.order.order_number
        )}&ref=${encodeURIComponent(createdOrder.order.payment_ref)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.payment_status === "paid") {
        setQrModalOpen(false);
        setPaidOrder({
          order_number: data.order_number,
          total_amount: data.total_amount,
          currency: data.currency,
        });
        clearCheckoutDraft({ keepRemembered: true });
        clearCart();
        showToast(t("successTitle"), "success");
      } else {
        showToast(t("qrWaiting"), "info");
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleSimulatePaySolutions = async () => {
    if (!createdOrder || !createdOrder.mock_mode) return;
    setSimulating(true);
    try {
      const res = await fetch("/api/checkout/mock-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_number: createdOrder.order.order_number,
          refno: createdOrder.order.payment_ref,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error || t("errorGeneric"), "error");
        return;
      }
      setQrModalOpen(false);
      setPaidOrder({
        order_number: createdOrder.order.order_number,
        total_amount: createdOrder.order.total_amount,
        currency: createdOrder.order.currency,
      });
      clearCheckoutDraft({ keepRemembered: true });
      clearCart();
      showToast(t("successTitle"), "success");
    } catch {
      showToast(t("errorGeneric"), "error");
    } finally {
      setSimulating(false);
    }
  };

  const handleCapturePayPal = async () => {
    if (!createdOrder?.payment.paypal) return;
    setSimulating(true);
    setFormError(null);
    try {
      const res = await fetch("/api/checkout/paypal/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_number: createdOrder.order.order_number,
          paypal_order_id: createdOrder.payment.paypal.order_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data?.error || t("errorGeneric"));
        return;
      }
      setPaidOrder({
        order_number: createdOrder.order.order_number,
        total_amount: createdOrder.order.total_amount,
        currency: createdOrder.order.currency,
      });
      clearCheckoutDraft({ keepRemembered: true });
      clearCart();
      showToast(t("successTitle"), "success");
    } catch {
      setFormError(t("errorGeneric"));
    } finally {
      setSimulating(false);
    }
  };

  // Paid success panel
  if (paidOrder) {
    return (
      <div className="surface-card mx-auto max-w-xl rounded-2xl p-8 text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            {t("successTitle")}
          </h1>
          <p className="thai-copy mt-2 text-sm text-[var(--ink-muted)]">
            {t("successSubtitle")}
          </p>
        </div>
        <div className="surface-elevated rounded-xl p-4 space-y-1.5">
          <div className="text-xs text-[var(--ink-subtle)]">
            {t("qrOrderLabel")}
          </div>
          <div className="mono-num text-xl font-bold text-[var(--accent-amber-text)]">
            {paidOrder.order_number}
          </div>
          <div className="mono-num text-sm text-[var(--ink-primary)]">
            {formatMoney(paidOrder.total_amount, paidOrder.currency, locale)}
          </div>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href={`/track?orderNumber=${encodeURIComponent(
              paidOrder.order_number
            )}${email ? `&contact=${encodeURIComponent(email)}` : ""}`}
            className="btn-primary"
          >
            <span>{t("trackOrderCta")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/products" className="btn-secondary">
            {tCommon("backToCatalog")}
          </Link>
        </div>
      </div>
    );
  }

  if (!hydrated) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="skeleton-shimmer h-[460px] rounded-2xl lg:col-span-7" />
        <div className="skeleton-shimmer h-[340px] rounded-2xl lg:col-span-5" />
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="surface-card mx-auto max-w-lg rounded-2xl p-10 text-center space-y-4">
        <div className="surface-elevated mx-auto flex h-14 w-14 items-center justify-center rounded-2xl">
          <ShoppingBag className="h-6 w-6 text-[var(--ink-subtle)]" />
        </div>
        <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
          {t("emptyTitle")}
        </h2>
        <p className="thai-copy text-sm text-[var(--ink-muted)]">
          {t("emptyDesc")}
        </p>
        <Link href="/products" className="btn-primary inline-flex">
          {tCommon("backToCatalog")}
        </Link>
      </div>
    );
  }

  return (
    <>
      <form
        onSubmit={handleCreateOrder}
        className="grid grid-cols-1 gap-8 lg:grid-cols-12"
      >
        {/* Left: Form + Payment Selector */}
        <div className="space-y-6 lg:col-span-7">
          {/* Customer Details */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                  {t("customerSection")}
                </h2>
                {restoredFromMemory ? (
                  <span className="badge-spec text-[11px]">
                    {t("restoredDraftBadge")}
                  </span>
                ) : null}
              </div>
              {hasFilledForm ? (
                <button
                  type="button"
                  onClick={handleClearForm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{t("clearFormBtn")}</span>
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="co-name" className="field-label">
                  {t("nameLabel")}
                </label>
                <input
                  id="co-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("namePlaceholder")}
                  className="field-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="co-email" className="field-label">
                  {t("emailLabel")}
                </label>
                <input
                  id="co-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("emailPlaceholder")}
                  className="field-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="co-phone" className="field-label">
                  {t("phoneLabel")}
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t("phonePlaceholder")}
                  className="field-input mono-num"
                  required
                />
              </div>
            </div>
          </section>

          {/* Shipping Address */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {t("shippingSection")}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="co-country" className="field-label">
                  {t("countryLabel")}
                </label>
                <select
                  id="co-country"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="field-input"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {t(c.key)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="co-line1" className="field-label">
                  {t("line1Label")}
                </label>
                <input
                  id="co-line1"
                  type="text"
                  autoComplete="address-line1"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  placeholder={t("line1Placeholder")}
                  className="field-input"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="co-line2" className="field-label">
                  {t("line2Label")}
                </label>
                <input
                  id="co-line2"
                  type="text"
                  autoComplete="address-line2"
                  value={line2}
                  onChange={(e) => setLine2(e.target.value)}
                  placeholder={t("line2Placeholder")}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="co-district" className="field-label">
                  {t("districtLabel")}
                </label>
                <input
                  id="co-district"
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder={t("districtPlaceholder")}
                  className="field-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="co-province" className="field-label">
                  {t("provinceLabel")}
                </label>
                <input
                  id="co-province"
                  type="text"
                  autoComplete="address-level1"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  placeholder={t("provincePlaceholder")}
                  className="field-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="co-postal" className="field-label">
                  {t("postalLabel")}
                </label>
                <input
                  id="co-postal"
                  type="text"
                  autoComplete="postal-code"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder={t("postalPlaceholder")}
                  className="field-input mono-num"
                  required
                />
              </div>
            </div>

            <div className="hairline-top pt-3 space-y-1.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={rememberOnDevice}
                  onChange={(e) => setRememberOnDevice(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[var(--accent-cyan)]"
                />
                <span>{t("rememberAddressLabel")}</span>
              </label>
              <p className="thai-copy pl-6 text-[11px] text-[var(--ink-subtle)]">
                {t("tempMemoryHint")}
              </p>
            </div>
          </section>

          {/* Payment Selector */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {t("paymentSection")}
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setProvider("paysolutions");
                  setFormError(null);
                  setCreatedOrder(null);
                  setRedirectingPayPal(false);
                }}
                aria-pressed={provider === "paysolutions"}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  provider === "paysolutions"
                    ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--border-hover)]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                    <QrCode className="h-4.5 w-4.5 text-[var(--accent-amber-text)]" />
                    PaySolutions
                  </span>
                  <span className="badge-spec mono-num text-[11px]">THB</span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  {t("paysolutionsDesc")}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setProvider("paypal");
                  setFormError(null);
                  setCreatedOrder(null);
                  setRedirectingPayPal(false);
                }}
                aria-pressed={provider === "paypal"}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  provider === "paypal"
                    ? "border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--border-hover)]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink-primary)]">
                    <Wallet className="h-4.5 w-4.5 text-[var(--accent-cyan-text)]" />
                    {t("paypalTitle")}
                  </span>
                  <span className="badge-spec mono-num text-[11px]">
                    {isThDomestic ? "THB" : currency}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  {t("paypalDesc")}
                </p>
              </button>
            </div>

            {provider === "paysolutions" ? (
              <div className="space-y-3 pt-1">
                {currency === "USD" ? (
                  <div className="callout-cyan flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
                    <span className="thai-copy">{t("paysolutionsForceThb")}</span>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: "promptpay", label: t("channelPromptpay"), Icon: QrCode },
                      { id: "full", label: t("channelFull"), Icon: CreditCard },
                      { id: "installment", label: t("channelInstallment"), Icon: Clock },
                      { id: "truewallet", label: t("channelTruewallet"), Icon: Wallet },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChannel(id)}
                      aria-pressed={channel === id}
                      className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center text-xs font-medium transition-colors ${
                        channel === id
                          ? "border-[var(--accent-amber)] bg-[var(--bg-elevated)] text-[var(--accent-amber-text)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="leading-tight">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {paypalCancelled ? (
                  <div className="callout-cyan flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
                    <span className="thai-copy">{t("paypalCancelledNotice")}</span>
                  </div>
                ) : null}

                {!paypalEnabled ? (
                  <div className="callout-rose space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[var(--accent-rose-text)]">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{t("paypalNotConfiguredTitle")}</span>
                    </div>
                    <p className="thai-copy text-[var(--ink-primary)]">
                      {t("paypalNotConfiguredDesc")}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                    setProvider("paysolutions");
                    setFormError(null);
                    setCreatedOrder(null);
                    setRedirectingPayPal(false);
                  }}
                      className="font-semibold text-[var(--accent-cyan-text)] hover:underline"
                    >
                      {t("switchToPaySolutions")} →
                    </button>
                  </div>
                ) : null}

                {paypalEnabled && paypalEnv === "sandbox" ? (
                  <div className="badge-mcp text-[11px]">
                    PayPal Sandbox Mode
                  </div>
                ) : null}

                {(paypalLockedToThb || isThDomestic) ? (
                  <div className="callout-amber space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[var(--accent-amber-text)]">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{t("paypalThLockTitle")}</span>
                    </div>
                    <p className="thai-copy text-[var(--ink-primary)]">
                      {t("paypalThLockDesc", { amount: displayTotal })}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                    setProvider("paysolutions");
                    setFormError(null);
                    setCreatedOrder(null);
                    setRedirectingPayPal(false);
                  }}
                      className="font-semibold text-[var(--accent-cyan-text)] hover:underline"
                    >
                      {t("switchToPaySolutions")} →
                    </button>
                  </div>
                ) : null}

                {/* If PayPal order has been created, show redirect/capture actions */}
                {createdOrder?.payment.paypal ? (
                  <div className="surface-elevated space-y-3 rounded-xl border border-[var(--accent-cyan-border)] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--ink-primary)]">
                        {redirectingPayPal
                          ? t("paypalRedirecting")
                          : t("paypalReadyTitle")}
                      </span>
                      {createdOrder.mock_mode ? (
                        <span className="badge-mcp">{t("mockBadge")}</span>
                      ) : null}
                    </div>
                    <p className="mono-num text-xs text-[var(--ink-muted)]">
                      {t("paypalReadyDesc", {
                        id: createdOrder.payment.paypal.order_id,
                      })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {createdOrder.payment.paypal.approve_url &&
                      !createdOrder.mock_mode ? (
                        <a
                          href={createdOrder.payment.paypal.approve_url}
                          className="btn-primary"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>{t("paypalOpenApproval")}</span>
                        </a>
                      ) : null}
                      {createdOrder.mock_mode ? (
                        <button
                          type="button"
                          onClick={handleCapturePayPal}
                          disabled={simulating}
                          className="btn-primary"
                        >
                          {simulating ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>{t("paypalCapturing")}</span>
                            </>
                          ) : (
                            <span>{t("paypalCaptureMock")}</span>
                          )}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Mandatory Pre-Order Consent */}
          <section className="callout-amber">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent-amber)]"
              />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-amber-text)]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>{t("consentTitle")}</span>
                </div>
                <p className="thai-copy mt-1 text-xs text-[var(--ink-primary)]">
                  {t("consentLabel")}
                </p>
              </div>
            </label>
          </section>

          {formError ? (
            <div role="alert" className="callout-rose flex items-center gap-2.5 text-sm">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-[var(--accent-rose-text)]" />
              <span>{formError}</span>
            </div>
          ) : null}
        </div>

        {/* Right: Sticky Order Summary */}
        <div className="lg:col-span-5">
          <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-5 lg:sticky lg:top-[88px]">
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              {t("summaryTitle")}
            </h2>

            <ul className="divide-y divide-[var(--border-hairline)] max-h-[300px] overflow-y-auto pr-1">
              {cart.map((item) => {
                const title = locale === "th" ? item.title_th : item.title_en;
                const variantName =
                  locale === "th" ? item.variant_name_th : item.variant_name_en;
                const thbUnit = resolveWholesaleUnitPrice({
                  qty: item.qty,
                  basePriceThb: item.price_thb,
                  basePriceUsd: item.price_usd,
                  tiers: item.tier_prices,
                  currency: "THB",
                }).unitPrice;
                const usdUnit = resolveWholesaleUnitPrice({
                  qty: item.qty,
                  basePriceThb: item.price_thb,
                  basePriceUsd: item.price_usd,
                  tiers: item.tier_prices,
                  currency: "USD",
                }).unitPrice;
                const line = formatDualPrice(
                  thbUnit * item.qty,
                  usdUnit * item.qty,
                  effectiveCurrency,
                  locale
                );
                return (
                  <li key={item.variant_id} className="flex justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-medium text-[var(--ink-primary)]">
                        {title}
                      </p>
                      <p className="mono-num mt-0.5 text-xs text-[var(--ink-muted)]">
                        {variantName} • ×{item.qty}
                      </p>
                    </div>
                    <span className="mono-num shrink-0 text-sm font-semibold text-[var(--ink-primary)]">
                      {line.primary}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="hairline-top space-y-2.5 pt-4 text-sm">
              <div className="flex justify-between text-[var(--ink-muted)]">
                <span>{tCart("subtotal")}</span>
                <span className="mono-num">
                  {formatMoney(subtotalEffective, effectiveCurrency, locale)}
                </span>
              </div>
              <div className="flex justify-between text-[var(--ink-muted)]">
                <span>{t("shippingLabel")}</span>
                <span className="mono-num">
                  {shippingFee === 0
                    ? tCommon("freeShipping")
                    : formatMoney(shippingFee, effectiveCurrency, locale)}
                </span>
              </div>
              <div className="hairline-top flex items-end justify-between pt-3">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {t("totalLabel")}
                </span>
                <span className="mono-num text-2xl font-bold text-[var(--accent-amber-text)]">
                  {displayTotal}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                redirectingPayPal ||
                (provider === "paypal" && Boolean(createdOrder?.payment.paypal)) ||
                (provider === "paypal" && !paypalEnabled)
              }
              className="btn-primary w-full"
            >
              {submitting || redirectingPayPal ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {redirectingPayPal
                      ? t("paypalRedirecting")
                      : t("creatingOrder")}
                  </span>
                </>
              ) : (
                <span className="mono-num">
                  {provider === "paypal"
                    ? t("submitPaypal", { amount: displayTotal })
                    : channel === "promptpay"
                      ? t("submitPromptpay", { amount: displayTotal })
                      : t("submitHosted", { amount: displayTotal })}
                </span>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Hidden PaySolutions Hosted Checkout Form POST */}
      {createdOrder?.payment.hosted_checkout ? (
        <form
          ref={hostedFormRef}
          method="POST"
          action={createdOrder.payment.hosted_checkout.action}
          className="hidden"
        >
          {Object.entries(createdOrder.payment.hosted_checkout.fields).map(
            ([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            )
          )}
        </form>
      ) : null}

      {/* PromptPay QR Modal */}
      {qrModalOpen && createdOrder?.payment.promptpay ? (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("qrModalTitle")}
        >
          <div
            className="absolute inset-0 bg-[var(--bg-overlay)] backdrop-blur-sm"
            onClick={() => setQrModalOpen(false)}
          />
          <div className="surface-card relative w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                    {t("qrModalTitle")}
                  </h2>
                  {createdOrder.mock_mode ? (
                    <span className="badge-mcp text-[10px]">
                      {t("mockBadge")}
                    </span>
                  ) : null}
                </div>
                <p className="mono-num mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t("qrOrderLabel")}: {createdOrder.order.order_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="btn-ghost min-h-[40px] min-w-[40px] px-2"
                aria-label={tCommon("close")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Pure White High-Contrast QR Frame */}
            <div className="relative flex flex-col items-center">
              <div className="qr-frame w-full max-w-[260px]">
                <div className="mb-2 text-center font-mono text-[11px] font-bold tracking-wider text-[#0B0D10]">
                  THAI QR PAYMENT • PROMPTPAY
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={createdOrder.payment.promptpay.image}
                  alt="PromptPay QR code"
                  className={`mx-auto h-52 w-52 object-contain ${
                    secondsLeft === 0 ? "opacity-20 blur-[2px]" : ""
                  }`}
                />
              </div>

              {secondsLeft === 0 ? (
                <div className="callout-rose absolute inset-x-4 top-1/2 -translate-y-1/2 text-center space-y-2 shadow-xl">
                  <div className="text-sm font-bold text-[var(--accent-rose-text)]">
                    {t("qrExpiredTitle")}
                  </div>
                  <p className="text-xs text-[var(--ink-primary)]">
                    {t("qrExpiredDesc")}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQrModalOpen(false);
                      void handleCreateOrder();
                    }}
                    className="btn-primary btn-sm"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t("qrRegenerate")}</span>
                  </button>
                </div>
              ) : null}
            </div>

            {/* Amount & Timer */}
            <div className="surface-elevated flex items-center justify-between rounded-xl px-4 py-3">
              <div>
                <div className="text-[11px] text-[var(--ink-subtle)]">
                  {t("totalLabel")}
                </div>
                <div className="mono-num text-xl font-bold text-[var(--ink-primary)]">
                  {formatMoney(createdOrder.order.total_amount, "THB", locale)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[var(--ink-subtle)]">
                  {t("qrExpiresIn")}
                </div>
                <div
                  className={`mono-num text-lg font-bold ${
                    secondsLeft === 0
                      ? "text-[var(--accent-rose-text)]"
                      : secondsLeft < 180
                        ? "text-[var(--accent-amber-text)]"
                        : "text-[var(--accent-emerald-text)]"
                  }`}
                >
                  {formatCountdown(secondsLeft)}
                </div>
              </div>
            </div>

            {secondsLeft > 0 ? (
              <div className="flex items-center justify-center gap-2">
                <span className="badge-mcp">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>{t("qrWaiting")}</span>
                </span>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleCheckStatusNow}
                disabled={checkingStatus}
                className="btn-secondary w-full"
              >
                {checkingStatus ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>{t("qrCheckNow")}</span>
              </button>

              {createdOrder.mock_mode ? (
                <button
                  type="button"
                  onClick={handleSimulatePaySolutions}
                  disabled={simulating}
                  className="btn-primary w-full"
                >
                  {simulating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t("qrSimulating")}</span>
                    </>
                  ) : (
                    <span>{t("qrSimulatePaid")}</span>
                  )}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
