"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Link } from "./navigation";
import { useStore } from "./StoreProviders";
import { clearCheckoutDraft } from "@/lib/checkout-draft";
import { formatMoney } from "@/lib/pricing";
import type { Currency } from "@/db/schema";

interface CapturedOrderSummary {
  order_number: string;
  total_amount: number | string;
  currency: Currency;
  gateway_transaction_id?: string | null;
}

export function CheckoutSuccessClient() {
  const t = useTranslations("checkout");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";
  const searchParams = useSearchParams();
  const { clearCart, showToast } = useStore();

  const paypalToken = searchParams.get("token")?.trim() || "";
  const orderNumber = searchParams.get("order")?.trim() || "";
  const paymentRef =
    searchParams.get("ref")?.trim() || searchParams.get("refno")?.trim() || "";

  const [state, setState] = useState<"capturing" | "paid" | "pending" | "error">(
    paypalToken
      ? "capturing"
      : orderNumber
        ? "pending"
        : "error"
  );
  const [summary, setSummary] = useState<CapturedOrderSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkingPending, setCheckingPending] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const attemptedRef = useRef<string | null>(null);

  // PayPal capture flow
  useEffect(() => {
    if (!paypalToken) return;
    const attemptKey = `${paypalToken}:${retryTick}`;
    if (attemptedRef.current === attemptKey) return;
    attemptedRef.current = attemptKey;

    let active = true;
    async function runCapture() {
      try {
        const res = await fetch("/api/checkout/paypal/capture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paypal_order_id: paypalToken,
            order_number: orderNumber || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || t("paypalCaptureFailed"));
          setState("error");
          return;
        }

        setSummary({
          order_number: data.order.order_number,
          total_amount: data.order.total_amount,
          currency: data.order.currency,
          gateway_transaction_id:
            data.capture_id ?? data.order.gateway_transaction_id ?? null,
        });
        setState("paid");
        clearCheckoutDraft({ keepRemembered: true });
        clearCart();
        showToast(t("successTitle"), "success");
      } catch {
        if (!active) return;
        setErrorMsg(t("paypalCaptureFailed"));
        setState("error");
      }
    }

    void runCapture();
    return () => {
      active = false;
    };
  }, [paypalToken, orderNumber, retryTick, clearCart, showToast, t]);

  // PaySolutions return status polling (verifies real payment_status before showing green success or clearing cart)
  useEffect(() => {
    if (paypalToken || !orderNumber || !paymentRef || state === "paid") return;

    let active = true;
    let attempts = 0;
    const maxAttempts = 15;

    async function checkStatus() {
      attempts += 1;
      try {
        const res = await fetch(
          `/api/orders/status?orderNumber=${encodeURIComponent(
            orderNumber
          )}&ref=${encodeURIComponent(paymentRef)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (data.payment_status === "paid") {
          setSummary({
            order_number: data.order_number,
            total_amount: data.total_amount,
            currency: data.currency,
          });
          setState("paid");
          clearCheckoutDraft({ keepRemembered: true });
          clearCart();
          showToast(t("successTitle"), "success");
        }
      } catch {
        // Ignore transient poll errors
      }
    }

    void checkStatus();
    const timer = window.setInterval(() => {
      if (attempts >= maxAttempts) {
        window.clearInterval(timer);
        return;
      }
      void checkStatus();
    }, 4000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [paypalToken, orderNumber, paymentRef, state, clearCart, showToast, t]);

  const handleManualCheck = async () => {
    if (!orderNumber || !paymentRef) return;
    setCheckingPending(true);
    try {
      const res = await fetch(
        `/api/orders/status?orderNumber=${encodeURIComponent(
          orderNumber
        )}&ref=${encodeURIComponent(paymentRef)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.payment_status === "paid") {
        setSummary({
          order_number: data.order_number,
          total_amount: data.total_amount,
          currency: data.currency,
        });
        setState("paid");
        clearCheckoutDraft({ keepRemembered: true });
        clearCart();
        showToast(t("successTitle"), "success");
      } else {
        showToast(t("qrWaiting"), "info");
      }
    } finally {
      setCheckingPending(false);
    }
  };

  if (state === "capturing") {
    return (
      <div className="surface-card mx-auto max-w-xl rounded-2xl p-8 text-center space-y-4">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan-text)]">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
          {t("paypalVerifyingTitle")}
        </h1>
        <p className="thai-copy text-sm text-[var(--ink-muted)]">
          {t("paypalVerifyingDesc")}
        </p>
        {orderNumber ? (
          <div className="mono-num text-xs text-[var(--ink-subtle)]">
            {t("qrOrderLabel")}: {orderNumber}
          </div>
        ) : null}
      </div>
    );
  }

  if (state === "paid" && summary) {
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
            {summary.order_number}
          </div>
          <div className="mono-num text-sm font-semibold text-[var(--ink-primary)]">
            {formatMoney(summary.total_amount, summary.currency, locale)}
          </div>
          {summary.gateway_transaction_id ? (
            <div className="mono-num text-[11px] text-[var(--ink-subtle)]">
              Ref: {summary.gateway_transaction_id}
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href={`/track?orderNumber=${encodeURIComponent(summary.order_number)}`}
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

  if (state === "pending" && orderNumber) {
    return (
      <div className="surface-card mx-auto max-w-xl rounded-2xl p-8 text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-text)]">
          <Clock className="h-8 w-8" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
            {t("pendingTitle")}
          </h1>
          <p className="thai-copy mt-2 text-sm text-[var(--ink-muted)]">
            {t("pendingDesc")}
          </p>
        </div>
        <div className="surface-elevated rounded-xl p-4 space-y-1">
          <div className="text-xs text-[var(--ink-subtle)]">
            {t("qrOrderLabel")}
          </div>
          <div className="mono-num text-xl font-bold text-[var(--accent-amber-text)]">
            {orderNumber}
          </div>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {paymentRef ? (
            <button
              type="button"
              disabled={checkingPending}
              onClick={() => void handleManualCheck()}
              className="btn-primary"
            >
              <RefreshCw
                className={`h-4 w-4 ${checkingPending ? "animate-spin" : ""}`}
              />
              <span>
                {checkingPending ? t("checkingStatus") : t("checkStatusNow")}
              </span>
            </button>
          ) : null}
          <Link
            href={`/track?orderNumber=${encodeURIComponent(orderNumber)}`}
            className={paymentRef ? "btn-secondary" : "btn-primary"}
          >
            <span>{t("trackOrderCta")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card mx-auto max-w-xl rounded-2xl p-8 text-center space-y-5">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--accent-rose-border)] bg-[var(--accent-rose-soft)] text-[var(--accent-rose-text)]">
        <AlertTriangle className="h-8 w-8" />
      </div>
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
          {t("paypalCaptureFailedTitle")}
        </h1>
        <p className="thai-copy mt-2 text-sm text-[var(--ink-muted)]">
          {errorMsg || t("paypalCaptureFailed")}
        </p>
      </div>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
        {paypalToken ? (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setState("capturing");
              setRetryTick((n) => n + 1);
            }}
            className="btn-primary"
          >
            <RefreshCw className="h-4 w-4" />
            <span>{t("paypalRetryCapture")}</span>
          </button>
        ) : null}
        <Link href="/checkout" className="btn-secondary">
          {t("backToCheckout")}
        </Link>
      </div>
    </div>
  );
}
