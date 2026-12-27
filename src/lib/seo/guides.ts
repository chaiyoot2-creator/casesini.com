import type { FaqItem } from "./schema";
import type { SupportedLocale } from "./metadata";

export interface GuideComparisonRow {
  spec: string;
  colA: string;
  colB: string;
}

export interface GuideSection {
  heading: string;
  body: string;
  bullets?: string[];
}

export interface GuideLocalizedContent {
  title: string;
  metaTitle: string;
  metaDescription: string;
  tag: string;
  readingTime: string;
  directAnswer: string;
  comparisonTitle: string;
  comparisonColA: string;
  comparisonColB: string;
  comparisonRows: GuideComparisonRow[];
  sections: GuideSection[];
  faqs: FaqItem[];
}

export interface BuyingGuide {
  slug: string;
  publishedAt: string;
  updatedAt: string;
  relatedProductSlugs: string[];
  relatedCategories: string[];
  th: GuideLocalizedContent;
  en: GuideLocalizedContent;
}

export const BUYING_GUIDES: BuyingGuide[] = [
  {
    slug: "local-ai-mini-pc-buying-guide",
    publishedAt: "2026-04-01",
    updatedAt: "2026-04-20",
    relatedProductSlugs: [
      "minisforum-ai-x1-pro-ryzen-ai-9-hx370",
      "evo-x2-ryzen-ai-max-395-128gb-local-llm-box",
      "oculink-64gbps-egpu-dock-cnc-chassis",
    ],
    relatedCategories: ["mini-pc", "local-ai", "accessories"],
    th: {
      title:
        "เลือก Mini PC รัน Local AI รุ่นไหนดี: เทียบ Ryzen AI 9 HX 370 vs AI Max 395 128GB",
      metaTitle:
        "เลือก Mini PC รัน Local AI รุ่นไหนดี: HX 370 vs AI Max 395 128GB",
      metaDescription:
        "คู่มือเลือก Mini PC รัน Local LLM แบบไม่ง้อคลาวด์ เทียบสเปกจริงระหว่าง Minisforum AI X1 Pro (HX 370 + OCuLink) กับเครื่อง Unified Memory 128GB พร้อมงบประมาณ",
      tag: "Local AI & Mini PC",
      readingTime: "อ่าน 4 นาที",
      directAnswer:
        "ถ้าคุณรันโมเดลขนาด 7B–14B, ใช้เขียนโค้ด หรืออยากต่อการ์ดจอแยกในอนาคต เลือก Minisforum AI X1 Pro (Ryzen AI 9 HX 370 + OCuLink) จะคุ้มงบและอัปเกรด RAM/SSD เองได้ แต่ถ้าต้องการโหลดโมเดล 32B–70B แบบออฟไลน์ในกล่องเดียวจบโดยไม่ต่อ eGPU ให้ไปที่เครื่อง Unified Memory 128GB (Ryzen AI Max+ 395) ทันที",
      comparisonTitle: "ตารางเทียบสเปกสำหรับงาน Local AI",
      comparisonColA: "Minisforum AI X1 Pro (HX 370)",
      comparisonColB: "EVO-X2 (AI Max+ 395 / 128GB)",
      comparisonRows: [
        {
          spec: "หน่วยความจำสูงสุด",
          colA: "อัปเกรดได้ถึง 96GB DDR5 SO-DIMM",
          colB: "128GB LPDDR5X Unified Memory (แชร์ GPU สูงสุด ~96GB)",
        },
        {
          spec: "โมเดล LLM ที่เหมาะ",
          colA: "7B – 14B (หรือใหญ่กว่าเมื่อต่อ eGPU)",
          colB: "32B – 70B (Q4_K_M) รันในกล่องเดียว",
        },
        {
          spec: "การขยายการ์ดจอแยก",
          colA: "มีพอร์ต OCuLink 64Gbps + Dual USB4",
          colB: "เน้นใช้ iGPU 40 CUs ในตัว + Unified Memory",
        },
        {
          spec: "ช่องเก็บข้อมูล NVMe",
          colA: "3× M.2 2280 PCIe 4.0",
          colB: "2× M.2 NVMe PCIe 4.0",
        },
        {
          spec: "เหมาะกับใคร",
          colA: "สาย Dev, Homelab, คนที่มีหรือจะซื้อการ์ดจอแยก",
          colB: "ทีมวิจัย, นักพัฒนา Agent, คนที่ต้องการรัน 70B เงียบๆ บนโต๊ะ",
        },
      ],
      sections: [
        {
          heading: "1. ดูขนาดโมเดลก่อนดูค่า TOPS",
          body: "หลายคนเลือกเครื่องจากตัวเลข NPU TOPS เพียงอย่างเดียว แต่ในการรัน Ollama หรือ llama.cpp จริง ตัวแปรสำคัญที่สุดคือความจุหน่วยความจำที่ GPU เข้าถึงได้และแบนด์วิดท์หน่วยความจำ (GB/s)",
          bullets: [
            "โมเดล 7B–8B (Q4): ใช้หน่วยความจำประมาณ 5–6GB เครื่อง RAM 32GB เอาอยู่สบาย",
            "โมเดล 14B–32B (Q4): ใช้ราว 10–22GB ควรมี RAM 64GB หรือการ์ดจอแยก VRAM 24GB",
            "โมเดล 70B (Q4_K_M): ใช้ราว 42–48GB ต้องใช้เครื่อง Unified Memory 128GB หรือการ์ดจอหลายใบ",
          ],
        },
        {
          heading: "2. เลือกสายอัปเกรด (HX 370 + OCuLink) เมื่อไหร่?",
          body: "Minisforum AI X1 Pro มีข้อได้เปรียบตรงที่ซื้อแบบ Barebone หรือ 32GB ก่อนได้ แล้วเพิ่ม RAM เป็น 64–96GB หรือเสียบ OCuLink 64Gbps eGPU Dock กับการ์ดจอ RTX 4090/5090 ในภายหลังโดยคอขวดน้อยกว่า USB4 มาก",
        },
        {
          heading: "3. เลือกกล่องเดียวจบ (Unified Memory 128GB) เมื่อไหร่?",
          body: "ถ้าโต๊ะทำงานมีพื้นที่จำกัด ไม่อยากตั้งพาวเวอร์ซัพพลายและการ์ดจอเปลือยนอกเคส และต้องการเปิดโมเดล 70B ทิ้งไว้รัน AI Agent ตลอดวันแบบกินไฟต่ำ EVO-X2 128GB ตอบโจทย์กว่าอย่างชัดเจน",
        },
      ],
      faqs: [
        {
          question: "Mini PC รัน Local AI เปิดทิ้งไว้ 24 ชั่วโมงได้ไหม?",
          answer:
            "ได้ครับ ทั้งสองรุ่นออกแบบระบบระบายความร้อนสำหรับโหลดต่อเนื่อง เสียงเงียบกว่าเครื่อง PC การ์ดจอคู่ และกินไฟต่ำกว่ามาก เหมาะกับการรันเป็นเซิร์ฟเวอร์ AI ส่วนตัวในบ้านหรือออฟฟิศ",
        },
        {
          question: "ใช้กับ Ollama, LM Studio และ Open WebUI ได้ทันทีไหม?",
          answer:
            "ใช้งานได้ทันทีทั้งบน Windows และ Linux (ROCm / Vulkan) เพียงติดตั้ง Ollama หรือ LM Studio แล้วดาวน์โหลดโมเดล GGUF ก็เริ่มใช้งานแบบออฟไลน์ได้ทันที",
        },
        {
          question: "พรีออเดอร์กับ CASESINI ใช้เวลากี่วันและมีตรวจเครื่องก่อนไหม?",
          answer:
            "ใช้เวลา 7–15 วันถึงไทย ตรวจเช็กรุ่นสเปกและสภาพเครื่องที่คลังจีนก่อนส่งถึงไทย พร้อมแจ้งเตือน 6 ขั้นตอนผ่าน Email และ LINE OA",
        },
      ],
    },
    en: {
      title:
        "How to Choose a Local AI Mini PC: Ryzen AI 9 HX 370 vs AI Max 395 (128GB)",
      metaTitle:
        "Local AI Mini PC Guide: Ryzen AI 9 HX 370 vs AI Max 395 128GB",
      metaDescription:
        "Compare Minisforum AI X1 Pro (HX 370 + OCuLink) against 128GB Unified Memory workstations for running 7B–70B local LLMs offline on your desk.",
      tag: "Local AI & Mini PC",
      readingTime: "4 min read",
      directAnswer:
        "Pick the Minisforum AI X1 Pro (Ryzen AI 9 HX 370 + native OCuLink) if you run 7B–14B models, want socketed DDR5/triple M.2 upgradability, or plan to attach a desktop eGPU later. Pick a 128GB unified memory box (Ryzen AI Max+ 395) if you want private 32B–70B LLM inference inside one quiet desktop enclosure without an external GPU dock.",
      comparisonTitle: "Spec Comparison for Local LLM Workloads",
      comparisonColA: "Minisforum AI X1 Pro (HX 370)",
      comparisonColB: "EVO-X2 (AI Max+ 395 / 128GB)",
      comparisonRows: [
        {
          spec: "Memory Capacity",
          colA: "Socketed DDR5 SO-DIMM up to 96GB",
          colB: "128GB LPDDR5X Unified Memory (~96GB GPU allocatable)",
        },
        {
          spec: "Target LLM Sizes",
          colA: "7B–14B standalone (larger with eGPU)",
          colB: "32B–70B (Q4_K_M) in a single box",
        },
        {
          spec: "GPU Expansion",
          colA: "Native OCuLink 64Gbps + Dual USB4",
          colB: "Integrated 40-CU GPU + high-bandwidth unified pool",
        },
        {
          spec: "NVMe Storage",
          colA: "3× M.2 2280 PCIe 4.0",
          colB: "2× M.2 NVMe PCIe 4.0",
        },
        {
          spec: "Best Fit",
          colA: "Developers, homelabs, and OCuLink eGPU owners",
          colB: "Private 70B LLM teams and zero-clutter desks",
        },
      ],
      sections: [
        {
          heading: "1. Size your memory pool before chasing NPU TOPS",
          body: "In real Ollama and llama.cpp workloads, model fit and memory bandwidth decide speed far more than headline NPU TOPS.",
          bullets: [
            "7B–8B (Q4): ~5–6GB footprint; runs comfortably on 32GB DDR5.",
            "14B–32B (Q4): ~10–22GB footprint; pair 64GB RAM or a 24GB eGPU.",
            "70B (Q4_K_M): ~42–48GB footprint; requires 128GB unified memory or multi-GPU rigs.",
          ],
        },
        {
          heading: "2. When the modular HX 370 + OCuLink path wins",
          body: "Starting with a Minisforum AI X1 Pro lets you keep upfront costs lower, drop in three NVMe drives for model storage, and later plug in an OCuLink 64Gbps dock for desktop GPU throughput.",
        },
        {
          heading: "3. When 128GB unified memory wins",
          body: "If you want a quiet 24/7 local LLM server that loads 70B models with zero external PSU clutter on your desk, the EVO-X2 128GB avoids multi-GPU noise and power spikes.",
        },
      ],
      faqs: [
        {
          question: "Can these mini PCs run 24/7 as a private AI server?",
          answer:
            "Yes. Both are engineered for sustained workstation loads with quieter acoustics and lower idle wattage than tower multi-GPU rigs.",
        },
        {
          question: "Do they work with Ollama and LM Studio out of the box?",
          answer:
            "Yes. Both run Ollama, llama.cpp, and LM Studio on Windows or Linux with Vulkan/ROCm acceleration.",
        },
        {
          question: "How long is pre-order delivery to Thailand?",
          answer:
            "7–15 days to Thailand with China warehouse QC and 6-stage Email/LINE OA status updates.",
        },
      ],
    },
  },
  {
    slug: "edge-ai-jetson-vs-mini-pc",
    publishedAt: "2026-04-05",
    updatedAt: "2026-04-20",
    relatedProductSlugs: [
      "jetson-orin-nano-super-8gb-edge-ai-kit",
      "minisforum-ai-x1-pro-ryzen-ai-9-hx370",
    ],
    relatedCategories: ["edge-ai", "mini-pc"],
    th: {
      title:
        "เทียบ Jetson Orin Nano Super 8GB vs Mini PC: โปรเจกต์ Vision และหุ่นยนต์ควรเริ่มจากอะไร",
      metaTitle:
        "เทียบ Jetson Orin Nano Super 8GB vs Mini PC สำหรับ Vision & หุ่นยนต์",
      metaDescription:
        "ตัดสินใจให้ชัดระหว่าง Jetson Orin Nano Super 8GB (67 TOPS, 25W, CUDA) กับ Mini PC x86 สำหรับงานกล้องตรวจจับวัตถุ ROS2 และ Edge AI",
      tag: "Edge AI & Robotics",
      readingTime: "อ่าน 3 นาที",
      directAnswer:
        "ถ้าโปรเจกต์ของคุณต้องติดบนหุ่นยนต์ โดรน กล้องหน้างาน หรือต้องใช้ระบบนิเวศ NVIDIA CUDA / TensorRT / DeepStream / MIPI CSI-2 ในงบไฟไม่เกิน 25W ให้เลือก Jetson Orin Nano Super 8GB แต่ถ้าวางตั้งโต๊ะรันหลายเซอร์วิส (Docker, LLM 14B+, หน้าเว็บ) และต้องการ RAM 32–64GB ให้เลือก Mini PC x86",
      comparisonTitle: "เทียบ Jetson Orin Nano Super 8GB กับ AI Mini PC",
      comparisonColA: "Jetson Orin Nano Super 8GB",
      comparisonColB: "Minisforum AI X1 Pro (x86)",
      comparisonRows: [
        {
          spec: "สถาปัตยกรรม & ซอฟต์แวร์",
          colA: "ARM64 + NVIDIA CUDA / TensorRT / JetPack 6",
          colB: "x86-64 + Windows / Linux (ROCm / Vulkan)",
        },
        {
          spec: "การใช้พลังงาน",
          colA: "7W / 15W / 25W (ต่อแบตเตอรี่ได้)",
          colB: "45W–65W+ (ไฟบ้าน AC)",
        },
        {
          spec: "พอร์ตฮาร์ดแวร์เฉพาะทาง",
          colA: "MIPI CSI-2 กล้องคู่ + GPIO 40-pin",
          colB: "OCuLink 64Gbps + Dual 2.5GbE + USB4",
        },
        {
          spec: "หน่วยความจำ",
          colA: "8GB LPDDR5 (102 GB/s)",
          colB: "อัปเกรดได้สูงสุด 96GB DDR5",
        },
      ],
      sections: [
        {
          heading: "เมื่อไหร่ที่ Jetson Orin Nano Super 8GB ชนะขาด",
          body: "งาน Computer Vision แบบเรียลไทม์ (เช่น YOLO, ตรวจจับชิ้นงานสายพาน, หุ่นยนต์ ROS2) พึ่งพา TensorRT และ DeepStream สูงมาก การมี CUDA Cores 1024 คอร์ในบอร์ดกินไฟ 25W พร้อมช่องต่อกล้อง MIPI และขา GPIO ทำให้ลงสนามจริงได้ทันทีโดยไม่ต้องแปลงโค้ด",
        },
        {
          heading: "ข้อควรระวังก่อนซื้อ Jetson 8GB",
          body: "หน่วยความจำ 8GB ถูกแชร์ระหว่างระบบ Linux และโมเดล AI จึงไม่เหมาะกับโมเดล LLM ขนาด 14B–32B แนะนำให้ติดตั้ง NVMe SSD เพิ่มแทนการใช้ microSD เพื่อลดโอกาสไฟล์ระบบพังเมื่อเปิดใช้งานต่อเนื่อง",
        },
      ],
      faqs: [
        {
          question: "Jetson Orin Nano Super 8GB ใช้กับกล้องเว็บแคม USB ได้ไหม?",
          answer:
            "ใช้ได้ทั้งกล้อง USB 3.2 (มีให้ 4 พอร์ต) และกล้องโมดูล MIPI CSI-2 คู่ เหมาะทั้งการทดสอบบนโต๊ะและการประกอบลงตัวหุ่นยนต์",
        },
        {
          question: "มือใหม่ที่เพิ่งเริ่ม ROS2 ควรเลือกรุ่นไหน?",
          answer:
            "Jetson Orin Nano Super 8GB มีเอกสารและแพ็กเกจ Isaac ROS จาก NVIDIA รองรับโดยตรง ทำให้เริ่มต้นและหาทางแก้ปัญหาได้เร็วกว่าบอร์ด ARM ทั่วไปมาก",
        },
      ],
    },
    en: {
      title:
        "Jetson Orin Nano Super 8GB vs Mini PC: Which Fits Your Vision & Robotics Build?",
      metaTitle:
        "Jetson Orin Nano Super 8GB vs Mini PC for Vision & Robotics",
      metaDescription:
        "Clear engineering comparison between NVIDIA Jetson Orin Nano Super 8GB (67 TOPS, 25W, CUDA) and an x86 AI Mini PC for vision pipelines and ROS2.",
      tag: "Edge AI & Robotics",
      readingTime: "3 min read",
      directAnswer:
        "Choose the Jetson Orin Nano Super 8GB when your build mounts on a robot, runs off batteries inside 7–25W, needs MIPI CSI-2 cameras or 40-pin GPIO, or depends on NVIDIA CUDA/TensorRT/DeepStream. Choose an x86 AI Mini PC when you need 32–96GB RAM, Docker services, and larger local LLMs on AC power.",
      comparisonTitle: "Jetson Orin Nano Super 8GB vs AI Mini PC",
      comparisonColA: "Jetson Orin Nano Super 8GB",
      comparisonColB: "Minisforum AI X1 Pro (x86)",
      comparisonRows: [
        {
          spec: "Stack & Ecosystem",
          colA: "ARM64 + NVIDIA CUDA / TensorRT / JetPack 6",
          colB: "x86-64 + Windows / Linux (ROCm / Vulkan)",
        },
        {
          spec: "Power Envelope",
          colA: "7W / 15W / 25W (battery-friendly)",
          colB: "45W–65W+ (AC desk power)",
        },
        {
          spec: "Hardware I/O",
          colA: "Dual MIPI CSI-2 + 40-pin GPIO",
          colB: "OCuLink 64Gbps + Dual 2.5GbE + USB4",
        },
        {
          spec: "Memory",
          colA: "8GB LPDDR5 (102 GB/s)",
          colB: "Socketed DDR5 up to 96GB",
        },
      ],
      sections: [
        {
          heading: "Where Jetson Orin Nano Super 8GB is unbeatable",
          body: "Real-time YOLO detection, factory inspection cameras, and Isaac ROS robotics pipelines benefit directly from TensorRT and 1024 CUDA cores inside a 25W envelope with native camera and GPIO headers.",
        },
        {
          heading: "Know the 8GB memory ceiling upfront",
          body: "Because Linux and your models share 8GB, keep workloads focused on vision and compact 1B–3B SLMs, and boot from an M.2 NVMe SSD instead of microSD for 24/7 reliability.",
        },
      ],
      faqs: [
        {
          question: "Can Jetson Orin Nano Super use standard USB cameras?",
          answer:
            "Yes. It provides four USB 3.2 Gen2 ports alongside dual MIPI CSI-2 connectors.",
        },
        {
          question: "Which option is easier for ROS2 beginners?",
          answer:
            "Jetson Orin Nano Super has official NVIDIA Isaac ROS containers and JetPack images, saving days of driver setup compared to generic ARM boards.",
        },
      ],
    },
  },
  {
    slug: "oculink-egpu-vs-unified-memory-llm",
    publishedAt: "2026-04-10",
    updatedAt: "2026-04-20",
    relatedProductSlugs: [
      "oculink-64gbps-egpu-dock-cnc-chassis",
      "minisforum-ai-x1-pro-ryzen-ai-9-hx370",
      "evo-x2-ryzen-ai-max-395-128gb-local-llm-box",
    ],
    relatedCategories: ["accessories", "mini-pc", "local-ai"],
    th: {
      title:
        "ต่อ OCuLink eGPU หรือซื้อเครื่อง Unified Memory 128GB ดี สำหรับรัน LLM ที่บ้าน",
      metaTitle:
        "OCuLink eGPU Dock vs Unified Memory 128GB รัน Local LLM แบบไหนคุ้มกว่า",
      metaDescription:
        "เทียบข้อดีข้อเสียระหว่างต่อ OCuLink 64Gbps eGPU กับการ์ดจอแยก vs ซื้อเครื่อง Unified Memory 128GB ทั้งความเร็ว Token, งานสร้างรูป/วิดีโอ และงบประมาณ",
      tag: "eGPU & Architecture",
      readingTime: "อ่าน 4 นาที",
      directAnswer:
        "ถ้าคุณเน้นงานสร้างภาพ/วิดีโอ (ComfyUI, Flux, Wan), เล่นเกม 4K หรือต้องการความเร็ว Prompt Processing สูงสุดบนโมเดล 7B–24B การต่อ OCuLink 64Gbps eGPU Dock กับการ์ดจอ NVIDIA CUDA เร็วกว่าอย่างชัดเจน แต่ถ้าเน้นรันโมเดลภาษา 70B+ ที่ต้องใช้หน่วยความจำเกิน 40GB เครื่อง Unified Memory 128GB ประหยัดงบและพื้นที่กว่ามาก",
      comparisonTitle: "เทียบ OCuLink eGPU กับ Unified Memory 128GB",
      comparisonColA: "Mini PC + OCuLink eGPU Dock",
      comparisonColB: "Unified Memory 128GB Box",
      comparisonRows: [
        {
          spec: "งานสร้างภาพ/วิดีโอ (ComfyUI)",
          colA: "เร็วมาก (ใช้ CUDA / Tensor Cores เต็มที่)",
          colB: "ช้ากว่าการ์ดจอแยกกลุ่ม RTX",
        },
        {
          spec: "ความจุโหลดโมเดล LLM",
          colA: "จำกัดตาม VRAM การ์ดจอ (12–24GB)",
          colB: "โหลดได้ถึง ~96GB+ (รัน 70B สบาย)",
        },
        {
          spec: "พื้นที่โต๊ะและสายไฟ",
          colA: "ต้องวาง Dock + PSU แยก",
          colB: "กล่องเดียวจบ สายไฟเส้นเดียว",
        },
        {
          spec: "ความยืดหยุ่นระยะยาว",
          colA: "เปลี่ยนการ์ดจอรุ่นใหม่ในอนาคตได้",
          colB: "สเปกคงที่ตามวันซื้อ แต่จบครบในตัว",
        },
      ],
      sections: [
        {
          heading: "ทำไมต้อง OCuLink 64Gbps แทน USB4?",
          body: "OCuLink ต่อตรงเข้าเลน PCIe 4.0 x4 โดยไม่ผ่านชั้นแปลงโปรโตคอลเหมือน Thunderbolt/USB4 ทำให้ความเร็วรับส่งข้อมูลเข้า VRAM สูงกว่าและลดปัญหาการ์ดจอหลุดขณะรันโหลดหนัก",
        },
        {
          heading: "สูตรเลือกซื้อใน 10 วินาที",
          body: "ถามตัวเองว่างานหลักของคุณคือ 'ความเร็วประมวลผลภาพ/วิดีโอ + โมเดลไม่เกิน 24GB' หรือ 'ความจุหน่วยความจำสำหรับโมเดลข้อความ 70B' — คำตอบจะชี้ชัดทันทีว่าควรเลือกชุดไหน",
        },
      ],
      faqs: [
        {
          question: "ต่อ OCuLink eGPU ต้องปิดเครื่องก่อนถอดสายไหม?",
          answer:
            "ควรปิดเครื่อง (Shut down) ก่อนเสียบหรือถอดสาย OCuLink เสมอ เพราะเป็นบัส PCIe ตรง ไม่ได้ออกแบบมาให้ถอดเข้าออกขณะเปิดเครื่องแบบ USB",
        },
        {
          question: "ใช้ PSU ขนาดกี่วัตต์กับ OCuLink eGPU Dock?",
          answer:
            "เลือกตามการ์ดจอที่ใช้ เช่น RTX 4070/5070 ใช้ PSU 650W–750W หรือ RTX 4090/5090 แนะนำ 850W–1000W ATX 3.0 ขึ้นไป",
        },
      ],
    },
    en: {
      title:
        "OCuLink eGPU Dock vs 128GB Unified Memory for Running Local LLMs at Home",
      metaTitle:
        "OCuLink 64Gbps eGPU vs 128GB Unified Memory for Local AI",
      metaDescription:
        "Compare OCuLink 64Gbps eGPU docks with discrete CUDA cards against 128GB unified memory boxes across ComfyUI speed, 70B LLM capacity, and desk footprint.",
      tag: "eGPU & Architecture",
      readingTime: "4 min read",
      directAnswer:
        "Choose a Mini PC + OCuLink 64Gbps eGPU Dock with an NVIDIA GPU if your priority is fast ComfyUI image/video generation, 4K gaming, or high-speed prompt processing on 7B–24B models. Choose a 128GB unified memory workstation if your core job is loading 70B+ text models that exceed 24GB VRAM.",
      comparisonTitle: "OCuLink eGPU vs 128GB Unified Memory",
      comparisonColA: "Mini PC + OCuLink eGPU Dock",
      comparisonColB: "128GB Unified Memory Box",
      comparisonRows: [
        {
          spec: "Image / Video Gen (ComfyUI)",
          colA: "Fastest (discrete CUDA & Tensor Cores)",
          colB: "Slower than discrete RTX cards",
        },
        {
          spec: "Max LLM Capacity",
          colA: "Bounded by GPU VRAM (12–24GB)",
          colB: "Up to ~96GB+ GPU pool (70B+ models)",
        },
        {
          spec: "Desk Footprint",
          colA: "Dock + external ATX/SFX PSU",
          colB: "Single compact chassis, one power cable",
        },
        {
          spec: "Upgradability",
          colA: "Swap in newer GPUs anytime",
          colB: "Fixed spec, all-in-one convenience",
        },
      ],
      sections: [
        {
          heading: "Why OCuLink 64Gbps beats USB4 for eGPUs",
          body: "OCuLink routes raw PCIe 4.0 x4 lanes directly to your GPU without USB4 tunneling overhead, preserving higher throughput and rock-solid stability under sustained inference loads.",
        },
        {
          heading: "The 10-second decision rule",
          body: "Ask whether you need raw compute speed for diffusion/video and <=24GB models (OCuLink eGPU) or massive memory capacity for 70B reasoning models (128GB unified memory).",
        },
      ],
      faqs: [
        {
          question: "Is OCuLink hot-pluggable like USB-C?",
          answer:
            "No. Always power down your mini PC before connecting or disconnecting the OCuLink cable, since it carries direct PCIe lanes.",
        },
        {
          question: "What PSU wattage do I need for the eGPU dock?",
          answer:
            "Match your graphics card—typically 650–750W for mid-high GPUs and 850–1000W ATX 3.0 for flagship cards.",
        },
      ],
    },
  },
];

export function getAllGuides(): BuyingGuide[] {
  return BUYING_GUIDES;
}

export function getGuideBySlug(slug: string): BuyingGuide | null {
  return BUYING_GUIDES.find((g) => g.slug === slug) ?? null;
}

export function getGuideContent(guide: BuyingGuide, locale: SupportedLocale) {
  return guide[locale];
}
