import { describe, expect, it } from "vitest";
import {
  DEFAULT_FX_RULES,
  calculateVariantPricing,
  formatMoney,
  roundPriceThb,
  roundPriceUsd,
  toNumeric,
  type FxRuleInput,
} from "../src/lib/pricing";

const baseRules: FxRuleInput = {
  ...DEFAULT_FX_RULES,
  cny_to_thb: 5.0,
  usd_to_thb: 35.0,
  china_domestic_cny: 10,
  shipping_thb_per_kg: 200,
  customs_vat_buffer_pct: 7,
  gateway_fee_buffer_pct: 3.6,
  rounding_thb: "end_90",
};

describe("roundPriceThb", () => {
  it("rounds to retail end_90 pricing for standard items", () => {
    expect(roundPriceThb(1240, "end_90")).toBe(1290);
    expect(roundPriceThb(1291, "end_90")).toBe(1290);
    expect(roundPriceThb(1350, "end_90")).toBe(1390);
    expect(roundPriceThb(15980, "end_90")).toBe(15990);
    expect(roundPriceThb(100, "end_90")).toBe(90);
  });

  it("handles small prices under 90 THB cleanly in end_90 mode", () => {
    expect(roundPriceThb(54, "end_90")).toBe(50);
    expect(roundPriceThb(58, "end_90")).toBe(60);
    expect(roundPriceThb(0, "end_90")).toBe(0);
    expect(roundPriceThb(-20, "end_90")).toBe(0);
  });

  it("rounds to nearest_10 when configured", () => {
    expect(roundPriceThb(1234, "nearest_10")).toBe(1230);
    expect(roundPriceThb(1236, "nearest_10")).toBe(1240);
    expect(roundPriceThb(95, "nearest_10")).toBe(100);
  });
});

describe("calculateVariantPricing", () => {
  it("calculates CNY landed cost, THB end_90 price, USD price, and net margin", () => {
    const result = calculateVariantPricing(
      {
        source_price: 5000,
        source_currency: "CNY",
        category: "mini-pc",
        weight_g: 1500,
      },
      baseRules
    );

    // base = 25000, domestic = 50, shipping = 300 -> subtotal = 25350
    // customs/vat (7%) = 1774.5 -> landed = 27124.5
    expect(result.base_cost_thb).toBe(25000);
    expect(result.china_domestic_thb).toBe(50);
    expect(result.shipping_thb).toBe(300);
    expect(result.customs_vat_thb).toBe(1774.5);
    expect(result.landed_cost_thb).toBe(27124.5);
    expect(result.weight_used_g).toBe(1500);
    expect(result.weight_estimated).toBe(false);
    expect(result.target_margin_pct).toBe(18);
    expect(result.price_thb % 100).toBe(90);
    expect(result.price_thb).toBeGreaterThan(result.landed_cost_thb);
    expect(result.price_usd).toBe(Math.ceil(result.price_thb / 35.0));
    expect(result.est_margin_pct).toBeGreaterThan(17);
    expect(result.est_margin_pct).toBeLessThan(19);
    expect(result.override_thb_applied).toBe(false);
    expect(result.override_usd_applied).toBe(false);
  });

  it("supports USD source currency (Alibaba listings)", () => {
    const result = calculateVariantPricing(
      {
        source_price: 250,
        source_currency: "USD",
        category: "edge-ai",
        weight_g: 1000,
      },
      baseRules
    );

    // base = 250 * 35 = 8750, domestic = 50, shipping = 200 -> subtotal = 9000
    // customs/vat = 630 -> landed = 9630
    expect(result.base_cost_thb).toBe(8750);
    expect(result.landed_cost_thb).toBe(9630);
    expect(result.target_margin_pct).toBe(20);
    expect(result.price_thb % 100).toBe(90);
    expect(result.price_usd).toBeGreaterThan(250);
  });

  it("falls back to category_default_weights_g when weight_g is omitted or null", () => {
    const result = calculateVariantPricing(
      {
        source_price: 100,
        source_currency: "CNY",
        category: "phone-cases",
        weight_g: null,
      },
      baseRules
    );

    expect(result.weight_used_g).toBe(
      baseRules.category_default_weights_g["phone-cases"]
    );
    expect(result.weight_estimated).toBe(true);
    expect(result.shipping_thb).toBe(
      (baseRules.category_default_weights_g["phone-cases"] / 1000) * 200
    );
  });

  it("uses nearest_10 rounding when configured", () => {
    const result = calculateVariantPricing(
      {
        source_price: 269,
        source_currency: "CNY",
        category: "gadgets",
        weight_g: 420,
      },
      { ...baseRules, rounding_thb: "nearest_10" }
    );

    expect(result.price_thb % 10).toBe(0);
    expect(result.est_margin_pct).toBeGreaterThan(27);
  });

  it("respects override_thb and override_usd independently and recomputes margin", () => {
    const result = calculateVariantPricing(
      {
        source_price: 100,
        source_currency: "CNY",
        category: "phone-cases",
        weight_g: 120,
        override_thb: 1490,
        override_usd: 42.5,
      },
      baseRules
    );

    expect(result.override_thb_applied).toBe(true);
    expect(result.override_usd_applied).toBe(true);
    expect(result.price_thb).toBe(1490);
    expect(result.price_usd).toBe(42.5);
    expect(result.est_margin_pct).toBeGreaterThan(50);
  });

  it("rejects negative prices and impossible margins", () => {
    expect(() =>
      calculateVariantPricing(
        {
          source_price: -5,
          source_currency: "CNY",
          category: "gadgets",
        },
        baseRules
      )
    ).toThrow(/non-negative/i);

    expect(() =>
      calculateVariantPricing(
        {
          source_price: 100,
          source_currency: "CNY",
          category: "gadgets",
        },
        {
          ...baseRules,
          category_margins: { gadgets: 93 },
          gateway_fee_buffer_pct: 5,
        }
      )
    ).toThrow(/< 95%/);
  });
});

describe("helpers", () => {
  it("parses numeric strings safely", () => {
    expect(toNumeric("1234.50")).toBe(1234.5);
    expect(toNumeric(null, 99)).toBe(99);
    expect(toNumeric("bad", 7)).toBe(7);
  });

  it("rounds USD to 2 decimal places", () => {
    expect(roundPriceUsd(42.567)).toBe(42.57);
    expect(roundPriceUsd(-1)).toBe(0);
  });

  it("formats THB and USD currency strings", () => {
    expect(formatMoney(15990, "THB", "en")).toContain("15,990");
    expect(formatMoney(450, "USD", "en")).toBe("$450");
    expect(formatMoney(42.5, "USD", "en")).toBe("$42.50");
  });
});
