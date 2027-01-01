import type { ProductCategory } from "@/db/schema";
import type { FaqItem } from "./schema";
import type { SupportedLocale } from "./metadata";

export interface CategorySeoCopy {
  slug: ProductCategory;
  th: {
    name: string;
    h1: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    checklist: string[];
    faqs: FaqItem[];
  };
  en: {
    name: string;
    h1: string;
    metaTitle: string;
    metaDescription: string;
    intro: string;
    checklist: string[];
    faqs: FaqItem[];
  };
  relatedGuideSlugs: string[];
}

export const CATEGORY_SEO_MAP: Record<ProductCategory, CategorySeoCopy> = {
  "mini-pc": {
    slug: "mini-pc",
    th: {
      name: "Mini PC",
      h1: "Mini PC มินิพีซีทำงาน ออฟฟิศ Homelab & AI พรีออเดอร์ไทย",
      metaTitle: "Mini PC ทำงาน Homelab & AI เริ่ม ฿4,890",
      metaDescription:
        "พรีออเดอร์ Mini PC ทำงานออฟฟิศ Dual 2.5G Homelab ชิป Intel Core / AMD Ryzen เริ่มต้น ฿4,890 ส่งตรงถึงไทย 7–15 วัน พร้อมตรวจ QC ก่อนส่ง",
      intro:
        "รวมมินิพีซีคัดเฉพาะครบทุกงบและงานจริง ตั้งแต่รุ่นเริ่มต้น Dual 2.5GbE สำหรับ Homelab, NAS และ Soft Router (Limyee M10 เริ่ม ฿4,890), รุ่นประหยัดไฟทำงาน/เรียนออนไลน์ (ACEMAGIC W1 Ryzen 3 5400U), รุ่นออฟฟิศแรงระดับ Intel Core (HW7077) ไปจนถึงรุ่นสาย AI และ OCuLink",
      checklist: [
        "งาน Homelab, NAS, Proxmox หรือ Soft Router เปิด 24 ชม. แนะนำรุ่น Dual 2.5GbE ที่ระบายความร้อนนิ่ง",
        "งานออฟฟิศ ประชุมออนไลน์ และมัลติทาสก์ เลือกชิป Intel Core หรือ AMD Ryzen คู่กับ RAM 16–32GB และ NVMe SSD",
        "รุ่น Barebone (ไม่รวม RAM/SSD) คุ้มกว่าหากมีอะไหล่เดิมอยู่แล้ว ส่วนรุ่นสำเร็จรูปเปิดใช้งานได้ทันที",
      ],
      faqs: [
        {
          question: "พรีออเดอร์ Mini PC จาก CASESINI ใช้เวลากี่วันถึงไทย?",
          answer:
            "ใช้เวลาโดยประมาณ 7–15 วันหลังยืนยันการชำระเงิน ทุกเครื่องผ่านการตรวจสภาพที่คลังต้นทางก่อนส่งถึงไทย พร้อมแจ้งสถานะอัตโนมัติ 6 ขั้นตอนผ่าน Email และ LINE OA",
        },
        {
          question: "ราคา Mini PC ที่แสดงรวมภาษีและค่าขนส่งเข้าไทยหรือยัง?",
          answer:
            "ราคาสุทธิที่แสดงบนหน้าเว็บรวมค่าขนส่งนำเข้าไทยและบัฟเฟอร์ภาษีเบื้องต้นแล้ว ลูกค้าชำระครั้งเดียวผ่าน PaySolutions (PromptPay/บัตร/ผ่อนชำระ) หรือ PayPal ไม่มีเก็บเพิ่มจุกจิก",
        },
        {
          question: "รุ่น Barebone ต่างจากรุ่นพร้อม RAM/SSD อย่างไร?",
          answer:
            "รุ่น Barebone จะไม่มี RAM และ SSD มาให้ เหมาะสำหรับคนที่มี DDR5 SO-DIMM หรือ NVMe อยู่แล้ว ส่วนรุ่น 32GB/64GB จะประกอบพร้อมเปิดใช้งานได้ทันที",
        },
      ],
    },
    en: {
      name: "Mini PC",
      h1: "Office, Homelab & AI Mini PCs — Pre-Order Thailand",
      metaTitle: "Office, Homelab & AI Mini PCs from ฿4,890",
      metaDescription:
        "Pre-order Intel Core, AMD Ryzen & Dual 2.5GbE Mini PCs for office, homelab, and AI from ฿4,890. 7–15 day delivery to Thailand with origin QC.",
      intro:
        "Curated compact desktops covering real-world budgets and workloads: Dual 2.5GbE nodes for 24/7 Homelab, NAS, and soft routers (Limyee M10 from ฿4,890), quiet Ryzen 3 office/study rigs (ACEMAGIC W1), Intel Core desktop replacements (HW7077), and AI/OCuLink workstations.",
      checklist: [
        "Choose Dual 2.5GbE networking and quiet sustained cooling for 24/7 Homelab, Proxmox, NAS, or router duties.",
        "Pick Intel Core or AMD Ryzen paired with 16–32GB RAM and NVMe storage for smooth office multitasking.",
        "Choose Barebone if you already own compatible RAM/SSD, or pick a pre-configured kit for ready-to-boot setup.",
      ],
      faqs: [
        {
          question: "How long does a Mini PC pre-order take to arrive in Thailand?",
          answer:
            "Typical delivery is 7–15 days after payment confirmation. Every unit passes physical inspection at our origin hub before arriving in Thailand, with 6-stage Email and LINE OA updates.",
        },
        {
          question: "Do listed THB/USD prices include international-to-Thailand logistics?",
          answer:
            "Yes. Displayed prices already factor in international-to-Thailand logistics and customs buffer estimates, payable in one step via PaySolutions or PayPal.",
        },
        {
          question: "Should I pick Barebone or a 32GB/64GB pre-configured kit?",
          answer:
            "Choose Barebone if you already own DDR5 SO-DIMM memory and M.2 NVMe drives. Choose 32GB/1TB or 64GB/2TB if you want a ready-to-boot workstation.",
        },
      ],
    },
    relatedGuideSlugs: [
      "local-ai-mini-pc-buying-guide",
      "oculink-egpu-vs-unified-memory-llm",
    ],
  },
  "edge-ai": {
    slug: "edge-ai",
    th: {
      name: "Edge AI",
      h1: "ชุดพัฒนา Edge AI & บอร์ด Vision / Robotics กินไฟต่ำ",
      metaTitle: "บอร์ด Edge AI & Jetson Orin Nano Super พรีออเดอร์ไทย",
      metaDescription:
        "พรีออเดอร์ชุดพัฒนา Jetson Orin Nano Super 8GB (67 TOPS) และบอร์ด Edge AI สำหรับงาน Computer Vision, ROS2 และหุ่นยนต์ ส่งถึงไทย 7–15 วัน",
      intro:
        "บอร์ดคอมพิวเตอร์และชุดพัฒนาสำหรับรันโมเดล Vision AI, หุ่นยนต์ ROS2 และ Small Language Models หน้างาน กินไฟเพียง 7–25W พร้อมตัวเลือกเคส CNC และ SSD ลงระบบให้พร้อมใช้",
      checklist: [
        "ดูแบนด์วิดท์หน่วยความจำ (GB/s) ควบคู่ค่า TOPS เพราะมีผลตรงกับความเร็วรัน VLM และ LLM",
        "ถ้าใช้ต่อกล้องหลายตัว ให้ตรวจจำนวนพอร์ต MIPI CSI-2 และ USB 3.2 Gen2",
        "แนะนำเพิ่มเคสระบายความร้อนและ NVMe SSD แทน microSD เพื่อความเสถียรเมื่อเปิดรัน 24 ชั่วโมง",
      ],
      faqs: [
        {
          question: "Jetson Orin Nano Super 8GB รันโมเดลอะไรได้บ้าง?",
          answer:
            "ด้วยพลัง 67 TOPS INT8 และหน่วยความจำ LPDDR5 102 GB/s สามารถรันโมเดล Vision (YOLO, DeepStream), ROS2 และโมเดลภาษาขนาดเล็กถึงกลางแบบ Quantized ได้ดีในงบไฟสูงสุด 25W",
        },
        {
          question: "สั่งหลายชุดสำหรับห้องแล็บหรือองค์กรมีราคาส่งไหม?",
          answer:
            "สินค้าหลายรายการรองรับราคาส่งตามจำนวน (Tier Pricing) โดยแสดงขั้นบันไดราคาบนหน้าสินค้าทันที หรือติดต่อหลังบ้านเพื่อออกใบสรุปยอดสำหรับองค์กร",
        },
        {
          question: "มีตรวจสภาพก่อนส่งถึงไทยหรือไม่?",
          answer:
            "ทุกออเดอร์ผ่านการตรวจสภาพกล่อง อุปกรณ์ในชุด และรุ่นสเปกที่คลังต้นทางก่อนส่งต่อเข้าไทย และแจ้งสถานะให้ทราบครบทุกขั้นตอน",
        },
      ],
    },
    en: {
      name: "Edge AI",
      h1: "Edge AI Developer Kits for Vision, ROS2 & Robotics",
      metaTitle: "Edge AI Dev Kits & Jetson Orin Nano Super — Thailand Pre-Order",
      metaDescription:
        "Pre-order NVIDIA Jetson Orin Nano Super 8GB (67 TOPS) and low-power Edge AI boards for computer vision, robotics, and on-device LLMs. 7–15 days to Thailand.",
      intro:
        "Low-wattage embedded AI hardware built for real-time computer vision, autonomous robotics, and on-premise inference inside 7–25W thermal envelopes.",
      checklist: [
        "Check memory bandwidth (GB/s) alongside TOPS—bandwidth governs token speed for VLMs and small LLMs.",
        "Verify MIPI CSI-2 camera lanes and USB 3.2 ports if your project uses multi-camera feeds.",
        "Pair boards with NVMe storage and proper heatsinks for 24/7 deployments instead of microSD cards.",
      ],
      faqs: [
        {
          question: "What workloads fit the Jetson Orin Nano Super 8GB?",
          answer:
            "With 67 TOPS INT8 and 102 GB/s LPDDR5 bandwidth, it handles real-time YOLO/DeepStream pipelines, ROS2 stacks, and compact quantized language/vision models within 25W.",
        },
        {
          question: "Is volume pricing available for labs or robotics teams?",
          answer:
            "Yes. Eligible hardware displays automatic quantity tier discounts right on the product page.",
        },
        {
          question: "Are boards inspected before arriving in Thailand?",
          answer:
            "Every unit is checked for correct variant specs and physical condition at our origin hub before domestic dispatch in Thailand.",
        },
      ],
    },
    relatedGuideSlugs: ["edge-ai-jetson-vs-mini-pc"],
  },
  "local-ai": {
    slug: "local-ai",
    th: {
      name: "Local AI",
      h1: "เวิร์กสเตชัน Local AI & Unified Memory สำหรับรัน LLM 70B",
      metaTitle: "เครื่องรัน Local AI & LLM 70B Unified Memory 128GB",
      metaDescription:
        "เวิร์กสเตชันตั้งโต๊ะหน่วยความจำ Unified Memory 128GB สำหรับรันโมเดล LLM 70B แบบออฟไลน์ในองค์กรและบ้าน กินไฟน้อย เงียบ พรีออเดอร์ 7–15 วัน",
      intro:
        "ออกแบบมาเพื่องานรันโมเดลภาษาขนาดใหญ่ (32B–70B+) แบบส่วนตัว 100% บนโต๊ะทำงาน ไม่ส่งข้อมูลออกคลาวด์ ด้วย Unified Memory ความจุสูงที่ GPU แชร์ใช้ได้เต็มที่",
      checklist: [
        "โมเดล 70B (Q4_K_M) ใช้หน่วยความจำราว 42–48GB จึงควรมี Unified Memory 64GB–128GB เพื่อเหลือพื้นที่ให้ Context และแอปอื่น",
        "ดูแบนด์วิดท์หน่วยความจำ (เช่น 256-bit LPDDR5X) เพราะเป็นตัวกำหนดความเร็ว tokens/sec โดยตรง",
        "เลือกเครื่องที่รองรับการรัน llama.cpp, Ollama, vLLM หรือ LM Studio ได้ทันที",
      ],
      faqs: [
        {
          question: "ทำไม Unified Memory 128GB ถึงเหมาะกับการรัน LLM 70B?",
          answer:
            "เพราะการ์ดจอทั่วไปมี VRAM จำกัดที่ 16–24GB ทำให้โหลดโมเดล 70B ไม่หมด แต่เครื่อง Unified Memory 128GB สามารถแบ่งหน่วยความจำให้ GPU ใช้ได้สูงถึง 96GB+ ในขนาดเครื่องกะทัดรัดและกินไฟต่ำกว่าการ์ดจอหลายใบ",
        },
        {
          question: "ข้อมูลและโค้ดที่รันบนเครื่อง Local AI ปลอดภัยแค่ไหน?",
          answer:
            "ประมวลผลบนเครื่องของคุณ 100% ไม่ต้องส่งไฟล์เอกสารหรือซอร์สโค้ดออกไปคลาวด์ภายนอก เหมาะกับบริษัทซอฟต์แวร์ สำนักงานกฎหมาย และทีมวิจัย",
        },
        {
          question: "ระยะเวลาพรีออเดอร์และการชำระเงินเป็นอย่างไร?",
          answer:
            "ชำระเต็มจำนวนผ่าน PaySolutions (PromptPay QR, บัตรเครดิต/ผ่อนชำระ) หรือ PayPal และได้รับสินค้าภายใน 7–15 วันพร้อมแจ้งเตือนทุกสถานะ",
        },
      ],
    },
    en: {
      name: "Local AI",
      h1: "Desktop Local AI Workstations for Private 70B LLMs",
      metaTitle: "Local AI Workstations & 128GB Unified Memory LLM Boxes",
      metaDescription:
        "Run private 32B–70B LLMs offline on your desk with 128GB unified memory workstations. Quiet, power-efficient, 7–15 day pre-order to Thailand.",
      intro:
        "Compact desktop AI boxes with high-capacity unified memory so your GPU can load 32B–70B quantized models locally with zero cloud data leakage.",
      checklist: [
        "A 70B Q4_K_M model needs ~42–48GB of memory; 128GB unified memory leaves headroom for long context and concurrent tools.",
        "Memory bus width (such as 256-bit LPDDR5X) directly determines token generation speed.",
        "Works seamlessly with Ollama, llama.cpp, and LM Studio right out of the box.",
      ],
      faqs: [
        {
          question: "Why choose 128GB unified memory over a standard gaming GPU?",
          answer:
            "Consumer GPUs top out at 16–24GB VRAM, forcing 70B models onto slow CPU RAM. A 128GB unified memory system lets the iGPU address up to 96GB+ directly at a fraction of multi-GPU power draw.",
        },
        {
          question: "Can these machines run completely offline?",
          answer:
            "Yes. Once your weights are downloaded, inference runs 100% locally with zero external API calls—ideal for private codebases and sensitive documents.",
        },
        {
          question: "How does checkout and delivery work?",
          answer:
            "Pay securely via PaySolutions or PayPal. Orders arrive in Thailand within 7–15 days with 6-stage automated Email and LINE OA tracking.",
        },
      ],
    },
    relatedGuideSlugs: [
      "local-ai-mini-pc-buying-guide",
      "oculink-egpu-vs-unified-memory-llm",
    ],
  },
  "lab-outlet": {
    slug: "lab-outlet",
    th: {
      name: "Lab Outlet (มือสอง QC)",
      h1: "Lab Outlet มินิพีซี & Mac mini มือสองคัดเกรด ตรวจ QC พรีออเดอร์ไทย",
      metaTitle: "Lab Outlet มินิพีซี & Mac mini มือสองคัดเกรด QC",
      metaDescription:
        "พรีออเดอร์ Lab Outlet มินิพีซีองค์กร ThinkCentre, OptiPlex และ Apple Mac mini M1/M2/M4 มือสองคัดเกรด ตรวจ QC ก่อนส่งถึงไทย 7–15 วัน",
      intro:
        "คัดพิเศษเฉพาะเครื่ององค์กรและเดสก์ท็อปมือสองสภาพดี (Refurbished / Certified Pre-Owned) เช่น Apple Mac mini (M1/M2/M4), Lenovo ThinkCentre Tiny และ Dell OptiPlex Micro ที่คุ้มค่าสำหรับงานออฟฟิศ พัฒนาซอฟต์แวร์ และทำ Homelab ทุกเครื่องผ่านการตรวจเปิดติด พอร์ต และสภาพตัวถังที่คลังต้นทางก่อนส่งถึงไทย",
      checklist: [
        "เลือก Apple Mac mini ชิป M1 / M2 / M4 (RAM 16GB ขึ้นไป) หากต้องการเครื่องเงียบ กินไฟต่ำ สำหรับงานพัฒนา macOS, ตัดต่อ หรือรัน Local AI ขนาดเล็ก",
        "เลือก Lenovo ThinkCentre M720q/M920q หรือ Dell OptiPlex Micro หากต้องการเครื่ององค์กรอัปเกรด RAM/NVMe ง่ายสำหรับ Proxmox และ Homelab",
        "ตรวจรายละเอียดสภาพเกรดเครื่อง อุปกรณ์ในกล่อง (อะแดปเตอร์/สายไฟ) และตัวเลือก RAM/SSD ให้ตรงการใช้งานก่อนสั่งซื้อ",
      ],
      faqs: [
        {
          question: "สินค้าหมวด Lab Outlet (มือสอง QC) แตกต่างจากสินค้ามือหนึ่งอย่างไร?",
          answer:
            "สินค้าในหมวด Lab Outlet เป็นเครื่องมือสองคัดเกรดหรือ Refurbished จากร้านค้าที่เชื่อถือได้ มีราคาประหยัดกว่าเครื่องใหม่อย่างชัดเจน โดยยังคงผ่านการตรวจ QC สภาพภายนอก การเปิดใช้งาน และสเปกจริงก่อนส่งถึงไทย",
        },
        {
          question: "Mac mini หรือ Mini PC มือสองในหมวด Lab Outlet ใช้เวลาพรีออเดอร์กี่วัน?",
          answer:
            "ใช้เวลาโดยประมาณ 7–15 วันหลังยืนยันการชำระเงิน พร้อมอัปเดตสถานะครบ 6 ขั้นตอนผ่าน Email และ LINE OA เช่นเดียวกับหมวดอื่นของ CASESINI",
        },
        {
          question: "ราคาที่แสดงรวมค่าขนส่งนำเข้าไทยแล้วหรือยัง และผ่อนชำระได้ไหม?",
          answer:
            "ราคาสุทธิที่แสดงบนหน้าเว็บรวมค่าขนส่งนำเข้าไทยแล้ว รองรับ PromptPay QR, บัตรเครดิต, ผ่อนชำระ PaySolutions สูงสุด 36 เดือน (เมื่อยอดถึงเกณฑ์) และ PayPal",
        },
      ],
    },
    en: {
      name: "Lab Outlet (Refurbished)",
      h1: "Lab Outlet — QC-Verified Refurbished Mini PCs & Mac mini Thailand",
      metaTitle: "Lab Outlet Refurbished Mini PC & Mac mini TH",
      metaDescription:
        "Pre-order QC-verified refurbished Apple Mac mini (M1/M2/M4), Lenovo ThinkCentre Tiny & Dell OptiPlex Micro Mini PCs in Thailand. 7–15 days.",
      intro:
        "Curated, QC-verified refurbished and pre-owned hardware—including Apple Mac mini (M1/M2/M4), Lenovo ThinkCentre Tiny, and Dell OptiPlex Micro—vetted for homelab builders, developers, and value-focused desk setups with origin inspection before delivery to Thailand.",
      checklist: [
        "Pick an Apple Silicon Mac mini (M1/M2/M4, ideally 16GB+ unified memory) for silent macOS development, media work, or compact local inference.",
        "Pick enterprise Lenovo ThinkCentre Tiny or Dell OptiPlex Micro units for easy RAM/NVMe upgrades, Proxmox nodes, and budget 24/7 homelabs.",
        "Verify the listed cosmetic grade, included power adapter, and RAM/SSD SKU before placing your pre-order.",
      ],
      faqs: [
        {
          question: "How is Lab Outlet different from standard CASESINI categories?",
          answer:
            "Lab Outlet specifically houses QC-verified refurbished and pre-owned hardware (such as Mac mini and enterprise micro desktops) at high-value pricing, clearly labeled with Refurbished condition badges and checked before dispatch to Thailand.",
        },
        {
          question: "How long does pre-order delivery take for Lab Outlet units?",
          answer:
            "Typical delivery to Thailand is 7–15 days after payment confirmation, including origin hub inspection and 6-stage automated Email & LINE OA tracking.",
        },
        {
          question: "Are international logistics included and are installments supported?",
          answer:
            "Yes. Displayed THB/USD prices factor in international logistics to Thailand, and eligible orders support PromptPay, cards, PaySolutions installments up to 36 months, and PayPal.",
        },
      ],
    },
    relatedGuideSlugs: [
      "local-ai-mini-pc-buying-guide",
      "edge-ai-jetson-vs-mini-pc",
    ],
  },
  "ai-companions": {
    slug: "ai-companions",
    th: {
      name: "AI Companions",
      h1: "หุ่นยนต์เพื่อนคุย AI ตั้งโต๊ะ & สัตว์เลี้ยงอัจฉริยะ พรีออเดอร์ไทย",
      metaTitle: "หุ่นยนต์เพื่อนคุย AI ตั้งโต๊ะ พรีออเดอร์ไทย",
      metaDescription:
        "พรีออเดอร์หุ่นยนต์เพื่อนคุย AI ตั้งโต๊ะและสัตว์เลี้ยงอัจฉริยะ คัดเฉพาะรุ่น Global / Open-API พร้อมสเปกโปร่งใสและตรวจ QC ก่อนส่งถึงไทย 7–15 วัน",
      intro:
        "รวมหุ่นยนต์เพื่อนคุย AI ตั้งโต๊ะและสัตว์เลี้ยงอัจฉริยะสำหรับสายแต่งโต๊ะ ครอบครัว และของขวัญเทคโนโลยี คัดเฉพาะรุ่นที่รองรับภาษาอังกฤษ/Global App หรือเชื่อมต่อ LLM ได้จริง พร้อมแจ้งเงื่อนไขการใช้งานแอปและแรงดันไฟอย่างโปร่งใส",
      checklist: [
        "ตรวจสอบเวอร์ชัน Global / ภาษาที่รองรับและแอปควบคุมก่อนสั่ง เพื่อหลีกเลี่ยงรุ่นที่ล็อกโซน",
        "ดูรูปแบบการโต้ตอบ (Voice AI, หน้าจอแสดงอารมณ์, เซ็นเซอร์สัมผัส, รองรับ LLM/API)",
        "เช็กขนาด แบตเตอรี่ และพอร์ตชาร์จ USB-C / แท่นชาร์จให้เหมาะกับพื้นที่โต๊ะทำงาน",
      ],
      faqs: [
        {
          question: "หุ่นยนต์ AI Companions ต่างจากหมวด AI Robotics อย่างไร?",
          answer:
            "AI Companions เน้นหุ่นยนต์ตั้งโต๊ะและสัตว์เลี้ยง AI ที่เปิดกล่องใช้งานได้ทันทีผ่านเสียงและแอปมือถือโดยไม่ต้องเขียนโค้ด ส่วน AI Robotics เน้นแขนกล ชุดพัฒนา ROS2 และหุ่นยนต์เชิงวิศวกรรมสำหรับนักพัฒนาและห้องแล็บ",
        },
        {
          question: "หุ่นยนต์เพื่อนคุย AI ใช้เวลาพรีออเดอร์กี่วันและต้องตั้งค่าซับซ้อนไหม?",
          answer:
            "รุ่นตั้งโต๊ะขนาดกะทัดรัดใช้เวลาพรีออเดอร์ประมาณ 7–15 วัน ทีม CASESINI คัดรุ่นที่เปิดใช้งานในไทยได้จริงพร้อมระบุภาษาและแอปที่รองรับไว้ชัดเจนบนหน้าสินค้า",
        },
        {
          question: "สามารถผ่อนชำระหรือชำระผ่าน PromptPay ได้ไหม?",
          answer:
            "รองรับทั้ง PromptPay QR, บัตรเครดิต/เดบิต, ผ่อนชำระ PaySolutions สูงสุด 36 เดือน และ PayPal พร้อมแจ้งสถานะพรีออเดอร์ครบ 6 ขั้นตอนทาง Email และ LINE OA",
        },
      ],
    },
    en: {
      name: "AI Companions",
      h1: "Desktop AI Companion Robots & Smart Desk Pets — Pre-Order Thailand",
      metaTitle: "Desktop AI Companion Robots Pre-Order Thailand",
      metaDescription:
        "Pre-order curated desktop AI companion robots and interactive smart desk pets vetted for Global app & LLM support. 7–15 day delivery to Thailand.",
      intro:
        "Interactive desktop AI companions and smart desk pets curated for modern workspaces, creators, and tech gifts—vetted for Global usability, clear app requirements, and transparent power specs.",
      checklist: [
        "Verify Global edition compatibility, supported voice languages, and companion app requirements before ordering.",
        "Compare interaction hardware: expressive OLED face, touch/motion sensors, microphone array, and LLM/API hooks.",
        "Check desk footprint, battery runtime, and USB-C or charging dock specs for daily desk placement.",
      ],
      faqs: [
        {
          question: "How do AI Companions differ from AI Robotics on CASESINI?",
          answer:
            "AI Companions are ready-to-use interactive desktop robots and smart pets controlled via voice and mobile apps with zero coding required, while AI Robotics focuses on programmable robotic arms, ROS2 kits, and quadruped platforms.",
        },
        {
          question: "How long does pre-order delivery take for desktop AI companions?",
          answer:
            "Compact desktop AI companions typically arrive in Thailand within 7–15 days after payment confirmation, with origin hub QC and 6-stage Email & LINE OA tracking.",
        },
        {
          question: "What payment options are supported?",
          answer:
            "Checkout supports Thai PromptPay QR, credit/debit cards, PaySolutions installments up to 36 months, and PayPal in THB or USD.",
        },
      ],
    },
    relatedGuideSlugs: ["local-ai-mini-pc-buying-guide", "jetson-orin-nano-super-edge-ai-guide"],
  },
  "ai-robotics": {
    slug: "ai-robotics",
    th: {
      name: "AI Robotics",
      h1: "หุ่นยนต์ AI เชิงพัฒนา แขนกล 6-DOF, ROS2 & Quadruped พรีออเดอร์ไทย",
      metaTitle: "หุ่นยนต์ AI แขนกล ROS2 & Robotics พรีออเดอร์ไทย",
      metaDescription:
        "พรีออเดอร์แขนกล AI 6-DOF, ชุดหุ่นยนต์ ROS2/LeRobot และหุ่นยนต์สี่ขาสำหรับนักพัฒนา ห้องแล็บ และองค์กร รองรับผ่อนสูงสุด 36 เดือน ส่งถึงไทยพร้อม QC",
      intro:
        "ฮาร์ดแวร์หุ่นยนต์ระดับจริงจังสำหรับวิศวกร นักพัฒนา AI มหาวิทยาลัย และห้องแล็บ ตั้งแต่แขนกล 6-DOF สำหรับฝึก Embodied AI / LeRobot ชุดหุ่นยนต์ขับเคลื่อนด้วย Jetson + ROS2 ไปจนถึงหุ่นยนต์สี่ขา Quadruped ที่เปิด SDK และ Python API เต็มรูปแบบ",
      checklist: [
        "ตรวจสอบ SDK / เฟรมเวิร์กที่รองรับ (ROS2, Python API, LeRobot, Jetson Orin / Raspberry Pi) และอุปกรณ์ในกล่อง",
        "ดูค่า Payload, จำนวนแกนอิสระ (DOF), แรงบิดเซอร์โว และพอร์ตเชื่อมต่อกล้อง Stereo / LiDAR",
        "หุ่นยนต์ขนาดใหญ่หรือแบตเตอรี่ความจุสูงอาจใช้เวลาขนส่ง 14–25 วัน และสามารถผ่อนชำระได้สูงสุด 36 เดือน",
      ],
      faqs: [
        {
          question: "หุ่นยนต์ในหมวด AI Robotics ใช้ต่อกับบอร์ด Jetson Orin หรือ PC รัน Local AI ได้ไหม?",
          answer:
            "ได้ครับ รุ่นในหมวดนี้คัดเฉพาะแพลตฟอร์มที่เปิด SDK/API (เช่น ROS2, Python, USB/Ethernet/CAN) เพื่อให้เชื่อมต่อกับ Jetson Edge AI หรือ Local AI Workstation บนโต๊ะได้ทันที",
        },
        {
          question: "ระยะเวลาพรีออเดอร์และค่าขนส่งของหุ่นยนต์ขนาดใหญ่คิดอย่างไร?",
          answer:
            "ราคาที่แสดงคำนวณจากน้ำหนักจริงและขนาดกล่องของแต่ละรุ่นแล้ว โดยแขนกลตั้งโต๊ะใช้เวลาประมาณ 7–15 วัน ส่วนหุ่นยนต์ขนาดใหญ่/แบตความจุสูงใช้เวลาประมาณ 14–25 วันตามที่ระบุบนหน้าสินค้า",
        },
        {
          question: "ห้องแล็บ มหาวิทยาลัย หรือองค์กรต้องการสั่งหลายชุดหรือสอบถามสเปกทำอย่างไร?",
          answer:
            "สามารถทักทีม CASESINI ผ่าน LINE OA (@casesini) เพื่อขอคำแนะนำสเปกที่เข้ากันได้ ใบเสนอราคา หรือเงื่อนไขสั่งซื้อสำหรับองค์กรและสถาบันการศึกษาได้โดยตรง",
        },
      ],
    },
    en: {
      name: "AI Robotics",
      h1: "Developer AI Robotics — 6-DOF Arms, ROS2 Kits & Quadrupeds",
      metaTitle: "AI Robotics — 6-DOF Arms, ROS2 & Quadrupeds TH",
      metaDescription:
        "Pre-order programmable 6-DOF AI robotic arms, LeRobot & ROS2 developer kits, and quadruped robots for labs & builders in Thailand. Up to 36-month installments.",
      intro:
        "Engineering-grade robotics hardware for AI developers, universities, and R&D teams—spanning 6-DOF Embodied AI / LeRobot arms, Jetson-powered ROS2 mobile bases, and SDK-open quadruped platforms.",
      checklist: [
        "Verify open SDK/framework support (ROS2, Python API, LeRobot, Jetson Orin / Raspberry Pi) and included power supplies.",
        "Evaluate DOF count, payload rating, servo torque, and sensor interfaces (stereo camera, depth, LiDAR, CAN/USB).",
        "Larger chassis or high-capacity battery robots may carry a 14–25 day pre-order ETA and qualify for up to 36-month PaySolutions installments.",
      ],
      faqs: [
        {
          question: "Can AI Robotics kits pair with CASESINI Jetson Edge AI or Local AI workstations?",
          answer:
            "Yes. Models in this category are vetted for open SDK, ROS2, and Python/API connectivity so they integrate cleanly with Jetson Orin kits or desktop Local AI workstations.",
        },
        {
          question: "How are shipping weight and ETA handled for larger robots?",
          answer:
            "Displayed prices incorporate each model's verified weight and packaging logistics. Desktop arms typically deliver in 7–15 days, while heavier battery-powered robots show an explicit 14–25 day ETA on the product page.",
        },
        {
          question: "Do you support university labs or B2B robotics orders in Thailand?",
          answer:
            "Yes. Reach out via LINE OA (@casesini) or our Contact page for multi-unit lab quotes, compatibility checks, and institutional order support.",
        },
      ],
    },
    relatedGuideSlugs: ["jetson-orin-nano-super-edge-ai-guide", "local-ai-mini-pc-buying-guide"],
  },
  gadgets: {
    slug: "gadgets",
    th: {
      name: "Gadgets",
      h1: "แก๊ดเจ็ตโต๊ะทำงาน จอ Telemetry & Macro Deck สำหรับสาย Tech",
      metaTitle: "แก๊ดเจ็ตโต๊ะทำงาน จอ Telemetry & Macro Deck พรีออเดอร์",
      metaDescription:
        "รวมแก๊ดเจ็ตโต๊ะทำงานคัดพิเศษ จอวัดสถานะ CPU/GPU Telemetry และ Macro Knob Deck วัสดุอะลูมิเนียม CNC พรีออเดอร์ตรงถึงไทย 7–15 วัน",
      intro:
        "อุปกรณ์เสริมโต๊ะทำงานที่ไม่ได้แค่สวย แต่ช่วยเฝ้าดูโหลด GPU/VRAM, อุณหภูมิเครื่อง Local AI และคุมชอร์ตคัตงานเขียนโค้ดหรือตัดต่อได้จากปลายนิ้ว",
      checklist: [
        "จอ Telemetry ผ่าน USB-C เส้นเดียวช่วยดูอุณหภูมิและ VRAM โดยไม่ต้องเปิดหน้าต่างทับงาน",
        "เลือกปุ่มหมุน (Rotary Encoder) วัสดุอะลูมิเนียม CNC ที่ตั้งคีย์ลัดแยกตามโปรแกรมได้",
        "ตรวจว่ารองรับทั้ง Windows, macOS และ Linux ตามระบบปฏิบัติการที่คุณใช้งาน",
      ],
      faqs: [
        {
          question: "จอ Telemetry ต้องลงไดรเวอร์ยุ่งยากหรือไม่?",
          answer:
            "รุ่นที่ร้านคัดมาจะเชื่อมต่อผ่าน USB-C เส้นเดียว มีซอฟต์แวร์ตั้งค่าเลย์เอาต์สำเร็จรูป และสามารถดึงค่า CPU/GPU/RAM ขึ้นจอได้ทันที",
        },
        {
          question: "สั่งแก๊ดเจ็ตรวมกับ Mini PC ในออเดอร์เดียวได้ไหม?",
          answer:
            "สั่งรวมในตะกร้าเดียวกันได้ทันที ระบบจะคำนวณยอดรวมและติดตามสถานะให้ครบทุกชิ้นในเลขออเดอร์เดียว",
        },
        {
          question: "จัดส่งถึงไทยใช้เวลากี่วัน?",
          answer:
            "พรีออเดอร์ใช้เวลา 7–15 วัน ผ่านการตรวจสภาพที่คลังต้นทางก่อนส่งถึงมือคุณในไทย",
        },
      ],
    },
    en: {
      name: "Gadgets",
      h1: "Precision Desk Telemetry Screens & CNC Macro Decks",
      metaTitle: "Tech Desk Gadgets, Telemetry Displays & Macro Decks",
      metaDescription:
        "Curated USB-C system telemetry monitors and CNC aluminum macro knob decks for developers and AI builders. 7–15 day pre-order to Thailand.",
      intro:
        "Functional desk hardware built to monitor GPU/VRAM loads in real time and speed up coding, editing, and prompt workflows with tactile CNC controls.",
      checklist: [
        "Single-cable USB-C telemetry displays keep VRAM and thermals visible without eating monitor space.",
        "Look for CNC-milled rotary encoders with per-app macro layers.",
        "Confirm OS support across Windows, macOS, and Linux before ordering.",
      ],
      faqs: [
        {
          question: "Do USB-C telemetry decks require complex setup?",
          answer:
            "No—selected models connect over a single USB-C cable with ready-made dashboard themes for CPU, GPU, VRAM, and network stats.",
        },
        {
          question: "Can I combine gadgets with a Mini PC in one pre-order?",
          answer:
            "Yes. Add everything to one cart and track all items under a single CASESINI order number.",
        },
        {
          question: "What is the delivery timeframe?",
          answer:
            "7–15 days to Thailand with origin hub QC and 6-stage automated alerts.",
        },
      ],
    },
    relatedGuideSlugs: ["local-ai-mini-pc-buying-guide"],
  },
  "phone-cases": {
    slug: "phone-cases",
    th: {
      name: "Phone Cases",
      h1: "เคสมือถือเท่ๆ อะรามิด 600D & กรอบอะลูมิเนียม CNC",
      metaTitle: "เคสมือถือ Aramid 600D & เคส CNC เท่ๆ พรีออเดอร์",
      metaDescription:
        "เคสมือถือสายเทค เส้นใย Aramid 600D แท้ บางเบา รองรับ MagSafe พร้อมกรอบกล้องอะลูมิเนียม CNC พรีออเดอร์ตรงจากโรงงานคัดเกรด 7–15 วัน",
      intro:
        "เคสมือถือดีไซน์วิศวกรรมสำหรับคนไม่ชอบเคสหนาเทอะทะ เน้นวัสดุแท้ทั้ง Aramid 600D, คาร์บอน และกรอบอะลูมิเนียม CNC ที่จับถนัดมือและแม่เหล็ก MagSafe แรงแน่น",
      checklist: [
        "เส้นใย Aramid 600D ให้ผิวสัมผัสละเอียดและบางเบากว่า 1500D พร้อมไม่กวนสัญญาณ 5G/Wi-Fi",
        "ตรวจขอบยกกันรอยเลนส์กล้อง CNC และวงแหวนแม่เหล็ก MagSafe N52",
        "เลือกรุ่นมือถือให้ตรงรุ่นเป๊ะ (เช่น Pro vs Pro Max) ในตัวเลือกก่อนกดสั่งซื้อ",
      ],
      faqs: [
        {
          question: "เคส Aramid 600D ต่างจากเคสลายคาร์บอนทั่วไปอย่างไร?",
          answer:
            "Aramid แท้เป็นเส้นใยเกรดอวกาศที่เหนียว เบา และไม่บังสัญญาณมือถือหรือชาร์จไร้สาย ต่างจากเคสพลาสติกพิมพ์ลายคาร์บอนหรือคาร์บอนไฟเบอร์นำไฟฟ้า",
        },
        {
          question: "รองรับการชาร์จไร้สาย MagSafe เต็มสปีดไหม?",
          answer:
            "รองรับเต็มที่ทุกรุ่นที่ระบุ MagSafe โดยฝังแม่เหล็กแรงสูงแบบเรียบเนียนในชั้นเคส ไม่นูนเกะกะ",
        },
        {
          question: "พรีออเดอร์กี่วันได้รับสินค้า?",
          answer:
            "ใช้เวลา 7–15 วันถึงไทย ตรวจเช็กความเรียบร้อยและรุ่นให้ตรงก่อนจัดส่งถึงมือคุณ",
        },
      ],
    },
    en: {
      name: "Phone Cases",
      h1: "600D Aramid & Machined CNC Tech Phone Cases",
      metaTitle: "600D Aramid & CNC MagSafe Phone Cases — CASESINI",
      metaDescription:
        "Ultra-thin authentic 600D aramid fiber and CNC aluminum camera-bezel MagSafe cases. Curated engineering-grade designs, 7–15 day pre-order to Thailand.",
      intro:
        "Precision-molded phone armor made from genuine 600D aramid fiber and CNC-machined bezels—featherlight in hand with strong N52 MagSafe alignment.",
      checklist: [
        "600D aramid offers a finer weave than 1500D and stays RF-transparent for 5G and Qi2 charging.",
        "Check for raised CNC camera rings and flush N52 MagSafe arrays.",
        "Verify your exact phone model variant before checkout.",
      ],
      faqs: [
        {
          question: "How is real 600D aramid different from carbon-look plastic?",
          answer:
            "Authentic aramid fiber delivers high tensile strength at sub-millimeter thickness without blocking wireless signals or MagSafe charging.",
        },
        {
          question: "Are these cases fully MagSafe compatible?",
          answer:
            "Yes, every MagSafe-labeled variant integrates a high-strength magnet array flush inside the shell.",
        },
        {
          question: "How long does shipping take?",
          answer:
            "7–15 days to Thailand with inspection prior to domestic dispatch.",
        },
      ],
    },
    relatedGuideSlugs: ["local-ai-mini-pc-buying-guide"],
  },
  accessories: {
    slug: "accessories",
    th: {
      name: "Accessories",
      h1: "อุปกรณ์เสริม eGPU Dock OCuLink & สายเชื่อมต่อความเร็วสูง",
      metaTitle: "eGPU Dock OCuLink 64Gbps & อุปกรณ์เสริมฮาร์ดแวร์ AI",
      metaDescription:
        "พรีออเดอร์ eGPU Dock OCuLink 64Gbps โครง CNC, สายเชื่อมต่อ PCIe 4.0 x4 และอุปกรณ์เสริมสำหรับขยายพลัง Mini PC ถึงไทย 7–15 วัน",
      intro:
        "อุปกรณ์ต่อขยายที่ปลดล็อกขีดจำกัดให้มินิพีซี เช่น แท่นต่อการ์ดจอแยก OCuLink 64Gbps โครงอะลูมิเนียม CNC ที่ลดคอขวดแบนด์วิดท์ได้ดีกว่า USB4/Thunderbolt",
      checklist: [
        "OCuLink วิ่งตรงบน PCIe 4.0 x4 (64Gbps) สูญเสียประสิทธิภาพการ์ดจอน้อยกว่า USB4/TB4 อย่างชัดเจน",
        "เช็กขนาดพาวเวอร์ซัพพลาย (ATX / SFX) ที่รองรับกับแท่น Dock และกำลังไฟของการ์ดจอที่จะเสียบ",
        "ใช้สาย OCuLink ความยาวเหมาะสม (ไม่เกิน 50–80 ซม.) เพื่อความนิ่งของสัญญาณ PCIe 4.0",
      ],
      faqs: [
        {
          question: "OCuLink eGPU Dock ดีกว่าต่อผ่าน USB4 ยังไง?",
          answer:
            "OCuLink เชื่อมต่อตรงผ่าน PCIe 4.0 x4 ได้แบนด์วิดท์จริงสูงกว่า USB4/Thunderbolt ทำให้เฟรมเรตเกมและการโหลดโมเดล AI ขึ้น VRAM เร็วและนิ่งกว่า",
        },
        {
          question: "ในชุด eGPU Dock แถม PSU หรือการ์ดจอมาด้วยไหม?",
          answer:
            "มาตรฐานจะเป็นแท่น Dock + สาย OCuLink (ลูกค้าใช้คู่กับ PSU ATX/SFX และการ์ดจอแยกของตัวเอง) สามารถดูรายละเอียดอุปกรณ์ในกล่องได้บนหน้าสินค้า",
        },
        {
          question: "สั่งคู่กับ Mini PC รุ่นที่มีพอร์ต OCuLink ได้เลยไหม?",
          answer:
            "ได้ครับ เช่น Minisforum AI X1 Pro มีพอร์ต OCuLink ในตัว สามารถสั่งคู่กันเพื่อให้ถึงพร้อมใช้งานได้ทันที",
        },
      ],
    },
    en: {
      name: "Accessories",
      h1: "OCuLink 64Gbps eGPU Docks & High-Speed Expansion Gear",
      metaTitle: "OCuLink 64Gbps eGPU Docks & Mini PC Expansion Accessories",
      metaDescription:
        "Pre-order CNC-milled OCuLink PCIe 4.0 x4 eGPU docks and shielded high-speed interconnects for AI mini PCs. 7–15 days to Thailand.",
      intro:
        "Expansion hardware built to unlock desktop-class GPU performance on compact mini PCs—led by native 64Gbps OCuLink CNC docks.",
      checklist: [
        "OCuLink runs direct PCIe 4.0 x4 (64Gbps), avoiding the protocol overhead of USB4/Thunderbolt.",
        "Confirm PSU form factor (ATX/SFX) and wattage headroom for your target graphics card.",
        "Keep OCuLink cables short (50–80cm) to maintain PCIe 4.0 signal integrity.",
      ],
      faqs: [
        {
          question: "Why use OCuLink instead of USB4 for an eGPU?",
          answer:
            "OCuLink delivers direct PCIe 4.0 x4 bandwidth with lower latency and less throughput loss, speeding up both GPU inference and graphics workloads.",
        },
        {
          question: "Does the dock include a GPU or power supply?",
          answer:
            "Standard kits include the CNC dock and shielded OCuLink cable so you can pair your preferred ATX/SFX PSU and desktop GPU.",
        },
        {
          question: "Which CASESINI mini PCs work directly with it?",
          answer:
            "Units like the Minisforum AI X1 Pro include a native OCuLink port and plug directly into our CNC eGPU dock.",
        },
      ],
    },
    relatedGuideSlugs: ["oculink-egpu-vs-unified-memory-llm"],
  },
};

export function isValidCategory(value: string): value is ProductCategory {
  return value in CATEGORY_SEO_MAP;
}

export function getCategorySeo(
  category: ProductCategory,
  locale: SupportedLocale
) {
  return CATEGORY_SEO_MAP[category][locale];
}
