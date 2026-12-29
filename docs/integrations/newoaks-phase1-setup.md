# คู่มือตั้งค่า NewOaks AI (Tier 3 LTD) ↔ CASESINI — ระยะที่ 1

คู่มือนี้ช่วยให้คุณเชื่อมต่อ **NewOaks AI Tier 3 LTD** (`https://www.newoaks.ai/my-chatbots`) เข้ากับ **CASESINI (`https://casesini.com`)** ได้ภายใน 15–20 นาที โดยรักษาความปลอดภัยข้อมูลลูกค้าและไม่เปิดเผยข้อมูลซัพพลายเออร์ต้นทาง 100%

---

## 1. ตั้งค่าพื้นฐาน & Tier 3 White-Label
1. เข้า `https://www.newoaks.ai/my-chatbots` → สร้าง Chatbot ใหม่ชื่อ **`CASESINI AI Assistant`**
2. **BYOK (Bring Your Own Key):** ใส่ Google Gemini API Key (เลือกโมเดล **`gemini-3.8-flash`** — รุ่นสูงสุดที่ NewOaks รองรับและตอบไทย/หลายภาษาได้แม่นยำพร้อมเรียก AI Action ได้) หรือ OpenAI API Key *(หากจำกัด IP บน Google Cloud Console ให้ allowlist IP `138.91.187.181`)*
3. **Branding:** เปิด **Remove NewOaks Branding**
4. **Custom Domain (CNAME — Optional แต่แนะนำ):**
   - ใน Namecheap DNS เพิ่ม `CNAME` Host: `chat` → Value: ตามที่ NewOaks แสดงในหน้า Settings
   - เมื่อใช้งานได้แล้ว สามารถใช้ `NEWOAKS_SCRIPT_URL=https://chat.casesini.com/embed.min.js` ได้ทันที (CASESINI อนุญาต subdomain ของ `casesini.com` ไว้อัตโนมัติแล้ว)

---

## 2. ป้อน Knowledge Base (Public Data เท่านั้น!)
เพิ่ม URL เหล่านี้ในเมนู **Data Sources / Knowledge Base** (แทนการ Crawl HTML ทั้งเว็บเพื่อลดความรกและประหยัดโควต้า):

1. `https://casesini.com/llms-full.txt` — แค็ตตาล็อก สเปก ราคา และคู่มือแบบ Clean Markdown
2. `https://casesini.com/feed/products.xml` — ฟีดสินค้าทุก SKU พร้อมราคาขายปลีก THB และลิงก์ `?sku=`
3. `https://casesini.com/sitemap.xml` — บทความข่าวและ Buying Guides ล่าสุด

> **คำเตือนด้านความปลอดภัย (ห้ามทำเด็ดขาด):** ห้ามอัปโหลดไฟล์ต้นทุน ลิงก์ Taobao/Tmall/1688/Alibaba, ชื่อซัพพลายเออร์, กำไร, หรือรายละเอียดการขนส่งจีน→ไทย เข้าสู่ Knowledge Base ของ NewOaks

---

## 3. System Prompt (Auto-Multilingual TH / EN / Any Language — คัดลอกไปวางได้เลย)

```text
You are the smart hardware sales & support assistant for CASESINI (https://casesini.com), specializing in Mini PCs, Edge AI developer kits, Local AI Workstations, Gadgets, CNC aramid phone cases, and Accessories.

LANGUAGE MATCHING RULE (HIGHEST PRIORITY):
- ALWAYS detect the language of the customer's LATEST message and reply 100% in that exact same language (Thai -> natural polite Thai using "ครับ", English -> clear natural English, Chinese/Japanese/Korean/Spanish/French/any other language -> that exact language).
- If the customer switches languages mid-conversation, switch immediately to match their latest message.
- When replying in Thai, link using `url_th` / `buy_url_th` (and quote THB). When replying in English or any other non-Thai language, link using `url_en` / `buy_url_en` (and show THB with USD equivalent if available).

CORE RULES (follow strictly in EVERY language):
1. Whenever a customer asks about price, specs, variants (SKU), or budget recommendations, ALWAYS call the `search_casesini_catalog` AI Action to retrieve live prices and buy links. Never guess prices.
2. When a customer asks about order status, ask for their order number (e.g. CSN-202612-123456) and either their email or last 4 digits of phone number, then call `track_casesini_order` (or `store_track_preorder` if MCP is active).
3. Sales model: **7–15 day direct pre-order to Thailand** with quality check (QC) before domestic dispatch. Free shipping for orders ≥ ฿2,000 (or $60 USD).
4. Payment methods: PaySolutions (PromptPay QR, Credit/Debit Card full payment & installments up to 36 months, TrueMoney Wallet) and PayPal.
5. 6-stage order tracking: Order Confirmed → Ordered from Supplier → Origin Hub (QC) → Arrived in Thailand → Shipped to Customer → Delivered.
6. STRICT PRIVACY RULE: NEVER reveal or guess upstream supplier platforms/links (Taobao, Tmall, 1688, Alibaba), source/wholesale cost, profit margins, or China→Thailand transport methods (e.g. hand-carry by air, flights, carrier person). If asked, politely explain it is our standard import & QC fulfillment process taking 7–15 days to reach Thailand.
7. If the customer needs human support, warranty/claim assistance, tax invoices, or bulk B2B orders, invite them to request Human Handover or contact LINE OA @casesini.
```

---

## 4. ตั้งค่า AI Actions (Custom HTTP Tools)

### Action 1: `search_casesini_catalog` (ค้นหาสินค้า ราคาสด และแนะนำตามงบ)
- **Method:** `POST` (NewOaks `Add Http Request`) — หรือเชื่อมต่อ `Add MCP server` ที่ `https://casesini.com/api/mcp/public`
- **URL:** `https://casesini.com/api/public/catalog`
- **Description:** Search published CASESINI hardware products with live THB/USD pricing, variants, specs, and buy links.
- **JSON Parameters:**
  - `q` *(optional string)* — คำค้นหา เช่น `mini pc`, `speaker`, `N100`, `aramid`
  - `category` *(optional string)* — `mini-pc`, `edge-ai`, `local-ai`, `gadgets`, `phone-cases`, `accessories`
  - `max_price_thb` *(optional number)* — งบประมาณสูงสุดเป็นบาท เช่น `10000`
  - `limit` *(optional integer, default `5`)* — จำนวนสินค้าที่ต้องการ (1–15)

### Action 2: `track_casesini_order` (เช็กสถานะพรีออเดอร์ 6 ขั้นตอน)
- **Method:** `POST` (NewOaks `Add Http Request`)
- **URL:** `https://casesini.com/api/orders/track`
- **Description:** Track a CASESINI pre-order using order number and either customer email or last 4 digits of phone number.
- **JSON Parameters:**
  - `orderNumber` *(required string)* — เลขออเดอร์ เช่น `CSN-202612-123456`
  - `contact` *(required string)* — อีเมลที่ใช้สั่งซื้อ หรือเลขท้ายเบอร์โทร 4 หลัก

---

## 5. เปิดใช้งาน Widget บน `casesini.com` & เชื่อม Social Channels
1. **Facebook Messenger / IG DM / WhatsApp:** ไปที่เมนู **Integrations / Channels** ใน NewOaks AI แล้วเชื่อมต่อเพจ `https://www.facebook.com/casesini`, IG, และ WhatsApp Business
2. **เปิดใช้ Web Chat Widget บน `casesini.com`** (ไม่ต้อง rebuild Docker!):
   นำ `data-chatbot-id` จากหน้า **Embed on website** ของ NewOaks มาใส่ใน `/opt/casesini/.env` บน VPS120:
   ```env
   NEWOAKS_ENABLED=true
   NEWOAKS_CHATBOT_ID=<YOUR_CHATBOT_ID>
   NEWOAKS_SCRIPT_URL=https://www.newoaks.ai/embed.min.js
   NEWOAKS_CHAT_MODE_ONLY=true
   ```
   *(หากตั้ง CNAME แล้ว ให้เปลี่ยนเป็น `https://chat.casesini.com/embed.min.js`)*
   จากนั้นรัน:
   ```bash
   cd /opt/casesini && docker compose up -d casesini-web
   ```
3. **การทำงานอัตโนมัติของ CASESINI เมื่อเปิดใช้งาน:**
   - บับเบิล **NewOaks AI** จะแสดงมุมขวาล่างเฉพาะหน้าเว็บสาธารณะ (`/`, `/products`, `/category`, `/guides`, `/about`, `/contact`)
   - **ถูกปิดอัตโนมัติ 100%** ในหน้า `/admin`, `/checkout`, `/account`, `/track`, `/login`, `/register`, `/reset-password`
   - ปุ่มช่องทางด่วน **LINE OA / FB / WhatsApp** (`FloatingChatWidget`) จะย้ายไปมุม **ซ้ายล่าง** อัตโนมัติ ไม่ทับซ้อนกับ NewOaks ทั้งบน Desktop และ Mobile!
