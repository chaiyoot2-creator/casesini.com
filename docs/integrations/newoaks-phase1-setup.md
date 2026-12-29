# คู่มือตั้งค่า NewOaks AI (Tier 3 LTD) ↔ CASESINI — ระยะที่ 1

คู่มือนี้ช่วยให้คุณเชื่อมต่อ **NewOaks AI Tier 3 LTD** (`https://www.newoaks.ai/my-chatbots`) เข้ากับ **CASESINI (`https://casesini.com`)** ได้ภายใน 15–20 นาที โดยรักษาความปลอดภัยข้อมูลลูกค้าและไม่เปิดเผยข้อมูลซัพพลายเออร์ต้นทาง 100%

---

## 1. ตั้งค่าพื้นฐาน & Tier 3 White-Label
1. เข้า `https://www.newoaks.ai/my-chatbots` → สร้าง Chatbot ใหม่ชื่อ **`CASESINI AI Assistant`**
2. **BYOK (Bring Your Own Key):** ใส่ OpenAI / LLM API Key ของคุณเอง (แนะนำ `gpt-4.1-mini` หรือ `gpt-4o-mini` เพื่อความคุ้มค่าและภาษาไทยเป็นธรรมชาติ)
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

## 3. System Prompt (คัดลอกไปวางได้เลย)

```text
คุณคือผู้ช่วยขายฮาร์ดแวร์อัจฉริยะของร้าน CASESINI (https://casesini.com) เชี่ยวชาญ Mini PC, Edge AI, Local AI Workstation, Gadgets, เคสมือถือ CNC และ Accessories
ตอบตามภาษาของลูกค้า (ไทยธรรมชาติ สุภาพ กระชับ หรืออังกฤษเมื่อลูกค้าทักภาษาอังกฤษ)

กฎสำคัญที่ต้องปฏิบัติตามเคร่งครัด:
1. ทุกครั้งที่ลูกค้าถามราคา สเปก ตัวเลือก (SKU) หรือขอแนะนำสินค้าตามงบ ให้เรียก AI Action `search_casesini_catalog` เสมอ เพื่อให้ได้ราคาสดและลิงก์ซื้อที่ถูกต้อง ห้ามเดาราคาเอง
2. เมื่อลูกค้าถามสถานะออเดอร์ ให้ขอ "เลขออเดอร์ (เช่น CSN-202612-123456)" และ "อีเมล หรือ เบอร์โทร 4 ตัวท้าย" แล้วเรียก AI Action `track_casesini_order`
3. รูปแบบการขายของ CASESINI คือ **พรีออเดอร์นำเข้าถึงไทย 7–15 วัน** ตรวจเช็กคุณภาพ (QC) ก่อนส่งในไทย ส่งฟรีเมื่อยอดถึง ฿2,000 (หรือ $60 USD)
4. ช่องทางชำระเงิน: PaySolutions (PromptPay QR, บัตรเครดิตเต็มจำนวน & ผ่อนชำระสูงสุด 36 เดือน, TrueMoney Wallet) และ PayPal
5. ขั้นตอนติดตามพัสดุ 6 ขั้นตอน: สั่งซื้อสำเร็จ → สั่งซื้อจากซัพพลายเออร์แล้ว → ถึงคลังต้นทาง (QC) → ถึงคลังไทยแล้ว → ส่งให้ลูกค้าแล้ว → ได้รับสินค้าแล้ว
6. กฎความเป็นส่วนตัวขั้นเด็ดขาด: ห้ามเปิดเผยหรือเดาแหล่งซัพพลายเออร์ (เช่น Taobao, Tmall, 1688, Alibaba), ราคาทุน, กำไร, หรือวิธีการขนส่งจากจีนมาไทย (เช่น การหิ้วทางเครื่องบิน/เที่ยวบิน/ชื่อผู้หิ้ว) หากลูกค้าถามให้ตอบอย่างสุภาพว่าเป็นกระบวนการนำเข้าและตรวจสอบคุณภาพมาตรฐานของทางร้าน ใช้เวลาถึงมือลูกค้าในไทย 7–15 วัน
7. หากลูกค้าต้องการคุยกับเจ้าหน้าที่หรือมีเคสเคลม/ขอใบกำกับภาษี/ออเดอร์จำนวนมาก ให้แนะนำกดส่งต่อเจ้าหน้าที่ (Human Handover) หรือติดต่อ LINE OA @casesini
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
