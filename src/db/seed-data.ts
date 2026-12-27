import { eq } from "drizzle-orm";
import type { AppDb } from "./index";
import { ensureDefaultFxRules, fxRowToInput } from "./index";
import * as schema from "./schema";
import { calculateVariantPricing, type SourceCurrency } from "@/lib/pricing";

interface SeedVariant {
  id: string;
  sku: string;
  supplier_sku_id: string;
  source_variant_name: string;
  name_th: string;
  name_en: string;
  attributes: Record<string, string>;
  source_price: number;
  source_currency: SourceCurrency;
  moq?: number;
  tier_prices?: schema.TierPrice[] | null;
  weight_g: number | null;
  stock_status?: schema.StockStatus;
  override_thb?: number | null;
  override_usd?: number | null;
  sort_order: number;
}

interface SeedProduct {
  id: string;
  slug: string;
  category: schema.ProductCategory;
  status: schema.ProductStatus;
  source_platform: schema.SourcePlatform;
  source_url: string;
  source_item_id: string;
  source_endpoint_used: string;
  source_price_range: string;
  eta_min_days: number;
  eta_max_days: number;
  th_content: schema.ProductLocalizedContent;
  en_content: schema.ProductLocalizedContent;
  variants: SeedVariant[];
}

export const DEMO_PRODUCTS: SeedProduct[] = [
  {
    id: "prod_minisforum_ai_x1",
    slug: "minisforum-ai-x1-pro-ryzen-ai-9-hx370",
    category: "mini-pc",
    status: "published",
    source_platform: "tmall",
    source_url: "https://detail.tmall.com/item.htm?id=860120491021",
    source_item_id: "860120491021",
    source_endpoint_used: "mtop.taobao.pcdetail.data.get",
    source_price_range: "CNY 4,399 - 6,199",
    eta_min_days: 7,
    eta_max_days: 15,
    th_content: {
      title: "Minisforum AI X1 Pro มินิพีซี Ryzen AI 9 HX 370 (50 TOPS NPU)",
      meta_title: "Minisforum AI X1 Pro Mini PC Ryzen AI 9 HX 370 | casesini",
      meta_description:
        "พรีออเดอร์ Minisforum AI X1 Pro มินิพีซีชิป Ryzen AI 9 HX 370 NPU 50 TOPS พอร์ต OCuLink รองรับ DDR5 96GB จัดส่งตรงจากจีนถึงไทยภายใน 7–15 วัน",
      intro:
        "มินิพีซีระดับเวิร์กสเตชันสำหรับงานเดสก์ท็อป AI และ Local LLM ขนาดกะทัดรัด มาพร้อม AMD Ryzen AI 9 HX 370, NPU 50 TOPS และพอร์ต OCuLink ต่อการ์ดจอแยกภายนอกได้เต็มแบนด์วิดท์",
      bullets: [
        "ซีพียู AMD Ryzen AI 9 HX 370 (12 คอร์ / 24 เธรด) พร้อม XDNA 2 NPU 50 TOPS",
        "รองรับ RAM DDR5-5600 สูงสุด 96GB และช่อง NVMe M.2 PCIe 4.0 จำนวน 3 สล็อต",
        "พอร์ต OCuLink 64Gbps สำหรับเชื่อมต่อ eGPU Dock เพื่อรันโมเดลขนาดใหญ่ขึ้น",
        "LAN คู่ 2.5GbE, Wi-Fi 7, USB4 40Gbps สองพอร์ต รองรับจอ 4K ได้พร้อมกัน",
        "ระบบระบายความร้อนห้องไอควบแน่น เสียงเงียบเหมาะกับโต๊ะทำงานและ Homelab",
      ],
      specs: {
        CPU: "AMD Ryzen AI 9 HX 370 (12C/24T, up to 5.1GHz)",
        GPU: "Radeon 890M (16 CUs, RDNA 3.5)",
        NPU: "AMD XDNA 2 (up to 50 TOPS)",
        Memory: "Dual-channel SO-DIMM DDR5-5600 (up to 96GB)",
        Storage: "3× M.2 2280 NVMe PCIe 4.0",
        Expansion: "OCuLink (PCIe 4.0 x4) + Dual USB4",
        Network: "Dual 2.5GbE RJ45 + Wi-Fi 7 + BT 5.4",
        Dimensions: "195 × 195 × 47.5 mm",
      },
      target_audience:
        "นักพัฒนา AI, สาย Homelab, โปรแกรมเมอร์ และครีเอเตอร์ที่ต้องการเครื่องขนาดเล็กแต่ขยาย eGPU ได้",
      keywords: [
        "Minisforum AI X1 Pro",
        "มินิพีซี AI",
        "Ryzen AI 9 HX 370",
        "Mini PC OCuLink",
        "พรีออเดอร์มินิพีซี",
        "Local LLM mini pc",
        "Radeon 890M",
        "casesini",
      ],
    },
    en_content: {
      title: "Minisforum AI X1 Pro Mini PC — Ryzen AI 9 HX 370 (50 TOPS NPU)",
      meta_title: "Minisforum AI X1 Pro Ryzen AI 9 HX 370 | casesini",
      meta_description:
        "Pre-order the Minisforum AI X1 Pro mini PC with Ryzen AI 9 HX 370, 50 TOPS NPU, OCuLink eGPU port, and triple M.2 slots. Ships China to Thailand in 7–15 days.",
      intro:
        "A compact workstation mini PC engineered for local AI workloads and quiet homelab racks. Powered by AMD Ryzen AI 9 HX 370 with XDNA 2 NPU, dual USB4, and direct OCuLink expansion.",
      bullets: [
        "AMD Ryzen AI 9 HX 370 (12C/24T) with 50 TOPS XDNA 2 NPU",
        "Supports up to 96GB DDR5-5600 memory and triple PCIe 4.0 M.2 NVMe slots",
        "Native OCuLink 64Gbps port for low-loss external GPU docks",
        "Dual 2.5GbE Ethernet, Wi-Fi 7, and dual 40Gbps USB4 ports",
        "Vapor-chamber cooling tuned for sustained low-noise inference loads",
      ],
      specs: {
        CPU: "AMD Ryzen AI 9 HX 370 (12C/24T, up to 5.1GHz)",
        GPU: "Radeon 890M (16 CUs, RDNA 3.5)",
        NPU: "AMD XDNA 2 (up to 50 TOPS)",
        Memory: "Dual-channel SO-DIMM DDR5-5600 (up to 96GB)",
        Storage: "3× M.2 2280 NVMe PCIe 4.0",
        Expansion: "OCuLink (PCIe 4.0 x4) + Dual USB4",
        Network: "Dual 2.5GbE RJ45 + Wi-Fi 7 + BT 5.4",
        Dimensions: "195 × 195 × 47.5 mm",
      },
      target_audience:
        "AI developers, homelab engineers, and creators who want quiet desktop density with OCuLink GPU headroom.",
      keywords: [
        "Minisforum AI X1 Pro",
        "Ryzen AI 9 HX 370",
        "OCuLink mini PC",
        "50 TOPS NPU",
        "Thailand pre-order mini PC",
        "local AI workstation",
        "casesini",
      ],
    },
    variants: [
      {
        id: "var_aix1_barebone",
        sku: "CSN-MPC-AIX1-BB",
        supplier_sku_id: "5810293011001",
        source_variant_name: "准系统 (无内存硬盘)",
        name_th: "Barebone (ไม่รวม RAM/SSD)",
        name_en: "Barebone (No RAM/SSD)",
        attributes: { ram: "None", storage: "None" },
        source_price: 4399,
        source_currency: "CNY",
        weight_g: 1650,
        sort_order: 1,
      },
      {
        id: "var_aix1_32_1t",
        sku: "CSN-MPC-AIX1-32G1T",
        supplier_sku_id: "5810293011002",
        source_variant_name: "32GB DDR5 + 1TB NVMe",
        name_th: "32GB DDR5 / 1TB NVMe SSD",
        name_en: "32GB DDR5 / 1TB NVMe SSD",
        attributes: { ram: "32GB", storage: "1TB" },
        source_price: 5399,
        source_currency: "CNY",
        weight_g: 1750,
        sort_order: 2,
      },
      {
        id: "var_aix1_64_2t",
        sku: "CSN-MPC-AIX1-64G2T",
        supplier_sku_id: "5810293011003",
        source_variant_name: "64GB DDR5 + 2TB NVMe",
        name_th: "64GB DDR5 / 2TB NVMe SSD",
        name_en: "64GB DDR5 / 2TB NVMe SSD",
        attributes: { ram: "64GB", storage: "2TB" },
        source_price: 6199,
        source_currency: "CNY",
        weight_g: 1780,
        sort_order: 3,
      },
    ],
  },
  {
    id: "prod_jetson_orin_nano_super",
    slug: "jetson-orin-nano-super-8gb-edge-ai-kit",
    category: "edge-ai",
    status: "published",
    source_platform: "alibaba",
    source_url: "https://www.alibaba.com/product-detail/orin-nano-super-8gb_160129884201.html",
    source_item_id: "160129884201",
    source_endpoint_used: "alibaba.product.detail.v1",
    source_price_range: "USD 249 - 299",
    eta_min_days: 7,
    eta_max_days: 15,
    th_content: {
      title: "Jetson Orin Nano Super 8GB Developer Kit (67 TOPS Edge AI)",
      meta_title: "Jetson Orin Nano Super 8GB Edge AI Kit | casesini",
      meta_description:
        "พรีออเดอร์ชุดพัฒนา Jetson Orin Nano Super 8GB พลังประมวลผล 67 TOPS INT8 กินไฟต่ำ 25W เหมาะกับงานหุ่นยนต์ Vision AI และ Edge LLM ถึงไทย 7–15 วัน",
      intro:
        "บอร์ดคอมพิวเตอร์ Edge AI รุ่นยอดนิยมที่อัปเกรดแบนด์วิดท์หน่วยความจำและกำลังประมวลผลถึง 67 TOPS ภายในงบพลังงาน 7–25W สำหรับงาน Vision AI, ROS2 และ Small Language Models หน้างาน",
      bullets: [
        "ประสิทธิภาพสูงสุด 67 TOPS (INT8) บนสถาปัตยกรรม NVIDIA Ampere 1024 CUDA Cores",
        "หน่วยความจำ 8GB 128-bit LPDDR5 แบนด์วิดท์ 102 GB/s",
        "ปรับโหมดพลังงานได้ตั้งแต่ 7W, 15W จนถึง 25W Super Mode",
        "รองรับกล้อง MIPI CSI-2 คู่, USB 3.2 Gen2 4 ช่อง และ M.2 Key-M สำหรับ NVMe",
        "มีรุ่นพร้อมเคสอะลูมิเนียม CNC และ SSD ลง JetPack 6.x พร้อมใช้งาน",
      ],
      specs: {
        AI_Performance: "Up to 67 TOPS (INT8 Sparse)",
        GPU: "1024-core NVIDIA Ampere + 32 Tensor Cores",
        CPU: "6-core Arm Cortex-A78AE v8.2 64-bit",
        Memory: "8GB LPDDR5 (102 GB/s)",
        Power: "7W – 25W",
        IO: "4× USB 3.2 Gen2, GbE, 2× MIPI CSI-2, DP",
        Storage: "microSD + M.2 Key-M (2280/2230 NVMe)",
      },
      target_audience:
        "ทีมวิจัย Robotics, วิศวกร Computer Vision, โรงงานอุตสาหกรรม และนักศึกษาที่ทำโปรเจกต์ Edge AI",
      keywords: [
        "Jetson Orin Nano Super",
        "Edge AI kit",
        "67 TOPS",
        "บอร์ด AI",
        "NVIDIA Jetson ไทย",
        "ROS2 edge computer",
        "casesini",
      ],
    },
    en_content: {
      title: "Jetson Orin Nano Super 8GB Developer Kit (67 TOPS Edge AI)",
      meta_title: "Jetson Orin Nano Super 8GB Edge AI Kit | casesini",
      meta_description:
        "Pre-order the Jetson Orin Nano Super 8GB kit delivering 67 TOPS INT8 in 7–25W. Ideal for robotics, ROS2, computer vision, and edge SLMs. Ships in 7–15 days.",
      intro:
        "A high-efficiency Edge AI developer platform delivering up to 67 TOPS of INT8 compute and 102 GB/s LPDDR5 bandwidth inside a compact 7–25W thermal envelope.",
      bullets: [
        "Up to 67 TOPS INT8 AI performance with 1024 CUDA cores & 32 Tensor cores",
        "8GB 128-bit LPDDR5 unified memory at 102 GB/s bandwidth",
        "Configurable 7W / 15W / 25W Super power modes",
        "Dual MIPI CSI-2 camera lanes, 4× USB 3.2 Gen2, and M.2 NVMe slot",
        "Optional CNC aluminum enclosure bundle with pre-configured NVMe storage",
      ],
      specs: {
        AI_Performance: "Up to 67 TOPS (INT8 Sparse)",
        GPU: "1024-core NVIDIA Ampere + 32 Tensor Cores",
        CPU: "6-core Arm Cortex-A78AE v8.2 64-bit",
        Memory: "8GB LPDDR5 (102 GB/s)",
        Power: "7W – 25W",
        IO: "4× USB 3.2 Gen2, GbE, 2× MIPI CSI-2, DP",
        Storage: "microSD + M.2 Key-M (2280/2230 NVMe)",
      },
      target_audience:
        "Robotics teams, computer vision engineers, smart-factory integrators, and edge AI developers.",
      keywords: [
        "Jetson Orin Nano Super",
        "Edge AI developer kit",
        "67 TOPS INT8",
        "ROS2 computer",
        "Alibaba sourcing Thailand",
        "casesini",
      ],
    },
    variants: [
      {
        id: "var_orin_dev",
        sku: "CSN-EAI-ORIN-SUP8",
        supplier_sku_id: "ALI-ORIN-8G-DEV",
        source_variant_name: "Standard Dev Kit (19V EU/US Adapter)",
        name_th: "ชุด Dev Kit มาตรฐาน (พร้อมอะแดปเตอร์)",
        name_en: "Standard Dev Kit (with Power Adapter)",
        attributes: { enclosure: "Open Frame", storage: "None" },
        source_price: 249,
        source_currency: "USD",
        moq: 1,
        tier_prices: [
          { min_qty: 1, unit_price: 249, currency: "USD" },
          { min_qty: 5, unit_price: 235, currency: "USD" },
        ],
        weight_g: 920,
        sort_order: 1,
      },
      {
        id: "var_orin_cnc_256",
        sku: "CSN-EAI-ORIN-CNC256",
        supplier_sku_id: "ALI-ORIN-8G-CNC",
        source_variant_name: "Dev Kit + CNC Case + 256GB NVMe",
        name_th: "Dev Kit + เคส CNC + 256GB NVMe",
        name_en: "Dev Kit + CNC Case + 256GB NVMe",
        attributes: { enclosure: "CNC Aluminum", storage: "256GB NVMe" },
        source_price: 299,
        source_currency: "USD",
        moq: 1,
        tier_prices: [
          { min_qty: 1, unit_price: 299, currency: "USD" },
          { min_qty: 5, unit_price: 282, currency: "USD" },
        ],
        weight_g: 1280,
        sort_order: 2,
      },
    ],
  },
  {
    id: "prod_strix_halo_ai_box",
    slug: "evo-x2-ryzen-ai-max-395-128gb-local-llm-box",
    category: "local-ai",
    status: "published",
    source_platform: "taobao",
    source_url: "https://item.taobao.com/item.htm?id=891044219832",
    source_item_id: "891044219832",
    source_endpoint_used: "mtop.taobao.pcdetail.data.get",
    source_price_range: "CNY 13,999 - 16,499",
    eta_min_days: 10,
    eta_max_days: 15,
    th_content: {
      title: "EVO-X2 Local AI Workstation — Ryzen AI Max+ 395 / 128GB Unified",
      meta_title: "EVO-X2 Ryzen AI Max+ 395 128GB Local LLM Box | casesini",
      meta_description:
        "พรีออเดอร์เครื่องรัน Local LLM 70B บนโต๊ะทำงาน EVO-X2 ชิป Ryzen AI Max+ 395 แรม Unified 128GB LPDDR5X-8000 แบ่ง VRAM ได้สูงสุด 96GB ถึงไทย 10–15 วัน",
      intro:
        "คอมพิวเตอร์ Local AI เครื่องเดียวจบสำหรับรันโมเดลระดับ 70B (Quantized) และ ComfyUI แบบออฟไลน์ ไม่ต้องต่อริกการ์ดจอใหญ่ ด้วยสถาปัตยกรรม Unified Memory 256-bit แบนด์วิดท์สูง 256 GB/s",
      bullets: [
        "AMD Ryzen AI Max+ 395 (16C/32T Zen 5) + กราฟิก Radeon 8060S (40 CUs)",
        "หน่วยความจำ LPDDR5X-8000 256-bit สูงสุด 128GB จัดสรรให้ GPU ได้ถึง 96GB",
        "รองรับ Ollama, llama.cpp, vLLM และ ROCm บน Linux/Windows",
        "ตัวเครื่องอลูมิเนียม CNC พร้อมโหมดไฟสเปกต่ำ 55W–140W ปรับผ่านปุ่มหน้าเครื่อง",
        "มาพร้อม 2.5GbE, Wi-Fi 7, USB4 คู่ และสล็อต M.2 NVMe 2 ช่อง",
      ],
      specs: {
        APU: "AMD Ryzen AI Max+ 395 (16C/32T, 126 Total AI TOPS)",
        GPU: "Radeon 8060S (40 CUs RDNA 3.5)",
        Memory: "64GB / 128GB LPDDR5X-8000 (256-bit Unified)",
        VRAM_Allocation: "Up to 96GB shared VRAM",
        Storage: "Dual M.2 2280 PCIe 4.0 x4",
        PSU: "230W External GaN Adapter",
        Cooling: "Dual Blower Vapor-Chamber",
      },
      target_audience:
        "บริษัทสาย Privacy, นักวิจัย AI, ทีม DevOps และผู้ใช้ Local LLM ที่ต้องการรันโมเดล 70B ในออฟฟิศเงียบ ๆ",
      keywords: [
        "Ryzen AI Max+ 395",
        "Local AI computer 128GB",
        "EVO-X2",
        "เครื่องรัน Ollama",
        "Local LLM Thailand",
        "Strix Halo mini PC",
        "casesini",
      ],
    },
    en_content: {
      title: "EVO-X2 Local AI Workstation — Ryzen AI Max+ 395 / 128GB Unified",
      meta_title: "EVO-X2 Ryzen AI Max+ 395 128GB Local AI Box | casesini",
      meta_description:
        "Pre-order the EVO-X2 Strix Halo local AI box with Ryzen AI Max+ 395 and 128GB LPDDR5X-8000 unified memory for 70B local LLMs. Ships in 10–15 days.",
      intro:
        "Purpose-built desktop appliance for private 70B quantized LLM inference and offline image generation. Features 256-bit LPDDR5X-8000 unified memory allowing up to 96GB GPU-addressable VRAM.",
      bullets: [
        "AMD Ryzen AI Max+ 395 (16C/32T Zen 5) with 40-CU Radeon 8060S iGPU",
        "64GB or 128GB 256-bit LPDDR5X-8000 unified memory (up to 96GB VRAM)",
        "Tuned for Ollama, llama.cpp, ComfyUI, and local coding agents",
        "CNC aluminum chassis with hardware 55W/85W/140W performance toggle",
        "Dual M.2 PCIe 4.0 slots, dual USB4, 2.5GbE, and Wi-Fi 7",
      ],
      specs: {
        APU: "AMD Ryzen AI Max+ 395 (16C/32T, 126 Total AI TOPS)",
        GPU: "Radeon 8060S (40 CUs RDNA 3.5)",
        Memory: "64GB / 128GB LPDDR5X-8000 (256-bit Unified)",
        VRAM_Allocation: "Up to 96GB shared VRAM",
        Storage: "Dual M.2 2280 PCIe 4.0 x4",
        PSU: "230W External GaN Adapter",
        Cooling: "Dual Blower Vapor-Chamber",
      },
      target_audience:
        "Privacy-first studios, ML researchers, and software teams running private 32B–70B local models daily.",
      keywords: [
        "EVO-X2",
        "Ryzen AI Max+ 395",
        "Strix Halo 128GB",
        "local LLM workstation",
        "Ollama desktop box",
        "casesini",
      ],
    },
    variants: [
      {
        id: "var_evox2_64_1t",
        sku: "CSN-LAI-EVOX2-64G",
        supplier_sku_id: "6021193884001",
        source_variant_name: "64GB + 1TB SSD 深空灰",
        name_th: "64GB Unified / 1TB NVMe",
        name_en: "64GB Unified / 1TB NVMe",
        attributes: { ram: "64GB", storage: "1TB", color: "Graphite" },
        source_price: 13999,
        source_currency: "CNY",
        weight_g: 3100,
        sort_order: 1,
      },
      {
        id: "var_evox2_128_2t",
        sku: "CSN-LAI-EVOX2-128G",
        supplier_sku_id: "6021193884002",
        source_variant_name: "128GB + 2TB SSD 深空灰",
        name_th: "128GB Unified / 2TB NVMe",
        name_en: "128GB Unified / 2TB NVMe",
        attributes: { ram: "128GB", storage: "2TB", color: "Graphite" },
        source_price: 16499,
        source_currency: "CNY",
        weight_g: 3250,
        sort_order: 2,
      },
    ],
  },
  {
    id: "prod_aramid_mag_case_16p",
    slug: "aramid-600d-machined-magsafe-case-iphone-16-pro",
    category: "phone-cases",
    status: "published",
    source_platform: "1688",
    source_url: "https://detail.1688.com/offer/792011842390.html",
    source_item_id: "792011842390",
    source_endpoint_used: "1688.offer.detail.v1",
    source_price_range: "CNY 89 - 129",
    eta_min_days: 7,
    eta_max_days: 12,
    th_content: {
      title: "เคส Aramid Fiber 600D ขอบเลนส์อะลูมิเนียม CNC (MagSafe)",
      meta_title: "เคส Aramid 600D MagSafe iPhone 16 Pro | casesini",
      meta_description:
        "เคสเส้นใยอะรามิด 600D บางเบาเพียง 1.05mm พร้อมแม่เหล็ก N52 และกรอบกล้องอะลูมิเนียม CNC ลาย Precision Hardware สำหรับ iPhone 16 Pro / Pro Max",
      intro:
        "เคสเส้นใย Aramid 600D แท้ผิวสัมผัสด้านจับถนัดมือไม่เป็นรอยนิ้วมือ เสริมกรอบเลนส์อะลูมิเนียม CNC สีไทเทเนียม พร้อมวงแม่เหล็ก N52 รองรับ MagSafe เต็มแรงดูด",
      bullets: [
        "ทอจากเส้นใย Aramid 600D แท้ น้ำหนักเบาประมาณ 21 กรัม บางเพียง 1.05 มม.",
        "วงแหวนแม่เหล็ก N52 เต็มวง ยึดติดแท่นชาร์จ MagSafe และขาตั้งรถยนต์แน่น",
        "กรอบป้องกันเลนส์กล้องกัดจากอะลูมิเนียม CNC ตัดขอบมุมแบบ chamfered",
        "ผิวด้านแบบ Micro-matte กันคราบมันและรอยนิ้วมือตลอดวัน",
        "เว้นช่องปุ่ม Camera Control แม่นยำ กดใช้งานได้ลื่นไหล",
      ],
      specs: {
        Material: "600D Aramid Fiber + CNC Aluminum Camera Bezel",
        Thickness: "1.05 mm",
        Weight: "21 g",
        Magnets: "Integrated N52 MagSafe Array",
        Finish: "Micro-matte Weave",
      },
      target_audience:
        "คนรักดีไซน์มินิมอลสายฮาร์ดแวร์ที่ต้องการเคสบางเฉียบ แข็งแรง และดูพรีเมียมโดยไม่เพิ่มความหนา",
      keywords: [
        "เคส Aramid 600D",
        "เคส iPhone 16 Pro MagSafe",
        "เคสคาร์บอนบางเบา",
        "เคส CNC",
        "casesini",
      ],
    },
    en_content: {
      title: "600D Aramid Fiber MagSafe Case — CNC Camera Bezel",
      meta_title: "600D Aramid Fiber MagSafe Case | casesini",
      meta_description:
        "Ultra-thin 1.05mm 600D aramid fiber case with N52 MagSafe array and chamfered CNC aluminum camera bezel for iPhone 16 Pro and 16 Pro Max.",
      intro:
        "Precision-molded 600D aramid fiber armor engineered to stay whisper-thin at 1.05mm while adding tactile matte grip, N52 MagSafe lock strength, and a machined aluminum lens frame.",
      bullets: [
        "Authentic 600D aramid weave — ~21g featherweight, 1.05mm slim profile",
        "Embedded N52 MagSafe magnet ring rated for chargers and car mounts",
        "Chamfered CNC-machined aluminum camera lip in anodized graphite/amber",
        "Anti-smudge micro-matte weave texture resists fingerprints",
        "Precision cutout tuned for the Camera Control button",
      ],
      specs: {
        Material: "600D Aramid Fiber + CNC Aluminum Camera Bezel",
        Thickness: "1.05 mm",
        Weight: "21 g",
        Magnets: "Integrated N52 MagSafe Array",
        Finish: "Micro-matte Weave",
      },
      target_audience:
        "Minimalist hardware enthusiasts who want industrial durability without bulky rubber cases.",
      keywords: [
        "600D aramid case",
        "iPhone 16 Pro MagSafe case",
        "CNC aluminum camera bezel",
        "casesini phone cases",
      ],
    },
    variants: [
      {
        id: "var_case_16p_obs",
        sku: "CSN-CAS-AR16P-OBS",
        supplier_sku_id: "1688-AR600-16P-BLK",
        source_variant_name: "iPhone 16 Pro / 曜石黑 600D",
        name_th: "iPhone 16 Pro — Obsidian Black",
        name_en: "iPhone 16 Pro — Obsidian Black",
        attributes: { model: "iPhone 16 Pro", color: "Obsidian Black" },
        source_price: 89,
        source_currency: "CNY",
        weight_g: null, // Demonstrates category default weight fallback (120g)
        sort_order: 1,
      },
      {
        id: "var_case_16pm_amb",
        sku: "CSN-CAS-AR16PM-AMB",
        supplier_sku_id: "1688-AR600-16PM-AMB",
        source_variant_name: "iPhone 16 Pro Max / 琥珀钛环 600D",
        name_th: "iPhone 16 Pro Max — Amber Ring",
        name_en: "iPhone 16 Pro Max — Amber Ring",
        attributes: { model: "iPhone 16 Pro Max", color: "Amber Ring" },
        source_price: 109,
        source_currency: "CNY",
        weight_g: 135,
        sort_order: 2,
      },
    ],
  },
  {
    id: "prod_desk_telemetry_deck",
    slug: "pixel-telemetry-usb-c-macro-knob-deck",
    category: "gadgets",
    status: "published",
    source_platform: "taobao",
    source_url: "https://item.taobao.com/item.htm?id=845920118403",
    source_item_id: "845920118403",
    source_endpoint_used: "mtop.taobao.pcdetail.data.get",
    source_price_range: "CNY 269 - 329",
    eta_min_days: 7,
    eta_max_days: 15,
    th_content: {
      title: "USB-C Telemetry Display & Aluminum Rotary Macro Deck",
      meta_title: "USB-C Telemetry Screen & Macro Knob Deck | casesini",
      meta_description:
        "หน้าจอมอนิเตอร์ระบบ USB-C พร้อมปุ่มหมุนอะลูมิเนียม CNC และปุ่ม Macro ตั้งค่าแสดงผล CPU/GPU/VRAM สำหรับโต๊ะทำงานสาย AI และโปรแกรมเมอร์",
      intro:
        "เกจแสดงสถานะฮาร์ดแวร์แบบตั้งโต๊ะที่เชื่อมต่อผ่าน USB-C เส้นเดียว แสดงอุณหภูมิ CPU, โหลด GPU, การใช้งาน VRAM และค่า token/sec พร้อมปุ่มหมุนอะลูมิเนียม CNC และคีย์มาโครตั้งโปรแกรมได้",
      bullets: [
        "หน้าจอ IPS ความละเอียดสูง 3.5 นิ้ว ดูสถานะ GPU/VRAM/Temp ได้เรียลไทม์",
        "ปุ่มหมุน Rotary Encoder อะลูมิเนียม CNC แบบมีคลิก สำหรับปรับเสียงหรือสกรอลล์ไทม์ไลน์",
        "คีย์มาโครแบบ Hot-swap 6 ปุ่ม รองรับการตั้งค่าคีย์ลัดผ่านเว็บแอปไม่ต้องลงไดรเวอร์หนัก",
        "บอดี้กัด CNC สีกราไฟต์ วางเอียง 25° มองเห็นชัดตลอดการทำงาน",
        "รองรับ Windows, macOS และสคริปต์ Python/Linux สำหรับดึง Telemetry จาก Ollama",
      ],
      specs: {
        Display: "3.5-inch IPS (480×320, 60Hz)",
        Body: "Anodized CNC Aluminum (Graphite)",
        Controls: "1× Rotary Knob + 6× Hot-swap Keys",
        Interface: "USB-C (Data + Power)",
        OS_Support: "Windows 11 / macOS / Linux API",
      },
      target_audience:
        "สาย Dev, AI tinkerer และคนจัดโต๊ะคอมสไตล์ Precision Desk ที่อยากเห็นโหลดเครื่องตลอดเวลา",
      keywords: [
        "USB-C telemetry screen",
        "macro knob deck",
        "จอเช็ค GPU VRAM",
        "desk gadget AI",
        "casesini",
      ],
    },
    en_content: {
      title: "USB-C Telemetry Display & Aluminum Rotary Macro Deck",
      meta_title: "USB-C Telemetry Screen & Macro Knob Deck | casesini",
      meta_description:
        "Desktop 3.5-inch USB-C hardware monitor with CNC aluminum rotary encoder and 6 programmable macro keys for CPU, GPU, and VRAM telemetry.",
      intro:
        "A machined aluminum desktop console showing live CPU temperatures, GPU load, VRAM consumption, and custom API stats over a single USB-C cable—paired with a detented rotary knob and 6 hot-swap keys.",
      bullets: [
        "Crisp 3.5-inch IPS display for live CPU, GPU, VRAM, and network readouts",
        "Machined aluminum detented rotary knob for volume, zoom, or timeline scrub",
        "6 hot-swap mechanical macro keys configurable via browser utility",
        "25° angled anodized graphite chassis engineered for monitor-side placement",
        "Works with Windows, macOS, and open Python/Linux scripts (great for Ollama stats)",
      ],
      specs: {
        Display: "3.5-inch IPS (480×320, 60Hz)",
        Body: "Anodized CNC Aluminum (Graphite)",
        Controls: "1× Rotary Knob + 6× Hot-swap Keys",
        Interface: "USB-C (Data + Power)",
        OS_Support: "Windows 11 / macOS / Linux API",
      },
      target_audience:
        "Developers, local-AI builders, and desk-setup enthusiasts who love live tactile hardware readouts.",
      keywords: [
        "USB-C telemetry display",
        "CNC macro deck",
        "VRAM desk monitor",
        "developer desk gadget",
        "casesini",
      ],
    },
    variants: [
      {
        id: "var_deck_graphite",
        sku: "CSN-GAD-TDECK-GRP",
        supplier_sku_id: "TB-845920-GRP",
        source_variant_name: "石墨灰 + 线性轴体",
        name_th: "Graphite / สวิตช์ Linear",
        name_en: "Graphite / Linear Switches",
        attributes: { color: "Graphite", switch: "Linear" },
        source_price: 269,
        source_currency: "CNY",
        weight_g: 420,
        sort_order: 1,
      },
      {
        id: "var_deck_amber",
        sku: "CSN-GAD-TDECK-AMB",
        supplier_sku_id: "TB-845920-AMB",
        source_variant_name: "琥珀旋钮限量版 + 段落轴",
        name_th: "Graphite + ปุ่มหมุน Amber / Tactile",
        name_en: "Graphite + Amber Knob / Tactile",
        attributes: { color: "Graphite / Amber", switch: "Tactile" },
        source_price: 329,
        source_currency: "CNY",
        weight_g: 440,
        sort_order: 2,
      },
    ],
  },
  {
    id: "prod_oculink_egpu_dock",
    slug: "oculink-64gbps-egpu-dock-cnc-chassis",
    category: "accessories",
    status: "published",
    source_platform: "taobao",
    source_url: "https://item.taobao.com/item.htm?id=858019442107",
    source_item_id: "858019442107",
    source_endpoint_used: "mtop.taobao.pcdetail.data.get",
    source_price_range: "CNY 459 - 589",
    eta_min_days: 7,
    eta_max_days: 15,
    th_content: {
      title: "OCuLink 64Gbps eGPU Dock — แท่นต่อการ์ดจอแยกสำหรับมินิพีซี",
      meta_title: "OCuLink 64Gbps eGPU Dock สำหรับ Mini PC | casesini",
      meta_description:
        "พรีออเดอร์แท่นต่อการ์ดจอแยก OCuLink PCIe 4.0 x4 64Gbps แถมสายถักกันสัญญาณรบกวน รองรับ PSU ATX/SFX เพิ่มพลัง AI และงาน 3D ให้มินิพีซี",
      intro:
        "แท่นเชื่อมต่อการ์ดจอแยก (eGPU) ผ่านอินเทอร์เฟซ OCuLink (SFF-8611/8612) PCIe 4.0 x4 ที่ลดความหน่วงและสูญเสียแบนด์วิดท์น้อยกว่า Thunderbolt/USB4 อย่างชัดเจน ออกแบบมาคู่กับ Mini PC ยุคใหม่",
      bullets: [
        "รองรับ PCIe 4.0 x4 แบนด์วิดท์แท้สูงสุด 64Gbps สูญเสียประสิทธิภาพต่ำ",
        "ติดตั้งได้ทั้ง PSU ขนาด ATX และ SFX พร้อมขายึดการ์ดจอ 3-slot",
        "โครงสร้างเหล็กพับ CNC แข็งแรง ระบายอากาศแบบเปิด 360°",
        "มาพร้อมสาย OCuLink 50 ซม. หุ้มฉนวน EMI ป้องกันสัญญาณรบกวน",
        "มีสวิตช์ Auto-Follow Power เปิด-ปิด PSU อัตโนมัติตามเครื่องมินิพีซี",
      ],
      specs: {
        Interface: "OCuLink (SFF-8612) PCIe 4.0 x4 (64Gbps)",
        PSU_Support: "ATX / SFX (PSU not included)",
        GPU_Clearance: "Open-frame, supports up to 3.5-slot GPUs",
        Cable: "50 cm Shielded OCuLink included",
        Power_Sync: "Auto power-on follower switch",
      },
      target_audience:
        "เจ้าของ Mini PC ที่มีพอร์ต OCuLink และต้องการต่อ RTX 3090/4090/5090 เพื่อเร่งความเร็ว Local AI",
      keywords: [
        "OCuLink eGPU dock",
        "แท่นต่อการ์ดจอแยก",
        "PCIe 4.0 x4 64Gbps",
        "eGPU Mini PC",
        "casesini accessories",
      ],
    },
    en_content: {
      title: "OCuLink 64Gbps eGPU Dock — CNC Open-Frame GPU Stand",
      meta_title: "OCuLink 64Gbps eGPU Dock for Mini PCs | casesini",
      meta_description:
        "Pre-order a PCIe 4.0 x4 64Gbps OCuLink eGPU dock with shielded 50cm cable and ATX/SFX PSU bracket. Built for mini PCs running local AI workloads.",
      intro:
        "Direct PCIe 4.0 x4 external GPU dock engineered for OCuLink-equipped mini PCs. Delivers 64Gbps bandwidth with markedly lower overhead than USB4/Thunderbolt for AI training and 3D rendering.",
      bullets: [
        "Native PCIe 4.0 x4 OCuLink link delivering up to 64Gbps bandwidth",
        "Dual-mount PSU bracket supporting standard ATX and compact SFX supplies",
        "Open-frame CNC steel/aluminum stand fits wide triple-slot GPUs",
        "Includes 50cm EMI-shielded OCuLink cable with locking tabs",
        "Auto-follow power sync wakes the PSU alongside your mini PC",
      ],
      specs: {
        Interface: "OCuLink (SFF-8612) PCIe 4.0 x4 (64Gbps)",
        PSU_Support: "ATX / SFX (PSU not included)",
        GPU_Clearance: "Open-frame, supports up to 3.5-slot GPUs",
        Cable: "50 cm Shielded OCuLink included",
        Power_Sync: "Auto power-on follower switch",
      },
      target_audience:
        "Mini PC owners adding desktop RTX GPUs for faster token generation, fine-tuning, and rendering.",
      keywords: [
        "OCuLink eGPU dock",
        "PCIe 4.0 x4 dock",
        "mini PC eGPU",
        "local AI GPU stand",
        "casesini",
      ],
    },
    variants: [
      {
        id: "var_dock_std",
        sku: "CSN-ACC-OCUDOCK-STD",
        supplier_sku_id: "TB-858019-STD",
        source_variant_name: "标准版 (含50cm线)",
        name_th: "ชุดมาตรฐาน (พร้อมสาย 50cm)",
        name_en: "Standard Kit (50cm Cable)",
        attributes: { cable: "50cm", enclosure: "Open Frame" },
        source_price: 459,
        source_currency: "CNY",
        weight_g: 1100,
        sort_order: 1,
      },
      {
        id: "var_dock_pro",
        sku: "CSN-ACC-OCUDOCK-PRO",
        supplier_sku_id: "TB-858019-PRO",
        source_variant_name: "Pro 支架套装 (含80cm屏蔽线 + 显卡防弯柱)",
        name_th: "ชุด Pro (สาย 80cm + ขาค้ำ GPU)",
        name_en: "Pro Kit (80cm Cable + GPU Brace)",
        attributes: { cable: "80cm", brace: "Included" },
        source_price: 589,
        source_currency: "CNY",
        weight_g: 1320,
        sort_order: 2,
      },
    ],
  },
];

export async function seedDemoCatalog(db: AppDb): Promise<{
  productsSeeded: number;
  variantsSeeded: number;
}> {
  const fxRow = await ensureDefaultFxRules(db);
  const rules = fxRowToInput(fxRow);

  let productsSeeded = 0;
  let variantsSeeded = 0;
  const now = new Date();

  for (const item of DEMO_PRODUCTS) {
    await db
      .insert(schema.products)
      .values({
        id: item.id,
        slug: item.slug,
        category: item.category,
        status: item.status,
        source_platform: item.source_platform,
        source_url: item.source_url,
        source_item_id: item.source_item_id,
        source_endpoint_used: item.source_endpoint_used,
        source_fetched_at: now,
        source_price_range: item.source_price_range,
        eta_min_days: item.eta_min_days,
        eta_max_days: item.eta_max_days,
        th_content: item.th_content,
        en_content: item.en_content,
        images: [],
        created_at: now,
        updated_at: now,
      })
      .onConflictDoNothing({ target: schema.products.id });
    productsSeeded += 1;

    for (const v of item.variants) {
      const calc = calculateVariantPricing(
        {
          source_price: v.source_price,
          source_currency: v.source_currency,
          category: item.category,
          weight_g: v.weight_g,
          override_thb: v.override_thb,
          override_usd: v.override_usd,
        },
        rules
      );

      await db
        .insert(schema.productVariants)
        .values({
          id: v.id,
          product_id: item.id,
          sku: v.sku,
          supplier_sku_id: v.supplier_sku_id,
          source_variant_name: v.source_variant_name,
          name_th: v.name_th,
          name_en: v.name_en,
          attributes: v.attributes,
          source_price: String(v.source_price),
          source_currency: v.source_currency,
          moq: v.moq ?? 1,
          tier_prices: v.tier_prices ?? null,
          weight_g: v.weight_g,
          weight_estimated: calc.weight_estimated,
          stock_status: v.stock_status ?? "preorder",
          source_image_url: null,
          hosted_image_url: null,
          override_thb:
            v.override_thb != null ? String(v.override_thb) : null,
          override_usd:
            v.override_usd != null ? String(v.override_usd) : null,
          price_thb: String(calc.price_thb),
          price_usd: String(calc.price_usd),
          est_margin_pct: String(calc.est_margin_pct),
          sort_order: v.sort_order,
        })
        .onConflictDoNothing({ target: schema.productVariants.id });
      variantsSeeded += 1;
    }
  }

  // Seed one realistic active pre-order batch + sample order for /track & /admin demo
  const batchId = "batch_2026_w52_cn";
  await db
    .insert(schema.preorderBatches)
    .values({
      id: batchId,
      batch_code: "CSN-CN-2026W52",
      supplier_po_refs: ["TB-PO-88920144", "ALI-PO-16012988"],
      warehouse_code: "GZ-WH02",
      shipping_agent: "J&T Cargo CN-TH",
      cn_master_tracking: "CNTH-202612-8899",
      notes: "ล็อตรวม Mini PC & Edge AI สัปดาห์สุดท้ายของปี",
      stage: "china_warehouse",
      eta_arrival_th: "2027-01-08",
      created_at: now,
      updated_at: now,
    })
    .onConflictDoNothing({ target: schema.preorderBatches.id });

  const sampleOrderId = "ord_demo_0001";
  const [existingOrder] = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(eq(schema.orders.id, sampleOrderId))
    .limit(1);

  if (!existingOrder) {
    const sampleVariant = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, "var_aix1_32_1t"))
      .limit(1);

    const unitPrice = sampleVariant[0]?.price_thb ?? "36990";
    const orderCreated = new Date(now.getTime() - 1000 * 60 * 60 * 48);
    const orderedAt = new Date(now.getTime() - 1000 * 60 * 60 * 36);
    const arrivedWhAt = new Date(now.getTime() - 1000 * 60 * 60 * 8);

    await db
      .insert(schema.orders)
      .values({
        id: sampleOrderId,
        order_number: "CSN-202612-0001",
        customer_name: "Demo Lab Customer",
        customer_email: "demo@casesini.com",
        customer_phone: "0812345678",
        shipping_address: {
          line1: "99/1 Tech Park Road",
          district: "Pathum Wan",
          province: "Bangkok",
          postal_code: "10330",
          country_code: "TH",
        },
        locale: "th",
        currency: "THB",
        subtotal: unitPrice,
        shipping_fee: "0",
        total_amount: unitPrice,
        payment_provider: "paysolutions",
        payment_status: "paid",
        payment_ref: "PS2026120001",
        gateway_transaction_id: "DEMO-TXN-9001",
        payment_meta: { method: "promptpay", demo: true },
        preorder_consent_at: orderCreated,
        batch_id: batchId,
        fulfillment_stage: "china_warehouse",
        tracking_number: null,
        carrier: null,
        created_at: orderCreated,
        updated_at: arrivedWhAt,
      })
      .onConflictDoNothing({ target: schema.orders.id });

    await db
      .insert(schema.orderItems)
      .values({
        id: "oi_demo_0001",
        order_id: sampleOrderId,
        product_id: "prod_minisforum_ai_x1",
        variant_id: "var_aix1_32_1t",
        sku: "CSN-MPC-AIX1-32G1T",
        supplier_sku_id: "5810293011002",
        source_url: "https://detail.tmall.com/item.htm?id=860120491021",
        source_variant_name: "32GB DDR5 + 1TB NVMe",
        title_snapshot: "Minisforum AI X1 Pro — 32GB DDR5 / 1TB NVMe SSD",
        qty: 1,
        unit_price: unitPrice,
        currency: "THB",
        source_price_snapshot: "5399",
        source_currency_snapshot: "CNY",
        procurement_status: "qc_passed",
        supplier_po_ref: "TB-PO-88920144",
        cn_tracking_number: "SF1450998821234",
        actual_source_cost: "5399",
        procurement_note: "เปิดกล่องเช็คสเปกและอุปกรณ์ครบเรียบร้อย",
        bought_at: orderedAt,
        qc_passed_at: arrivedWhAt,
      })
      .onConflictDoNothing({ target: schema.orderItems.id });

    await db
      .insert(schema.orderTimelineEvents)
      .values([
        {
          id: "evt_demo_1",
          order_id: sampleOrderId,
          stage: "pending_procurement",
          note_th: "ยืนยันยอดชำระ PromptPay เรียบร้อย รอจัดซื้อจากซัพพลายเออร์",
          note_en: "PromptPay payment verified. Queued for supplier procurement.",
          created_at: orderCreated,
        },
        {
          id: "evt_demo_2",
          order_id: sampleOrderId,
          stage: "ordered",
          note_th: "สั่งซื้อกับร้านค้าต้นทางแล้ว (ล็อต CSN-CN-2026W52)",
          note_en: "Supplier order placed under batch CSN-CN-2026W52.",
          created_at: orderedAt,
        },
        {
          id: "evt_demo_3",
          order_id: sampleOrderId,
          stage: "china_warehouse",
          note_th: "สินค้าถึงคลังกวางโจว (GZ-WH02) ผ่าน QC เบื้องต้นแล้ว เตรียมส่งมาไทย",
          note_en: "Arrived at Guangzhou warehouse (GZ-WH02) and passed initial QC.",
          created_at: arrivedWhAt,
        },
      ])
      .onConflictDoNothing({ target: schema.orderTimelineEvents.id });
  }

  // Dev-only extra pending_procurement demo order (30h waiting -> shows >24h SLA pill)
  if (process.env.NODE_ENV === "development") {
    const pendingOrderId = "ord_demo_0002";
    const [existingPending] = await db
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(eq(schema.orders.id, pendingOrderId))
      .limit(1);

    if (!existingPending) {
      const dockVar = await db
        .select()
        .from(schema.productVariants)
        .where(eq(schema.productVariants.id, "var_dock_std"))
        .limit(1);
      const unitPrice = dockVar[0]?.price_thb ?? "4490";
      const total = String(Number(unitPrice) * 2);
      const paid30hAgo = new Date(now.getTime() - 1000 * 60 * 60 * 30);

      await db
        .insert(schema.orders)
        .values({
          id: pendingOrderId,
          order_number: "CSN-202612-0002",
          customer_name: "Somchai Dev (Demo Pending)",
          customer_email: "somchai.dev@casesini.com",
          customer_phone: "0891112233",
          shipping_address: {
            line1: "42/7 Rama 9 Road",
            district: "Huai Khwang",
            province: "Bangkok",
            postal_code: "10310",
            country_code: "TH",
          },
          locale: "th",
          currency: "THB",
          subtotal: total,
          shipping_fee: "0",
          total_amount: total,
          payment_provider: "paysolutions",
          payment_status: "paid",
          payment_ref: "PS2026120002",
          gateway_transaction_id: "DEMO-TXN-9002",
          payment_meta: { method: "promptpay", demo: true },
          preorder_consent_at: paid30hAgo,
          batch_id: null,
          fulfillment_stage: "pending_procurement",
          created_at: paid30hAgo,
          updated_at: paid30hAgo,
        })
        .onConflictDoNothing({ target: schema.orders.id });

      await db
        .insert(schema.orderItems)
        .values({
          id: "oi_demo_0002",
          order_id: pendingOrderId,
          product_id: "prod_oculink_egpu_dock",
          variant_id: "var_dock_std",
          sku: "CSN-ACC-OCUDOCK-STD",
          supplier_sku_id: "TB-858019-STD",
          source_url: "https://item.taobao.com/item.htm?id=858019442107",
          source_variant_name: "标准版 OCuLink 64G + 线缆",
          title_snapshot: "OCuLink 64Gbps eGPU Dock — แท่นต่อการ์ดจอแยกสำหรับมินิพีซี",
          qty: 2,
          unit_price: unitPrice,
          currency: "THB",
          source_price_snapshot: "459",
          source_currency_snapshot: "CNY",
          procurement_status: "pending",
        })
        .onConflictDoNothing({ target: schema.orderItems.id });

      await db
        .insert(schema.orderTimelineEvents)
        .values({
          id: "evt_demo_pending_1",
          order_id: pendingOrderId,
          stage: "pending_procurement",
          note_th: "ยืนยันยอดชำระ PromptPay เรียบร้อย รอจัดซื้อจากซัพพลายเออร์",
          note_en: "PromptPay payment verified. Queued for supplier procurement.",
          created_at: paid30hAgo,
        })
        .onConflictDoNothing({ target: schema.orderTimelineEvents.id });
    }
  }

  return { productsSeeded, variantsSeeded };
}
