"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Search, Loader2, AlertCircle, PackageCheck, Clock, MessageCircle, CheckCircle2 } from "lucide-react";
import { PreorderStepper, type TimelineEventItem } from "./PreorderStepper";
import type { FulfillmentStage, PaymentStatus, Currency } from "@/db/schema";
import { formatMoney } from "@/lib/pricing";

interface TrackResult {
  order_number: string;
  payment_status: PaymentStatus;
  payment_provider?: string;
  fulfillment_stage: FulfillmentStage;
  currency: Currency;
  total_amount: string | number;
  eta_min_days?: number;
  eta_max_days?: number;
  eta_arrival_th?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  line_linked?: boolean;
  line_bind_url?: string | null;
  created_at?: string;
  items?: Array<{
    sku: string;
    title_snapshot: string;
    qty: number;
    unit_price: string | number;
    currency: Currency;
  }>;
  timeline?: TimelineEventItem[];
}

interface TrackClientProps {
  initialOrderNumber?: string;
  initialContact?: string;
}

export function TrackClient({
  initialOrderNumber = "",
  initialContact = "",
}: TrackClientProps) {
  const t = useTranslations("track");
  const tStages = useTranslations("stages");
  const locale = useLocale() as "th" | "en";

  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [contact, setContact] = useState(initialContact);
  const [loading, setLoading] = useState(
    Boolean(initialOrderNumber.trim() && initialContact.trim())
  );
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackResult | null>(null);

  const performLookup = useCallback(
    async (num: string, ct: string) => {
      const cleanNum = num.trim();
      const cleanCt = ct.trim();
      if (!cleanNum || !cleanCt) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/orders/track?orderNumber=${encodeURIComponent(cleanNum)}&contact=${encodeURIComponent(cleanCt)}`
        );
        const data = await res.json();
        if (!res.ok) {
          setResult(null);
          setError(data?.error || t("notFound"));
          return;
        }
        setResult(data.order ?? data);
      } catch {
        setResult(null);
        setError(t("errorGeneric"));
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (!initialOrderNumber || !initialContact) return;
    let active = true;
    const cleanNum = initialOrderNumber.trim();
    const cleanCt = initialContact.trim();
    if (!cleanNum || !cleanCt) return;

    fetch(
      `/api/orders/track?orderNumber=${encodeURIComponent(cleanNum)}&contact=${encodeURIComponent(cleanCt)}`
    )
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setResult(null);
          setError(data?.error || t("notFound"));
          return;
        }
        setError(null);
        setResult(data.order ?? data);
      })
      .catch(() => {
        if (!active) return;
        setResult(null);
        setError(t("errorGeneric"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialOrderNumber, initialContact, t]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(orderNumber, contact);
  };

  const handleUseDemo = () => {
    setOrderNumber("CSN-202612-0001");
    setContact("5678");
    void performLookup("CSN-202612-0001", "5678");
  };

  const paymentBadgeClass = (status: PaymentStatus) => {
    if (status === "paid") return "badge-verified";
    if (status === "failed" || status === "expired") return "badge-danger";
    return "badge-preorder";
  };

  const paymentLabel = (status: PaymentStatus) => {
    if (status === "paid") return t("paymentPaid");
    if (status === "pending") return t("paymentPending");
    if (status === "failed") return t("paymentFailed");
    if (status === "expired") return t("paymentExpired");
    return t("paymentRefunded");
  };

  return (
    <div className="space-y-8">
      {/* Lookup Form */}
      <form
        onSubmit={handleSubmit}
        className="surface-card rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <label htmlFor="track-order-num" className="field-label">
              {t("orderNumberLabel")}
            </label>
            <input
              id="track-order-num"
              type="text"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder={t("orderNumberPlaceholder")}
              className="field-input mono-num"
              required
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="track-contact" className="field-label">
              {t("contactLabel")}
            </label>
            <input
              id="track-contact"
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder={t("contactPlaceholder")}
              className="field-input"
              required
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading || !orderNumber.trim() || !contact.trim()}
              className="btn-primary w-full"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t("searching")}</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>{t("searchCta")}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <span>
            {t("demoHint", { order: "CSN-202612-0001", contact: "5678" })}
          </span>
          <button
            type="button"
            onClick={handleUseDemo}
            className="font-mono font-semibold text-[var(--accent-cyan-text)] hover:underline"
          >
            {t("tryDemo")} →
          </button>
        </div>
      </form>

      {error ? (
        <div className="callout-rose flex items-center gap-2.5 text-sm">
          <AlertCircle className="h-4.5 w-4.5 shrink-0 text-[var(--accent-rose-text)]" />
          <span>{error}</span>
        </div>
      ) : null}

      {result ? (
        <div className="space-y-6">
          {/* Summary Header */}
          <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono-num text-xl font-bold text-[var(--ink-primary)]">
                    {result.order_number}
                  </span>
                  <span className={paymentBadgeClass(result.payment_status)}>
                    {paymentLabel(result.payment_status)}
                  </span>
                  <span className="badge-mcp">
                    {tStages(`${result.fulfillment_stage}.label`)}
                  </span>
                </div>
                {result.created_at ? (
                  <p className="mono-num mt-1.5 text-xs text-[var(--ink-muted)]">
                    {t("placedAt")}:{" "}
                    {new Intl.DateTimeFormat(
                      locale === "th" ? "th-TH" : "en-US",
                      {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Asia/Bangkok",
                      }
                    ).format(new Date(result.created_at))}
                  </p>
                ) : null}
              </div>

              <div className="surface-elevated rounded-xl px-4 py-3 text-left sm:text-right">
                <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] sm:justify-end">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent-amber-text)]" />
                  <span>{t("etaLabel")}</span>
                </div>
                <div className="mono-num mt-0.5 text-sm font-bold text-[var(--ink-primary)]">
                  {result.eta_arrival_th
                    ? result.eta_arrival_th
                    : `${result.eta_min_days ?? 7}–${result.eta_max_days ?? 15}d`}
                </div>
              </div>
            </div>

            <div className="hairline-top pt-6">
              <h2 className="mb-5 font-display text-base font-semibold text-[var(--ink-primary)]">
                {t("timelineHeading")}
              </h2>
              <PreorderStepper
                currentStage={result.fulfillment_stage}
                events={result.timeline ?? []}
                trackingNumber={result.tracking_number}
                carrier={result.carrier}
              />

              {/* LINE OA & Email Notification Status Bar */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-[var(--ink-muted)]">
                  <MessageCircle className="h-4 w-4 text-[var(--accent-emerald-text)]" />
                  <span>{t("lineNotifyDesc")}</span>
                </div>
                {result.line_linked ? (
                  <span className="badge-verified">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{t("lineConnected")}</span>
                  </span>
                ) : result.line_bind_url ? (
                  <a
                    href={result.line_bind_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary btn-sm"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{t("lineConnectBtn")}</span>
                  </a>
                ) : (
                  <span className="badge-spec mono-num">
                    BIND {result.order_number}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Items */}
          {result.items && result.items.length > 0 ? (
            <section className="surface-card rounded-2xl overflow-hidden">
              <div className="hairline-bottom flex items-center justify-between px-5 py-4 sm:px-6">
                <div className="flex items-center gap-2">
                  <PackageCheck className="h-4.5 w-4.5 text-[var(--accent-cyan-text)]" />
                  <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
                    {t("itemsHeading")}
                  </h2>
                </div>
                <span className="mono-num text-base font-bold text-[var(--ink-primary)]">
                  {formatMoney(result.total_amount, result.currency, locale)}
                </span>
              </div>
              <ul className="divide-y divide-[var(--border-hairline)]">
                {result.items.map((item, idx) => (
                  <li
                    key={`${item.sku}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6"
                  >
                    <div>
                      <div className="text-sm font-medium text-[var(--ink-primary)]">
                        {item.title_snapshot}
                      </div>
                      <div className="mono-num text-xs text-[var(--ink-subtle)]">
                        {item.sku} • ×{item.qty}
                      </div>
                    </div>
                    <span className="mono-num text-sm font-semibold text-[var(--ink-primary)]">
                      {formatMoney(
                        Number(item.unit_price) * item.qty,
                        item.currency,
                        locale
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
