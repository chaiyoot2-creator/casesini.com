"use client";

import React from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Activity,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  ShieldCheck,
  Sparkles,
  Thermometer,
  WifiOff,
} from "lucide-react";
import type {
  BenchmarkSourceType,
  ModelFitRating,
} from "@/db/schema";
import {
  COMPUTE_CATEGORIES,
  resolveProductBenchmarks,
} from "@/lib/benchmarks";
import type { PublicProduct } from "./types";

interface ProductBenchmarkSectionProps {
  product: PublicProduct;
}

function getSourceBadgeClass(source: BenchmarkSourceType): string {
  switch (source) {
    case "lab_tested":
      return "badge-verified";
    case "manufacturer":
      return "badge-mcp";
    case "chip_reference":
    default:
      return "badge-spec";
  }
}

function getFitBadgeClass(rating: ModelFitRating): string {
  switch (rating) {
    case "optimal":
      return "badge-verified";
    case "good":
      return "badge-mcp";
    case "tight":
      return "badge-preorder";
    case "not_recommended":
    default:
      return "badge-danger";
  }
}

export function ProductBenchmarkSection({
  product,
}: ProductBenchmarkSectionProps) {
  const t = useTranslations("pdp");
  const locale = useLocale() as "th" | "en";

  if (!COMPUTE_CATEGORIES.has(product.category)) {
    return null;
  }

  const content = locale === "th" ? product.th_content : product.en_content;
  const { benchmarks, aiProfile } = resolveProductBenchmarks(
    content,
    product.category,
    locale
  );

  if (benchmarks.length === 0 && !aiProfile) {
    return null;
  }

  const sourceLabel = (source: BenchmarkSourceType) => {
    switch (source) {
      case "lab_tested":
        return t("sourceLabTested");
      case "manufacturer":
        return t("sourceManufacturer");
      case "chip_reference":
      default:
        return t("sourceChipRef");
    }
  };

  const fitLabel = (rating: ModelFitRating) => {
    switch (rating) {
      case "optimal":
        return t("fitOptimal");
      case "good":
        return t("fitGood");
      case "tight":
        return t("fitTight");
      case "not_recommended":
      default:
        return t("fitNotRecommended");
    }
  };

  const telemetryTiles: Array<{
    key: string;
    icon: React.ReactNode;
    label: string;
    value: string;
    sub?: string;
    pill?: { text: string; tone: "emerald" | "amber" | "cyan" };
  }> = [];

  if (aiProfile?.total_tops || aiProfile?.npu_tops) {
    const subParts: string[] = [];
    if (aiProfile.npu_tops) subParts.push(`NPU ${aiProfile.npu_tops}`);
    if (aiProfile.igpu_tops) subParts.push(`iGPU ${aiProfile.igpu_tops}`);
    telemetryTiles.push({
      key: "ai",
      icon: <Sparkles className="h-4 w-4 text-[var(--accent-cyan-text)]" />,
      label: t("telemetryAi"),
      value: aiProfile.total_tops || aiProfile.npu_tops || "",
      sub: subParts.length > 0 ? subParts.join(" + ") : undefined,
    });
  }

  if (
    aiProfile?.memory_bandwidth_gbs ||
    aiProfile?.max_ram_gb ||
    aiProfile?.ram_upgradeable !== undefined
  ) {
    const mainVal =
      aiProfile.memory_bandwidth_gbs ||
      (aiProfile.max_ram_gb ? `${aiProfile.max_ram_gb} GB` : "—");
    const subParts: string[] = [];
    if (aiProfile.memory_bandwidth_gbs && aiProfile.max_ram_gb) {
      subParts.push(`Up to ${aiProfile.max_ram_gb} GB`);
    }
    if (aiProfile.max_shared_vram) {
      subParts.push(`VRAM ${aiProfile.max_shared_vram}`);
    }
    telemetryTiles.push({
      key: "memory",
      icon: <MemoryStick className="h-4 w-4 text-[var(--accent-amber-text)]" />,
      label: t("telemetryMemory"),
      value: mainVal,
      sub: subParts.length > 0 ? subParts.join(" · ") : undefined,
      pill:
        aiProfile.ram_upgradeable === true
          ? { text: t("ramUpgradeable"), tone: "emerald" }
          : aiProfile.ram_upgradeable === false
            ? { text: t("ramSoldered"), tone: "amber" }
            : undefined,
    });
  }

  if (
    aiProfile?.tdp_profile ||
    aiProfile?.noise_db ||
    aiProfile?.operating_temp
  ) {
    const mainVal =
      aiProfile.operating_temp ||
      aiProfile.noise_db ||
      aiProfile.tdp_profile ||
      "—";
    const subParts: string[] = [];
    if (aiProfile.tdp_profile && mainVal !== aiProfile.tdp_profile) {
      subParts.push(aiProfile.tdp_profile);
    }
    if (aiProfile.noise_db && mainVal !== aiProfile.noise_db) {
      subParts.push(aiProfile.noise_db);
    }
    if (aiProfile.operating_temp && mainVal !== aiProfile.operating_temp) {
      subParts.push(aiProfile.operating_temp);
    }
    telemetryTiles.push({
      key: "thermal",
      icon: <Thermometer className="h-4 w-4 text-[var(--accent-emerald-text)]" />,
      label: t("telemetryThermal"),
      value: mainVal,
      sub: subParts.length > 0 ? subParts.join(" · ") : undefined,
    });
  }

  if (aiProfile?.storage_speed || aiProfile?.upgrade_access) {
    telemetryTiles.push({
      key: "storage",
      icon: <HardDrive className="h-4 w-4 text-[var(--accent-cyan-text)]" />,
      label: t("telemetryStorage"),
      value: aiProfile.upgrade_access || (aiProfile.storage_speed?.split("·")[0]?.trim() ?? "—"),
      sub:
        aiProfile.upgrade_access && aiProfile.storage_speed
          ? aiProfile.storage_speed
          : aiProfile.storage_speed?.includes("·")
            ? aiProfile.storage_speed.split("·").slice(1).join(" · ").trim()
            : undefined,
    });
  }

  const usedSources = new Set<BenchmarkSourceType>(
    benchmarks.map((b) => b.source_type)
  );
  if (usedSources.size === 0) {
    usedSources.add("manufacturer");
    usedSources.add("chip_reference");
  }

  return (
    <section className="surface-card overflow-hidden rounded-2xl">
      {/* Header & Source Legend */}
      <div className="hairline-bottom space-y-3 px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[var(--ink-primary)]">
              <Gauge className="h-5 w-5 text-[var(--accent-cyan-text)]" />
              <span>{t("benchmarkTitle")}</span>
            </h2>
            <p className="thai-copy text-xs text-[var(--ink-muted)]">
              {t("benchmarkSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {usedSources.has("lab_tested") ? (
              <span className="badge-verified text-[11px]">
                {t("sourceLabTested")}
              </span>
            ) : null}
            {usedSources.has("manufacturer") ? (
              <span className="badge-mcp text-[11px]">
                {t("sourceManufacturer")}
              </span>
            ) : null}
            {usedSources.has("chip_reference") ? (
              <span className="badge-spec text-[11px]">
                {t("sourceChipRef")}
              </span>
            ) : null}
          </div>
        </div>
        <p className="thai-copy text-[11px] leading-relaxed text-[var(--ink-subtle)]">
          {t("sourceDisclaimer")}
        </p>
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        {/* 4-Tile Hardware Telemetry Strip */}
        {telemetryTiles.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {telemetryTiles.map((tile) => (
              <div
                key={tile.key}
                className="surface-elevated flex flex-col gap-1.5 rounded-xl p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {tile.icon}
                    <span>{tile.label}</span>
                  </span>
                  {tile.pill ? (
                    <span
                      className={
                        tile.pill.tone === "emerald"
                          ? "badge-verified text-[10px] py-0.5 px-2"
                          : tile.pill.tone === "amber"
                            ? "badge-preorder text-[10px] py-0.5 px-2"
                            : "badge-mcp text-[10px] py-0.5 px-2"
                      }
                    >
                      {tile.pill.text}
                    </span>
                  ) : null}
                </div>
                <div className="mono-num text-sm font-bold leading-snug text-[var(--ink-primary)] sm:text-[15px]">
                  {tile.value}
                </div>
                {tile.sub ? (
                  <p className="thai-copy text-[11px] leading-snug text-[var(--ink-muted)]">
                    {tile.sub}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Benchmarks Grid */}
        {benchmarks.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {benchmarks.map((item, idx) => (
              <div
                key={`${item.category}-${item.metric}-${idx}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <Activity className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cyan-text)]" />
                    <span>{item.metric}</span>
                  </span>
                  <span
                    className={`${getSourceBadgeClass(item.source_type)} text-[10px] py-0.5 px-2`}
                  >
                    {sourceLabel(item.source_type)}
                  </span>
                </div>
                <div className="mono-num text-sm font-bold leading-relaxed text-[var(--ink-primary)]">
                  {item.value}
                </div>
                {(item.tool || item.note) ? (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--ink-subtle)]">
                    {item.tool ? (
                      <span className="font-mono uppercase tracking-wide">
                        {item.tool}
                      </span>
                    ) : null}
                    {item.tool && item.note ? <span>·</span> : null}
                    {item.note ? (
                      <span className="thai-copy">{item.note}</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Local AI Model Fit Matrix */}
        {aiProfile?.model_fit && aiProfile.model_fit.length > 0 ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                  {t("modelFitTitle")}
                </h3>
                <p className="thai-copy text-[11px] text-[var(--ink-muted)]">
                  {t("modelFitSubtitle")}
                </p>
              </div>
              {aiProfile.offline_ready ? (
                <span className="badge-verified text-[11px]">
                  <WifiOff className="h-3 w-3" />
                  <span>{t("offlineReadyBadge")}</span>
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {aiProfile.model_fit.map((fit) => (
                <div
                  key={fit.model_tier}
                  className="surface-elevated flex items-start justify-between gap-3 rounded-xl px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="mono-num text-sm font-bold text-[var(--ink-primary)]">
                      {fit.model_tier}
                    </div>
                    {fit.note ? (
                      <p className="thai-copy text-[11px] leading-snug text-[var(--ink-muted)]">
                        {fit.note}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right space-y-1">
                    <span
                      className={`${getFitBadgeClass(fit.rating)} text-[10px] py-0.5 px-2`}
                    >
                      {fitLabel(fit.rating)}
                    </span>
                    {fit.est_speed ? (
                      <div className="mono-num text-[10px] text-[var(--ink-subtle)]">
                        {fit.est_speed}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {aiProfile.supported_runtimes &&
            aiProfile.supported_runtimes.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-medium text-[var(--ink-subtle)] mr-1">
                  {t("runtimesLabel")}:
                </span>
                {aiProfile.supported_runtimes.map((rt) => (
                  <span key={rt} className="badge-spec text-[11px]">
                    {rt}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : aiProfile?.supported_runtimes &&
          aiProfile.supported_runtimes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--ink-subtle)] mr-1">
              {t("runtimesLabel")}:
            </span>
            {aiProfile.supported_runtimes.map((rt) => (
              <span key={rt} className="badge-spec text-[11px]">
                {rt}
              </span>
            ))}
          </div>
        ) : null}

        {/* Multi-CPU Tier Comparison Bars */}
        {aiProfile?.cpu_tiers && aiProfile.cpu_tiers.length >= 2 ? (
          <div className="space-y-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
                <Cpu className="h-4 w-4 text-[var(--accent-amber-text)]" />
                <span>{t("cpuTierTitle")}</span>
              </h3>
              <p className="thai-copy text-[11px] text-[var(--ink-muted)]">
                {t("cpuTierSubtitle")}
              </p>
            </div>
            <div className="space-y-2.5">
              {aiProfile.cpu_tiers.map((tier) => (
                <div
                  key={tier.cpu}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        {tier.cpu}
                      </span>
                      <span className="badge-spec text-[10px] py-0.5 px-1.5">
                        {tier.tdp}
                      </span>
                    </div>
                    {tier.r23_multi ? (
                      <span className="mono-num text-xs font-semibold text-[var(--accent-cyan-text)]">
                        {tier.r23_multi}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-cyan)]"
                      style={{
                        width: `${Math.max(12, Math.min(100, tier.score_pct))}%`,
                      }}
                    />
                  </div>
                  <p className="thai-copy text-xs text-[var(--ink-muted)]">
                    {tier.best_for}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Reliability & Enterprise Strip */}
        {aiProfile?.reliability_badges &&
        aiProfile.reliability_badges.length > 0 ? (
          <div className="hairline-top pt-4 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-emerald-text)]" />
              <span>{t("reliabilityTitle")}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {aiProfile.reliability_badges.map((badge) => (
                <span key={badge} className="badge-spec text-[11px]">
                  {badge}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
