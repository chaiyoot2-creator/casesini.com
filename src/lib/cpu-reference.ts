import type {
  ProductAiProfile,
  ProductCpuTierItem,
  ProductModelFitItem,
} from "@/db/schema";
import type { PublicProduct, PublicVariant } from "@/components/types";
import { COMPUTE_CATEGORIES, resolveProductBenchmarks } from "@/lib/benchmarks";

export interface CpuReferenceSpec {
  id: string;
  label: string;
  patterns: RegExp[];
  cores: string;
  tdp: string;
  r23Single?: string;
  r23Multi?: string;
  r23MultiNum?: number;
  passMark: string;
  passMarkNum: number;
  npuTops?: string;
  bestForTh: string;
  bestForEn: string;
}

/**
 * Verified Chip Reference registry ordered most-specific first so shorter
 * tokens (e.g. N100, i7-7700) never shadow longer variants.
 * All scores represent typical reference silicon envelopes under standard TDP.
 */
export const CPU_REFERENCE_DB: readonly CpuReferenceSpec[] = [
  // Intel Core Ultra Series 3 / 2 / 1
  {
    id: "ultra-7-356h",
    label: "Core Ultra 7 356H",
    patterns: [/\bultra\s*7\s*356h\b/i, /\b356h\b/i],
    cores: "16C/16T",
    tdp: "65–70W",
    r23Single: "~2,010–2,110",
    r23Multi: "~18,100–20,700",
    r23MultiNum: 19400,
    passMark: "~28,000+",
    passMarkNum: 28000,
    npuTops: "50 TOPS",
    bestForTh: "Local LLM 32B–70B, RAG และโหนด 10GbE หนักๆ",
    bestForEn: "Heavy 32B–70B Local LLM, RAG & 10GbE workloads",
  },
  {
    id: "ultra-5-336h",
    label: "Core Ultra 5 336H",
    patterns: [/\bultra\s*5\s*336h\b/i, /\b336h\b/i],
    cores: "12C/12T",
    tdp: "45–65W",
    r23Single: "~1,800–1,950",
    r23Multi: "~13,300–14,500",
    r23MultiNum: 13900,
    passMark: "~22,000+",
    passMarkNum: 22000,
    npuTops: "47 TOPS",
    bestForTh: "องค์กร Intel vPro, AI 14B–32B และ Homelab",
    bestForEn: "Enterprise vPro, 14B–32B AI & Homelab nodes",
  },
  {
    id: "ultra-7-255h",
    label: "Core Ultra 7 255H",
    patterns: [/\bultra\s*7\s*255h\b/i, /\b255h\b/i],
    cores: "16C/16T",
    tdp: "28W",
    r23Single: "~1,900–2,050",
    r23Multi: "~16,500–18,600",
    r23MultiNum: 17550,
    passMark: "~30,700",
    passMarkNum: 30700,
    npuTops: "Intel AI Boost",
    bestForTh: "Edge AI แรงสูง, Multi-Cam OpenVINO และหลาย VM",
    bestForEn: "High-throughput Edge AI, OpenVINO & multi-VM",
  },
  {
    id: "ultra-5-225h",
    label: "Core Ultra 5 225H",
    patterns: [/\bultra\s*5\s*225h\b/i, /\b225h\b/i],
    cores: "14C/14T",
    tdp: "28W",
    r23Single: "~1,900–1,970",
    r23Multi: "~14,000–14,600",
    r23MultiNum: 14300,
    passMark: "~28,100",
    passMarkNum: 28100,
    npuTops: "Intel AI Boost",
    bestForTh: "Edge AI ไร้พัดลม, Vision AI และงานออฟฟิศหนัก",
    bestForEn: "Fanless Edge AI, Vision & heavy multitasking",
  },
  {
    id: "ultra-7-165u",
    label: "Core Ultra 7 165U",
    patterns: [/\bultra\s*7\s*165u\b/i, /\b165u\b/i],
    cores: "12C/14T",
    tdp: "12–15W",
    r23Single: "~1,650–1,700",
    r23Multi: "~8,500–9,500",
    r23MultiNum: 9000,
    passMark: "~16,600",
    passMarkNum: 16600,
    npuTops: "Intel AI Boost",
    bestForTh: "Edge AI ประหยัดไฟ, งานองค์กรและ NPU OpenVINO",
    bestForEn: "Low-watt Edge AI & OpenVINO enterprise node",
  },
  {
    id: "ultra-5-125h",
    label: "Core Ultra 5 125H",
    patterns: [/\bultra\s*5\s*125h\b/i, /\b125h\b/i],
    cores: "14C/18T",
    tdp: "28W",
    r23Single: "~1,650–1,720",
    r23Multi: "~11,500–12,800",
    r23MultiNum: 12150,
    passMark: "~20,500",
    passMarkNum: 20500,
    npuTops: "Intel AI Boost",
    bestForTh: "Multi-VM, มีเดีย 4K/AV1 และ Local AI เริ่มต้น",
    bestForEn: "Multi-VM, 4K/AV1 media & entry Local AI (NPU)",
  },

  // AMD Ryzen
  {
    id: "ryzen-ai-9-hx-470",
    label: "Ryzen AI 9 HX 470",
    patterns: [/\bhx\s*470\b/i, /\bryzen\s*ai\s*9\b/i],
    cores: "12C/24T",
    tdp: "28–54W",
    r23Single: "~2,040–2,090",
    r23Multi: "~21,000–24,100",
    r23MultiNum: 22550,
    passMark: "~33,000+",
    passMarkNum: 33000,
    npuTops: "55 TOPS",
    bestForTh: "Local LLM 7B–14B, ครีเอเตอร์, OCuLink eGPU & เกม 1080p",
    bestForEn: "Local LLM 7B–14B, creator work, OCuLink eGPU & 1080p",
  },
  {
    id: "ryzen-3-5400u",
    label: "Ryzen 3 5400U",
    patterns: [/\b5400u\b/i],
    cores: "4C/8T",
    tdp: "15W",
    r23Single: "~1,240",
    r23Multi: "~5,600–6,200",
    r23MultiNum: 5900,
    passMark: "~10,700",
    passMarkNum: 10700,
    bestForTh: "งานออฟฟิศเงียบ 3 จอ 4K, เรียนออนไลน์ และประชุม",
    bestForEn: "Quiet office, triple 4K displays & daily multitasking",
  },
  {
    id: "ryzen-r2314",
    label: "AMD Ryzen R2314",
    patterns: [/\br2314\b/i],
    cores: "4C/4T",
    tdp: "15W",
    r23Single: "~1,050",
    r23Multi: "~3,800–4,200",
    r23MultiNum: 4000,
    passMark: "~8,100",
    passMarkNum: 8100,
    bestForTh: "Homelab Dual 2.5G, NAS และ Soft Router คุ้มราคา",
    bestForEn: "Value Dual 2.5G homelab, NAS & soft router",
  },

  // Intel Core 7 150U & 13th/12th/11th Gen
  {
    id: "core-7-150u",
    label: "Core 7 150U",
    patterns: [/\bcore\s*7\s*150u\b/i, /\b150u\b/i],
    cores: "10C/12T",
    tdp: "15W",
    r23Single: "~1,876",
    r23Multi: "~8,883",
    r23MultiNum: 8883,
    passMark: "~14,600",
    passMarkNum: 14600,
    bestForTh: "Edge Compute ไร้พัดลมแรงสูง และงานหลายเซอร์วิส",
    bestForEn: "High-throughput fanless edge compute & multi-service",
  },
  {
    id: "i7-1360p",
    label: "Core i7-1360P",
    patterns: [/\bi7-?1360p\b/i, /\b1360p\b/i],
    cores: "12C/16T",
    tdp: "28W",
    r23Single: "~1,800–1,850",
    r23Multi: "~10,500–11,300",
    r23MultiNum: 10900,
    passMark: "~18,200",
    passMarkNum: 18200,
    bestForTh: "Edge Server, กล้อง CCTV หลายตัว และ Docker หนักๆ",
    bestForEn: "Edge server, multi-camera feeds & heavy Docker",
  },
  {
    id: "i7-1355u",
    label: "Core i7-1355U",
    patterns: [/\bi7-?1355u\b/i, /\b1355u\b/i],
    cores: "10C/12T",
    tdp: "15W",
    r23Single: "~1,700–1,800",
    r23Multi: "~8,500–9,300",
    r23MultiNum: 8900,
    passMark: "~14,900",
    passMarkNum: 14900,
    bestForTh: "ระบบควบคุมโรงงาน, Edge App และงานอุตสาหกรรม",
    bestForEn: "Factory control, Edge apps & industrial servers",
  },
  {
    id: "i5-1335u",
    label: "Core i5-1335U",
    patterns: [/\bi5-?1335u\b/i, /\b1335u\b/i],
    cores: "10C/12T",
    tdp: "15W",
    r23Single: "~1,650–1,680",
    r23Multi: "~8,300–8,890",
    r23MultiNum: 8600,
    passMark: "~13,650",
    passMarkNum: 13650,
    bestForTh: "งาน Edge & Docker หลายคอนเทนเนอร์ กินไฟต่ำ",
    bestForEn: "Low-watt multi-container Edge & industrial apps",
  },
  {
    id: "i5-12450h",
    label: "Core i5-12450H",
    patterns: [/\bi5-?12450h\b/i, /\b12450h\b/i],
    cores: "8C/12T",
    tdp: "35–45W",
    r23Single: "~1,600–1,660",
    r23Multi: "~8,500–9,300",
    r23MultiNum: 8900,
    passMark: "~16,000",
    passMarkNum: 16000,
    bestForTh: "งานออฟฟิศหนัก, คอมไพล์โค้ด และ Docker/VM",
    bestForEn: "Heavy office, code builds & Docker/VM stacks",
  },
  {
    id: "i7-1255u",
    label: "Core i7-1255U",
    patterns: [/\bi7-?1255u\b/i, /\b1255u\b/i],
    cores: "10C/12T",
    tdp: "15W",
    r23Single: "~1,700–1,780",
    r23Multi: "~8,500–10,000",
    r23MultiNum: 9250,
    passMark: "~14,800",
    passMarkNum: 14800,
    bestForTh: "Edge Server และประมวลผลข้อมูลหน้างาน 24/7",
    bestForEn: "24/7 Edge server & on-site data processing",
  },
  {
    id: "i5-1235u",
    label: "Core i5-1235U",
    patterns: [/\bi5-?1235u\b/i, /\b1235u\b/i],
    cores: "10C/12T",
    tdp: "15W",
    r23Single: "~1,600–1,650",
    r23Multi: "~8,000–9,500",
    r23MultiNum: 8750,
    passMark: "~13,700",
    passMarkNum: 13700,
    bestForTh: "งาน Gateway, Vision เบื้องต้น และ Linux Server",
    bestForEn: "Gateway, light Vision & fanless Linux server",
  },
  {
    id: "i7-1165g7",
    label: "Core i7-1165G7",
    patterns: [/\bi7-?1165g7\b/i, /\b1165g7\b/i],
    cores: "4C/8T",
    tdp: "15–28W",
    r23Single: "~1,350–1,500",
    r23Multi: "~4,800–6,100",
    r23MultiNum: 5450,
    passMark: "~10,200",
    passMarkNum: 10200,
    bestForTh: "Edge Vision (Iris Xe) และ Digital Signage 4K",
    bestForEn: "Edge Vision (Iris Xe) & 4K digital signage",
  },

  // Intel Desktop T/Standard (HW7077)
  {
    id: "i7-10700t",
    label: "Core i7-10700T",
    patterns: [/\bi7-?10700t\b/i, /\b10700t\b/i],
    cores: "8C/16T",
    tdp: "35W",
    r23Single: "~1,150",
    r23Multi: "~9,000–10,000",
    r23MultiNum: 9500,
    passMark: "~12,800",
    passMarkNum: 12800,
    bestForTh: "สเปรดชีตหนัก, ERP และมัลติทาสก์ระดับองค์กร",
    bestForEn: "Heavy spreadsheets, ERP & enterprise multitasking",
  },
  {
    id: "i5-10400t",
    label: "Core i5-10400T",
    patterns: [/\bi5-?10400t\b/i, /\b10400t\b/i],
    cores: "6C/12T",
    tdp: "35W",
    r23Single: "~1,150",
    r23Multi: "~6,000–6,500",
    r23MultiNum: 6250,
    passMark: "~9,780",
    passMarkNum: 9780,
    bestForTh: "งานออฟฟิศ, บัญชี และประชุมออนไลน์ลื่นๆ",
    bestForEn: "Smooth everyday office, accounting & meetings",
  },
  {
    id: "i3-10100t",
    label: "Core i3-10100T",
    patterns: [/\bi3-?10100t\b/i, /\b10100t\b/i],
    cores: "4C/8T",
    tdp: "35W",
    r23Single: "~1,010",
    r23Multi: "~5,110",
    r23MultiNum: 5110,
    passMark: "~7,410",
    passMarkNum: 7410,
    bestForTh: "งาน POS, แอดมินเว็บ และเคาน์เตอร์สำนักงาน",
    bestForEn: "POS, web apps & front-desk office stations",
  },
  {
    id: "i7-8700",
    label: "Core i7-8700",
    patterns: [/\bi7-?8700\b/i, /\b8700\b/i],
    cores: "6C/12T",
    tdp: "65W",
    r23Single: "~1,145",
    r23Multi: "~7,120–7,250",
    r23MultiNum: 7185,
    passMark: "~12,870",
    passMarkNum: 12870,
    bestForTh: "งานเอกสารใหญ่ และเปิดโปรแกรมพร้อมกันหลายตัว",
    bestForEn: "Large docs & heavy office multitasking",
  },
  {
    id: "i5-8400",
    label: "Core i5-8400",
    patterns: [/\bi5-?8400\b/i, /\b8400\b/i],
    cores: "6C/6T",
    tdp: "65W",
    r23Single: "~1,030",
    r23Multi: "~5,850",
    r23MultiNum: 5850,
    passMark: "~9,230",
    passMarkNum: 9230,
    bestForTh: "งานสำนักงานทั่วไป, บัญชี และระบบร้านค้า",
    bestForEn: "Standard office, accounting & retail back-office",
  },
  {
    id: "i3-8100",
    label: "Core i3-8100",
    patterns: [/\bi3-?8100\b/i, /\b8100\b/i],
    cores: "4C/4T",
    tdp: "65W",
    r23Single: "~935",
    r23Multi: "~3,300–3,600",
    r23MultiNum: 3450,
    passMark: "~6,060",
    passMarkNum: 6060,
    bestForTh: "งานแคชเชียร์ POS, เอกสาร และท่องเว็บ",
    bestForEn: "POS terminals, documents & web workflows",
  },
  {
    id: "i7-7700",
    label: "Core i7-7700",
    patterns: [/\bi7-?7700\b/i, /\b7700\b/i],
    cores: "4C/8T",
    tdp: "65W",
    r23Single: "~1,080–1,120",
    r23Multi: "~5,400",
    r23MultiNum: 5400,
    passMark: "~8,630",
    passMarkNum: 8630,
    bestForTh: "งานออฟฟิศหลายหน้าต่าง และระบบองค์กรเดิม",
    bestForEn: "Multi-window office & legacy enterprise apps",
  },
  {
    id: "i5-7500",
    label: "Core i5-7500",
    patterns: [/\bi5-?7500\b/i, /\b7500\b/i],
    cores: "4C/4T",
    tdp: "65W",
    r23Single: "~930–1,000",
    r23Multi: "~2,800–3,100",
    r23MultiNum: 2950,
    passMark: "~6,030",
    passMarkNum: 6030,
    bestForTh: "งานเอกสารสำนักงาน, POS และใช้งานประจำวัน",
    bestForEn: "Everyday office docs & POS terminals",
  },
  {
    id: "i3-7100",
    label: "Core i3-7100",
    patterns: [/\bi3-?7100\b/i, /\b7100\b/i],
    cores: "2C/4T",
    tdp: "51W",
    r23Single: "~685",
    r23Multi: "~1,550–1,700",
    r23MultiNum: 1625,
    passMark: "~4,310",
    passMarkNum: 4310,
    bestForTh: "งานเคาน์เตอร์, คีย์ข้อมูล และจอแสดงผลพื้นฐาน",
    bestForEn: "Basic front-desk, data entry & display kiosk",
  },

  // Older Intel Mobile U-Series
  {
    id: "i7-10610u",
    label: "Core i7-10610U",
    patterns: [/\bi7-?10610u\b/i, /\b10610u\b/i],
    cores: "4C/8T",
    tdp: "15W",
    r23Single: "~1,124",
    r23Multi: "~3,267",
    r23MultiNum: 3267,
    passMark: "~6,550",
    passMarkNum: 6550,
    bestForTh: "แอป Edge หลายเซอร์วิส และเตรียมภาพ Vision",
    bestForEn: "Multi-service Edge apps & vision preprocessing",
  },
  {
    id: "i3-10110u",
    label: "Core i3-10110U",
    patterns: [/\bi3-?10110u\b/i, /\b10110u\b/i],
    cores: "2C/4T",
    tdp: "15W",
    r23Single: "~1,025",
    r23Multi: "~2,140–2,325",
    r23MultiNum: 2230,
    passMark: "~3,800",
    passMarkNum: 3800,
    bestForTh: "IoT Gateway, Digital Signage และระบบหน้าร้าน",
    bestForEn: "IoT gateway, signage & light edge terminals",
  },
  {
    id: "i5-8250u",
    label: "Core i5-8250U",
    patterns: [/\bi5-?8250u\b/i, /\b8250u\b/i],
    cores: "4C/8T",
    tdp: "15W",
    r23Single: "~900–950",
    r23Multi: "~3,100–3,300",
    r23MultiNum: 3200,
    passMark: "~5,800",
    passMarkNum: 5800,
    bestForTh: "แอปอุตสาหกรรมไร้พัดลม และ Linux Gateway",
    bestForEn: "Fanless industrial apps & Linux gateways",
  },
  {
    id: "i7-5500u",
    label: "Core i7-5500U",
    patterns: [/\bi7-?5500u\b/i, /\b5500u\b/i],
    cores: "2C/4T",
    tdp: "15W",
    r23Single: "~690",
    r23Multi: "~1,450–1,600",
    r23MultiNum: 1525,
    passMark: "~2,800",
    passMarkNum: 2800,
    bestForTh: "ระบบ SCADA, เก็บข้อมูล RS232/485 และ Kiosk",
    bestForEn: "SCADA, RS232/485 telemetry & kiosks",
  },
  {
    id: "i3-5005u",
    label: "Core i3-5005U",
    patterns: [/\bi3-?5005u\b/i, /\b5005u\b/i],
    cores: "2C/4T",
    tdp: "15W",
    r23Single: "~480",
    r23Multi: "~1,225",
    r23MultiNum: 1225,
    passMark: "~2,100",
    passMarkNum: 2100,
    bestForTh: "ควบคุมเครื่องจักรซีเรียล และระบบเดิมที่ไม่เน้นแรง",
    bestForEn: "Legacy serial control & light embedded duty",
  },

  // Intel N-Series / Celeron / Pentium
  {
    id: "n150",
    label: "Intel N150",
    patterns: [/\bn150\b/i],
    cores: "4C/4T",
    tdp: "6W",
    r23Single: "~930–960",
    r23Multi: "~2,500–2,750",
    r23MultiNum: 2625,
    passMark: "~5,600",
    passMarkNum: 5600,
    bestForTh: "คุ้มไฟสุดสำหรับ Soft Router, Proxmox, NAS & AV1",
    bestForEn: "Best perf/watt for Router, Proxmox, NAS & AV1",
  },
  {
    id: "n100",
    label: "Intel N100",
    patterns: [/\bn100\b/i],
    cores: "4C/4T",
    tdp: "6W",
    r23Single: "~900–950",
    r23Multi: "~2,400–2,900",
    r23MultiNum: 2650,
    passMark: "~5,400",
    passMarkNum: 5400,
    bestForTh: "Homelab 24/7, Soft Router, Docker & ถอดรหัส AV1",
    bestForEn: "24/7 Homelab, Soft Router, Docker & AV1 decode",
  },
  {
    id: "n5095",
    label: "Celeron N5095",
    patterns: [/\bn5095\b/i],
    cores: "4C/4T",
    tdp: "15W",
    r23Single: "~619",
    r23Multi: "~2,227",
    r23MultiNum: 2227,
    passMark: "~2,900",
    passMarkNum: 2900,
    bestForTh: "Digital Signage, Edge Linux และ Gateway",
    bestForEn: "Digital signage, Edge Linux & gateways",
  },
  {
    id: "j6412",
    label: "Celeron J6412",
    patterns: [/\bj6412\b/i],
    cores: "4C/4T",
    tdp: "10W",
    r23Single: "~440",
    r23Multi: "~1,250",
    r23MultiNum: 1250,
    passMark: "~3,690",
    passMarkNum: 3690,
    bestForTh: "PLC, Modbus RS485 และ IoT Gateway เปิด 24/7",
    bestForEn: "PLC, Modbus RS485 & 24/7 IoT gateways",
  },
  {
    id: "j4125",
    label: "Celeron J4125",
    patterns: [/\bj4125\b/i],
    cores: "4C/4T",
    tdp: "10W",
    r23Single: "~444",
    r23Multi: "~1,186",
    r23MultiNum: 1186,
    passMark: "~2,926",
    passMarkNum: 2926,
    bestForTh: "SCADA, อ่านค่าเซนเซอร์ และ Firewall เบาๆ",
    bestForEn: "SCADA, sensor telemetry & light firewall",
  },
  {
    id: "j1900",
    label: "Celeron J1900",
    patterns: [/\bj1900\b/i],
    cores: "4C/4T",
    tdp: "10W",
    passMark: "~1,850",
    passMarkNum: 1850,
    bestForTh: "ควบคุมเครื่องจักร COM RS232 และระบบเดิม 24 ชม.",
    bestForEn: "Serial RS232 machine control & legacy 24/7",
  },
  {
    id: "n2920",
    label: "Celeron N2920",
    patterns: [/\bn2920\b/i],
    cores: "4C/4T",
    tdp: "7.5W",
    passMark: "~1,400",
    passMarkNum: 1400,
    bestForTh: "IoT Logger และคุมอุปกรณ์ซีเรียลกินไฟต่ำมาก",
    bestForEn: "Ultra-low-watt IoT logger & serial control",
  },
  {
    id: "j1800",
    label: "Celeron J1800",
    patterns: [/\bj1800\b/i],
    cores: "2C/2T",
    tdp: "10W",
    passMark: "~1,000",
    passMarkNum: 1000,
    bestForTh: "งานเฉพาะทางซีเรียล, ตู้ Kiosk และ PLC รุ่นเดิม",
    bestForEn: "Dedicated serial, kiosk & legacy PLC duty",
  },
  {
    id: "n2840",
    label: "Celeron N2840",
    patterns: [/\bn2840\b/i],
    cores: "2C/2T",
    tdp: "7.5W",
    passMark: "~580",
    passMarkNum: 580,
    bestForTh: "งานพื้นฐานประหยัดไฟสุด (RS232, Telemetry, HMI)",
    bestForEn: "Ultra-basic low-watt RS232, telemetry & HMI",
  },
  {
    id: "n2830",
    label: "Celeron N2830",
    patterns: [/\bn2830\b/i],
    cores: "2C/2T",
    tdp: "7.5W",
    passMark: "~560",
    passMarkNum: 560,
    bestForTh: "งาน Telemetry / ซีเรียลน้ำหนักเบาเปิดตลอด 24 ชม.",
    bestForEn: "Lightweight 24/7 telemetry & serial control",
  },
];

export function lookupCpuReference(rawText?: string | null): CpuReferenceSpec | null {
  if (!rawText) return null;
  for (const spec of CPU_REFERENCE_DB) {
    if (spec.patterns.some((p) => p.test(rawText))) {
      return spec;
    }
  }
  return null;
}

export interface VariantMemoryStorage {
  isBarebone: boolean;
  ramGb: number | null;
  hasNoSsd: boolean;
  ssdGb: number | null;
  ssdLabel: string | null;
}

function toGb(numStr: string, unit: string): number {
  const n = Number(numStr);
  if (!Number.isFinite(n)) return 0;
  return unit.toUpperCase() === "TB" ? n * 1024 : n;
}

export function parseVariantMemoryStorage(
  variant: Pick<PublicVariant, "attributes" | "name_en" | "name_th">
): VariantMemoryStorage {
  const cfg = variant.attributes?.config?.trim() || "";
  const source = [cfg, variant.name_en, variant.name_th].filter(Boolean).join(" | ");
  const lower = source.toLowerCase();

  const isBareboneWord = /barebone|ไม่รวม\s*ram/.test(lower);
  const explicitZeroRam = /\b0\s*gb\b/.test(cfg.toLowerCase()) || /\b0g\d/.test(lower);
  const hasNoSsd =
    /no\s*ssd|ไม่มี\s*ssd|0\s*gb\s*ssd/.test(lower) ||
    (isBareboneWord && !/\+\s*\d+\s*(gb|tb)\s*(ssd|nvme)?/i.test(cfg));

  let ramGb: number | null = null;
  let ssdGb: number | null = null;
  let ssdLabel: string | null = null;

  // Pattern 1: "16GB + 512GB" / "0GB + 1TB SSD" / "64GB RAM + 2TB NVMe"
  const pairMatch = cfg.match(
    /(\d+)\s*GB(?:\s*RAM)?\s*\+\s*(\d+)\s*(GB|TB)(?:\s*(?:SSD|NVMe(?:\s*4\.0)?))?/i
  );
  if (pairMatch) {
    ramGb = Number(pairMatch[1]);
    const ssdVal = Number(pairMatch[2]);
    const ssdUnit = pairMatch[3].toUpperCase();
    ssdGb = toGb(pairMatch[2], ssdUnit);
    ssdLabel = `${ssdVal}${ssdUnit} SSD`;
  } else {
    // Pattern 2: "32GB RAM · No SSD"
    const ramOnlyMatch = cfg.match(/(\d+)\s*GB\s*(?:RAM)?/i);
    if (ramOnlyMatch && !isBareboneWord) {
      ramGb = Number(ramOnlyMatch[1]);
    } else if (isBareboneWord) {
      ramGb = 0;
    }
    const ssdOnlyMatch = cfg.match(/(\d+)\s*(GB|TB)\s*(?:SSD|NVMe)/i);
    if (ssdOnlyMatch && !hasNoSsd) {
      ssdGb = toGb(ssdOnlyMatch[1], ssdOnlyMatch[2]);
      ssdLabel = `${ssdOnlyMatch[1]}${ssdOnlyMatch[2].toUpperCase()} SSD`;
    }
  }

  // Fallback to variant name_en if config omitted RAM/SSD
  if (ramGb === null && ssdGb === null && !isBareboneWord) {
    const namePair = variant.name_en.match(
      /(\d+)\s*GB(?:\s*RAM)?\s*\+\s*(\d+)\s*(GB|TB)/i
    );
    if (namePair) {
      ramGb = Number(namePair[1]);
      ssdGb = toGb(namePair[2], namePair[3]);
      ssdLabel = `${namePair[2]}${namePair[3].toUpperCase()} SSD`;
    }
  }

  if (explicitZeroRam) {
    ramGb = 0;
  }

  const isBarebone = (isBareboneWord || ramGb === 0) && !(ramGb && ramGb > 0);
  return {
    isBarebone,
    ramGb,
    hasNoSsd: hasNoSsd || (isBarebone && ssdGb === null),
    ssdGb,
    ssdLabel,
  };
}

export function buildDynamicModelFit(options: {
  ramGb: number | null;
  maxRamGb?: number;
  baseFit?: ProductModelFitItem[];
  hasOculink?: boolean;
  isMs03Speed?: boolean;
  locale: "th" | "en";
}): { items: ProductModelFitItem[]; bareboneRamNote: string | null } {
  const { ramGb, maxRamGb, baseFit, hasOculink, isMs03Speed, locale } = options;
  const th = locale === "th";

  // Barebone / 0GB RAM selected -> show BYO RAM guidance + ceiling
  if (ramGb === 0 || ramGb === null) {
    const ceil = maxRamGb ? `${maxRamGb}GB` : th ? "ตามบอร์ด" : "max slot";
    const items: ProductModelFitItem[] =
      baseFit && baseFit.length > 0
        ? baseFit
        : [
            {
              model_tier: "7B–8B (Q4)",
              rating: maxRamGb && maxRamGb >= 16 ? "optimal" : "tight",
              note: th ? "ต้องใส่ RAM 16GB+ เพิ่มเอง" : "Requires 16GB+ BYO RAM",
            },
            {
              model_tier: "12B–14B (Q4)",
              rating: maxRamGb && maxRamGb >= 32 ? "optimal" : "tight",
              note: th ? "ต้องใส่ RAM 32GB+ เพิ่มเอง" : "Requires 32GB+ BYO RAM",
            },
            {
              model_tier: "32B–35B (Q4)",
              rating: maxRamGb && maxRamGb >= 64 ? "good" : "not_recommended",
              note: th ? "แนะนำ RAM 64GB+" : "64GB+ RAM recommended",
            },
            {
              model_tier: "70B (Q4)",
              rating: maxRamGb && maxRamGb >= 128 ? "tight" : "not_recommended",
              note: th ? "ต้องใส่ RAM 128GB" : "Requires 128GB RAM",
            },
          ];
    return {
      items,
      bareboneRamNote: th
        ? `ตัวเลือกนี้ยังไม่รวม RAM (Barebone) — รองรับอัปเกรดสูงสุด ${ceil} ตารางด้านล่างแสดงศักยภาพเมื่อใส่ RAM เพิ่ม`
        : `Selected option has no RAM included — supports up to ${ceil}. Matrix below shows potential once RAM is installed.`,
    };
  }

  const egpuSuffix = hasOculink
    ? th
      ? " (แนะนำต่อ eGPU ผ่าน OCuLink)"
      : " (add eGPU via OCuLink)"
    : "";

  if (ramGb <= 8) {
    return {
      bareboneRamNote: null,
      items: [
        {
          model_tier: "7B–8B (Q4)",
          rating: "tight",
          note: th ? "กิน ~5GB เหลือ RAM ระบบน้อย" : "~5GB used; tight OS headroom",
        },
        {
          model_tier: "12B–14B (Q4)",
          rating: "not_recommended",
          note: th ? "RAM 8GB ไม่พอ (~9GB)" : "Needs 16GB+ (~9GB model)",
        },
        {
          model_tier: "32B–35B (Q4)",
          rating: "not_recommended",
          note: th ? "แนะนำ RAM 64GB+" : "Needs 64GB+ RAM",
        },
        {
          model_tier: "70B (Q4)",
          rating: "not_recommended",
          note: (th ? "แนะนำ RAM 128GB" : "Needs 128GB RAM") + egpuSuffix,
        },
      ],
    };
  }

  if (ramGb <= 16) {
    return {
      bareboneRamNote: null,
      items: [
        {
          model_tier: "7B–8B (Q4)",
          rating: "good",
          note: th ? "ใช้ ~5GB รันออฟไลน์ได้ดี" : "~5GB used; smooth offline chat",
        },
        {
          model_tier: "12B–14B (Q4)",
          rating: "tight",
          note: th ? "ใช้ ~9GB จำกัด Context สั้นๆ" : "~9GB used; keep context short",
        },
        {
          model_tier: "32B–35B (Q4)",
          rating: "not_recommended",
          note: th ? "แนะนำอัปเกรดเป็น 32–64GB" : "Upgrade to 32–64GB RAM",
        },
        {
          model_tier: "70B (Q4)",
          rating: "not_recommended",
          note: (th ? "แนะนำ RAM 128GB" : "Needs 128GB RAM") + egpuSuffix,
        },
      ],
    };
  }

  if (ramGb <= 32) {
    return {
      bareboneRamNote: null,
      items: [
        {
          model_tier: "7B–8B (Q4)",
          rating: "optimal",
          note: th ? "ออฟไลน์ความเร็วสูง เหลือพื้นที่เยอะ" : "Fast offline with huge headroom",
        },
        {
          model_tier: "12B–14B (Q4)",
          rating: "optimal",
          note: th ? "เขียนโค้ด & RAG ในเครื่องลื่นมาก" : "Great for coding & local RAG",
        },
        {
          model_tier: "32B–35B (Q4)",
          rating: "tight",
          note: th ? "โมเดล ~20GB เหลือ Context ปานกลาง" : "~20GB model; modest context",
        },
        {
          model_tier: "70B (Q4)",
          rating: "not_recommended",
          note: (th ? "เกิน RAM 32GB" : "Exceeds 32GB RAM") + egpuSuffix,
        },
      ],
    };
  }

  if (ramGb <= 64) {
    return {
      bareboneRamNote: null,
      items: [
        {
          model_tier: "7B–8B (Q4)",
          rating: "optimal",
          note: th ? "เร็วมาก เปิด Context ยาวได้" : "Very fast, long context ready",
        },
        {
          model_tier: "12B–14B (Q4)",
          rating: "optimal",
          note: th ? "รันหลายงาน / RAG พร้อมกันสบาย" : "Concurrent RAG & coding easy",
        },
        {
          model_tier: "32B–35B (Q4)",
          rating: "good",
          ...(isMs03Speed ? { est_speed: "up to 23.86 tok/s" } : {}),
          note: th ? "สมดุลดีที่สุดสำหรับ RAM 64GB" : "Sweet spot on 64GB RAM",
        },
        {
          model_tier: "70B (Q4)",
          rating: "tight",
          note: th ? "กิน ~42–48GB แนะนำ 128GB" : "~42–48GB; 128GB preferred",
        },
      ],
    };
  }

  return {
    bareboneRamNote: null,
    items: [
      {
        model_tier: "7B–8B (Q4)",
        rating: "optimal",
        note: th ? "ความเร็วสูงสุด" : "Maximum responsiveness",
      },
      {
        model_tier: "12B–14B (Q4)",
        rating: "optimal",
        note: th ? "รันคู่ RAG หลายเอกสารสบาย" : "Multi-doc RAG effortless",
      },
      {
        model_tier: "32B–35B (Q4)",
        rating: "optimal",
        ...(isMs03Speed ? { est_speed: "up to 23.86 tok/s" } : {}),
        note: th ? "Context ยาวเต็มที่" : "Full long-context headroom",
      },
      {
        model_tier: "70B (Q4)",
        rating: "tight",
        ...(isMs03Speed ? { est_speed: "~4–6 tok/s est." } : {}),
        note: th ? "โหลดได้ครบ (~42–48GB) บน RAM 128GB" : "Fits fully (~42–48GB) on 128GB",
      },
    ],
  };
}

export interface VariantCpuTierRow extends ProductCpuTierItem {
  id: string;
  isSelected: boolean;
  targetVariantId: string;
  passMark?: string;
  r23Single?: string;
  isOutOfStock: boolean;
}

export interface VariantBenchmarkSnapshot {
  cpuRef: CpuReferenceSpec | null;
  cpuDisplay: string | null;
  memoryStorage: VariantMemoryStorage;
  ssdCapacityNote: string | null;
  dynamicModelFit: ProductModelFitItem[] | null;
  bareboneRamNote: string | null;
  variantCpuTiers: VariantCpuTierRow[];
  compactSummaryLine: string | null;
}

function getSsdCapacityNote(
  ms: VariantMemoryStorage,
  locale: "th" | "en"
): string | null {
  const th = locale === "th";
  if (ms.hasNoSsd || ms.ssdGb === 0) {
    return th
      ? "ยังไม่รวม SSD — ต้องใส่ M.2/SATA SSD เพิ่มสำหรับลง OS และโมเดล"
      : "No SSD included — install an M.2/SATA SSD for OS & models";
  }
  if (ms.ssdGb === null) return null;
  if (ms.ssdGb <= 128) {
    return th
      ? "เหมาะกับ OS, Router/NAS และแอป Edge ขนาดเล็ก"
      : "Best for OS, router/NAS & compact edge apps";
  }
  if (ms.ssdGb <= 256) {
    return th
      ? "พอสำหรับ OS + โมเดล LLM 7B–8B (~2–4 โมเดล)"
      : "Fits OS + ~2–4 compact 7B–8B models";
  }
  if (ms.ssdGb <= 512) {
    return th
      ? "เก็บ OS + โมเดล 7B–14B ได้ประมาณ 3–6 ตัว"
      : "Holds OS + ~3–6 models (7B–14B Q4)";
  }
  if (ms.ssdGb <= 1024) {
    return th
      ? "พื้นที่กว้างสำหรับโมเดล 32B + ฐานข้อมูล Local RAG"
      : "Roomy for 32B models + Local RAG index";
  }
  return th
    ? "เก็บชุดโมเดล 32B–70B + Docker/VM ได้เหลือเฟือ"
    : "Ample space for 32B–70B model packs + VMs";
}

function buildVariantCpuTiers(
  variants: PublicVariant[],
  activeVariant: PublicVariant | undefined,
  locale: "th" | "en"
): VariantCpuTierRow[] {
  const activeCpuText = [
    activeVariant?.attributes?.cpu,
    activeVariant?.attributes?.edition,
    activeVariant?.name_en,
  ]
    .filter(Boolean)
    .join(" ");
  const activeCpuRef = lookupCpuReference(activeCpuText);

  const byCpuId = new Map<
    string,
    {
      ref: CpuReferenceSpec;
      variants: PublicVariant[];
    }
  >();

  for (const v of variants) {
    const text = [v.attributes?.cpu, v.attributes?.edition, v.name_en]
      .filter(Boolean)
      .join(" ");
    const ref = lookupCpuReference(text);
    if (!ref) continue;
    const entry = byCpuId.get(ref.id);
    if (entry) {
      entry.variants.push(v);
    } else {
      byCpuId.set(ref.id, { ref, variants: [v] });
    }
  }

  if (byCpuId.size < 2) {
    return [];
  }

  const rows = Array.from(byCpuId.values()).map(({ ref, variants: cpuVars }) => {
    const avail = cpuVars.filter((v) => v.stock_status !== "out_of_stock");
    const target = (avail.length > 0 ? avail : cpuVars).reduce((best, cur) =>
      cur.price_thb < best.price_thb ? cur : best
    );
    // Prefer R23 multi if every CPU in set has it; otherwise normalize with PassMark
    return {
      ref,
      target,
      isOutOfStock: avail.length === 0,
      isSelected: activeCpuRef?.id === ref.id,
    };
  });

  const allHaveR23 = rows.every((r) => Boolean(r.ref.r23MultiNum));
  const metricVal = (r: CpuReferenceSpec) =>
    allHaveR23 ? r.r23MultiNum ?? r.passMarkNum : r.passMarkNum;
  const maxVal = Math.max(...rows.map((r) => metricVal(r.ref)), 1);

  return rows
    .sort((a, b) => metricVal(a.ref) - metricVal(b.ref))
    .map(({ ref, target, isSelected, isOutOfStock }) => {
      const scorePct = Math.max(
        10,
        Math.min(100, Math.round((metricVal(ref) / maxVal) * 100))
      );
      return {
        id: ref.id,
        cpu: ref.label,
        tdp: ref.tdp,
        r23_multi: ref.r23Multi ? `${ref.r23Multi} R23` : `PassMark ${ref.passMark}`,
        r23Single: ref.r23Single,
        passMark: ref.passMark,
        best_for: locale === "th" ? ref.bestForTh : ref.bestForEn,
        score_pct: scorePct,
        isSelected,
        targetVariantId: target.id,
        isOutOfStock,
      };
    });
}

export function evaluateVariantSnapshot(
  product: PublicProduct,
  activeVariant: PublicVariant | undefined,
  locale: "th" | "en",
  aiProfileOverride?: ProductAiProfile | null
): VariantBenchmarkSnapshot {
  const th = locale === "th";
  const content = th ? product.th_content : product.en_content;
  const aiProfile =
    aiProfileOverride !== undefined
      ? aiProfileOverride
      : resolveProductBenchmarks(content, product.category, locale).aiProfile;

  const cpuRaw =
    activeVariant?.attributes?.cpu?.trim() ||
    activeVariant?.attributes?.edition?.trim() ||
    activeVariant?.name_en ||
    "";
  const cpuRef = lookupCpuReference(cpuRaw);
  const cpuDisplay = cpuRef?.label || activeVariant?.attributes?.cpu?.trim() || null;

  const memoryStorage: VariantMemoryStorage = activeVariant
    ? parseVariantMemoryStorage(activeVariant)
    : {
        isBarebone: false,
        ramGb: null,
        hasNoSsd: false,
        ssdGb: null,
        ssdLabel: null,
      };

  const ssdCapacityNote = getSsdCapacityNote(memoryStorage, locale);

  const isLocalAiCapable =
    COMPUTE_CATEGORIES.has(product.category) &&
    (product.category === "local-ai" ||
      Boolean(aiProfile?.model_fit?.length) ||
      Boolean(cpuRef?.npuTops));

  const hasOculink = /oculink/i.test(
    JSON.stringify(content.specs ?? {}) + " " + product.slug
  );
  const isMs03Speed = /ms-03/i.test(product.slug);

  let dynamicModelFit: ProductModelFitItem[] | null = null;
  let bareboneRamNote: string | null = null;

  if (isLocalAiCapable && activeVariant) {
    const res = buildDynamicModelFit({
      ramGb: memoryStorage.ramGb,
      maxRamGb: aiProfile?.max_ram_gb,
      baseFit: aiProfile?.model_fit,
      hasOculink,
      isMs03Speed,
      locale,
    });
    dynamicModelFit = res.items;
    bareboneRamNote = res.bareboneRamNote;
  }

  const variantCpuTiers = buildVariantCpuTiers(
    product.variants,
    activeVariant,
    locale
  );

  // Build crisp 1-line summary for Sticky Purchase Module
  let compactSummaryLine: string | null = null;
  if (COMPUTE_CATEGORIES.has(product.category) && activeVariant) {
    const parts: string[] = [];
    if (cpuRef?.r23Multi) {
      parts.push(`R23 ${cpuRef.r23Multi}`);
    } else if (cpuRef?.passMark) {
      parts.push(`PassMark ${cpuRef.passMark}`);
    }
    if (cpuRef?.tdp) {
      parts.push(`${cpuRef.tdp} TDP`);
    }
    if (cpuRef?.npuTops && /TOPS/i.test(cpuRef.npuTops)) {
      parts.push(`NPU ${cpuRef.npuTops}`);
    }
    if (dynamicModelFit && !memoryStorage.isBarebone && memoryStorage.ramGb) {
      const best = [...dynamicModelFit]
        .reverse()
        .find((m) => m.rating === "optimal" || m.rating === "good");
      if (best) {
        parts.push(
          th
            ? `LLM ${best.model_tier.replace(/\s*\(Q4\)/, "")} ได้ดี`
            : `LLM ${best.model_tier.replace(/\s*\(Q4\)/, "")} ready`
        );
      }
    } else if (memoryStorage.isBarebone) {
      parts.push(th ? "Barebone (ไม่รวม RAM)" : "Barebone (BYO RAM)");
    }
    if (parts.length > 0) {
      compactSummaryLine = parts.join(" · ");
    }
  }

  return {
    cpuRef,
    cpuDisplay,
    memoryStorage,
    ssdCapacityNote,
    dynamicModelFit,
    bareboneRamNote,
    variantCpuTiers,
    compactSummaryLine,
  };
}
