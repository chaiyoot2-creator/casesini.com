import { describe, expect, it } from "vitest";
import {
  buildPlerdyAdminLinks,
  buildPlerdyScriptUrl,
  isAllowedPlerdyHost,
  isPlerdyExcludedPath,
  parsePlerdySuid,
} from "../src/lib/analytics/plerdy";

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

    it("allows public storefront and checkout routes", () => {
      const allowed = [
        "/",
        "/th",
        "/en",
        "/th/products",
        "/en/products/sample-slug",
        "/th/category/edge-ai",
        "/th/guides/sample",
        "/th/checkout",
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
});
