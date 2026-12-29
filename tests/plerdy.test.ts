import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite://memory";
process.env.CASESINI_MCP_ADMIN_TOKEN = "test-admin-secret";
process.env.ADMIN_SESSION_SECRET = "test-session-secret";
process.env.NEXT_PUBLIC_PLERDY_SITE_HASH_CODE =
  "d7546e7a6e5f8f945a90986affd3053e";
process.env.NEXT_PUBLIC_PLERDY_SUID = "85647";
process.env.PLERDY_MCP_URL = "https://mcp.plerdy.com/mcp/acc85647";
process.env.PLERDY_MCP_TOKEN = "test-plerdy-token";

import { closeDb, ensureDbReady } from "../src/db";
import * as schema from "../src/db/schema";
import {
  buildPlerdyAdminLinks,
  buildPlerdyScriptUrl,
  isAllowedPlerdyHost,
  isPlerdyExcludedPath,
  parsePlerdySuid,
} from "../src/lib/analytics/plerdy";
import {
  buildDateRangeDays,
  normalizePlerdySnapshot,
  parsePlerdyMcpToolResult,
} from "../src/lib/analytics/plerdy-mcp";
import { GET as plerdyAnalyticsGET } from "../src/app/api/admin/analytics/plerdy/route";

describe("Plerdy analytics helpers", () => {
  describe("isPlerdyExcludedPath", () => {
    it("excludes sensitive and internal routes with or without locale prefix", () => {
      const excluded = [
        "/admin",
        "/th/admin",
        "/en/admin",
        "/th/admin/orders",
        "/th/account",
        "/en/account",
        "/th/checkout",
        "/en/checkout/success",
        "/th/login",
        "/en/login",
        "/th/register",
        "/en/register",
        "/th/track",
        "/en/track",
        "/api/mcp",
        "",
        null,
        undefined,
      ];

      for (const path of excluded) {
        expect(isPlerdyExcludedPath(path), String(path)).toBe(true);
      }
    });

    it("allows public storefront routes", () => {
      const allowed = [
        "/",
        "/th",
        "/en",
        "/th/products",
        "/en/products/sample-slug",
        "/th/category/edge-ai",
        "/th/guides/sample",
        "/th/about",
        "/th/contact",
      ];

      for (const path of allowed) {
        expect(isPlerdyExcludedPath(path), path).toBe(false);
      }
    });
  });

  describe("isAllowedPlerdyHost", () => {
    it("allows only the configured production hostname", () => {
      expect(isAllowedPlerdyHost("casesini.com")).toBe(true);
      expect(isAllowedPlerdyHost("CASESINI.COM", "https://casesini.com")).toBe(
        true
      );
      expect(isAllowedPlerdyHost("localhost", "https://casesini.com")).toBe(
        false
      );
      expect(isAllowedPlerdyHost("127.0.0.1", "https://casesini.com")).toBe(
        false
      );
      expect(
        isAllowedPlerdyHost("casesini.skillhall.art", "https://casesini.com")
      ).toBe(false);
      expect(
        isAllowedPlerdyHost("staging.casesini.com", "https://casesini.com")
      ).toBe(false);
    });
  });

  describe("parsePlerdySuid", () => {
    it("accepts positive integer strings and rejects invalid values", () => {
      expect(parsePlerdySuid("85647")).toBe(85647);
      expect(parsePlerdySuid(" 85647 ")).toBe(85647);
      expect(parsePlerdySuid("")).toBeNull();
      expect(parsePlerdySuid("0")).toBeNull();
      expect(parsePlerdySuid("-5")).toBeNull();
      expect(parsePlerdySuid("abc")).toBeNull();
      expect(parsePlerdySuid(undefined)).toBeNull();
      expect(parsePlerdySuid(null)).toBeNull();
    });
  });

  describe("buildPlerdyScriptUrl", () => {
    it("uses d.plerdy.com by default, allows a.plerdy.com, and falls back on unknown hosts", () => {
      const nowMs = 1_798_461_850_506;
      const expectedBucket = Math.floor(nowMs / 300000);

      expect(buildPlerdyScriptUrl(undefined, nowMs)).toBe(
        `https://d.plerdy.com/public/js/click/main.js?v=${expectedBucket}`
      );
      expect(buildPlerdyScriptUrl("a.plerdy.com", nowMs)).toBe(
        `https://a.plerdy.com/public/js/click/main.js?v=${expectedBucket}`
      );
      expect(buildPlerdyScriptUrl("evil.example.com", nowMs)).toBe(
        `https://d.plerdy.com/public/js/click/main.js?v=${expectedBucket}`
      );
    });
  });

  describe("buildPlerdyAdminLinks", () => {
    it("returns all 6 verified HTTPS Plerdy admin links for site ID 85647", () => {
      const links = buildPlerdyAdminLinks(85647);
      expect(links).toEqual({
        dashboard: "https://app.plerdy.com/admin/dashboard/85647",
        trafficValue: "https://app.plerdy.com/admin/lost-revenue-finder/85647",
        heatmaps: "https://app.plerdy.com/admin/heatmaps?id=85647",
        sessionReplay: "https://app.plerdy.com/admin/session-replay?id=85647",
        seoAudit: "https://app.plerdy.com/admin/seo?id=85647",
        ipExclusions:
          "https://app.plerdy.com/admin/data_collection/85647?user_id=85647&tab=ip",
      });
    });
  });

  describe("parsePlerdyMcpToolResult", () => {
    it("extracts JSON from prose-prefixed Plerdy text output and structuredContent", () => {
      const proseResult = {
        content: [
          {
            type: "text",
            text: '8 sessions on the site.\n\n{"site_id":85647,"totals":{"sessions":8,"pageviews":18}}',
          },
        ],
      };
      expect(parsePlerdyMcpToolResult(proseResult)).toEqual({
        site_id: 85647,
        totals: { sessions: 8, pageviews: 18 },
      });

      const structured = {
        structuredContent: { site_id: 85647, count: 1 },
      };
      expect(parsePlerdyMcpToolResult(structured)).toEqual({
        site_id: 85647,
        count: 1,
      });

      expect(parsePlerdyMcpToolResult({ content: [{ type: "text", text: "no json here" }] })).toBeNull();
    });
  });

  describe("normalizePlerdySnapshot", () => {
    it("pads 14-day daily series, computes device shares, and tallies SEO issues", () => {
      const range = buildDateRangeDays("2026-12-16", "2026-12-29");
      expect(range).toHaveLength(14);

      const snapshot = normalizePlerdySnapshot({
        siteId: 85647,
        periodFrom: "2026-12-16",
        periodTo: "2026-12-29",
        syncedAt: "2026-12-29T00:00:00.000Z",
        trafficRaw: {
          totals: {
            sessions: 8,
            pageviews: 18,
            unique_visitors: 7,
            pageviews_per_session: 2.25,
          },
          channel_groups: {
            visitor_type: { new: 7, returning: 1, new_share: 87.5 },
          },
          devices: [
            { device: "desktop", sessions: 7 },
            { device: "mobile", sessions: 1 },
          ],
          channels: [
            { channel: "direct", pageviews: 17, share: 94.4 },
            { channel: "referral", pageviews: 1, share: 5.6 },
            { channel: "organic", pageviews: 0, share: 0 },
          ],
          countries: [
            { country: "TH", sessions: 2 },
            { country: "CN", sessions: 2 },
          ],
          daily: [{ date: "2026-12-28", sessions: 8, pageviews: 18 }],
        },
        seoRaw: {
          scan_date: "2026-12-29",
          count: 1,
          issue_tally: { title_too_long: 1, description_too_long: 1 },
          pages: [
            {
              url: "casesini.com/th",
              issues: ["title_too_long", "description_too_long"],
            },
          ],
        },
      });

      expect(snapshot.daily).toHaveLength(14);
      expect(snapshot.period.days_with_data).toBe(1);
      expect(snapshot.daily.find((d) => d.date === "2026-12-28")).toEqual({
        date: "2026-12-28",
        sessions: 8,
        pageviews: 18,
      });
      expect(snapshot.daily.find((d) => d.date === "2026-12-16")).toEqual({
        date: "2026-12-16",
        sessions: 0,
        pageviews: 0,
      });
      expect(snapshot.devices).toEqual([
        { device: "desktop", sessions: 7, share_pct: 87.5 },
        { device: "mobile", sessions: 1, share_pct: 12.5 },
      ]);
      expect(snapshot.channels).toHaveLength(2);
      expect(snapshot.seo.total_issues).toBe(2);
      expect(snapshot.seo.pages_with_issues).toBe(1);
    });
  });

  describe("GET /api/admin/analytics/plerdy", () => {
    beforeAll(async () => {
      await closeDb();
      await ensureDbReady();
    });

    afterAll(async () => {
      await closeDb();
    });

    it("requires admin auth (401) and returns cached snapshot when authenticated", async () => {
      const unauth = await plerdyAnalyticsGET(
        new Request("https://casesini.com/api/admin/analytics/plerdy")
      );
      expect(unauth.status).toBe(401);

      const db = await ensureDbReady();
      const cachedPayload = normalizePlerdySnapshot({
        siteId: 85647,
        periodFrom: "2026-12-16",
        periodTo: "2026-12-29",
        syncedAt: "2026-12-29T00:00:00.000Z",
        trafficRaw: {
          totals: { sessions: 8, pageviews: 18, unique_visitors: 7 },
          daily: [{ date: "2026-12-28", sessions: 8, pageviews: 18 }],
        },
        seoRaw: { scan_date: "2026-12-29", count: 0, pages: [] },
      });

      await db.insert(schema.analyticsSnapshots).values({
        id: "plerdy_85647",
        provider: "plerdy",
        site_id: 85647,
        period_from: "2026-12-16",
        period_to: "2026-12-29",
        payload: cachedPayload,
        synced_at: new Date("2026-12-29T00:00:00.000Z"),
        updated_at: new Date("2026-12-29T00:00:00.000Z"),
      });

      const authRes = await plerdyAnalyticsGET(
        new Request("https://casesini.com/api/admin/analytics/plerdy", {
          headers: { Authorization: "Bearer test-admin-secret" },
        })
      );
      expect(authRes.status).toBe(200);
      const body = await authRes.json();
      expect(body.configured).toBe(true);
      expect(body.mcp_configured).toBe(true);
      expect(body.suid).toBe(85647);
      expect(body.snapshot.totals.sessions).toBe(8);
      expect(body.snapshot.totals.pageviews).toBe(18);
    });
  });
});
