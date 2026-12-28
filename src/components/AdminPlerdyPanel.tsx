"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Globe,
  LayoutDashboard,
  Loader2,
  Monitor,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldBan,
  Smartphone,
  TrendingUp,
} from "lucide-react";
import type { PlerdyProgressSnapshot } from "@/db/schema";
import { buildPlerdyAdminLinks } from "@/lib/analytics/plerdy";
import { useStore } from "./StoreProviders";

export interface AdminPlerdyPanelProps {
  plerdy?: {
    enabled: boolean;
    suid: number | null;
  };
  locale: "th" | "en";
}

interface PlerdyApiResponse {
  configured: boolean;
  mcp_configured: boolean;
  suid: number | null;
  snapshot: PlerdyProgressSnapshot | null;
  synced_at: string | null;
}

const CHART_WIDTH = 560;
const CHART_HEIGHT = 176;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PAD_LEFT = 32;
const PAD_RIGHT = 12;
const PLOT_WIDTH = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatSyncedTimestamp(iso: string, locale: "th" | "en"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(d);
  } catch {
    return iso;
  }
}

export function AdminPlerdyPanel({ plerdy, locale }: AdminPlerdyPanelProps) {
  const t = useTranslations("admin");
  const { showToast } = useStore();

  const isEnabled = Boolean(plerdy?.enabled && plerdy?.suid);

  const [snapshot, setSnapshot] = useState<PlerdyProgressSnapshot | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [mcpConfigured, setMcpConfigured] = useState(false);
  const [loading, setLoading] = useState(isEnabled);
  const [syncing, setSyncing] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!isEnabled) return;
    let active = true;
    fetch("/api/admin/analytics/plerdy", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<PlerdyApiResponse>) : null))
      .then((data) => {
        if (!active || !data) return;
        setMcpConfigured(Boolean(data.mcp_configured));
        setSnapshot(data.snapshot ?? null);
        setSyncedAt(data.synced_at ?? null);
      })
      .catch(() => {
        // Keep UI quiet on background cache read error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isEnabled]);

  const handleSync = async () => {
    if (!isEnabled || syncing) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/admin/analytics/plerdy", {
        method: "POST",
      });
      if (!res.ok) {
        showToast(t("plerdySyncError"), "error");
        return;
      }
      const data = (await res.json()) as PlerdyApiResponse;
      setMcpConfigured(Boolean(data.mcp_configured));
      setSnapshot(data.snapshot ?? null);
      setSyncedAt(data.synced_at ?? null);
      showToast(t("plerdySyncSuccess"), "success");
    } catch {
      showToast(t("plerdySyncError"), "error");
    } finally {
      setSyncing(false);
    }
  };

  const chartMeta = useMemo(() => {
    const daily = snapshot?.daily ?? [];
    const maxVal = Math.max(
      4,
      ...daily.map((d) => Math.max(d.pageviews, d.sessions))
    );
    // Round up nicely to an even integer for clean grid labels
    const yMax = Math.ceil(maxVal / 2) * 2;
    const stepX = daily.length > 0 ? PLOT_WIDTH / daily.length : PLOT_WIDTH;
    const barGroupWidth = Math.min(24, stepX * 0.68);
    const barWidth = Math.max(4, barGroupWidth / 2 - 1);

    const points = daily.map((d, idx) => {
      const centerX = PAD_LEFT + stepX * idx + stepX / 2;
      const pvHeight = (d.pageviews / yMax) * PLOT_HEIGHT;
      const ssHeight = (d.sessions / yMax) * PLOT_HEIGHT;
      const pvY = PAD_TOP + PLOT_HEIGHT - pvHeight;
      const ssY = PAD_TOP + PLOT_HEIGHT - ssHeight;
      return {
        ...d,
        idx,
        centerX,
        pvX: centerX - barWidth - 1,
        pvY,
        pvHeight,
        ssX: centerX + 1,
        ssY,
        ssHeight,
        barWidth,
      };
    });

    const polylinePoints = points
      .map((p) => `${p.centerX.toFixed(1)},${p.pvY.toFixed(1)}`)
      .join(" ");

    const yTicks = [0, 0.5, 1].map((ratio) => ({
      value: Math.round(yMax * ratio),
      y: PAD_TOP + PLOT_HEIGHT - ratio * PLOT_HEIGHT,
    }));

    return { points, polylinePoints, yTicks, stepX, yMax };
  }, [snapshot]);

  const activePoint =
    hoveredIdx !== null && chartMeta.points[hoveredIdx]
      ? chartMeta.points[hoveredIdx]
      : chartMeta.points.findLast(
          (p) => p.pageviews > 0 || p.sessions > 0
        ) ?? null;

  const desktopEntry = snapshot?.devices.find((d) => d.device === "desktop");
  const mobileEntry = snapshot?.devices.find((d) => d.device === "mobile");
  const tabletEntry = snapshot?.devices.find((d) => d.device === "tablet");

  const links =
    plerdy?.enabled && plerdy.suid ? buildPlerdyAdminLinks(plerdy.suid) : null;

  const quickItems = links
    ? [
        {
          href: links.dashboard,
          label: t("plerdyLinkDashboard"),
          Icon: LayoutDashboard,
        },
        {
          href: links.trafficValue,
          label: t("plerdyLinkTrafficValue"),
          Icon: TrendingUp,
        },
        {
          href: links.heatmaps,
          label: t("plerdyLinkHeatmaps"),
          Icon: Flame,
        },
        {
          href: links.sessionReplay,
          label: t("plerdyLinkSessionReplay"),
          Icon: PlayCircle,
        },
        {
          href: links.seoAudit,
          label: t("plerdyLinkSeoAudit"),
          Icon: Search,
        },
        {
          href: links.ipExclusions,
          label: t("plerdyLinkExcludeIp"),
          Icon: ShieldBan,
        },
      ]
    : [];

  return (
    <section className="surface-card rounded-2xl p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--accent-cyan-text)]" />
            <h2 className="font-display text-base font-semibold text-[var(--ink-primary)]">
              {t("plerdyTitle")}
            </h2>
          </div>
          <p className="thai-copy text-xs text-[var(--ink-muted)]">
            {t("plerdySubtitle")}
          </p>
          <p className="thai-copy text-xs text-[var(--ink-subtle)]">
            {t("plerdyGuardrailNote")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEnabled && plerdy?.suid ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-emerald-text)]">
              <Check className="h-3.5 w-3.5" />
              {t("plerdyActive", { suid: String(plerdy.suid) })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-amber-text)]">
              <AlertTriangle className="h-3.5 w-3.5" />
              {t("plerdyInactive")}
            </span>
          )}

          {isEnabled && mcpConfigured ? (
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="btn-secondary btn-sm"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{syncing ? t("plerdySyncing") : t("plerdySyncBtn")}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Visual Progress Section */}
      {isEnabled ? (
        loading && !snapshot ? (
          <div className="skeleton-shimmer h-[220px] rounded-xl" />
        ) : snapshot ? (
          <div className="space-y-4">
            {/* Period & Quota Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-[11px] text-[var(--ink-muted)]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {t("plerdyPeriodLabel", {
                    from: snapshot.period.from,
                    to: snapshot.period.to,
                  })}
                </span>
                <span>
                  {t("plerdyActiveDays", {
                    days: String(snapshot.period.days_with_data),
                  })}
                </span>
                {syncedAt ? (
                  <span>
                    {t("plerdyLastSynced", {
                      time: formatSyncedTimestamp(syncedAt, locale),
                    })}
                  </span>
                ) : null}
              </div>
              <span className="text-[var(--ink-subtle)]">
                {t("plerdyQuotaNote")}
              </span>
            </div>

            {/* 4 Mini KPI Tiles */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
                <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                  {t("plerdyKpiSessions")}
                </div>
                <div className="mono-num mt-1 text-xl font-bold text-[var(--accent-amber-text)]">
                  {snapshot.totals.sessions.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                  {t("plerdyKpiNewVisitors", {
                    pct: String(snapshot.totals.new_share_pct),
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
                <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                  {t("plerdyKpiPageviews")}
                </div>
                <div className="mono-num mt-1 text-xl font-bold text-[var(--accent-cyan-text)]">
                  {snapshot.totals.pageviews.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                  {t("plerdyKpiPvPerSession", {
                    ratio: String(snapshot.totals.pageviews_per_session),
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5">
                <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                  {t("plerdyKpiUnique")}
                </div>
                <div className="mono-num mt-1 text-xl font-bold text-[var(--ink-primary)]">
                  {snapshot.totals.unique_visitors.toLocaleString()}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--ink-subtle)]">
                  <span className="inline-flex items-center gap-1">
                    <Monitor className="h-3 w-3" />
                    {desktopEntry?.sessions ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="h-3 w-3" />
                    {mobileEntry?.sessions ?? 0}
                  </span>
                </div>
              </div>

              <div
                className={`rounded-xl border p-3.5 ${
                  snapshot.seo.total_issues === 0
                    ? "border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)]"
                    : "border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)]"
                }`}
              >
                <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                  {t("plerdyKpiSeoIssues")}
                </div>
                <div
                  className={`mono-num mt-1 text-xl font-bold ${
                    snapshot.seo.total_issues === 0
                      ? "text-[var(--accent-emerald-text)]"
                      : "text-[var(--accent-amber-text)]"
                  }`}
                >
                  {snapshot.seo.total_issues}
                </div>
                <div className="mt-1 text-[11px] text-[var(--ink-subtle)]">
                  {snapshot.seo.scan_date
                    ? t("plerdySeoScanDate", {
                        date: snapshot.seo.scan_date,
                        pages: String(snapshot.seo.pages_with_issues),
                      })
                    : t("plerdySeoClean")}
                </div>
              </div>
            </div>

            {/* 2-Column Visual Progress Charts */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left: 14-Day Traffic Progress SVG Chart */}
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {t("plerdyChartTitle")}
                    </h3>
                    <p className="text-[11px] text-[var(--ink-subtle)]">
                      {activePoint
                        ? `${activePoint.date} · ${t("plerdyKpiPageviews")} ${activePoint.pageviews} · ${t("plerdyKpiSessions")} ${activePoint.sessions}`
                        : t("plerdyChartHoverHint")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: "var(--accent-cyan)" }}
                      />
                      {t("plerdyKpiPageviews")}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: "var(--accent-amber)" }}
                      />
                      {t("plerdyKpiSessions")}
                    </span>
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                    className="h-[180px] w-full min-w-[420px]"
                    role="img"
                    aria-label={t("plerdyChartTitle")}
                  >
                    {/* Horizontal Gridlines */}
                    {chartMeta.yTicks.map((tick) => (
                      <g key={tick.value}>
                        <line
                          x1={PAD_LEFT}
                          x2={CHART_WIDTH - PAD_RIGHT}
                          y1={tick.y}
                          y2={tick.y}
                          stroke="var(--border-hairline)"
                          strokeDasharray={tick.value === 0 ? undefined : "4 4"}
                          strokeWidth={1}
                        />
                        <text
                          x={PAD_LEFT - 6}
                          y={tick.y + 3.5}
                          textAnchor="end"
                          fontSize={10}
                          fill="var(--ink-subtle)"
                          className="mono-num"
                        >
                          {tick.value}
                        </text>
                      </g>
                    ))}

                    {/* Daily Paired Bars */}
                    {chartMeta.points.map((pt) => {
                      const isHovered = hoveredIdx === pt.idx;
                      const showLabel =
                        pt.idx % 2 === 0 ||
                        pt.idx === chartMeta.points.length - 1;
                      return (
                        <g
                          key={pt.date}
                          onMouseEnter={() => setHoveredIdx(pt.idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          className="cursor-pointer"
                        >
                          {/* Hover column highlight */}
                          <rect
                            x={PAD_LEFT + chartMeta.stepX * pt.idx}
                            y={PAD_TOP}
                            width={chartMeta.stepX}
                            height={PLOT_HEIGHT}
                            fill={
                              isHovered ? "var(--bg-elevated)" : "transparent"
                            }
                            opacity={0.7}
                          />

                          {/* Baseline dot when day is zero */}
                          {pt.pageviews === 0 && pt.sessions === 0 ? (
                            <circle
                              cx={pt.centerX}
                              cy={PAD_TOP + PLOT_HEIGHT - 2}
                              r={1.5}
                              fill="var(--border-strong)"
                            />
                          ) : null}

                          {/* Pageviews Bar */}
                          {pt.pvHeight > 0 ? (
                            <rect
                              x={pt.pvX}
                              y={pt.pvY}
                              width={pt.barWidth}
                              height={Math.max(2, pt.pvHeight)}
                              rx={2}
                              fill="var(--accent-cyan)"
                              opacity={isHovered ? 1 : 0.85}
                            />
                          ) : null}

                          {/* Sessions Bar */}
                          {pt.ssHeight > 0 ? (
                            <rect
                              x={pt.ssX}
                              y={pt.ssY}
                              width={pt.barWidth}
                              height={Math.max(2, pt.ssHeight)}
                              rx={2}
                              fill="var(--accent-amber)"
                              opacity={isHovered ? 1 : 0.9}
                            />
                          ) : null}

                          {/* X-Axis Date Label */}
                          {showLabel ? (
                            <text
                              x={pt.centerX}
                              y={CHART_HEIGHT - 8}
                              textAnchor="middle"
                              fontSize={9.5}
                              fill={
                                isHovered
                                  ? "var(--ink-primary)"
                                  : "var(--ink-subtle)"
                              }
                              className="mono-num"
                            >
                              {formatShortDate(pt.date)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}

                    {/* Subtle Trend Polyline for Pageviews */}
                    {chartMeta.points.length > 1 ? (
                      <polyline
                        fill="none"
                        stroke="var(--accent-cyan-text)"
                        strokeWidth={1.5}
                        strokeOpacity={0.55}
                        points={chartMeta.polylinePoints}
                      />
                    ) : null}
                  </svg>
                </div>
              </div>

              {/* Right: Breakdown Progress Bars & SEO Issues */}
              <div className="space-y-3 lg:col-span-5">
                {/* Device Split */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-primary)]">
                    <span>{t("plerdyDeviceTitle")}</span>
                    <span className="mono-num text-[11px] font-normal text-[var(--ink-subtle)]">
                      {desktopEntry ? `Desktop ${desktopEntry.share_pct}%` : ""}
                      {mobileEntry ? ` · Mobile ${mobileEntry.share_pct}%` : ""}
                      {tabletEntry ? ` · Tablet ${tabletEntry.share_pct}%` : ""}
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    {desktopEntry && desktopEntry.share_pct > 0 ? (
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${desktopEntry.share_pct}%`,
                          backgroundColor: "var(--accent-cyan)",
                        }}
                        title={`Desktop ${desktopEntry.share_pct}%`}
                      />
                    ) : null}
                    {mobileEntry && mobileEntry.share_pct > 0 ? (
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${mobileEntry.share_pct}%`,
                          backgroundColor: "var(--accent-amber)",
                        }}
                        title={`Mobile ${mobileEntry.share_pct}%`}
                      />
                    ) : null}
                    {tabletEntry && tabletEntry.share_pct > 0 ? (
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${tabletEntry.share_pct}%`,
                          backgroundColor: "var(--accent-emerald)",
                        }}
                        title={`Tablet ${tabletEntry.share_pct}%`}
                      />
                    ) : null}
                  </div>
                </div>

                {/* Top Channels */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    {t("plerdyChannelTitle")}
                  </div>
                  {snapshot.channels.length > 0 ? (
                    <div className="space-y-1.5">
                      {snapshot.channels.map((ch) => (
                        <div key={ch.channel} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="capitalize text-[var(--ink-muted)]">
                              {ch.channel}
                            </span>
                            <span className="mono-num font-medium text-[var(--ink-primary)]">
                              {ch.pageviews} ({ch.share_pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(100, Math.max(4, ch.share_pct))}%`,
                                backgroundColor: "var(--accent-cyan)",
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[var(--ink-subtle)]">—</p>
                  )}
                </div>

                {/* Top Countries + SEO Audit Summary */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2.5">
                  {snapshot.countries.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-[var(--ink-subtle)]" />
                      {snapshot.countries.map((c) => (
                        <span
                          key={c.country}
                          className="mono-num inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                        >
                          <span className="font-semibold">{c.country}</span>
                          <span className="text-[var(--ink-subtle)]">
                            {c.sessions}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="hairline-top pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-primary)]">
                      <span>{t("plerdySeoTitle")}</span>
                      {snapshot.seo.total_issues === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-emerald-text)]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t("plerdySeoClean")}
                        </span>
                      ) : null}
                    </div>
                    {snapshot.seo.pages.length > 0 ? (
                      <ul className="space-y-1.5">
                        {snapshot.seo.pages.slice(0, 3).map((pg) => (
                          <li
                            key={pg.url}
                            className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[var(--accent-amber-border)] bg-[var(--accent-amber-soft)] px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="truncate font-mono text-[var(--ink-primary)]">
                              {pg.url}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {pg.issues.map((issue) => (
                                <span
                                  key={issue}
                                  className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-amber-text)]"
                                >
                                  {issue}
                                </span>
                              ))}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : mcpConfigured ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                {t("plerdyEmptyTitle")}
              </p>
              <p className="thai-copy text-xs text-[var(--ink-muted)]">
                {t("plerdyEmptyDesc")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="btn-primary btn-sm"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{syncing ? t("plerdySyncing") : t("plerdySyncNowBtn")}</span>
            </button>
          </div>
        ) : null
      ) : null}

      {/* Quick-Launch Links Grid */}
      {quickItems.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {quickItems.map(({ href, label, Icon }) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-cyan-border)] hover:bg-[var(--bg-elevated)]"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <Icon className="h-4 w-4 shrink-0 text-[var(--accent-cyan-text)]" />
                <span className="truncate">{label}</span>
              </span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--ink-subtle)] transition-colors group-hover:text-[var(--ink-primary)]" />
            </a>
          ))}
        </div>
      ) : null}
    </section>
  );
}
