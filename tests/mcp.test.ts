import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  DELETE as adminDelete,
  GET as adminGet,
  POST as adminPost,
} from "@/app/api/mcp/route";
import {
  GET as publicGet,
  POST as publicPost,
} from "@/app/api/mcp/public/route";
import { GET as mediaGet } from "@/app/api/media/[...path]/route";
import { PATCH as adminProductPatch } from "@/app/api/admin/products/[id]/route";

const ADMIN_TOKEN = "test-admin-secret";
// Valid 1x1 transparent PNG
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

interface ParsedToolCall {
  status: number;
  rpc: JsonRpcResponse;
  isError: boolean;
  data: Record<string, unknown>;
}

let rpcSeq = 1;
let tempUploadDir = "";

async function sendMcpRequest(
  endpoint: "admin" | "public",
  method: string,
  params?: Record<string, unknown>,
  token?: string | null
): Promise<{ status: number; rpc: JsonRpcResponse }> {
  const id = rpcSeq++;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url =
    endpoint === "admin"
      ? "https://casesini.skillhall.art/api/mcp"
      : "https://casesini.skillhall.art/api/mcp/public";

  const req = new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      ...(params !== undefined ? { params } : {}),
    }),
  });

  const res = endpoint === "admin" ? await adminPost(req) : await publicPost(req);
  const rpc = (await res.json()) as JsonRpcResponse;
  return { status: res.status, rpc };
}

async function callTool(
  endpoint: "admin" | "public",
  name: string,
  args: Record<string, unknown> = {},
  token: string | null = endpoint === "admin" ? ADMIN_TOKEN : null
): Promise<ParsedToolCall> {
  const { status, rpc } = await sendMcpRequest(
    endpoint,
    "tools/call",
    { name, arguments: args },
    token
  );
  const result = (rpc.result ?? {}) as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  const text = result.content?.[0]?.text ?? "{}";
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { raw: text };
  }
  return {
    status,
    rpc,
    isError: Boolean(result.isError || rpc.error),
    data,
  };
}

describe("CASESINI MCP Servers (Admin + Public) & Media Mirroring", () => {
  beforeAll(async () => {
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "casesini-mcp-media-"));
    process.env.DATABASE_URL = "pglite://memory";
    process.env.SEED_DEMO_DATA = "false";
    process.env.CASESINI_MCP_ADMIN_TOKEN = ADMIN_TOKEN;
    process.env.UPLOAD_DIR = tempUploadDir;

    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
    if (tempUploadDir && fs.existsSync(tempUploadDir)) {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    }
  });

  describe("Auth & HTTP Method Guards", () => {
    it("rejects /api/mcp with 401 when Bearer token is missing or invalid", async () => {
      const noAuth = await sendMcpRequest("admin", "tools/list", {}, null);
      expect(noAuth.status).toBe(401);
      expect(noAuth.rpc.error).toBeDefined();

      const wrongAuth = await sendMcpRequest(
        "admin",
        "tools/list",
        {},
        "wrong-token"
      );
      expect(wrongAuth.status).toBe(401);
      expect(wrongAuth.rpc.error).toBeDefined();

      const getNoAuth = await adminGet(
        new Request("https://casesini.skillhall.art/api/mcp", { method: "GET" })
      );
      expect(getNoAuth.status).toBe(401);
    });

    it("returns 405 Method Not Allowed for GET/DELETE on stateless endpoints", async () => {
      const getAdmin = await adminGet(
        new Request("https://casesini.skillhall.art/api/mcp", {
          method: "GET",
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
        })
      );
      expect(getAdmin.status).toBe(405);
      expect(getAdmin.headers.get("allow")).toBe("POST");

      const delAdmin = await adminDelete(
        new Request("https://casesini.skillhall.art/api/mcp", {
          method: "DELETE",
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
        })
      );
      expect(delAdmin.status).toBe(405);

      const getPublic = await publicGet();
      expect(getPublic.status).toBe(405);
      expect(getPublic.headers.get("allow")).toBe("POST");
    });

    it("lists all 21 admin tools on /api/mcp and 3 public tools on /api/mcp/public", async () => {
      const adminList = await sendMcpRequest(
        "admin",
        "tools/list",
        {},
        ADMIN_TOKEN
      );
      expect(adminList.status).toBe(200);
      const adminTools = (
        (adminList.rpc.result?.tools as Array<{ name: string }>) ?? []
      ).map((t) => t.name);

      expect(adminTools).toEqual(
        expect.arrayContaining([
          "media_upload_from_url",
          "media_upload_base64",
          "catalog_create_draft_product",
          "catalog_update_product",
          "catalog_publish_product",
          "catalog_search_products",
          "content_list_news",
          "content_create_article_draft",
          "content_update_article",
          "content_list_articles",
          "content_schedule_publish",
          "pricing_get_fx_rules",
          "pricing_update_fx_rules",
          "pricing_recalculate_batch",
          "pricing_save_th_market_comparison",
          "pricing_list_th_market_alerts",
          "orders_list_pending_procurement",
          "preorder_create_batch",
          "preorder_advance_stage",
          "orders_get_status",
        ])
      );
      expect(adminTools).toHaveLength(23);

      const publicList = await sendMcpRequest("public", "tools/list", {}, null);
      expect(publicList.status).toBe(200);
      const publicTools = (
        (publicList.rpc.result?.tools as Array<{ name: string }>) ?? []
      ).map((t) => t.name);

      expect(publicTools).toEqual(
        expect.arrayContaining([
          "store_search_catalog",
          "store_get_product",
          "store_track_preorder",
        ])
      );
      expect(publicTools).toHaveLength(3);
    });
  });

  describe("Media Upload, SSRF Guard, and Safe Serving", () => {
    let uploadedFilename = "";

    it("uploads a valid PNG via media_upload_base64 and serves it safely via GET /api/media/...", async () => {
      const res = await callTool("admin", "media_upload_base64", {
        data: `data:image/png;base64,${TINY_PNG_BASE64}`,
        filename_hint: "rk3588-edge-hero",
        mime: "image/png",
      });

      expect(res.status).toBe(200);
      expect(res.isError).toBe(false);
      expect(res.data.mime).toBe("image/png");
      expect(res.data.size_bytes).toBeGreaterThan(0);
      expect(String(res.data.url)).toMatch(
        /^\/api\/media\/products\/rk3588-edge-hero-[a-z0-9-]+\.png$/
      );

      uploadedFilename = String(res.data.filename);

      const mediaRes = await mediaGet(
        new Request(
          `https://casesini.skillhall.art/api/media/products/${uploadedFilename}`
        ),
        { params: Promise.resolve({ path: ["products", uploadedFilename] }) }
      );
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get("content-type")).toBe("image/png");
      expect(mediaRes.headers.get("cache-control")).toBe(
        "public, max-age=31536000, immutable"
      );

      const servedBytes = Buffer.from(await mediaRes.arrayBuffer());
      expect(servedBytes.equals(Buffer.from(TINY_PNG_BASE64, "base64"))).toBe(
        true
      );
      expect(mediaRes.headers.get("accept-ranges")).toBe("bytes");

      // Also verify MP4 video upload magic-bytes & serving with SEO filename
      const minimalMp4 = Buffer.from([
        0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, // ....ftyp
        0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00, // mp42....
        0x6d, 0x70, 0x34, 0x32, 0x69, 0x73, 0x6f, 0x6d, // mp42isom
      ]);
      const vidRes = await callTool("admin", "media_upload_base64", {
        data: `data:video/mp4;base64,${minimalMp4.toString("base64")}`,
        filename_hint: "rk3588-edge-demo",
        mime: "video/mp4",
      });
      expect(vidRes.isError).toBe(false);
      expect(String(vidRes.data.url)).toMatch(
        /^\/api\/media\/products\/rk3588-edge-demo-[0-9a-f]{4}\.mp4$/
      );
      const vidName = String(vidRes.data.filename);
      const vidGet = await mediaGet(
        new Request(`https://casesini.skillhall.art/api/media/products/${vidName}`),
        { params: Promise.resolve({ path: ["products", vidName] }) }
      );
      expect(vidGet.status).toBe(200);
      expect(vidGet.headers.get("content-type")).toBe("video/mp4");
      expect(vidGet.headers.get("accept-ranges")).toBe("bytes");
    });

    it("blocks invalid base64 magic bytes, SSRF URLs, and path traversal attempts", async () => {
      const fakeImg = await callTool("admin", "media_upload_base64", {
        data: Buffer.from("<html>not an image</html>").toString("base64"),
        filename_hint: "evil",
      });
      expect(fakeImg.isError).toBe(true);

      for (const blockedUrl of [
        "http://127.0.0.1/secret.png",
        "http://localhost:3000/secret.png",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/internal.jpg",
        "http://192.168.1.1/cam.jpg",
        "http://172.16.0.5/img.png",
        "http://[::1]/img.png",
        "file:///etc/passwd",
      ]) {
        const ssrf = await callTool("admin", "media_upload_from_url", {
          url: blockedUrl,
        });
        expect(ssrf.isError).toBe(true);
      }

      const traversalDirect = await mediaGet(
        new Request("https://casesini.skillhall.art/api/media/products/test.png"),
        { params: Promise.resolve({ path: ["..", "..", "package.json"] }) }
      );
      expect([400, 403, 404]).toContain(traversalDirect.status);

      const traversalEncoded = await mediaGet(
        new Request(
          "https://casesini.skillhall.art/api/media/%2e%2e/%2e%2e/package.json"
        ),
        { params: Promise.resolve({ path: ["..", "..", "package.json"] }) }
      );
      expect([400, 403, 404]).toContain(traversalEncoded.status);
    });
  });

  describe("Catalog Draft -> Duplicate Detection -> Batch Recalculation -> Publish -> Public Sanitization", () => {
    let createdProductId = "";
    const createdSlug = "orange-pi-5-ultra-edge-ai";
    let autoVariantId = "";
    let overrideVariantId = "";
    let initialAutoPriceThb = 0;

    const sourceUrl = "https://item.taobao.com/item.htm?id=998877665544";

    const draftPayload = {
      source: {
        platform: "taobao",
        url: sourceUrl,
        item_id: "998877665544",
        endpoint_used: "mtop.taobao.pcdetail.data.get",
        price_range: "CNY 899 - 1,199",
      },
      slug: createdSlug,
      category: "edge-ai",
      th: {
        title: "Orange Pi 5 Ultra บอร์ด Edge AI RK3588 16GB LPDDR5",
        meta_title: "Orange Pi 5 Ultra RK3588 16GB Edge AI | casesini",
        meta_description:
          "พรีออเดอร์บอร์ด Orange Pi 5 Ultra ชิป RK3588 NPU 6 TOPS แรม 16GB LPDDR5 รองรับ NVMe และ HDMI 2.1 จัดส่งจากจีนถึงไทย 7–15 วัน",
        intro:
          "บอร์ดคอมพิวเตอร์ Edge AI ขนาดกะทัดรัดพร้อม NPU 6 TOPS สำหรับงาน Vision AI และระบบอัตโนมัติ",
        bullets: [
          "ชิป Rockchip RK3588 8 คอร์ พร้อม NPU 6 TOPS",
          "หน่วยความจำ 16GB LPDDR5 แบนด์วิดท์สูง",
          "ช่อง M.2 PCIe 3.0 x4 สำหรับ NVMe SSD",
          "รองรับ HDMI 2.1 8K และ LAN 2.5GbE",
          "รองรับ Ubuntu, Debian และ ROS2",
        ],
        specs: {
          SoC: "Rockchip RK3588 (8-core, 6 TOPS NPU)",
          RAM: "16GB LPDDR5",
          Network: "2.5GbE + Wi-Fi 6E",
        },
        target_audience: "วิศวกร Edge AI, สายหุ่นยนต์ ROS2 และนักพัฒนา Embedded Linux",
        keywords: [
          "Orange Pi 5 Ultra",
          "RK3588",
          "Edge AI board",
          "casesini",
        ],
      },
      en: {
        title: "Orange Pi 5 Ultra — RK3588 16GB Edge AI SBC",
        meta_title: "Orange Pi 5 Ultra RK3588 16GB Edge AI | casesini",
        meta_description:
          "Pre-order the Orange Pi 5 Ultra SBC with Rockchip RK3588, 6 TOPS NPU, 16GB LPDDR5, and PCIe 3.0 NVMe. Ships China to Thailand in 7–15 days.",
        intro:
          "Compact Edge AI single-board computer powered by Rockchip RK3588 with 6 TOPS NPU for robotics and vision inference.",
        bullets: [
          "8-core Rockchip RK3588 SoC with integrated 6 TOPS NPU",
          "16GB LPDDR5 memory for local vision and audio pipelines",
          "M.2 M-Key PCIe 3.0 x4 slot for fast NVMe boot drives",
          "Dual HDMI 2.1 (8K) and 2.5GbE wired Ethernet",
          "Linux, Debian, and ROS2 ready",
        ],
        specs: {
          SoC: "Rockchip RK3588 (8-core, 6 TOPS NPU)",
          RAM: "16GB LPDDR5",
          Network: "2.5GbE + Wi-Fi 6E",
        },
        target_audience: "Edge AI engineers, robotics builders, and embedded Linux teams.",
        keywords: ["Orange Pi 5 Ultra", "RK3588 SBC", "Edge AI", "casesini"],
      },
      variants: [
        {
          sku: "CSN-EAI-OPI5U-16G",
          supplier_sku_id: "TB-SKU-OPI5U-16G",
          source_variant_name: "16GB 裸板标准版",
          name_th: "16GB บอร์ดเปล่า",
          name_en: "16GB Board Only",
          attributes: { ram: "16GB", kit: "Board Only" },
          source_price: 899,
          source_currency: "CNY",
          weight_g: 420,
          stock_status: "preorder",
        },
        {
          sku: "CSN-EAI-OPI5U-16G-CNC",
          supplier_sku_id: "TB-SKU-OPI5U-16G-CNC",
          source_variant_name: "16GB + CNC金属外壳套装",
          name_th: "16GB + เคส CNC",
          name_en: "16GB + CNC Case Bundle",
          attributes: { ram: "16GB", kit: "CNC Bundle" },
          source_price: 1199,
          source_currency: "CNY",
          weight_g: 760,
          override_thb: 12990,
          stock_status: "preorder",
        },
      ],
      images: ["/api/media/products/sample-hero.png"],
      preorder: { eta_min_days: 7, eta_max_days: 15 },
    };

    it("creates a draft product, deduplicates identical source.url, and hides drafts from public catalog", async () => {
      const created = await callTool(
        "admin",
        "catalog_create_draft_product",
        draftPayload
      );
      expect(created.isError).toBe(false);
      expect(created.data.is_duplicate).toBe(false);

      const product = created.data.product as {
        id: string;
        slug: string;
        status: string;
        variants: Array<{
          id: string;
          sku: string;
          price_thb: number;
          price_usd: number;
          est_margin_pct: number;
        }>;
      };
      expect(product.status).toBe("draft");
      expect(product.variants).toHaveLength(2);
      createdProductId = product.id;

      const autoVar = product.variants.find(
        (v) => v.sku === "CSN-EAI-OPI5U-16G"
      )!;
      const overrideVar = product.variants.find(
        (v) => v.sku === "CSN-EAI-OPI5U-16G-CNC"
      )!;
      autoVariantId = autoVar.id;
      overrideVariantId = overrideVar.id;
      initialAutoPriceThb = autoVar.price_thb;

      expect(autoVar.price_thb).toBeGreaterThan(5000);
      expect(autoVar.price_usd).toBeGreaterThan(100);
      expect(overrideVar.price_thb).toBe(12990);

      // Duplicate detection by source.url
      const dup = await callTool(
        "admin",
        "catalog_create_draft_product",
        { ...draftPayload, slug: "different-slug-same-url" }
      );
      expect(dup.isError).toBe(false);
      expect(dup.data.is_duplicate).toBe(true);
      expect(
        (dup.data.existing_product as { id: string }).id
      ).toBe(createdProductId);

      // Draft must NOT be visible in public store_search_catalog
      const pubSearch = await callTool("public", "store_search_catalog", {
        query: "Orange Pi",
      });
      expect(pubSearch.isError).toBe(false);
      expect(pubSearch.data.total).toBe(0);
    });

    it("updates FX rules and runs pricing_recalculate_batch (dry_run then apply respecting overrides)", async () => {
      const fxBefore = await callTool("admin", "pricing_get_fx_rules");
      expect(fxBefore.isError).toBe(false);
      expect(fxBefore.data.cny_to_thb).toBe(5.05);

      const fxUpd = await callTool("admin", "pricing_update_fx_rules", {
        cny_to_thb: 5.5,
      });
      expect(fxUpd.isError).toBe(false);
      expect((fxUpd.data.rules as { cny_to_thb: number }).cny_to_thb).toBe(5.5);

      // Dry run first
      const dry = await callTool("admin", "pricing_recalculate_batch", {
        product_ids: [createdProductId],
        dry_run: true,
        respect_overrides: true,
      });
      expect(dry.isError).toBe(false);
      expect(dry.data.applied).toBe(false);
      expect(dry.data.affected_variants).toBe(2);

      // Verify DB was NOT modified by dry_run
      const adminSearchBefore = await callTool("admin", "catalog_search_products", {
        source_url: sourceUrl,
      });
      const prodBefore = (
        adminSearchBefore.data.products as Array<{
          variants: Array<{ id: string; price_thb: number }>;
        }>
      )[0];
      const autoBefore = prodBefore.variants.find((v) => v.id === autoVariantId)!;
      expect(autoBefore.price_thb).toBe(initialAutoPriceThb);

      // Now apply with respect_overrides: true
      const applied = await callTool("admin", "pricing_recalculate_batch", {
        product_ids: [createdProductId],
        dry_run: false,
        respect_overrides: true,
      });
      expect(applied.isError).toBe(false);
      expect(applied.data.applied).toBe(true);

      const diffs = applied.data.diffs as Array<{
        variant_id: string;
        new_price_thb: number;
        override_thb_respected: boolean;
      }>;
      const autoDiff = diffs.find((d) => d.variant_id === autoVariantId)!;
      const overrideDiff = diffs.find((d) => d.variant_id === overrideVariantId)!;

      expect(autoDiff.new_price_thb).toBeGreaterThan(initialAutoPriceThb);
      expect(overrideDiff.new_price_thb).toBe(12990);
      expect(overrideDiff.override_thb_respected).toBe(true);
    });

    it("publishes the product and strictly hides private sourcing fields from public MCP tools", async () => {
      const pub = await callTool("admin", "catalog_publish_product", {
        product_id: createdProductId,
        action: "publish",
      });
      expect(pub.isError).toBe(false);
      expect(pub.data.status).toBe("published");

      const search = await callTool("public", "store_search_catalog", {
        category: "edge-ai",
      });
      expect(search.isError).toBe(false);
      expect(search.data.total).toBe(1);

      const detail = await callTool("public", "store_get_product", {
        slug: createdSlug,
      });
      expect(detail.isError).toBe(false);

      // Assert zero leakage of private sourcing / cost / margin keys anywhere in serialized payload
      const forbiddenTokens = [
        "source_url",
        "source_item_id",
        "source_endpoint_used",
        "source_price",
        "source_currency",
        "est_margin_pct",
        "supplier_sku_id",
        "source_variant_name",
        "998877665544",
        "TB-SKU-OPI5U-16G",
        "裸板标准版",
      ];

      for (const payload of [JSON.stringify(search.data), JSON.stringify(detail.data)]) {
        for (const secret of forbiddenTokens) {
          expect(payload).not.toContain(secret);
        }
      }

      const pubProduct = detail.data.product as {
        slug: string;
        preorder: { eta_min_days: number; eta_max_days: number };
        variants: Array<{ sku: string; price_thb: number; price_usd: number }>;
      };
      expect(pubProduct.slug).toBe(createdSlug);
      expect(pubProduct.preorder.eta_min_days).toBe(7);
      expect(pubProduct.preorder.eta_max_days).toBe(15);
      expect(pubProduct.variants).toHaveLength(2);
      expect(pubProduct.variants[0].price_thb).toBeGreaterThan(0);
      expect(pubProduct.variants[0].price_usd).toBeGreaterThan(0);

      // Test Mode B: pricing_list_sync_targets & pricing_sync_from_source (promo + wholesale tiers)
      const targets = await callTool("admin", "pricing_list_sync_targets", {
        slug: createdSlug,
      });
      expect(targets.isError).toBe(false);
      expect(targets.data.count).toBe(1);

      const syncTarget = (
        targets.data.targets as Array<{
          product_id: string;
          variants: Array<{ sku: string; supplier_sku_id: string }>;
        }>
      )[0];
      const syncSku = syncTarget.variants[0].sku;

      const syncRes = await callTool("admin", "pricing_sync_from_source", {
        product_id: syncTarget.product_id,
        dry_run: false,
        respect_overrides: false,
        variants: [
          {
            sku: syncSku,
            source_price: 750,
            source_regular_price: 999,
            source_promo_price: 750,
            source_currency: "CNY",
            tier_prices: [
              { min_qty: 5, unit_price: 699, currency: "CNY" },
              { min_qty: 20, unit_price: 649, currency: "CNY" },
            ],
          },
        ],
      });
      expect(syncRes.isError).toBe(false);
      const diff = (
        syncRes.data.diffs as Array<{
          promo_active: boolean;
          compare_at_thb: number | null;
          new_thb: number;
          wholesale_tiers_count: number;
        }>
      )[0];
      expect(diff.promo_active).toBe(true);
      expect(diff.compare_at_thb).toBeGreaterThan(diff.new_thb);
      expect(diff.wholesale_tiers_count).toBe(2);

      // Public get_product shows compare_at_thb but NEVER leaks source_url/source_promo_price
      const pubAfterSync = await callTool("public", "store_get_product", {
        slug: createdSlug,
      });
      expect(pubAfterSync.isError).toBe(false);
      const rawPub = JSON.stringify(pubAfterSync.data);
      expect(rawPub).not.toContain("source_url");
      expect(rawPub).not.toContain("source_promo_price");
      expect(rawPub).not.toContain("source_regular_price");
    });

    it("toggles auto_price_sync via catalog_update_product and Admin PATCH API", async () => {
      // Disable via MCP catalog_update_product
      const offRes = await callTool("admin", "catalog_update_product", {
        product_id: createdProductId,
        auto_price_sync: false,
      });
      expect(offRes.isError).toBe(false);
      expect(
        (offRes.data.product as { auto_price_sync: boolean }).auto_price_sync
      ).toBe(false);

      // Default pricing_list_sync_targets (no slug) excludes locked products
      const queueAfterOff = await callTool(
        "admin",
        "pricing_list_sync_targets",
        {}
      );
      expect(queueAfterOff.isError).toBe(false);
      const idsAfterOff = (
        queueAfterOff.data.targets as Array<{ product_id: string }>
      ).map((t) => t.product_id);
      expect(idsAfterOff).not.toContain(createdProductId);

      // Re-enable via Admin REST PATCH /api/admin/products/[id]
      const patchReq = new Request(
        `https://casesini.skillhall.art/api/admin/products/${createdProductId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ADMIN_TOKEN}`,
          },
          body: JSON.stringify({ auto_price_sync: true }),
        }
      );
      const patchRes = await adminProductPatch(patchReq, {
        params: Promise.resolve({ id: createdProductId }),
      });
      expect(patchRes.status).toBe(200);
      const patchBody = (await patchRes.json()) as {
        product: { auto_price_sync: boolean };
      };
      expect(patchBody.product.auto_price_sync).toBe(true);

      // Default pricing_list_sync_targets includes the product again
      const queueAfterOn = await callTool(
        "admin",
        "pricing_list_sync_targets",
        {}
      );
      expect(queueAfterOn.isError).toBe(false);
      const idsAfterOn = (
        queueAfterOn.data.targets as Array<{ product_id: string }>
      ).map((t) => t.product_id);
      expect(idsAfterOn).toContain(createdProductId);
    });
  });

  describe("Procurement Grouping, Batch Creation, Forward State Machine & Public Tracking", () => {
    let batchId = "";
    let expectedUnitSourcePrice = 0;
    const order1Id = "ord_test_ps_001";
    const order2Id = "ord_test_pp_002";
    const orderItem1Id = "oi_test_001";
    const orderItem2Id = "oi_test_002";

    beforeAll(async () => {
      const db = await ensureDbReady();
      const [prod] = await db.select().from(schema.products).limit(1);
      const [variant] = await db.select().from(schema.productVariants).limit(1);
      expectedUnitSourcePrice = Number(variant.source_price);
      const now = new Date();

      await db.insert(schema.orders).values([
        {
          id: order1Id,
          order_number: "CSN-202612-1001",
          customer_name: "Alice Somchai",
          customer_email: "alice@example.com",
          customer_phone: "089-123-5678",
          shipping_address: {
            line1: "42 Secret Condo Sukhumvit",
            district: "Watthana",
            province: "Bangkok",
            postal_code: "10110",
            country_code: "TH",
          },
          locale: "th",
          currency: "THB",
          subtotal: variant.price_thb,
          shipping_fee: "0",
          total_amount: variant.price_thb,
          payment_provider: "paysolutions",
          payment_status: "paid",
          payment_ref: "PS2026121001",
          gateway_transaction_id: "GW-PS-1001",
          preorder_consent_at: now,
          fulfillment_stage: "pending_procurement",
          created_at: now,
          updated_at: now,
        },
        {
          id: order2Id,
          order_number: "CSN-202612-1002",
          customer_name: "Bob Tanaka",
          customer_email: "bob@example.com",
          customer_phone: "+66819994321",
          shipping_address: {
            line1: "88 Silom Tower",
            district: "Bang Rak",
            province: "Bangkok",
            postal_code: "10500",
            country_code: "TH",
          },
          locale: "en",
          currency: "USD",
          subtotal: String(Number(variant.price_usd) * 2),
          shipping_fee: "0",
          total_amount: String(Number(variant.price_usd) * 2),
          payment_provider: "paypal",
          payment_status: "paid",
          payment_ref: "PP2026121002",
          gateway_transaction_id: "CAP-PP-1002",
          preorder_consent_at: now,
          fulfillment_stage: "pending_procurement",
          created_at: now,
          updated_at: now,
        },
      ]);

      await db.insert(schema.orderItems).values([
        {
          id: orderItem1Id,
          order_id: order1Id,
          product_id: prod.id,
          variant_id: variant.id,
          sku: variant.sku,
          supplier_sku_id: variant.supplier_sku_id,
          source_url: prod.source_url,
          source_variant_name: variant.source_variant_name,
          title_snapshot: "Orange Pi 5 Ultra — 16GB Board Only",
          qty: 1,
          unit_price: variant.price_thb,
          currency: "THB",
          source_price_snapshot: variant.source_price,
          source_currency_snapshot: variant.source_currency,
        },
        {
          id: orderItem2Id,
          order_id: order2Id,
          product_id: prod.id,
          variant_id: variant.id,
          sku: variant.sku,
          supplier_sku_id: variant.supplier_sku_id,
          source_url: prod.source_url,
          source_variant_name: variant.source_variant_name,
          title_snapshot: "Orange Pi 5 Ultra — 16GB Board Only",
          qty: 2,
          unit_price: variant.price_usd,
          currency: "USD",
          source_price_snapshot: variant.source_price,
          source_currency_snapshot: variant.source_currency,
        },
      ]);
    });

    it("groups pending procurement orders and creates a batch advancing them to ordered", async () => {
      const pending = await callTool("admin", "orders_list_pending_procurement");
      expect(pending.isError).toBe(false);
      expect(pending.data.total_orders).toBe(2);

      // Test updating per-item procurement PO & status via MCP
      const updProc = await callTool("admin", "procurement_update_item", {
        order_item_id: orderItem1Id,
        procurement_status: "bought",
        supplier_po_ref: "TB-PO-TEST-991",
        cn_tracking_number: "SF1234567890",
        actual_source_cost: 889,
        procurement_note: "Bought during promo",
      });
      expect(updProc.isError).toBe(false);
      expect(
        (updProc.data.item as { procurement_status: string; supplier_po_ref: string })
          .procurement_status
      ).toBe("bought");
      expect(
        (updProc.data.item as { supplier_po_ref: string }).supplier_po_ref
      ).toBe("TB-PO-TEST-991");

      const groups = pending.data.groups as Array<{
        qty_needed: number;
        order_item_ids: string[];
        est_source_total: number;
        source_currency: string;
      }>;
      expect(groups).toHaveLength(1);
      expect(groups[0].qty_needed).toBe(3);
      expect(groups[0].order_item_ids).toEqual(
        expect.arrayContaining([orderItem1Id, orderItem2Id])
      );
      expect(groups[0].est_source_total).toBe(expectedUnitSourcePrice * 3);
      expect(groups[0].source_currency).toBe("CNY");

      const batchRes = await callTool("admin", "preorder_create_batch", {
        batch_code: "CSN-CN-TEST-W01",
        supplier_po_refs: ["TB-PO-TEST-991"],
        warehouse_code: "GZ-WH01",
        eta_arrival_th: "2027-01-12",
        order_item_ids: groups[0].order_item_ids,
      });
      expect(batchRes.isError).toBe(false);
      const batch = batchRes.data.batch as { id: string; stage: string };
      expect(batch.stage).toBe("ordered");
      batchId = batch.id;
      expect(batchRes.data.attached_order_ids).toEqual(
        expect.arrayContaining([order1Id, order2Id])
      );
    });

    it("enforces strict forward stage machine through shipped and never fails on missing PayPal credentials", async () => {
      for (const stage of ["china_warehouse", "in_transit", "arrived_th"] as const) {
        const adv = await callTool("admin", "preorder_advance_stage", {
          batch_id: batchId,
          next_stage: stage,
        });
        expect(adv.isError).toBe(false);
        expect(adv.data.next_stage).toBe(stage);
      }

      // Backward transition MUST be rejected
      const backward = await callTool("admin", "preorder_advance_stage", {
        batch_id: batchId,
        next_stage: "in_transit",
      });
      expect(backward.isError).toBe(true);

      // Same-stage transition MUST be rejected
      const sameStage = await callTool("admin", "preorder_advance_stage", {
        order_id: order1Id,
        next_stage: "arrived_th",
      });
      expect(sameStage.isError).toBe(true);

      // Final stage: shipped with tracking number & carrier
      const shipped = await callTool("admin", "preorder_advance_stage", {
        batch_id: batchId,
        next_stage: "shipped",
        tracking_number: "TH9988776655",
        carrier: "FLASH",
        note_th: "ส่งพัสดุ Flash Express เรียบร้อย",
        note_en: "Dispatched via Flash Express.",
      });
      expect(shipped.isError).toBe(false);
      expect(shipped.data.next_stage).toBe("shipped");

      const status = await callTool("admin", "orders_get_status", {
        order_number: "CSN-202612-1001",
      });
      expect(status.isError).toBe(false);
      const orderObj = status.data.order as {
        fulfillment_stage: string;
        tracking_number: string;
        carrier: string;
      };
      expect(orderObj.fulfillment_stage).toBe("shipped");
      expect(orderObj.tracking_number).toBe("TH9988776655");
      expect(orderObj.carrier).toBe("FLASH");
      expect((status.data.timeline as unknown[]).length).toBe(5);
    });

    it("verifies contact on public store_track_preorder and strips PII/supplier data", async () => {
      // Wrong email & wrong phone last 4 rejected
      const wrongEmail = await callTool("public", "store_track_preorder", {
        order_number: "CSN-202612-1001",
        contact: "intruder@example.com",
      });
      expect(wrongEmail.isError).toBe(true);

      const wrongDigits = await callTool("public", "store_track_preorder", {
        order_number: "CSN-202612-1001",
        contact: "0000",
      });
      expect(wrongDigits.isError).toBe(true);

      // Succeeds with case-insensitive exact email
      const byEmail = await callTool("public", "store_track_preorder", {
        order_number: "CSN-202612-1001",
        contact: "ALICE@EXAMPLE.COM",
      });
      expect(byEmail.isError).toBe(false);
      expect(byEmail.data.fulfillment_stage).toBe("shipped");
      expect(byEmail.data.tracking_number).toBe("TH9988776655");
      expect(byEmail.data.carrier).toBe("FLASH");
      expect((byEmail.data.stages as unknown[]).length).toBe(6);

      // Succeeds with last 4 digits of phone
      const byPhoneLast4 = await callTool("public", "store_track_preorder", {
        order_number: "CSN-202612-1001",
        contact: "5678",
      });
      expect(byPhoneLast4.isError).toBe(false);
      expect(byPhoneLast4.data.order_number).toBe("CSN-202612-1001");

      // Ensure zero PII or supplier secret leakage
      const rawPublic = JSON.stringify(byPhoneLast4.data);
      for (const secret of [
        "alice@example.com",
        "089-123-5678",
        "Secret Condo",
        "Alice Somchai",
        "TB-PO-TEST-991",
        "998877665544",
      ]) {
        expect(rawPublic).not.toContain(secret);
      }
    });
  });
});
