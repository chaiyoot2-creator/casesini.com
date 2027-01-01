import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { GET as adminProductsGet } from "@/app/api/admin/products/route";
import { POST as adminProductsBulkPost } from "@/app/api/admin/products/bulk/route";

const ADMIN_TOKEN = "test-bulk-admin-secret";

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    Authorization: `Bearer ${ADMIN_TOKEN}`,
    ...extra,
  };
}

describe("Phase 1 Admin Catalog Search, Pagination & Bulk Operations", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite://memory";
    process.env.SEED_DEMO_DATA = "false";
    process.env.CASESINI_MCP_ADMIN_TOKEN = ADMIN_TOKEN;

    await closeDb();
    const db = await ensureDbReady();

    const baseTime = new Date("2026-12-01T00:00:00.000Z").getTime();
    const sampleProducts: Array<typeof schema.products.$inferInsert> = [
      {
        id: "prod_bulk_1",
        slug: "alpha-mini-pc-n100",
        category: "mini-pc",
        status: "published",
        source_platform: "tmall",
        source_url: "https://detail.tmall.com/item.htm?id=1001",
        source_item_id: "1001",
        eta_min_days: 7,
        eta_max_days: 15,
        auto_price_sync: true,
        th_content: {
          title: "Alpha มินิพีซี N100",
          meta_title: "Alpha Mini PC N100",
          meta_description: "Alpha N100 desc",
          intro: "Compact office mini PC",
          bullets: ["N100"],
          specs: {},
          target_audience: "Office",
          keywords: ["mini pc"],
        },
        en_content: {
          title: "Alpha Mini PC N100",
          meta_title: "Alpha Mini PC N100",
          meta_description: "Alpha N100 desc",
          intro: "Compact office mini PC",
          bullets: ["N100"],
          specs: {},
          target_audience: "Office",
          keywords: ["mini pc"],
        },
        images: [],
        created_at: new Date(baseTime),
        updated_at: new Date(baseTime + 1000),
      },
      {
        id: "prod_bulk_2",
        slug: "beta-ai-box-hx370",
        category: "local-ai",
        status: "draft",
        source_platform: "manual",
        source_url: "https://www.aliexpress.com/item/2002.html",
        source_item_id: "2002",
        eta_min_days: 7,
        eta_max_days: 15,
        auto_price_sync: false,
        th_content: {
          title: "Beta กล่อง Local AI HX370",
          meta_title: "Beta Local AI HX370",
          meta_description: "Beta AI desc",
          intro: "AI workstation",
          bullets: ["HX370"],
          specs: {},
          target_audience: "AI",
          keywords: ["local ai"],
        },
        en_content: {
          title: "Beta Local AI Box HX370",
          meta_title: "Beta Local AI HX370",
          meta_description: "Beta AI desc",
          intro: "AI workstation",
          bullets: ["HX370"],
          specs: {},
          target_audience: "AI",
          keywords: ["local ai"],
        },
        images: [],
        created_at: new Date(baseTime),
        updated_at: new Date(baseTime + 2000),
      },
      {
        id: "prod_bulk_3",
        slug: "gamma-incomplete-draft",
        category: "gadgets",
        status: "draft",
        source_platform: "1688",
        source_url: "https://detail.1688.com/offer/3003.html",
        source_item_id: "3003",
        eta_min_days: 7,
        eta_max_days: 15,
        auto_price_sync: true,
        th_content: {
          title: "",
          meta_title: "",
          meta_description: "",
          intro: "",
          bullets: [],
          specs: {},
          target_audience: "",
          keywords: [],
        },
        en_content: {
          title: "Gamma Incomplete Draft",
          meta_title: "Gamma Draft",
          meta_description: "",
          intro: "",
          bullets: [],
          specs: {},
          target_audience: "",
          keywords: [],
        },
        images: [],
        created_at: new Date(baseTime),
        updated_at: new Date(baseTime + 3000),
      },
    ];

    await db.insert(schema.products).values(sampleProducts);
    await db.insert(schema.productVariants).values([
      {
        id: "var_bulk_1a",
        product_id: "prod_bulk_1",
        sku: "ALPHA-N100-16-512",
        name_th: "16GB + 512GB",
        name_en: "16GB + 512GB",
        attributes: {},
        source_price: "1000",
        source_currency: "CNY",
        moq: 1,
        weight_g: 1000,
        weight_estimated: false,
        stock_status: "preorder",
        override_thb: null,
        override_usd: null,
        price_thb: "7490",
        price_usd: "211",
        est_margin_pct: "18.0",
        sort_order: 1,
      },
      {
        id: "var_bulk_1b",
        product_id: "prod_bulk_1",
        sku: "ALPHA-N100-32-1T",
        name_th: "32GB + 1TB",
        name_en: "32GB + 1TB",
        attributes: {},
        source_price: "1500",
        source_currency: "CNY",
        moq: 1,
        weight_g: 1000,
        weight_estimated: false,
        stock_status: "preorder",
        override_thb: "12990",
        override_usd: "366",
        price_thb: "12990",
        price_usd: "366",
        est_margin_pct: "24.0",
        sort_order: 2,
      },
      {
        id: "var_bulk_2a",
        product_id: "prod_bulk_2",
        sku: "BETA-HX370-32-1T",
        name_th: "32GB + 1TB",
        name_en: "32GB + 1TB",
        attributes: {},
        source_price: "600",
        source_currency: "USD",
        moq: 1,
        weight_g: 1200,
        weight_estimated: false,
        stock_status: "preorder",
        override_thb: null,
        override_usd: null,
        price_thb: "26990",
        price_usd: "761",
        est_margin_pct: "16.0",
        sort_order: 1,
      },
    ]);
  });

  afterAll(async () => {
    await closeDb();
  });

  it("enforces admin auth on GET /api/admin/products and POST /api/admin/products/bulk", async () => {
    const res1 = await adminProductsGet(
      new Request("https://casesini.com/api/admin/products")
    );
    expect(res1.status).toBe(401);

    const res2 = await adminProductsBulkPost(
      new Request("https://casesini.com/api/admin/products/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selection: { mode: "ids", product_ids: ["prod_bulk_1"] },
          operations: { auto_price_sync: false },
        }),
      })
    );
    expect(res2.status).toBe(401);
  });

  it("supports server-side SKU search, multi-filters, summary counts, and pagination", async () => {
    // Pagination page 1 of size 2
    const p1Res = await adminProductsGet(
      new Request(
        "https://casesini.com/api/admin/products?page=1&page_size=2&sort=updated_desc",
        { headers: authHeaders() }
      )
    );
    expect(p1Res.status).toBe(200);
    const p1 = await p1Res.json();
    expect(p1.products).toHaveLength(2);
    expect(p1.pagination).toMatchObject({
      page: 1,
      page_size: 2,
      total: 3,
      total_pages: 2,
      has_prev: false,
      has_next: true,
    });
    expect(p1.summary).toMatchObject({
      total: 3,
      published: 1,
      draft: 2,
      archived: 0,
      sync_enabled: 2,
      sync_locked: 1,
    });
    expect(p1.products[0].id).toBe("prod_bulk_3");

    // Search by variant SKU
    const skuRes = await adminProductsGet(
      new Request(
        "https://casesini.com/api/admin/products?query=ALPHA-N100-32-1T",
        { headers: authHeaders() }
      )
    );
    const skuData = await skuRes.json();
    expect(skuData.products).toHaveLength(1);
    expect(skuData.products[0].id).toBe("prod_bulk_1");
    expect(skuData.products[0].variant_count).toBe(2);

    // Filter by auto_price_sync=false & platform=manual
    const syncRes = await adminProductsGet(
      new Request(
        "https://casesini.com/api/admin/products?auto_price_sync=false&platform=manual",
        { headers: authHeaders() }
      )
    );
    const syncData = await syncRes.json();
    expect(syncData.products).toHaveLength(1);
    expect(syncData.products[0].id).toBe("prod_bulk_2");
  });

  it("previews bulk category move + pricing recalc on dry_run without mutating DB, then applies respecting overrides", async () => {
    const dryRes = await adminProductsBulkPost(
      new Request("https://casesini.com/api/admin/products/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          dry_run: true,
          selection: { mode: "ids", product_ids: ["prod_bulk_1"] },
          operations: {
            category: "phone-cases",
            recalculate_pricing: true,
          },
        }),
      })
    );
    expect(dryRes.status).toBe(200);
    const dry = await dryRes.json();
    expect(dry.applied).toBe(false);
    expect(dry.affected_count).toBe(1);
    expect(dry.previews[0].old_category).toBe("mini-pc");
    expect(dry.previews[0].new_category).toBe("phone-cases");
    // phone-cases has higher margin (38%) than mini-pc (18%)
    expect(dry.previews[0].new_min_thb).toBeGreaterThan(
      dry.previews[0].old_min_thb
    );

    // Confirm DB unchanged after dry_run
    const db = await ensureDbReady();
    const [before] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, "prod_bulk_1"));
    expect(before.category).toBe("mini-pc");

    // Apply for real
    const applyRes = await adminProductsBulkPost(
      new Request("https://casesini.com/api/admin/products/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          dry_run: false,
          selection: { mode: "ids", product_ids: ["prod_bulk_1"] },
          operations: {
            category: "phone-cases",
            recalculate_pricing: true,
          },
        }),
      })
    );
    expect(applyRes.status).toBe(200);
    const applied = await applyRes.json();
    expect(applied.applied).toBe(true);
    expect(applied.affected_count).toBe(1);

    const [afterProd] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, "prod_bulk_1"));
    expect(afterProd.category).toBe("phone-cases");

    const afterVariants = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.product_id, "prod_bulk_1"));
    const autoVar = afterVariants.find((v) => v.id === "var_bulk_1a")!;
    const overrideVar = afterVariants.find((v) => v.id === "var_bulk_1b")!;
    expect(Number(autoVar.price_thb)).toBeGreaterThan(7490);
    // Manual override respected
    expect(Number(overrideVar.price_thb)).toBe(12990);
  });

  it("supports filter-mode selection with exclude_ids and skips invalid drafts during bulk publish", async () => {
    // Bulk publish all drafts: prod_bulk_2 is valid, prod_bulk_3 is missing TH title & variants
    const res = await adminProductsBulkPost(
      new Request("https://casesini.com/api/admin/products/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          dry_run: false,
          selection: {
            mode: "filter",
            filter: { status: "draft" },
            exclude_ids: [],
          },
          operations: {
            status: "published",
            auto_price_sync: false,
            eta_min_days: 10,
            eta_max_days: 20,
          },
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.matched_count).toBe(2);
    expect(data.affected_count).toBe(1);
    expect(data.skipped_count).toBe(1);
    expect(data.skipped[0].product_id).toBe("prod_bulk_3");

    const db = await ensureDbReady();
    const [p2] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, "prod_bulk_2"));
    const [p3] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, "prod_bulk_3"));
    expect(p2.status).toBe("published");
    expect(p2.eta_min_days).toBe(10);
    expect(p2.eta_max_days).toBe(20);
    expect(p3.status).toBe("draft");
  });
});
