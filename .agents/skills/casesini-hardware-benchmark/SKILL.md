---
name: casesini-hardware-benchmark
description: Standardized benchmark, AI readiness, thermal/power, and Local LLM Model Fit workflow for CASESINI compute hardware (`mini-pc`, Local PC/workstation, `edge-ai`, `local-ai`). Automatically invoked during `/tabao listing` and `/casesini listing` for compute products, or directly via `/casesini-benchmark` / `/casesini benchmark`. Enforces zero-fabrication 3-tier source attribution (`lab_tested`, `manufacturer`, `chip_reference`), outputs both standardized bilingual `specs` keys (for instant storefront/SEO rendering) and structured `benchmarks[]` + `ai_profile` JSON payloads, and produces a human-review benchmark table.
---

# `/casesini-benchmark` — Compute & AI Hardware Benchmark Skill

Modeled after comprehensive real-world hardware reviews (CPU/Storage/AI/Workstation/Thermal/Offline LLM/Reliability proof, e.g., NotebookSPEC's ASUS NUC 16 Pro evaluation) and tailored for CASESINI's bilingual TH/EN storefront (`casesini.com`), Schema.org JSON-LD (`additionalProperty`), and AI search discovery (`/llms-full.txt`).

## When to Invoke

- **Automatically** during **Stage 2 / Stage 5** of `/tabao listing` and `/casesini listing` whenever a product belongs to `mini-pc`, `edge-ai`, or `local-ai` (or a `gadgets` eGPU dock / compute node).
- **Directly** when the user asks to benchmark, add AI/LLM scores, or upgrade hardware proof on existing or new listings (`/casesini-benchmark <slug>`).

---

## 1. Non-Negotiable Zero-Fabrication & 3-Tier Source Rules

Every single performance number **must** carry an explicit source tag. Never invent a score, FPS, or `tok/s` without evidence.

| Source Type (`source_type`) | Inline Spec Tag (EN / TH) | Allowed When |
| :--- | :--- | :--- |
| `lab_tested` | `[Lab Tested]` / `[ทดสอบจริง]` | Tested physically in-house by CASESINI on that exact SKU. **Never use for supplier/web data.** |
| `manufacturer` | `[Manufacturer]` / `[ผู้ผลิต]` | Official datasheet, vendor listing page, or verified product infographic (`image_ocr`). |
| `chip_reference` | `[Chip Ref]` / `[อ้างอิงชิป]` | Verified benchmark databases (Notebookcheck, PassMark, Tom's Hardware, AMD/Intel official specs, CPU-Monkey) for the **same silicon** under comparable TDP. Always display as ranges when chassis tuning varies. |

If a metric cannot be verified from any of the three tiers, **omit it honestly** and note it in the Review Table.

---

## 2. The 4-Profile Benchmark Matrix

Choose the primary profile matching the product's real workload:

### A. `mini-pc` (Office / Homelab / Soft Router / 24/7)
| Category | Required / Target Metrics | Why Buyers Care |
| :--- | :--- | :--- |
| **CPU Productivity** | Cinebench R23 (SC/MC) or PassMark CPU Mark (include per-tier guide if multi-CPU SKU) | Quantifies N100 vs N150 vs R2314 vs 5400U vs i5-12450H vs 125H |
| **Storage & Network** | M.2 slot generation (PCIe 3.0/4.0/5.0) + LAN class (1G / Dual 2.5G) | Bottleneck check for Proxmox, NAS, OPNsense/pfSense |
| **Thermal & Power** | Nominal TDP (W), adapter wattage, acoustic noise (dBA if known) | Electricity cost for 24/7 uptime and desk quietness |
| **Display & Media** | Simultaneous 4K/8K displays + AV1/H.265/QuickSync support | Plex/Jellyfin transcoding & multi-monitor trading/office |

### B. `local-pc` (Mini Workstation / Creator / eGPU-Ready)
| Category | Required / Target Metrics | Why Buyers Care |
| :--- | :--- | :--- |
| **Workstation & Creator** | Cinebench R23/2024 MC, PCMark 10 / Blender / SPECworkstation (if cited) | Proves compact chassis replaces a desktop tower |
| **iGPU / eGPU** | iGPU class (Arc B390, Radeon 890M, etc.), 1080p game ref FPS if verified, OCuLink 64Gbps vs USB4 40Gbps | Shows real graphics and eGPU headroom |
| **Thermal Stability** | Sustained cooling architecture (heatpipes, vapor chamber, dual fan, throttling claims) | Prevents thermal drop during long renders |
| **Upgradeability** | RAM type (SO-DIMM upgradeable vs Soldered), max GB, M.2 count/Gen, tool-free access | Avoids buyer surprise about future RAM/SSD upgrades |

### C. `edge-ai` (Fanless Industrial / Vision AI / Robotics / IoT)
| Category | Required / Target Metrics | Why Buyers Care |
| :--- | :--- | :--- |
| **AI & Vision Compute** | INT8 TOPS (when NPU/GPU present), OpenVINO/TensorRT/ONNX support, YOLOv8/camera stream ref if available | Translates TOPS into real CCTV/robotics throughput |
| **Thermal & Power** | Fanless 0 dBA passive rating, TDP envelope (W), operating temp range (e.g. `-10°C to 65°C`) | Essential for factory floors, vehicles, and hot Thai enclosures |
| **Industrial Reliability** | Auto Power-On, Watchdog, MTBF, MIL-STD-810H, warranty term, 24/7 duty | Decides B2B/industrial adoption |
| **Edge I/O & OS** | Dual LAN, COM RS232/485/422, GPIO/CAN/CSI, 4G/5G ready, Ubuntu/Linux/ROS2/Docker | Immediate field compatibility check |

### D. `local-ai` (Private Offline LLM / Local RAG / Coding / ComfyUI)
| Category | Required / Target Metrics | Why Buyers Care |
| :--- | :--- | :--- |
| **Memory Architecture** *(critical)* | Max RAM (GB), Upgradeable vs Soldered, Memory Bandwidth (GB/s), Max shared VRAM (if known) | Capacity decides model size; bandwidth drives `tok/s` |
| **AI Compute Split** | NPU TOPS + iGPU TOPS + Total Platform TOPS | Separates background Copilot/vision AI from LLM compute |
| **LLM Throughput** | `tok/s` (Prompt Processing & Token Generation) with explicit model & quantization (e.g. `Qwen3.5-35B`) | Real interactive speed instead of marketing TOPS |
| **Model Fit Matrix (Q4_K_M)** | Rating for `7B–8B`, `12B–14B`, `32B–35B`, `70B`: `optimal` / `good` / `tight` / `not_recommended` | Mirrors real offline demos (e.g. Qwen 3, Gemma 4 12B QAT) |
| **Storage Cold-Load & Stack** | PCIe 4.0 vs 5.0 NVMe speed class (model load time), `100% Offline Ready`, Ollama/LM Studio/llama.cpp/Local RAG, vPro/fTPM | Enterprise privacy & fast model switching |

---

## 3. Standardized Bilingual Spec Keys (Storefront + Auto-Hydration Contract)

Always merge these keys into **both** `th.specs` and `en.specs` (**never delete** existing product specs). The CASESINI storefront (`src/lib/benchmarks.ts` & `ProductBenchmarkSection.tsx`) automatically renders rich KPI cards, benchmark grids, Model Fit matrices, CPU tier bars, and reliability badges from these keys **even before structured JSONB fields are synced**.

| Purpose | `en.specs` Key | `th.specs` Key | Format Convention |
| :--- | :--- | :--- | :--- |
| AI Compute | `AI Compute` | `พลังประมวลผล AI` | `<NPU> TOPS NPU + <iGPU> TOPS iGPU = <Total> TOPS · <model tok/s> [Manufacturer\|Chip Ref]` |
| Memory Bandwidth | `Memory Bandwidth` | `แบนด์วิดท์หน่วยความจำ` | `<Type> up to <X>GB (<MT/s> · ~<BW> GB/s · Upgradeable\|Non-upgradeable)` |
| LLM Model Fit | `LLM Model Fit` | `ขนาดโมเดล LLM ที่รองรับ` | `7B–8B: Optimal (...) \| 12B–14B: Optimal (...) \| 32B: Good (...) \| 70B: Tight (...)` *(TH ratings: `ลื่นมาก`, `ใช้งานได้ดี`, `ตึง`, `ไม่แนะนำ`)* |
| CPU / GPU Benchmark | `CPU Benchmark` | `ผลทดสอบ CPU (อ้างอิงชิป)` | Semicolon-separated: `<CPU>: Cinebench R23 ~SC / ~MC · PassMark ~X [Chip Ref]; ...` |
| Storage Speed | `Storage Speed` | `ความเร็วสตอเรจ` | `<PCIe class / MB/s> · <LAN/expansion>` |
| Thermal & Power | `Thermal & Power` | `การระบายความร้อนและกำลังไฟ` | `<TDP W> · <Cooling> · <dBA or Temp °C> [Manufacturer]` |
| Reliability / 24-7 | `Reliability / 24-7` | `ความทนทาน 24/7` | Middle-dot separated badges: `Dual 2.5GbE · Auto Power-On · Tool-Free · 36-Mo Warranty` |
| Local AI Stack | `Local AI Stack` | `ซอฟต์แวร์ Local AI` | `100% Offline Ready · Ollama, LM Studio, llama.cpp, Local RAG (PDF/Docs)` |
| CPU Tier Guide *(multi-CPU SKUs)* | `CPU Tier Guide` | `เทียบระดับ CPU ในรุ่น` | Pipe-separated: `<CPU> (<TDP> · ~<R23> R23) — <Best workload> \| ...` |

---

## 4. Structured JSONB Schema (`benchmarks[]` & `ai_profile`)

When updating or creating a product via a CASESINI MCP server that supports `benchmarks` and `ai_profile` inside `th` / `en`:

```json
{
  "benchmarks": [
    {
      "category": "cpu",
      "metric": "Core Ultra 7 356H — Cinebench R23",
      "value": "~2,010–2,110 SC / ~18,100–20,700 MC",
      "tool": "Cinebench R23",
      "note": "Varies by BIOS power mode (45W Quiet / 70W Balanced)",
      "source_type": "chip_reference"
    },
    {
      "category": "ai",
      "metric": "Qwen3.5-35B Inference",
      "value": "Up to 23.86 tok/s",
      "tool": "Local LLM",
      "source_type": "manufacturer"
    }
  ],
  "ai_profile": {
    "profile_type": "local-ai",
    "npu_tops": "50 TOPS",
    "igpu_tops": "40 TOPS",
    "total_tops": "90 TOPS",
    "memory_bandwidth_gbs": "~89.6–115 GB/s",
    "max_ram_gb": 128,
    "ram_upgradeable": true,
    "tdp_profile": "65–70W Balanced / 45W Quiet",
    "storage_speed": "Dual M.2 PCIe 5.0 (up to 14,000 MB/s class)",
    "upgrade_access": "Tool-Free Slide-Out Chassis",
    "offline_ready": true,
    "supported_runtimes": ["Ollama", "LM Studio", "llama.cpp", "OpenVINO", "Local RAG"],
    "reliability_badges": ["Intel vPro", "Dual 10GbE SFP+", "10GbE RJ45", "Tool-Free Chassis"],
    "model_fit": [
      { "model_tier": "7B–8B (Q4)", "rating": "optimal", "note": "Fast offline chat & automation" },
      { "model_tier": "32B–35B (Q4)", "rating": "good", "est_speed": "up to 23.86 tok/s", "note": "64GB+ RAM recommended" },
      { "model_tier": "70B (Q4)", "rating": "tight", "est_speed": "~4–6 tok/s est.", "note": "Requires 128GB RAM" }
    ],
    "cpu_tiers": [
      { "cpu": "Core Ultra 5 336H", "tdp": "45–65W", "r23_multi": "~13,900 R23", "best_for": "Enterprise vPro & 14B–32B AI", "score_pct": 72 },
      { "cpu": "Core Ultra 7 356H", "tdp": "65–70W", "r23_multi": "~19,400 R23", "best_for": "Heavy 32B–70B Local LLM & 10GbE Node", "score_pct": 100 }
    ]
  }
}
```

---

## 5. Step-by-Step Execution Checklist

1. **Identify exact silicon & memory config** from supplier text + `image_ocr` (CPU SKU(s), core/thread count, TDP, RAM type/speed/max GB, soldered vs SO-DIMM, M.2 Gen, cooling, I/O).
2. **Research verified reference data** using `search_web` when supplier infographics omit benchmarks (record Cinebench R23 SC/MC, PassMark, NPU/Total TOPS, theoretical dual-channel memory bandwidth `MT/s × bus_bytes / 1000`).
3. **Evaluate Local LLM Model Fit** strictly from memory capacity & bandwidth:
   - `7B–8B Q4_K_M` ≈ ~5 GB
   - `12B–14B Q4_K_M` ≈ ~9 GB
   - `32B–35B Q4_K_M` ≈ ~20 GB
   - `70B Q4_K_M` ≈ ~42–48 GB
4. **Never fabricate `lab_tested` scores.** Tag supplier numbers `manufacturer` and database ranges `chip_reference`.
5. **Merge into `th.specs` + `en.specs` (and `benchmarks[]` + `ai_profile`)** while keeping all existing specs, `image_alts`, `video_url`, and variants intact.
6. **Verify privacy guardrails:** zero supplier URLs, costs, margins, or transport details inside any benchmark text.
7. **Present the Benchmark Summary Table** inside the Stage 7 Human Review Gate before publishing.

---

## 6. Variant-Aware Dynamic Benchmarks (Multi-CPU / RAM / SSD Listings)

For listings with multiple CPUs, RAM sizes, or SSD capacities (e.g. `limyee-m10`, `jiuhua-ipc107`, `minisforum-ms-03`), CASESINI's storefront (`src/lib/cpu-reference.ts` + `ProductBenchmarkSection.tsx`) **automatically updates** benchmark panels whenever the shopper clicks a variant:

- Populate clean `variant.attributes.cpu` (exact silicon token like `Intel N100`, `Core i5-12450H`, `Core Ultra 7 356H`) and `variant.attributes.config` (`Barebone`, `16GB + 512GB`, `64GB + 2TB`, `32GB RAM · No SSD`).
- The PDP automatically displays the selected CPU's Cinebench R23 / PassMark / TDP reference, recomputes the `Local LLM Model Fit` matrix from the selected RAM capacity (or shows BYO RAM guidance on Barebone), adds SSD capacity guidance, highlights & enables 1-click jumping in the CPU Tier comparison bar, and renders a 1-line quick-preview strip beside the price.
- Add any brand-new CPU silicon not yet present in `src/lib/cpu-reference.ts` (`CPU_REFERENCE_DB`) with verified `[Chip Ref]` scores so multi-CPU products always render accurately.
