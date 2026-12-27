"use client";

import React, { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Clock, Copy, Truck } from "lucide-react";
import type { FulfillmentStage } from "@/db/schema";
import { CUSTOMER_WORKFLOW_STAGES } from "./types";

export interface TimelineEventItem {
  stage: FulfillmentStage;
  note_th?: string | null;
  note_en?: string | null;
  tracking_number?: string | null;
  carrier?: string | null;
  created_at: string;
}

interface PreorderStepperProps {
  currentStage: FulfillmentStage;
  events?: TimelineEventItem[];
  trackingNumber?: string | null;
  carrier?: string | null;
}

export function PreorderStepper({
  currentStage,
  events = [],
  trackingNumber,
  carrier,
}: PreorderStepperProps) {
  const t = useTranslations("stages");
  const tTrack = useTranslations("track");
  const tCommon = useTranslations("common");
  const locale = useLocale() as "th" | "en";
  const [copied, setCopied] = useState(false);

  const effectiveStage: FulfillmentStage =
    currentStage === "in_transit" ? "china_warehouse" : currentStage;
  const stageIndex = CUSTOMER_WORKFLOW_STAGES.indexOf(effectiveStage);

  const eventMap = new Map<string, TimelineEventItem>();
  for (const ev of events) {
    eventMap.set(ev.stage, ev);
  }

  const formatDate = (iso?: string) => {
    if (!iso) return null;
    try {
      return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Bangkok",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const handleCopyTracking = async () => {
    if (!trackingNumber) return;
    try {
      await navigator.clipboard.writeText(trackingNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Pre-stepper banner (only awaiting payment) */}
      {currentStage === "awaiting_payment" ? (
        <div className="callout-amber flex items-start gap-3">
          <Clock className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[var(--accent-amber-text)]" />
          <div>
            <div className="text-sm font-semibold text-[var(--accent-amber-text)]">
              {t("awaiting_payment.label")}
            </div>
            <p className="thai-copy mt-0.5 text-xs text-[var(--ink-primary)]">
              {t("awaiting_payment.desc")}
            </p>
          </div>
        </div>
      ) : null}

      {/* Desktop Horizontal 6-Stage Stepper */}
      <div className="hidden md:block">
        <div className="grid grid-cols-6 gap-2">
          {CUSTOMER_WORKFLOW_STAGES.map((stage, idx) => {
            const isDone =
              stageIndex > idx || (stage === "delivered" && stageIndex === idx);
            const isActive = stageIndex === idx && stage !== "delivered";
            const ev = eventMap.get(stage);
            const note = locale === "th" ? ev?.note_th : ev?.note_en;

            return (
              <div key={stage} className="relative flex flex-col items-center text-center">
                {/* Connector line */}
                {idx > 0 ? (
                  <span
                    aria-hidden="true"
                    className={`absolute top-4 right-1/2 h-[2px] w-full ${
                      stageIndex >= idx
                        ? "stepper-line-done"
                        : "stepper-line-pending"
                    }`}
                  />
                ) : null}

                <span
                  className={`stepper-node relative z-10 ${
                    isDone
                      ? "stepper-node-done"
                      : isActive
                        ? "stepper-node-active animate-pulse"
                        : "stepper-node-pending"
                  }`}
                >
                  {isDone ? (
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  ) : (
                    `0${idx + 1}`
                  )}
                </span>

                <div className="mt-3 text-xs font-semibold text-[var(--ink-primary)]">
                  {t(`${stage}.short`)}
                </div>
                {ev?.created_at ? (
                  <div className="mono-num mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    {formatDate(ev.created_at)}
                  </div>
                ) : (
                  <div className="mt-0.5 text-[11px] text-[var(--ink-subtle)]">—</div>
                )}
                {note ? (
                  <p className="thai-copy mt-1.5 line-clamp-2 text-[11px] text-[var(--ink-muted)]">
                    {note}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile Vertical 6-Stage Stepper */}
      <ol className="space-y-4 md:hidden">
        {CUSTOMER_WORKFLOW_STAGES.map((stage, idx) => {
          const isDone =
            stageIndex > idx || (stage === "delivered" && stageIndex === idx);
          const isActive = stageIndex === idx && stage !== "delivered";
          const ev = eventMap.get(stage);
          const note = locale === "th" ? ev?.note_th : ev?.note_en;

          return (
            <li key={stage} className="relative flex gap-3.5">
              {idx < CUSTOMER_WORKFLOW_STAGES.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={`absolute top-9 bottom-[-16px] left-[15px] w-[2px] ${
                    stageIndex > idx
                      ? "stepper-line-done"
                      : "stepper-line-pending"
                  }`}
                />
              ) : null}
              <span
                className={`stepper-node relative z-10 ${
                  isDone
                    ? "stepper-node-done"
                    : isActive
                      ? "stepper-node-active animate-pulse"
                      : "stepper-node-pending"
                }`}
              >
                {isDone ? (
                  <Check className="h-4 w-4" strokeWidth={2.5} />
                ) : (
                  `0${idx + 1}`
                )}
              </span>
              <div className="flex-1 pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      isActive
                        ? "text-[var(--accent-amber-text)]"
                        : isDone
                          ? "text-[var(--ink-primary)]"
                          : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {t(`${stage}.label`)}
                  </span>
                  {ev?.created_at ? (
                    <span className="mono-num text-[11px] text-[var(--ink-muted)]">
                      {formatDate(ev.created_at)}
                    </span>
                  ) : null}
                </div>
                <p className="thai-copy mt-0.5 text-xs text-[var(--ink-muted)]">
                  {note || t(`${stage}.desc`)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Tracking Number Card */}
      {trackingNumber ? (
        <div className="surface-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
              <Truck className="h-5 w-5" />
            </span>
            <div>
              <div className="text-xs text-[var(--ink-muted)]">
                {tTrack("trackingLabel")}
                {carrier ? ` • ${carrier}` : ""}
              </div>
              <div className="mono-num text-base font-bold text-[var(--ink-primary)]">
                {trackingNumber}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyTracking}
            className="btn-secondary btn-sm"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
                <span>{tCommon("copied")}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{tCommon("copy")}</span>
              </>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
