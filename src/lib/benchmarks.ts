import type {
  BenchmarkCategory,
  BenchmarkSourceType,
  ModelFitRating,
  ProductAiProfile,
  ProductBenchmarkItem,
  ProductCategory,
  ProductCpuTierItem,
  ProductLocalizedContent,
  ProductModelFitItem,
} from "@/db/schema";
import type { PublicProduct } from "@/components/types";

export const COMPUTE_CATEGORIES: ReadonlySet<ProductCategory> = new Set([
  "mini-pc",
  "edge-ai",
  "local-ai",
  "lab-outlet",
]);

export type HardwareQuickFilterId =
  | "local-llm"
  | "multi-gig-lan"
  | "fanless-24-7"
  | "oculink-egpu"
  | "barebone";

export interface HardwareQuickFilterDef {
  id: HardwareQuickFilterId;
  labelKey:
    | "filterLocalLlm"
    | "filterMultiGig"
    | "filterFanless"
    | "filterOculink"
    | "filterBarebone";
}

export const HARDWARE_QUICK_FILTERS: readonly HardwareQuickFilterDef[] = [
  { id: "local-llm", labelKey: "filterLocalLlm" },
  { id: "multi-gig-lan", labelKey: "filterMultiGig" },
  { id: "fanless-24-7", labelKey: "filterFanless" },
  { id: "oculink-egpu", labelKey: "filterOculink" },
  { id: "barebone", labelKey: "filterBarebone" },
];

export interface ResolvedProductBenchmarks {
  benchmarks: ProductBenchmarkItem[];
  aiProfile: ProductAiProfile | null;
}

function findSpecValue(
  specs: Record<string, string> | undefined,
  candidates: readonly string[]
): string | null {
  if (!specs) return null;
  const entries = Object.entries(specs);
  for (const key of candidates) {
    const keyLower = key.toLowerCase();
    for (const [k, v] of entries) {
      if (k.trim().toLowerCase() === keyLower && typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
  }
  return null;
}

function detectSourceType(text: string): BenchmarkSourceType {
  const lower = text.toLowerCase();
  if (
    lower.includes("[lab tested]") ||
    lower.includes("[lab_tested]") ||
    lower.includes("[ทดสอบจริง]")
  ) {
    return "lab_tested";
  }
  if (
    lower.includes("[manufacturer]") ||
    lower.includes("[ผู้ผลิต]")
  ) {
    return "manufacturer";
  }
  return "chip_reference";
}

function stripSourceTags(text: string): string {
  return text
    .replace(
      /\s*\[(?:lab tested|lab_tested|manufacturer|chip ref|chip reference|ทดสอบจริง|ผู้ผลิต|อ้างอิงชิป)\]\s*/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

function parseRating(raw: string): ModelFitRating {
  const lower = raw.trim().toLowerCase();
  if (
    lower.includes("not recommended") ||
    lower.includes("not_recommended") ||
    lower.includes("ไม่แนะนำ")
  ) {
    return "not_recommended";
  }
  if (
    lower.includes("optimal") ||
    lower.includes("ลื่นมาก") ||
    lower.includes("ดีเยี่ยม")
  ) {
    return "optimal";
  }
  if (lower.includes("tight") || lower.includes("ตึง")) {
    return "tight";
  }
  return "good";
}

function parseModelFit(raw: string): ProductModelFitItem[] {
  const items: ProductModelFitItem[] = [];
  const parts = raw
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    if (colonIdx === -1) continue;
    const modelTier = part.slice(0, colonIdx).trim();
    const rest = part.slice(colonIdx + 1).trim();
    if (!modelTier || !rest) continue;

    const parenMatch = rest.match(/^([^(]+?)(?:\(([^)]+)\))?\s*$/);
    const ratingLabel = (parenMatch?.[1] ?? rest).trim();
    const noteRaw = parenMatch?.[2]?.trim();

    let estSpeed: string | undefined;
    const note: string | undefined = noteRaw;
    if (noteRaw && /tok\/s/i.test(noteRaw)) {
      const speedMatch = noteRaw.match(/(?:up to\s*|~)?\d+(?:[–-]\d+)?(?:\.\d+)?\s*tok\/s/i);
      if (speedMatch) {
        estSpeed = speedMatch[0].trim();
      }
    }

    items.push({
      model_tier: modelTier,
      rating: parseRating(ratingLabel),
      ...(estSpeed ? { est_speed: estSpeed } : {}),
      ...(note ? { note } : {}),
    });
  }

  return items;
}

function parseNumericScore(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, "");
  const rangeMatch = cleaned.match(/(\d{3,6})\s*[–-]\s*(\d{3,6})/);
  if (rangeMatch) {
    return (Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2;
  }
  const singleMatch = cleaned.match(/(\d{3,6})/);
  return singleMatch ? Number(singleMatch[1]) : null;
}

function parseCpuTiers(raw: string): ProductCpuTierItem[] {
  const parsed: Array<Omit<ProductCpuTierItem, "score_pct"> & { numericScore: number }> = [];
  const parts = raw
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    // Pattern: "CPU Name (6W · ~2,650 R23) — Best workload"
    const dashSplit = part.split(/\s+[—–-]\s+/);
    const head = dashSplit[0]?.trim() ?? part;
    const bestFor = dashSplit.slice(1).join(" — ").trim();
    const parenMatch = head.match(/^(.+?)\s*\(([^)]+)\)\s*$/);

    const cpu = (parenMatch?.[1] ?? head).trim();
    const meta = (parenMatch?.[2] ?? "").trim();
    if (!cpu) continue;

    const metaTokens = meta
      .split(/·|,(?!\d)/)
      .map((t) => t.trim())
      .filter(Boolean);
    const tdp =
      metaTokens.find((t) => /\d+\s*W\b/i.test(t)) ??
      metaTokens[0] ??
      "—";
    const r23Token = metaTokens.find((t) => /R23|CB|MC|pts/i.test(t));
    const numericScore = parseNumericScore(r23Token) ?? 0;

    parsed.push({
      cpu,
      tdp,
      ...(r23Token ? { r23_multi: r23Token } : {}),
      best_for: bestFor || meta,
      numericScore,
    });
  }

  if (parsed.length === 0) return [];
  const maxScore = Math.max(...parsed.map((p) => p.numericScore), 1);

  return parsed.map(({ numericScore, ...rest }) => ({
    ...rest,
    score_pct:
      numericScore > 0
        ? Math.max(15, Math.min(100, Math.round((numericScore / maxScore) * 100)))
        : 50,
  }));
}

function parseBenchmarkItemsFromSpec(
  raw: string,
  category: BenchmarkCategory,
  defaultMetric: string,
  defaultTool?: string
): ProductBenchmarkItem[] {
  const segments = raw
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return [];

  return segments.map((seg) => {
    const source_type = detectSourceType(seg);
    const cleaned = stripSourceTags(seg);
    const colonIdx = cleaned.indexOf(":");
    if (colonIdx > 0 && colonIdx <= 48) {
      const metric = cleaned.slice(0, colonIdx).trim();
      const value = cleaned.slice(colonIdx + 1).trim();
      return {
        category,
        metric,
        value,
        ...(defaultTool ? { tool: defaultTool } : {}),
        source_type,
      };
    }
    return {
      category,
      metric: defaultMetric,
      value: cleaned,
      ...(defaultTool ? { tool: defaultTool } : {}),
      source_type,
    };
  });
}

function deriveProfileType(
  category: ProductCategory,
  specs: Record<string, string>
): ProductAiProfile["profile_type"] {
  if (category === "local-ai") return "local-ai";
  if (category === "edge-ai") return "edge-ai";
  const allText = Object.values(specs).join(" ").toLowerCase();
  if (allText.includes("oculink") || allText.includes("workstation") || allText.includes("egpu")) {
    return "local-pc";
  }
  return "mini-pc";
}

function hydrateFromSpecs(
  specs: Record<string, string> | undefined,
  category: ProductCategory,
  locale: "th" | "en"
): ResolvedProductBenchmarks {
  if (!specs || !COMPUTE_CATEGORIES.has(category)) {
    return { benchmarks: [], aiProfile: null };
  }

  const aiSpec = findSpecValue(specs, ["AI Compute", "พลังประมวลผล AI"]);
  const memBwSpec = findSpecValue(specs, [
    "Memory Bandwidth",
    "แบนด์วิดท์หน่วยความจำ",
  ]);
  const llmFitSpec = findSpecValue(specs, [
    "LLM Model Fit",
    "ขนาดโมเดล LLM ที่รองรับ",
  ]);
  const cpuBenchSpec = findSpecValue(specs, [
    "CPU Benchmark",
    "ผลทดสอบ CPU (อ้างอิงชิป)",
    "ผลทดสอบ CPU",
  ]);
  const storageSpeedSpec = findSpecValue(specs, [
    "Storage Speed",
    "ความเร็วสตอเรจ",
  ]);
  const thermalPowerSpec = findSpecValue(specs, [
    "Thermal & Power",
    "การระบายความร้อนและกำลังไฟ",
    "Cooling & Noise",
    "Cooling & TDP",
    "Operating Temp",
  ]);
  const reliabilitySpec = findSpecValue(specs, [
    "Reliability / 24-7",
    "ความทนทาน 24/7",
  ]);
  const aiStackSpec = findSpecValue(specs, [
    "Local AI Stack",
    "ซอฟต์แวร์ Local AI",
  ]);
  const cpuTierSpec = findSpecValue(specs, [
    "CPU Tier Guide",
    "เทียบระดับ CPU ในรุ่น",
  ]);
  const memSpec = findSpecValue(specs, ["Memory", "หน่วยความจำ"]);
  const storageSpec = findSpecValue(specs, ["Storage", "พื้นที่จัดเก็บ"]);

  const hasAnySignal = Boolean(
    aiSpec ||
      memBwSpec ||
      llmFitSpec ||
      cpuBenchSpec ||
      storageSpeedSpec ||
      thermalPowerSpec ||
      reliabilitySpec ||
      aiStackSpec ||
      cpuTierSpec
  );

  if (!hasAnySignal) {
    return { benchmarks: [], aiProfile: null };
  }

  const benchmarks: ProductBenchmarkItem[] = [];

  if (cpuBenchSpec) {
    benchmarks.push(
      ...parseBenchmarkItemsFromSpec(
        cpuBenchSpec,
        "cpu",
        locale === "th" ? "ประสิทธิภาพ CPU" : "CPU Performance",
        "Cinebench R23 / PassMark"
      )
    );
  }

  if (aiSpec) {
    benchmarks.push(
      ...parseBenchmarkItemsFromSpec(
        aiSpec,
        "ai",
        locale === "th" ? "พลังประมวลผล AI" : "AI Compute",
        "NPU / iGPU / LLM"
      )
    );
  }

  if (storageSpeedSpec) {
    benchmarks.push({
      category: "storage",
      metric: locale === "th" ? "สตอเรจ & อินเตอร์เฟซ" : "Storage & I/O Class",
      value: stripSourceTags(storageSpeedSpec),
      tool: "NVMe / LAN",
      source_type: detectSourceType(storageSpeedSpec),
    });
  }

  if (thermalPowerSpec) {
    benchmarks.push({
      category: "thermal",
      metric: locale === "th" ? "การระบายความร้อน & กำลังไฟ" : "Thermal & Power Envelope",
      value: stripSourceTags(thermalPowerSpec),
      tool: locale === "th" ? "สเปกความร้อน/TDP" : "TDP / Thermal Spec",
      source_type: detectSourceType(thermalPowerSpec),
    });
  }

  const aiProfile: ProductAiProfile = {
    profile_type: deriveProfileType(category, specs),
  };

  if (aiSpec) {
    const cleanAi = stripSourceTags(aiSpec);
    const npuMatch = cleanAi.match(/(\d+(?:\.\d+)?\s*TOPS)\s*(?:XDNA\s*\d*\s*)?NPU/i);
    const igpuMatch = cleanAi.match(/(\d+(?:\.\d+)?\s*TOPS)\s*iGPU/i);
    const totalMatch = cleanAi.match(/(?:=\s*|up to\s+)(\d+(?:\.\d+)?)\s*(?:Total\s*(?:Platform\s*)?)?TOPS/i);
    if (npuMatch) aiProfile.npu_tops = npuMatch[1];
    if (igpuMatch) aiProfile.igpu_tops = igpuMatch[1];
    if (totalMatch) {
      aiProfile.total_tops = `${totalMatch[1]} TOPS`;
    } else if (npuMatch && !igpuMatch) {
      aiProfile.total_tops = npuMatch[1];
    } else if (!aiProfile.npu_tops && !aiProfile.total_tops) {
      const anyTops = cleanAi.match(/(\d+(?:\.\d+)?\s*TOPS)/i);
      if (anyTops) aiProfile.total_tops = anyTops[1];
    }
  }

  if (memBwSpec) {
    const cleanMem = stripSourceTags(memBwSpec);
    const bwMatch = cleanMem.match(/(?:~?\d+(?:\.\d+)?\s*[–-]\s*\d+(?:\.\d+)?|~?\d+(?:\.\d+)?)\s*GB\/s/i);
    if (bwMatch) aiProfile.memory_bandwidth_gbs = bwMatch[0].trim();

    const maxRamMatch =
      cleanMem.match(/up to\s*(\d+)\s*GB/i) ||
      cleanMem.match(/สูงสุด\s*(\d+)\s*GB/i) ||
      cleanMem.match(/(\d+)\s*GB/i);
    if (maxRamMatch) aiProfile.max_ram_gb = Number(maxRamMatch[1]);

    if (/non-upgradeable|soldered|onboard|อัปเกรดไม่ได้|ฝังบอร์ด/i.test(cleanMem)) {
      aiProfile.ram_upgradeable = false;
    } else if (/so-dimm|upgradeable|อัปเกรดได้/i.test(cleanMem)) {
      aiProfile.ram_upgradeable = true;
    }

    const vramMatch = cleanMem.match(/vram\s*[:=]?\s*(?:up to\s*)?(\d+\s*GB)/i);
    if (vramMatch) aiProfile.max_shared_vram = vramMatch[1];
  } else if (memSpec) {
    const maxRamMatch =
      memSpec.match(/up to\s*(\d+)\s*GB/i) ||
      memSpec.match(/สูงสุด\s*(\d+)\s*GB/i) ||
      memSpec.match(/(\d+)\s*GB/i);
    if (maxRamMatch) aiProfile.max_ram_gb = Number(maxRamMatch[1]);
    if (/onboard|soldered|ฝังบอร์ด|อัปเกรดไม่ได้/i.test(memSpec)) {
      aiProfile.ram_upgradeable = false;
    } else if (/so-dimm|upgradeable|อัปเกรดได้/i.test(memSpec)) {
      aiProfile.ram_upgradeable = true;
    }
  }

  if (thermalPowerSpec) {
    const cleanTherm = stripSourceTags(thermalPowerSpec);
    const tdpMatch = cleanTherm.match(/\d+(?:[–-]\d+)?W\s*(?:[A-Za-zก-๙\s/]+)?/i);
    if (tdpMatch) aiProfile.tdp_profile = cleanTherm.split("·")[0]?.trim() || tdpMatch[0].trim();

    const dbMatch = cleanTherm.match(/\b\d+(?:\.\d+)?\s*dBA?\b/i);
    if (dbMatch) aiProfile.noise_db = dbMatch[0].trim();

    const tempMatch = cleanTherm.match(/-?\d+\s*°C\s*(?:to|ถึง|~|-)\s*\d+\s*°C/i);
    if (tempMatch) aiProfile.operating_temp = tempMatch[0].trim();
  }

  if (storageSpeedSpec) {
    aiProfile.storage_speed = stripSourceTags(storageSpeedSpec);
  } else if (storageSpec) {
    aiProfile.storage_speed = stripSourceTags(storageSpec);
  }

  if (reliabilitySpec) {
    const badges = reliabilitySpec
      .split("·")
      .map((s) => s.trim())
      .filter(Boolean);
    if (badges.length > 0) aiProfile.reliability_badges = badges;
    const toolFree = badges.find((b) => /tool-free|tool-less|แกะไม่ต้องใช้ไขควง/i.test(b));
    if (toolFree) aiProfile.upgrade_access = toolFree;
  }

  if (aiStackSpec) {
    const cleanStack = stripSourceTags(aiStackSpec);
    if (/100%\s*offline|ออฟไลน์\s*100%/i.test(cleanStack)) {
      aiProfile.offline_ready = true;
    }
    const afterDot = cleanStack.replace(/100%\s*offline\s*ready\s*·?/i, "").replace(/ออฟไลน์\s*100%\s*·?/i, "");
    const runtimes = afterDot
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (runtimes.length > 0) aiProfile.supported_runtimes = runtimes;
  }

  if (llmFitSpec) {
    const modelFit = parseModelFit(llmFitSpec);
    if (modelFit.length > 0) aiProfile.model_fit = modelFit;
  }

  if (cpuTierSpec) {
    const cpuTiers = parseCpuTiers(cpuTierSpec);
    if (cpuTiers.length >= 2) aiProfile.cpu_tiers = cpuTiers;
  }

  return { benchmarks, aiProfile };
}

export function resolveProductBenchmarks(
  content: ProductLocalizedContent,
  category: ProductCategory,
  locale: "th" | "en"
): ResolvedProductBenchmarks {
  const hasExplicitBenchmarks =
    Array.isArray(content.benchmarks) && content.benchmarks.length > 0;
  const hasExplicitProfile = Boolean(content.ai_profile);

  if (hasExplicitBenchmarks || hasExplicitProfile) {
    return {
      benchmarks: content.benchmarks ?? [],
      aiProfile: content.ai_profile ?? null,
    };
  }

  return hydrateFromSpecs(content.specs, category, locale);
}

const PRIORITY_SPEC_KEYS: Partial<Record<ProductCategory, readonly string[]>> = {
  "local-ai": [
    "AI Compute",
    "พลังประมวลผล AI",
    "Memory",
    "หน่วยความจำ",
    "Memory Bandwidth",
    "แบนด์วิดท์หน่วยความจำ",
    "eGPU / Expansion",
    "Networking",
    "เครือข่าย",
    "CPU",
    "CPU Options",
  ],
  "edge-ai": [
    "Operating Temp",
    "Thermal & Power",
    "การระบายความร้อนและกำลังไฟ",
    "Cooling",
    "AI Compute",
    "พลังประมวลผล AI",
    "Serial & USB",
    "Serial Ports",
    "Serial & Display",
    "Networking",
    "CPU Options",
  ],
  "mini-pc": [
    "CPU",
    "CPU Options",
    "Network",
    "Networking",
    "Wireless & LAN",
    "Display Outputs",
    "Display_Output",
    "Display & Ports",
    "Memory",
    "Thermal & Power",
    "Cooling & Noise",
  ],
  "lab-outlet": [
    "Condition",
    "สภาพสินค้า",
    "CPU",
    "Chip",
    "Memory",
    "หน่วยความจำ",
    "Storage",
    "Network",
    "Networking",
    "Display Outputs",
  ],
};

function shortenBadgeValue(raw: string): string {
  const cleaned = stripSourceTags(raw)
    .replace(/\s*\(.*?\)\s*/g, " ")
    .split(/[;|]/)[0]
    ?.trim() ?? raw.trim();
  const compact = cleaned.replace(/\s+/g, " ");
  return compact.length > 26 ? `${compact.slice(0, 24)}…` : compact;
}

export function extractPrioritizedTopSpecs(
  specs: Record<string, string>,
  category: ProductCategory,
  limit = 3
): string[] {
  const preferred = PRIORITY_SPEC_KEYS[category];
  if (!preferred || preferred.length === 0) {
    return Object.values(specs)
      .filter((v) => typeof v === "string" && v.trim().length > 0)
      .slice(0, limit)
      .map(shortenBadgeValue);
  }

  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(specs)) {
    if (typeof v === "string" && v.trim().length > 0) {
      lowerMap.set(k.trim().toLowerCase(), v.trim());
    }
  }

  const picked: string[] = [];
  const usedValues = new Set<string>();

  for (const key of preferred) {
    if (picked.length >= limit) break;
    const raw = lowerMap.get(key.toLowerCase());
    if (!raw) continue;
    const shortVal = shortenBadgeValue(raw);
    if (!shortVal || usedValues.has(shortVal.toLowerCase())) continue;
    usedValues.add(shortVal.toLowerCase());
    picked.push(shortVal);
  }

  if (picked.length < limit) {
    for (const v of Object.values(specs)) {
      if (picked.length >= limit) break;
      if (typeof v !== "string" || !v.trim()) continue;
      const shortVal = shortenBadgeValue(v);
      if (!shortVal || usedValues.has(shortVal.toLowerCase())) continue;
      usedValues.add(shortVal.toLowerCase());
      picked.push(shortVal);
    }
  }

  return picked;
}

export function matchesHardwareFilter(
  product: PublicProduct,
  filterId: HardwareQuickFilterId
): boolean {
  const haystack = [
    product.slug,
    product.category,
    product.th_content.title,
    product.en_content.title,
    ...(product.th_content.keywords ?? []),
    ...(product.en_content.keywords ?? []),
    ...Object.values(product.th_content.specs ?? {}),
    ...Object.values(product.en_content.specs ?? {}),
    JSON.stringify(product.en_content.ai_profile ?? {}),
    JSON.stringify(product.th_content.ai_profile ?? {}),
    ...product.variants.map(
      (v) =>
        `${v.name_en} ${v.name_th} ${Object.values(v.attributes ?? {}).join(" ")}`
    ),
  ]
    .join(" ")
    .toLowerCase();

  switch (filterId) {
    case "local-llm":
      return (
        product.category === "local-ai" ||
        /\b(tops|npu|llm|ryzen ai|core ultra|unified memory|oculink|ollama|lm studio)\b/.test(
          haystack
        )
      );
    case "multi-gig-lan":
      return /(2\.5g|2\.5gbe|10gbe|sfp\+|2500mbps)/.test(haystack);
    case "fanless-24-7":
      return /(fanless|ไร้พัดลม|industrial|อุตสาหกรรม)/.test(haystack);
    case "oculink-egpu":
      return /(oculink|usb4|thunderbolt|egpu)/.test(haystack);
    case "barebone":
      return /(barebone|ไม่รวม\s*ram|byo\s*ram)/.test(haystack);
    default:
      return true;
  }
}
