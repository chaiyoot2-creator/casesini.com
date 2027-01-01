import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite://memory";
process.env.SEED_DEMO_DATA = "true";
process.env.NEXT_PUBLIC_SITE_URL = "https://casesini.skillhall.art";

import { closeDb, ensureDbReady } from "@/db";
import type { ProductLocalizedContent } from "@/db/schema";
import type { PublicProduct } from "@/components/types";
import {
  extractPrioritizedTopSpecs,
  matchesHardwareFilter,
  resolveProductBenchmarks,
} from "@/lib/benchmarks";
import {
  buildDynamicModelFit,
  evaluateVariantSnapshot,
  lookupCpuReference,
  parseVariantMemoryStorage,
} from "@/lib/cpu-reference";
import { buildProductSchema, serializeJsonLd } from "@/lib/seo/schema";
import { GET as getLlmsFullTxt } from "@/app/llms-full.txt/route";
import { POST as adminPost } from "@/app/api/mcp/route";
import { POST as publicPost } from "@/app/api/mcp/public/route";
import thMessages from "../messages/th.json";
import enMessages from "../messages/en.json";

const FORBIDDEN_INTERNAL_STRINGS = [
  "taobao.com",
  "tmall.com",
  "alibaba.com",
  "1688.com",
  "source_price",
  "hand_carry_air",
  "carrier_person",
  "flight_or_round",
  "est_margin_pct",
];

function collectLeafKeys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
    return [prefix];
  }
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    keys.push(...collectLeafKeys(v, next));
  }
  return keys.sort();
}

describe("Compute & AI Hardware Benchmarks (Phases 1–3)", () => {
  const ADMIN_TOKEN = "bench-test-token";

  beforeAll(async () => {
    process.env.CASESINI_MCP_ADMIN_TOKEN = ADMIN_TOKEN;
    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("hydrates structured benchmarks, model fit, and CPU tiers from EN and TH specs", () => {
    const enContent: ProductLocalizedContent = {
      title: "Demo Local AI Box",
      meta_title: "Demo Local AI Box",
      meta_description: "Demo desc",
      intro: "Intro",
      bullets: [],
      target_audience: "Devs",
      keywords: [],
      specs: {
        "AI Compute":
          "50 TOPS NPU + 40 TOPS iGPU = 90 TOPS · Qwen3.5-35B up to 23.86 tok/s [Manufacturer]",
        "Memory Bandwidth":
          "Dual-Ch DDR5 SO-DIMM up to 128GB (5600–7200 MT/s · ~89.6–115 GB/s · Upgradeable)",
        "LLM Model Fit":
          "7B–8B: Optimal (fast offline) | 12B–14B: Good (coding) | 32B: Good (up to 23.86 tok/s) | 70B: Tight (needs 128GB RAM)",
        "CPU Benchmark":
          "Core Ultra 7 356H: Cinebench R23 ~2,010–2,110 SC / ~18,100–20,700 MC [Chip Ref]; Core Ultra 5 336H: ~1,800–1,950 SC / ~13,300–14,500 MC [Chip Ref]",
        "Storage Speed": "Dual M.2 PCIe 5.0 NVMe (up to 14,000 MB/s class) [Manufacturer]",
        "Thermal & Power": "65–70W Balanced / 45W Quiet · Dual Heatpipes [Manufacturer]",
        "Reliability / 24-7": "Intel vPro · Tool-Free Slide-Out Chassis · Dual 10GbE SFP+",
        "Local AI Stack": "100% Offline Ready · Ollama, LM Studio, llama.cpp",
        "CPU Tier Guide":
          "Core Ultra 5 336H (12C · 45–65W · ~13,900 R23) — Enterprise vPro | Core Ultra 7 356H (16C · 65–70W · ~19,400 R23) — Heavy 32B–70B Local LLM",
      },
    };

    const resolvedEn = resolveProductBenchmarks(enContent, "local-ai", "en");
    expect(resolvedEn.benchmarks.length).toBeGreaterThanOrEqual(4);
    expect(resolvedEn.benchmarks.some((b) => b.source_type === "manufacturer")).toBe(true);
    expect(resolvedEn.benchmarks.some((b) => b.source_type === "chip_reference")).toBe(true);
    expect(resolvedEn.aiProfile?.npu_tops).toBe("50 TOPS");
    expect(resolvedEn.aiProfile?.igpu_tops).toBe("40 TOPS");
    expect(resolvedEn.aiProfile?.total_tops).toBe("90 TOPS");
    expect(resolvedEn.aiProfile?.max_ram_gb).toBe(128);
    expect(resolvedEn.aiProfile?.ram_upgradeable).toBe(true);
    expect(resolvedEn.aiProfile?.memory_bandwidth_gbs).toContain("GB/s");
    expect(resolvedEn.aiProfile?.offline_ready).toBe(true);
    expect(resolvedEn.aiProfile?.model_fit).toHaveLength(4);
    expect(resolvedEn.aiProfile?.model_fit?.[2].est_speed).toBe("up to 23.86 tok/s");
    expect(resolvedEn.aiProfile?.cpu_tiers).toHaveLength(2);
    expect(resolvedEn.aiProfile?.cpu_tiers?.[1].score_pct).toBe(100);

    const thContent: ProductLocalizedContent = {
      ...enContent,
      specs: {
        "พลังประมวลผล AI": "55 TOPS XDNA 2 NPU · รวมสูงสุด 86 Total Platform TOPS [อ้างอิงชิป]",
        แบนด์วิดท์หน่วยความจำ: "32GB Onboard LPDDR5X (ฝังบอร์ด, ~120–136.5 GB/s · อัปเกรดไม่ได้)",
        "ขนาดโมเดล LLM ที่รองรับ":
          "7B–8B: ลื่นมาก (เร็ว) | 12B–14B: ใช้งานได้ดี | 32B: ตึง | 70B: ไม่แนะนำ",
        "ซอฟต์แวร์ Local AI": "ออฟไลน์ 100% · Ollama, LM Studio",
      },
    };
    const resolvedTh = resolveProductBenchmarks(thContent, "local-ai", "th");
    expect(resolvedTh.aiProfile?.ram_upgradeable).toBe(false);
    expect(resolvedTh.aiProfile?.offline_ready).toBe(true);
    expect(resolvedTh.aiProfile?.model_fit?.map((m) => m.rating)).toEqual([
      "optimal",
      "good",
      "tight",
      "not_recommended",
    ]);
  });

  it("prefers explicit structured benchmarks & ai_profile over spec fallback", () => {
    const content: ProductLocalizedContent = {
      title: "Explicit Bench",
      meta_title: "Explicit",
      meta_description: "Desc",
      intro: "Intro",
      bullets: [],
      specs: { "AI Compute": "Should not override" },
      target_audience: "Labs",
      keywords: [],
      benchmarks: [
        {
          category: "ai",
          metric: "Llama-3.1-8B",
          value: "42 tok/s",
          source_type: "lab_tested",
        },
      ],
      ai_profile: {
        profile_type: "local-ai",
        npu_tops: "67 TOPS",
        max_ram_gb: 64,
        ram_upgradeable: true,
      },
    };
    const resolved = resolveProductBenchmarks(content, "local-ai", "en");
    expect(resolved.benchmarks).toHaveLength(1);
    expect(resolved.benchmarks[0].source_type).toBe("lab_tested");
    expect(resolved.aiProfile?.npu_tops).toBe("67 TOPS");
  });

  it("prioritizes decisive specs per category on ProductCard", () => {
    const specs = {
      Cooling: "Active Fan",
      Included: "Adapter",
      "Brand / Model": "X1",
      "AI Compute": "50 TOPS NPU [Manufacturer]",
      Memory: "128GB DDR5",
      Networking: "Dual 10GbE SFP+",
      "Operating Temp": "-10°C to 65°C",
      "Serial & USB": "2× COM RS232/485",
    };

    const localAiTop = extractPrioritizedTopSpecs(specs, "local-ai", 3);
    expect(localAiTop[0]).toContain("50 TOPS NPU");
    expect(localAiTop[1]).toContain("128GB DDR5");
    expect(localAiTop[2]).toContain("Dual 10GbE SFP+");

    const edgeAiTop = extractPrioritizedTopSpecs(specs, "edge-ai", 3);
    expect(edgeAiTop[0]).toContain("-10°C to 65°C");
    expect(edgeAiTop[1]).toContain("Active Fan");
    expect(edgeAiTop[2]).toContain("50 TOPS NPU");

    const caseTop = extractPrioritizedTopSpecs(specs, "phone-cases", 3);
    expect(caseTop[0]).toBe("Active Fan");
  });

  it("matches all 5 hardware quick-filter pills accurately", () => {
    const mkProd = (
      category: PublicProduct["category"],
      specs: Record<string, string>,
      variantName = "Standard"
    ): PublicProduct => ({
      id: "p1",
      slug: "p1",
      category,
      eta_min_days: 7,
      eta_max_days: 15,
      th_content: {
        title: "Test",
        meta_title: "Test",
        meta_description: "Desc",
        intro: "Intro",
        bullets: [],
        specs,
        target_audience: "",
        keywords: [],
      },
      en_content: {
        title: "Test",
        meta_title: "Test",
        meta_description: "Desc",
        intro: "Intro",
        bullets: [],
        specs,
        target_audience: "",
        keywords: [],
      },
      images: [],
      created_at: new Date().toISOString(),
      variants: [
        {
          id: "v1",
          sku: "SKU-1",
          name_th: variantName,
          name_en: variantName,
          attributes: {},
          moq: 1,
          tier_prices: null,
          weight_g: 500,
          weight_estimated: false,
          stock_status: "preorder",
          hosted_image_url: null,
          price_thb: 10000,
          price_usd: 300,
          sort_order: 1,
        },
      ],
    });

    const pLocal = mkProd("local-ai", {
      "AI Compute": "50 TOPS NPU",
      Networking: "Dual 10GbE SFP+",
      "eGPU / Expansion": "OCuLink 64Gbps",
    }, "Barebone");
    const pEdge = mkProd("edge-ai", {
      Cooling: "Fanless Aluminum",
      Networking: "Dual 2.5GbE",
    });

    expect(matchesHardwareFilter(pLocal, "local-llm")).toBe(true);
    expect(matchesHardwareFilter(pLocal, "multi-gig-lan")).toBe(true);
    expect(matchesHardwareFilter(pLocal, "oculink-egpu")).toBe(true);
    expect(matchesHardwareFilter(pLocal, "barebone")).toBe(true);
    expect(matchesHardwareFilter(pLocal, "fanless-24-7")).toBe(false);

    expect(matchesHardwareFilter(pEdge, "fanless-24-7")).toBe(true);
    expect(matchesHardwareFilter(pEdge, "multi-gig-lan")).toBe(true);
    expect(matchesHardwareFilter(pEdge, "barebone")).toBe(false);
  });

  it("emits Product JSON-LD additionalProperty and /llms-full.txt benchmarks with ZERO leaks", async () => {
    const prod: PublicProduct = {
      id: "prod_jsonld",
      slug: "demo-local-ai-rig",
      category: "local-ai",
      eta_min_days: 7,
      eta_max_days: 15,
      th_content: {
        title: "Demo AI",
        meta_title: "Demo AI",
        meta_description: "Demo",
        intro: "Demo",
        bullets: [],
        specs: { "AI Compute": "55 TOPS NPU [Chip Ref]" },
        target_audience: "Devs",
        keywords: [],
      },
      en_content: {
        title: "Demo AI",
        meta_title: "Demo AI",
        meta_description: "Demo",
        intro: "Demo",
        bullets: [],
        specs: { "AI Compute": "55 TOPS NPU [Chip Ref]" },
        target_audience: "Devs",
        keywords: [],
        benchmarks: [
          {
            category: "cpu",
            metric: "Cinebench R23",
            value: "~2,050 SC / ~22,500 MC",
            source_type: "chip_reference",
          },
        ],
        ai_profile: {
          profile_type: "local-ai",
          total_tops: "86 TOPS",
          memory_bandwidth_gbs: "~136.5 GB/s",
          max_ram_gb: 32,
          ram_upgradeable: false,
          model_fit: [{ model_tier: "12B–14B (Q4)", rating: "optimal" }],
        },
      },
      images: [],
      created_at: new Date().toISOString(),
      variants: [
        {
          id: "v1",
          sku: "DEMO-1",
          name_th: "32GB",
          name_en: "32GB",
          attributes: {},
          moq: 1,
          tier_prices: null,
          weight_g: 1000,
          weight_estimated: false,
          stock_status: "preorder",
          hosted_image_url: null,
          price_thb: 29990,
          price_usd: 890,
          sort_order: 1,
        },
      ],
    };

    const schemaObj = buildProductSchema(
      "https://casesini.skillhall.art",
      "en",
      prod
    );
    const json = serializeJsonLd(schemaObj);
    expect(json).toContain("additionalProperty");
    expect(json).toContain("86 TOPS");
    expect(json).toContain("~136.5 GB/s");
    expect(json).toContain("Cinebench R23");
    for (const bad of FORBIDDEN_INTERNAL_STRINGS) {
      expect(json.toLowerCase()).not.toContain(bad);
    }

    const llmsRes = await getLlmsFullTxt();
    const llmsText = await llmsRes.text();
    for (const bad of FORBIDDEN_INTERNAL_STRINGS) {
      expect(llmsText.toLowerCase()).not.toContain(bad);
    }
  });

  it("MCP create -> update -> publish -> public get preserves benchmarks and ai_profile", async () => {
    const callAdmin = async (name: string, args: Record<string, unknown>) => {
      const req = new Request("https://casesini.skillhall.art/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${ADMIN_TOKEN}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
      const res = await adminPost(req);
      const rpc = await res.json();
      return JSON.parse(rpc.result.content[0].text);
    };

    const created = await callAdmin("catalog_create_draft_product", {
      source: {
        platform: "manual",
        url: "https://internal.casesini.test/bench-demo-1",
      },
      slug: "mcp-bench-verify-node",
      category: "local-ai",
      th: {
        title: "โหนดทดสอบ Benchmark",
        meta_title: "โหนดทดสอบ Benchmark",
        meta_description: "รายละเอียดสำหรับทดสอบโครงสร้างข้อมูล Benchmark บน CASESINI",
        intro: "ทดสอบ",
        bullets: ["NPU 50 TOPS"],
        specs: { "AI Compute": "50 TOPS NPU [Manufacturer]" },
        target_audience: "นักพัฒนา",
        keywords: ["local ai"],
        benchmarks: [
          {
            category: "ai",
            metric: "Qwen3-14B",
            value: "32 tok/s",
            source_type: "manufacturer",
          },
        ],
        ai_profile: {
          profile_type: "local-ai",
          npu_tops: "50 TOPS",
          max_ram_gb: 64,
          ram_upgradeable: true,
        },
      },
      en: {
        title: "Benchmark Test Node",
        meta_title: "Benchmark Test Node",
        meta_description: "Verification node for CASESINI benchmark schema and MCP pipeline",
        intro: "Test",
        bullets: ["50 TOPS NPU"],
        specs: { "AI Compute": "50 TOPS NPU [Manufacturer]" },
        target_audience: "Developers",
        keywords: ["local ai"],
        benchmarks: [
          {
            category: "ai",
            metric: "Qwen3-14B",
            value: "32 tok/s",
            source_type: "manufacturer",
          },
        ],
        ai_profile: {
          profile_type: "local-ai",
          npu_tops: "50 TOPS",
          max_ram_gb: 64,
          ram_upgradeable: true,
        },
      },
      variants: [
        {
          sku: "BENCH-TEST-64G",
          name_th: "64GB + 1TB",
          name_en: "64GB + 1TB",
          source_price: 2000,
          source_currency: "CNY",
        },
      ],
    });

    const prodId = created.product.id as string;
    expect(created.product.th.benchmarks[0].value).toBe("32 tok/s");
    expect(created.product.en.ai_profile.npu_tops).toBe("50 TOPS");

    await callAdmin("catalog_publish_product", {
      product_id: prodId,
      action: "publish",
    });

    const pubReq = new Request("https://casesini.skillhall.art/api/mcp/public", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "store_get_product",
          arguments: { slug: "mcp-bench-verify-node" },
        },
      }),
    });
    const pubRes = await publicPost(pubReq);
    const pubRpc = await pubRes.json();
    const pubData = JSON.parse(pubRpc.result.content[0].text);
    expect(pubData.product.en.benchmarks[0].value).toBe("32 tok/s");
    expect(pubData.product.en.ai_profile.max_ram_gb).toBe(64);
    expect(pubData.product.th.ai_profile.ram_upgradeable).toBe(true);
    for (const bad of FORBIDDEN_INTERNAL_STRINGS) {
      expect(JSON.stringify(pubData).toLowerCase()).not.toContain(bad);
    }

    const llmsRes = await getLlmsFullTxt();
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain("Benchmarks & AI Readiness:");
    expect(llmsText).toContain("Qwen3-14B: 32 tok/s [Manufacturer]");
  });

  it("keeps messages/th.json and messages/en.json key sets strictly symmetric", () => {
    const thKeys = collectLeafKeys(thMessages);
    const enKeys = collectLeafKeys(enMessages);
    expect(thKeys).toEqual(enKeys);
  });

  it("looks up CPU references accurately without prefix collisions", () => {
    expect(lookupCpuReference("Intel N100 (4C)")?.id).toBe("n100");
    expect(lookupCpuReference("Intel N150")?.id).toBe("n150");
    expect(lookupCpuReference("Core i7-10700T (8C/16T)")?.id).toBe("i7-10700t");
    expect(lookupCpuReference("Core i7-7700 (4C/8T)")?.id).toBe("i7-7700");
    expect(lookupCpuReference("Core Ultra 7 356H (16C, 50 TOPS)")?.npuTops).toBe("50 TOPS");
    expect(lookupCpuReference("Ryzen AI 9 HX 470 (12C/24T, 5.2GHz)")?.npuTops).toBe("55 TOPS");
    expect(lookupCpuReference("Intel N2840")?.passMarkNum).toBe(580);
    expect(lookupCpuReference("Unknown Z9999")).toBeNull();
  });

  it("parses Barebone, RAM-only, 0GB+SSD, and RAM+SSD variant configurations", () => {
    expect(
      parseVariantMemoryStorage({
        attributes: { config: "Barebone (No RAM/SSD)" },
        name_en: "M10 · Barebone",
        name_th: "M10 · Barebone",
      })
    ).toMatchObject({ isBarebone: true, ramGb: 0, hasNoSsd: true });

    expect(
      parseVariantMemoryStorage({
        attributes: { config: "0GB + 1TB SSD" },
        name_en: "Ultra 5 · 0GB + 1TB SSD",
        name_th: "Ultra 5 · 0GB + 1TB SSD",
      })
    ).toMatchObject({ isBarebone: true, ramGb: 0, hasNoSsd: false, ssdGb: 1024 });

    expect(
      parseVariantMemoryStorage({
        attributes: { config: "32GB RAM · No SSD" },
        name_en: "WORK 470 · 32GB (No SSD)",
        name_th: "WORK 470 · 32GB (ไม่รวม SSD)",
      })
    ).toMatchObject({ isBarebone: false, ramGb: 32, hasNoSsd: true });

    expect(
      parseVariantMemoryStorage({
        attributes: { config: "64GB + 2TB" },
        name_en: "Ultra 7 · 64GB + 2TB",
        name_th: "Ultra 7 · 64GB + 2TB",
      })
    ).toMatchObject({ isBarebone: false, ramGb: 64, ssdGb: 2048, ssdLabel: "2TB SSD" });
  });

  it("recomputes dynamic LLM model fit and multi-CPU tier highlights per selected variant", () => {
    const fit16 = buildDynamicModelFit({ ramGb: 16, locale: "en" });
    expect(fit16.bareboneRamNote).toBeNull();
    expect(fit16.items.find((i) => i.model_tier.startsWith("7B"))?.rating).toBe("good");
    expect(fit16.items.find((i) => i.model_tier.startsWith("32B"))?.rating).toBe("not_recommended");

    const fit64 = buildDynamicModelFit({ ramGb: 64, isMs03Speed: true, locale: "en" });
    expect(fit64.items.find((i) => i.model_tier.startsWith("32B"))?.est_speed).toBe("up to 23.86 tok/s");

    const fitBB = buildDynamicModelFit({ ramGb: 0, maxRamGb: 128, locale: "th" });
    expect(fitBB.bareboneRamNote).toContain("128GB");

    const multiProd: PublicProduct = {
      id: "prod_multi",
      slug: "jiuhua-ipc107-test",
      category: "edge-ai",
      eta_min_days: 7,
      eta_max_days: 15,
      th_content: {
        title: "JiuHua",
        meta_title: "JiuHua",
        meta_description: "JiuHua",
        intro: "JiuHua",
        bullets: [],
        specs: {},
        target_audience: "",
        keywords: [],
      },
      en_content: {
        title: "JiuHua",
        meta_title: "JiuHua",
        meta_description: "JiuHua",
        intro: "JiuHua",
        bullets: [],
        specs: {},
        target_audience: "",
        keywords: [],
      },
      images: [],
      created_at: new Date().toISOString(),
      variants: [
        {
          id: "v_n2840",
          sku: "JH-N2840",
          name_th: "IPC100 · N2840",
          name_en: "IPC100 · N2840",
          attributes: { edition: "IPC100/118 Entry", cpu: "Intel N2840", config: "N2840 Barebone" },
          moq: 1,
          tier_prices: null,
          weight_g: 1200,
          weight_estimated: true,
          stock_status: "preorder",
          hosted_image_url: null,
          price_thb: 2690,
          price_usd: 76,
          sort_order: 1,
        },
        {
          id: "v_n100",
          sku: "JH-N100",
          name_th: "IPC118 · N100",
          name_en: "IPC118 · N100",
          attributes: { edition: "IPC100/118 Entry", cpu: "Intel N100 (4C)", config: "N100 Barebone" },
          moq: 1,
          tier_prices: null,
          weight_g: 1200,
          weight_estimated: true,
          stock_status: "preorder",
          hosted_image_url: null,
          price_thb: 9890,
          price_usd: 280,
          sort_order: 2,
        },
      ],
    };

    const snapN100 = evaluateVariantSnapshot(multiProd, multiProd.variants[1], "th");
    expect(snapN100.cpuRef?.id).toBe("n100");
    expect(snapN100.variantCpuTiers).toHaveLength(2);
    expect(snapN100.variantCpuTiers.find((r) => r.id === "n100")?.isSelected).toBe(true);
    expect(snapN100.variantCpuTiers.find((r) => r.id === "n100")?.score_pct).toBe(100);
    expect(snapN100.compactSummaryLine).toContain("R23 ~2,400–2,900");
  });
});
