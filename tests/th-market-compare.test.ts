import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  buildVariantThMarketCompare,
  recomputeVariantThMarketCompare,
  suggestCompetitivePriceThb,
  summarizeProductThMarket,
} from "@/lib/th-market";
import { handleMcpHttpRequest } from "@/mcp/server";
import { GET as adminProductsGet } from "@/app/api/admin/products/route";
import { POST as adminProductsBulkPost } from "@/app/api/admin/products/bulk/route";
import { PATCH as adminProductPatch } from "@/app/api/admin/products/[id]/route";

const ADMIN_TOKEN = "test-th-market-admin-secret";

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    Authorization: `Bearer ${ADMIN_TOKEN}`,
    ...extra,
  };
}

async function callMcpTool(
  mode: "admin" | "public",
  name: string,
  args: Record<string, unknown> = {}
) {
  const req = new Request(
    `http://localhost:3000${mode === "admin" ? "/api/mcp" : "/api/mcp/public"}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(mode === "admin" ? authHeaders() : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }
  );
  const res = await handleMcpHttpRequest(req, mode);
  const rpc = (await res.json()) as {
    result?: { content?: Array<{ text: string }>; isError?: boolean };
    error?: { message: string };
  };
  const text = rpc.result?.content?.[0]?.text ?? "";
  return {
    status: res.status,
    isError: Boolean(rpc.result?.isError || rpc.error),
    rawText: text,
    data: text ? JSON.parse(text) : null,
  };
}

describe("Thailand Market Price Comparison helpers (unit)", () => {
  it("classifies cheaper, competitive, more_expensive, and no_comparable accurately", () => {
    const expensive = buildVariantThMarketCompare({
      our_price_thb: 12000,
      condition: "used",
      listings: [
        { source_name: "Shopee TH", source_type: "ecommerce", condition: "used", price_thb: 10000 },
        { source_name: "FB Marketplace", source_type: "social", condition: "used", price_thb: 11000 },
        { source_name: "Kaidee", source_type: "ecommerce", condition: "used", price_thb: 10500 },
      ],
    });
    expect(expensive.status).toBe("more_expensive");
    expect(expensive.th_min_thb).toBe(10000);
    expect(expensive.th_median_thb).toBe(10500);
    expect(expensive.th_max_thb).toBe(11000);
    expect(expensive.delta_thb).toBe(2000);
    expect(expensive.delta_pct).toBe(20);
    expect(expensive.recommendation).toBe("hide_variant");

    const parity = buildVariantThMarketCompare({
      our_price_thb: 10200,
      condition: "new",
      listings: [
        { source_name: "Advice", source_type: "retail_web", condition: "new", price_thb: 10000 },
      ],
    });
    expect(parity.status).toBe("competitive");
    expect(parity.recommendation).toBe("keep");

    const cheaper = buildVariantThMarketCompare({
      our_price_thb: 9200,
      condition: "new",
      listings: [
        { source_name: "JIB", source_type: "retail_web", condition: "new", price_thb: 10000 },
      ],
    });
    expect(cheaper.status).toBe("cheaper");
    expect(cheaper.delta_pct).toBe(-8);
    expect(cheaper.recommendation).toBe("keep");

    const noComp = buildVariantThMarketCompare({
      our_price_thb: 15990,
      condition: "new",
      no_comparable: true,
      searched_channels: ["Advice", "JIB", "Shopee TH", "FB Marketplace", "advice"],
    });
    expect(noComp.status).toBe("no_comparable");
    expect(noComp.listings).toEqual([]);
    expect(noComp.recommendation).toBe("unique_import");
    expect(noComp.searched_channels).toHaveLength(4);
  });

  it("recomputes comparison status when our price drops and suggests competitive pricing", () => {
    const initial = buildVariantThMarketCompare({
      our_price_thb: 12000,
      condition: "new",
      listings: [
        { source_name: "BaNANA", source_type: "retail_web", condition: "new", price_thb: 10500 },
      ],
    });
    expect(initial.status).toBe("more_expensive");

    const suggested = suggestCompetitivePriceThb(10500, "end_90");
    expect(suggested).toBe(10390);
    expect(suggested).toBeLessThan(10500);

    const recomputed = recomputeVariantThMarketCompare(initial, 9990);
    expect(recomputed?.status).toBe("cheaper");
    expect(recomputed?.delta_thb).toBe(-510);
  });

  it("clears product-level more_expensive alert when overpriced variants are marked out_of_stock", () => {
    const overpriced = buildVariantThMarketCompare({
      our_price_thb: 22000,
      condition: "used",
      listings: [
        { source_name: "FB Group", source_type: "social", condition: "used", price_thb: 18000 },
      ],
    });
    const good = buildVariantThMarketCompare({
      our_price_thb: 14000,
      condition: "used",
      listings: [
        { source_name: "Pantip Market", source_type: "social", condition: "used", price_thb: 15500 },
      ],
    });

    const activeAlert = summarizeProductThMarket([
      { stock_status: "preorder", th_market_compare: overpriced },
      { stock_status: "preorder", th_market_compare: good },
    ]);
    expect(activeAlert.status).toBe("more_expensive");
    expect(activeAlert.summary?.more_expensive_count).toBe(1);

    const resolved = summarizeProductThMarket([
      { stock_status: "out_of_stock", th_market_compare: overpriced },
      { stock_status: "preorder", th_market_compare: good },
    ]);
    expect(resolved.status).toBe("cheaper");
    expect(resolved.summary?.more_expensive_count).toBe(0);
  });
});

describe("Thailand Market Price Comparison integration (MCP + Admin APIs + Privacy)", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite://memory";
    process.env.SEED_DEMO_DATA = "false";
    process.env.CASESINI_MCP_ADMIN_TOKEN = ADMIN_TOKEN;

    await closeDb();
    const db = await ensureDbReady();

    await db.insert(schema.products).values([
      {
        id: "prod_th_1",
        slug: "th-compare-macbook-used",
        category: "lab-outlet",
        status: "published",
        source_platform: "taobao",
        source_url: "https://item.taobao.com/item.htm?id=990001",
        eta_min_days: 7,
        eta_max_days: 15,
        th_content: {
          title: "MacBook Pro 14 M1 Pro มือสอง",
          meta_title: "MacBook Pro 14 M1 Pro มือสอง",
          meta_description: "MacBook Pro 14 M1 Pro used desc",
          intro: "Used MacBook Pro",
          bullets: ["M1 Pro"],
          specs: {},
          target_audience: "Creators",
          keywords: ["macbook"],
        },
        en_content: {
          title: "MacBook Pro 14 M1 Pro Used",
          meta_title: "MacBook Pro 14 M1 Pro Used",
          meta_description: "MacBook Pro 14 M1 Pro used desc",
          intro: "Used MacBook Pro",
          bullets: ["M1 Pro"],
          specs: {},
          target_audience: "Creators",
          keywords: ["macbook"],
        },
        images: [],
      },
      {
        id: "prod_th_2",
        slug: "th-compare-unique-robot",
        category: "ai-robotics",
        status: "draft",
        source_platform: "1688",
        source_url: "https://detail.1688.com/offer/990002.html",
        eta_min_days: 14,
        eta_max_days: 25,
        th_content: {
          title: "แขนกล AI Dev Kit 6-DOF",
          meta_title: "แขนกล AI Dev Kit 6-DOF",
          meta_description: "Unique robotics kit desc",
          intro: "Unique import robot arm",
          bullets: ["6-DOF"],
          specs: {},
          target_audience: "Developers",
          keywords: ["robot arm"],
        },
        en_content: {
          title: "AI 6-DOF Robot Arm Dev Kit",
          meta_title: "AI 6-DOF Robot Arm Dev Kit",
          meta_description: "Unique robotics kit desc",
          intro: "Unique import robot arm",
          bullets: ["6-DOF"],
          specs: {},
          target_audience: "Developers",
          keywords: ["robot arm"],
        },
        images: [],
      },
    ]);

    await db.insert(schema.productVariants).values([
      {
        id: "var_th_1a",
        product_id: "prod_th_1",
        sku: "MBP14-M1P-512",
        name_th: "M1 Pro 16GB/512GB",
        name_en: "M1 Pro 16GB/512GB",
        source_price: "5500",
        source_currency: "CNY",
        price_thb: "38990",
        price_usd: "1099",
        est_margin_pct: "20",
        sort_order: 0,
      },
      {
        id: "var_th_1b",
        product_id: "prod_th_1",
        sku: "MBP14-M1P-1TB",
        name_th: "M1 Pro 16GB/1TB",
        name_en: "M1 Pro 16GB/1TB",
        source_price: "6100",
        source_currency: "CNY",
        price_thb: "42990",
        price_usd: "1211",
        est_margin_pct: "20",
        sort_order: 1,
      },
      {
        id: "var_th_2a",
        product_id: "prod_th_2",
        sku: "ARM6-STD",
        name_th: "ชุดมาตรฐาน",
        name_en: "Standard Kit",
        source_price: "1200",
        source_currency: "CNY",
        price_thb: "8990",
        price_usd: "253",
        est_margin_pct: "25",
        sort_order: 0,
      },
    ]);
  });

  afterAll(async () => {
    await closeDb();
  });

  it("saves TH comparisons via MCP, flags overpriced & no_comparable, and NEVER leaks to public MCP", async () => {
    const save1 = await callMcpTool("admin", "pricing_save_th_market_comparison", {
      product_id: "prod_th_1",
      condition: "used",
      variants: [
        {
          sku: "MBP14-M1P-512",
          listings: [
            {
              source_name: "Shopee TH",
              source_type: "ecommerce",
              url: "https://shopee.co.th/example-mbp14",
              price_thb: 33900,
            },
            {
              source_name: "FB Marketplace",
              source_type: "social",
              price_thb: 35000,
            },
          ],
          searched_channels: ["Shopee TH", "FB Marketplace", "Kaidee"],
        },
        {
          sku: "MBP14-M1P-1TB",
          listings: [
            {
              source_name: "OverclockZone",
              source_type: "retail_web",
              price_thb: 46500,
            },
          ],
        },
        {
          sku: "NON-EXISTENT-SKU",
          no_comparable: true,
        },
      ],
    });
    expect(save1.isError).toBe(false);
    expect(save1.data.th_market_status).toBe("more_expensive");
    expect(save1.data.updated_count).toBe(2);
    expect(save1.data.unmatched_skus).toEqual(["NON-EXISTENT-SKU"]);

    const save2 = await callMcpTool("admin", "pricing_save_th_market_comparison", {
      slug: "th-compare-unique-robot",
      condition: "new",
      variants: [
        {
          sku: "ARM6-STD",
          no_comparable: true,
          searched_channels: ["Advice", "JIB", "Shopee TH", "Lazada TH", "FB Marketplace"],
          note: "ไม่พบในไทย",
        },
      ],
    });
    expect(save2.isError).toBe(false);
    expect(save2.data.th_market_status).toBe("no_comparable");

    // Alert query checks
    const alerts = await callMcpTool("admin", "pricing_list_th_market_alerts", {
      th_market_status: "more_expensive",
    });
    expect(alerts.data.count).toBe(1);
    expect(alerts.data.alerts[0].slug).toBe("th-compare-macbook-used");
    expect(alerts.data.alerts[0].flagged_variants).toHaveLength(1);
    expect(alerts.data.alerts[0].flagged_variants[0].sku).toBe("MBP14-M1P-512");

    const noCompAlerts = await callMcpTool("admin", "pricing_list_th_market_alerts", {
      th_market_status: "no_comparable",
    });
    expect(noCompAlerts.data.count).toBe(1);
    expect(noCompAlerts.data.alerts[0].slug).toBe("th-compare-unique-robot");

    // Admin REST filter + summary counts
    const restRes = await adminProductsGet(
      new Request("http://localhost:3000/api/admin/products?th_market_status=more_expensive", {
        headers: authHeaders(),
      })
    );
    expect(restRes.status).toBe(200);
    const restJson = await restRes.json();
    expect(restJson.products).toHaveLength(1);
    expect(restJson.products[0].id).toBe("prod_th_1");
    expect(restJson.summary).toMatchObject({
      th_more_expensive: 1,
      th_no_comparable: 1,
      th_unchecked: 0,
    });

    // Strict public MCP privacy check
    const pubSearch = await callMcpTool("public", "store_search_catalog", {
      query: "MacBook",
    });
    expect(pubSearch.isError).toBe(false);
    expect(pubSearch.rawText).not.toContain("th_market_");
    expect(pubSearch.rawText).not.toContain("Shopee TH");
    expect(pubSearch.rawText).not.toContain("33900");

    const pubGet = await callMcpTool("public", "store_get_product", {
      slug: "th-compare-macbook-used",
    });
    expect(pubGet.isError).toBe(false);
    expect(pubGet.rawText).not.toContain("th_market_");
    expect(pubGet.rawText).not.toContain("OverclockZone");
  });

  it("auto-updates TH market verdict on PATCH override_thb and supports bulk th_market_status filter", async () => {
    // Lower overpriced SKU below TH min (33,900 -> 32,990) via PATCH
    const patchRes = await adminProductPatch(
      new Request("http://localhost:3000/api/admin/products/prod_th_1", {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          variants: [
            {
              id: "var_th_1a",
              override_thb: 32990,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: "prod_th_1" }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.product.th_market_status).toBe("cheaper");
    const v1a = patched.product.variants.find((v: { id: string }) => v.id === "var_th_1a");
    expect(v1a.th_market_compare.status).toBe("competitive");
    expect(v1a.th_market_compare.delta_thb).toBe(-910);
    expect(v1a.th_market_compare.delta_pct).toBe(-2.7);

    // Bulk archive dry-run filtered by th_market_status=no_comparable
    const bulkRes = await adminProductsBulkPost(
      new Request("http://localhost:3000/api/admin/products/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          dry_run: true,
          selection: {
            mode: "filter",
            filter: { th_market_status: "no_comparable" },
          },
          operations: { status: "archived" },
        }),
      })
    );
    expect(bulkRes.status).toBe(200);
    const bulkJson = await bulkRes.json();
    expect(bulkJson.matched_count).toBe(1);
    expect(bulkJson.previews[0].product_id).toBe("prod_th_2");

    // Verify DB persists manual no_comparable clear/update via PATCH
    const patchNoComp = await adminProductPatch(
      new Request("http://localhost:3000/api/admin/products/prod_th_2", {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          variants: [
            {
              id: "var_th_2a",
              th_market_compare: {
                condition: "new",
                listings: [
                  {
                    source_name: "Thai Robotics Shop",
                    source_type: "retail_web",
                    price_thb: 7990,
                  },
                ],
              },
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: "prod_th_2" }) }
    );
    expect(patchNoComp.status).toBe(200);
    const db = await ensureDbReady();
    const [p2] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, "prod_th_2"))
      .limit(1);
    expect(p2.th_market_status).toBe("more_expensive");
  });
});
