import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { PlerdyProgressSnapshot } from "@/db/schema";

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MCP_TIMEOUT_MS = 20_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function roundPct(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Formats a Date as YYYY-MM-DD in Asia/Bangkok (UTC+7) to align with Plerdy's
 * GMT+7:00 report timezone.
 */
export function formatDateUtcPlus7(date: Date): string {
  const shifted = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Generates an inclusive list of YYYY-MM-DD strings between fromDate and toDate.
 */
export function buildDateRangeDays(fromDate: string, toDate: string): string[] {
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
  if (!startMatch || !endMatch) return [];

  const startMs = Date.UTC(
    Number(startMatch[1]),
    Number(startMatch[2]) - 1,
    Number(startMatch[3])
  );
  const endMs = Date.UTC(
    Number(endMatch[1]),
    Number(endMatch[2]) - 1,
    Number(endMatch[3])
  );
  if (endMs < startMs) return [];

  const days: string[] = [];
  for (let ms = startMs; ms <= endMs && days.length <= 90; ms += DAY_MS) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    days.push(`${y}-${m}-${day}`);
  }
  return days;
}

/**
 * Extracts the JSON object payload returned by Plerdy MCP tools, supporting
 * either structuredContent or text content that contains prose followed by JSON.
 */
export function parsePlerdyMcpToolResult(
  result: unknown
): Record<string, unknown> | null {
  if (!isRecord(result)) return null;

  if (isRecord(result.structuredContent)) {
    return result.structuredContent;
  }

  const content = result.content;
  if (!Array.isArray(content)) return null;

  for (const item of content) {
    if (!isRecord(item) || typeof item.text !== "string") continue;
    const text = item.text.trim();
    if (!text) continue;

    // Fast path: whole text is JSON
    if (text.startsWith("{")) {
      try {
        const parsed = JSON.parse(text);
        if (isRecord(parsed)) return parsed;
      } catch {
        // Fall through to substring extraction
      }
    }

    // Plerdy MCP prefixes JSON with a short prose summary.
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const candidate = text.slice(firstBrace, lastBrace + 1);
      try {
        const parsed = JSON.parse(candidate);
        if (isRecord(parsed)) return parsed;
      } catch {
        // Keep scanning remaining items
      }
    }
  }

  return null;
}

export interface NormalizePlerdyInput {
  siteId: number;
  periodFrom: string;
  periodTo: string;
  trafficRaw: Record<string, unknown> | null;
  seoRaw: Record<string, unknown> | null;
  syncedAt: string;
}

/**
 * Normalizes raw Plerdy `get_traffic_overview` and `get_seo_issues` payloads
 * into a compact DB-cacheable snapshot with a full padded daily series.
 */
export function normalizePlerdySnapshot(
  input: NormalizePlerdyInput
): PlerdyProgressSnapshot {
  const traffic = input.trafficRaw ?? {};
  const seo = input.seoRaw ?? {};

  const totalsRaw = isRecord(traffic.totals) ? traffic.totals : {};
  const channelGroupsRaw = isRecord(traffic.channel_groups)
    ? traffic.channel_groups
    : {};
  const visitorTypeRaw = isRecord(channelGroupsRaw.visitor_type)
    ? channelGroupsRaw.visitor_type
    : {};

  const sessions = Math.max(0, Math.round(toFiniteNumber(totalsRaw.sessions)));
  const pageviews = Math.max(0, Math.round(toFiniteNumber(totalsRaw.pageviews)));
  const uniqueVisitors = Math.max(
    0,
    Math.round(toFiniteNumber(totalsRaw.unique_visitors))
  );
  const pageviewsPerSession =
    toFiniteNumber(totalsRaw.pageviews_per_session) ||
    (sessions > 0 ? Math.round((pageviews / sessions) * 100) / 100 : 0);

  const newVisitors = Math.max(
    0,
    Math.round(toFiniteNumber(visitorTypeRaw.new))
  );
  const returningVisitors = Math.max(
    0,
    Math.round(toFiniteNumber(visitorTypeRaw.returning))
  );
  const visitorSum = newVisitors + returningVisitors;
  const newSharePct =
    visitorTypeRaw.new_share !== undefined
      ? Math.round(toFiniteNumber(visitorTypeRaw.new_share) * 10) / 10
      : roundPct(newVisitors, visitorSum);

  // Daily series padded across the entire period
  const dailyMap = new Map<string, { sessions: number; pageviews: number }>();
  if (Array.isArray(traffic.daily)) {
    for (const row of traffic.daily) {
      if (!isRecord(row) || typeof row.date !== "string") continue;
      dailyMap.set(row.date.trim(), {
        sessions: Math.max(0, Math.round(toFiniteNumber(row.sessions))),
        pageviews: Math.max(0, Math.round(toFiniteNumber(row.pageviews))),
      });
    }
  }

  const rangeDays = buildDateRangeDays(input.periodFrom, input.periodTo);
  const daily = rangeDays.map((date) => {
    const found = dailyMap.get(date);
    return {
      date,
      sessions: found?.sessions ?? 0,
      pageviews: found?.pageviews ?? 0,
    };
  });
  const daysWithData = daily.filter(
    (d) => d.sessions > 0 || d.pageviews > 0
  ).length;

  // Devices
  const rawDevices = Array.isArray(traffic.devices) ? traffic.devices : [];
  const parsedDevices = rawDevices
    .filter(isRecord)
    .map((d) => ({
      device: typeof d.device === "string" ? d.device : "unknown",
      sessions: Math.max(0, Math.round(toFiniteNumber(d.sessions))),
    }))
    .sort((a, b) => b.sessions - a.sessions);
  const totalDeviceSessions = parsedDevices.reduce(
    (sum, d) => sum + d.sessions,
    0
  );
  const devices = parsedDevices.map((d) => ({
    device: d.device,
    sessions: d.sessions,
    share_pct: roundPct(d.sessions, totalDeviceSessions),
  }));

  // Channels (pageviews share, non-zero first, capped at 5)
  const rawChannels = Array.isArray(traffic.channels) ? traffic.channels : [];
  const parsedChannels = rawChannels
    .filter(isRecord)
    .map((c) => ({
      channel: typeof c.channel === "string" ? c.channel : "other",
      pageviews: Math.max(0, Math.round(toFiniteNumber(c.pageviews))),
      share_pct: Math.round(toFiniteNumber(c.share) * 10) / 10,
    }))
    .filter((c) => c.pageviews > 0 || c.share_pct > 0)
    .sort((a, b) => b.pageviews - a.pageviews)
    .slice(0, 5);

  const totalChannelPv =
    pageviews > 0
      ? pageviews
      : parsedChannels.reduce((sum, c) => sum + c.pageviews, 0);
  const channels = parsedChannels.map((c) => ({
    channel: c.channel,
    pageviews: c.pageviews,
    share_pct:
      c.share_pct > 0 ? c.share_pct : roundPct(c.pageviews, totalChannelPv),
  }));

  // Top countries (up to 6)
  const rawCountries = Array.isArray(traffic.countries) ? traffic.countries : [];
  const countries = rawCountries
    .filter(isRecord)
    .map((c) => ({
      country:
        typeof c.country === "string" ? c.country.toUpperCase() : "XX",
      sessions: Math.max(0, Math.round(toFiniteNumber(c.sessions))),
    }))
    .filter((c) => c.sessions > 0)
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 6);

  // SEO issues summary
  const scanDate =
    typeof seo.scan_date === "string" && seo.scan_date.trim()
      ? seo.scan_date.trim()
      : null;

  const issueTally: Record<string, number> = {};
  if (isRecord(seo.issue_tally)) {
    for (const [key, val] of Object.entries(seo.issue_tally)) {
      const count = Math.max(0, Math.round(toFiniteNumber(val)));
      if (count > 0) issueTally[key] = count;
    }
  }

  const rawSeoPages = Array.isArray(seo.pages) ? seo.pages : [];
  const seoPages = rawSeoPages
    .filter(isRecord)
    .map((p) => ({
      url: typeof p.url === "string" ? p.url : "",
      issues: Array.isArray(p.issues)
        ? p.issues.filter((item): item is string => typeof item === "string")
        : [],
    }))
    .filter((p) => p.url && p.issues.length > 0)
    .slice(0, 10);

  const pagesWithIssues =
    seo.count !== undefined
      ? Math.max(0, Math.round(toFiniteNumber(seo.count)))
      : seoPages.length;
  const tallyTotal = Object.values(issueTally).reduce((sum, n) => sum + n, 0);
  const pageIssuesTotal = seoPages.reduce((sum, p) => sum + p.issues.length, 0);
  const totalIssues = tallyTotal > 0 ? tallyTotal : pageIssuesTotal;

  return {
    site_id: input.siteId,
    synced_at: input.syncedAt,
    period: {
      from: input.periodFrom,
      to: input.periodTo,
      days_with_data: daysWithData,
    },
    totals: {
      sessions,
      pageviews,
      unique_visitors: uniqueVisitors,
      pageviews_per_session: pageviewsPerSession,
      new_visitors: newVisitors,
      returning_visitors: returningVisitors,
      new_share_pct: newSharePct,
    },
    daily,
    devices,
    channels,
    countries,
    seo: {
      scan_date: scanDate,
      pages_with_issues: pagesWithIssues,
      total_issues: totalIssues,
      issue_tally: issueTally,
      pages: seoPages,
    },
  };
}

export interface FetchPlerdySnapshotOptions {
  mcpUrl: string;
  mcpToken: string;
  siteId: number;
  days?: number;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Fetches a compact Plerdy progress snapshot using strictly 2 MCP calls
 * (`get_traffic_overview` + `get_seo_issues`) to stay well within the
 * 10 requests/day AppSumo AI Connector quota.
 */
export async function fetchPlerdySnapshotFromMcp(
  options: FetchPlerdySnapshotOptions
): Promise<PlerdyProgressSnapshot> {
  const days = Math.min(Math.max(Math.trunc(options.days ?? 14), 1), 90);
  const now = new Date();
  const periodTo = formatDateUtcPlus7(now);
  const periodFrom = formatDateUtcPlus7(
    new Date(now.getTime() - (days - 1) * DAY_MS)
  );

  const client = new Client({
    name: "casesini-admin-analytics",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL(options.mcpUrl),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${options.mcpToken}`,
        },
      },
    }
  );

  try {
    await withTimeout(
      client.connect(transport),
      MCP_TIMEOUT_MS,
      "Plerdy MCP connect"
    );

    const [trafficResult, seoResult] = await withTimeout(
      Promise.all([
        client.callTool({
          name: "get_traffic_overview",
          arguments: {
            site_id: options.siteId,
            from: periodFrom,
            to: periodTo,
          },
        }),
        client.callTool({
          name: "get_seo_issues",
          arguments: {
            site_id: options.siteId,
            limit: 20,
            only_with_issues: true,
          },
        }),
      ]),
      MCP_TIMEOUT_MS,
      "Plerdy MCP fetch"
    );

    const trafficRaw = parsePlerdyMcpToolResult(trafficResult);
    const seoRaw = parsePlerdyMcpToolResult(seoResult);

    if (!trafficRaw && !seoRaw) {
      throw new Error("Plerdy MCP returned empty or unparseable payloads");
    }

    return normalizePlerdySnapshot({
      siteId: options.siteId,
      periodFrom,
      periodTo,
      trafficRaw,
      seoRaw,
      syncedAt: new Date().toISOString(),
    });
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}
