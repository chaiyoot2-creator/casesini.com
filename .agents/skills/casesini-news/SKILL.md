---
name: casesini-news
description: End-to-end `/casesini-news` workflow that discovers trending hardware & AI news from trusted tech sources across CASESINI's 6 product categories, writes readable Thai-first bilingual TH/EN SEO/GEO articles (medium length 600–950 words, 4–5 clear H2 sections, 3 FAQs) with verified citations, mirrors real source images + clean WebP covers with SEO filenames & Alt text, drafts a 100% Thai Facebook Page post for https://www.facebook.com/casesini, and saves everything as a DRAFT via CASESINI MCP for human review and scheduled auto-publishing in /th/admin. Triggers on `/casesini-news`, `/casesini news`, `casesini news`, or when the user asks to find tech news and write an SEO article for CASESINI.
---

# `/casesini-news` — Trusted Tech News → Thai-First SEO Article + Source Photo + Facebook Draft

Trigger examples:
- `/casesini-news` (picks the strongest breaking news across all 8 categories)
- `/casesini-news mini-pc` (or `edge-ai`, `local-ai`, `ai-companions`, `ai-robotics`, `gadgets`, `phone-cases`, `accessories`)

## Hard Editorial, Privacy & Approval Guardrails
1. **Thai-First Natural Tech Journalism (CRITICAL):**
   - Write Thai copy that reads smoothly like top Thai tech publications (e.g. Blognone / DroidSans / Beartai for hardware enthusiasts) — short paragraphs (2–3 sentences), natural Thai flow, keeping familiar tech terms (`Mini PC`, `MagSafe`, `Qi2`, `NVMe`, `DDR5`, `USB-C`, `Local AI`, `Solid-State`) instead of stiff machine translation.
   - **NEVER** leave raw untranslated English paragraphs or ugly `[ตรวจสอบรายละเอียด...]` brackets inside `th_content` or `facebook_caption`.
2. **Medium Length & Scannable SEO Structure (Not Too Short, Not Bloated):**
   - Target **600–950 Thai words** (`อ่าน 4–5 นาที`), structured into **4–5 crisp H2 sections** with scannable bullet points, optional side-by-side comparison table (when comparing 2 real models/generations), and **3 real buyer FAQs** (for Google `FAQPage` Rich Results & AI citations).
3. **Zero Fabricated Facts:** Never invent benchmarks, FPS, TOPS, release dates, or prices absent from verified primary sources. Cite every source URL in `source_references[]`.
4. **Zero Internal Leakage:** Never mention Taobao, Tmall, 1688, Alibaba, supplier SKUs, source prices, margins, or China→Thailand hand-carry transport in any article, alt text, or Facebook caption.
5. **Never Append `| CASESINI` to `metaTitle`:** Next.js appends `| CASESINI` automatically. Keep `metaTitle` ≤ 55 characters and `metaDescription` 135–160 characters.
6. **Always Stop in `draft` for Human Review:** Save via `content_create_article_draft` (`status: "draft"`). Never call `content_schedule_publish` unless the user explicitly approves and specifies the date/time.

---

## Step 1 — Discover Fresh News & Read the Full Source Story
1. Call Admin MCP **`content_list_news({ category, refresh: true, status: "new", limit: 15 })`** to pull fresh RSS/Atom items from CASESINI's curated Tier-1 sources.
2. Read the actual source article (`search_web` / Exa / Firecrawl) to capture **complete verified facts, specs, dimensions, pricing (if announced), and real product image URLs** from the primary source (never write from a 2-sentence RSS snippet alone!).
3. Call **`catalog_search_products({ status: "published" })`** to pick 1–3 real published CASESINI product slugs relevant to the story (`related_product_slugs`).

---

## Step 2 — Auto-Include Real Source Images + Clean SEO Filenames & Alt Text
1. **Source Hero Photo (Preferred for real product news):**
   - Mirror the primary source article's real hero image (`og:image` or main product photo) onto CASESINI via **`media_upload_from_url`** with a descriptive SEO `filename_hint` (e.g., `belkin-semi-solid-state-power-bank-qi2-cover`), and credit the publisher clearly in `cover_image_alt_th` / `cover_image_alt_en` (e.g. `พาวเวอร์แบงก์ Belkin Semi Solid-State Qi2 รุ่นใหม่ (ภาพประกอบจาก 9to5Mac)`).
   - If the source story includes a second useful product photo (e.g., ports/size comparison), mirror it too and attach it to `sections[1].image_url` + `sections[1].image_alt`!
2. **Editorial Cover Fallback (Only if source has no usable photo or blocks hotlinking):**
   - Generate a clean 16:9 editorial WebP cover via `image-generator` (no watermarks, no random baked text) and upload via `media_upload_base64` with SEO `filename_hint`.

---

## Step 3 — Draft Readable Thai-First Bilingual SEO Article + 100% Thai Facebook Post
Follow **`get-cited-by-ai`** principles (human voice, zero AI fluff, direct answer first):
- **`slug`**: lowercase English kebab-case (`≤ 60 chars`, keyword-rich)
- **`th_content`** (Primary — Thai SEO focus):
  - `title`: พาดหัวไทยอ่านง่าย ชวนคลิก มีคีย์เวิร์ดหลักชัดเจน
  - `metaTitle` (`≤ 55 chars`, no `| CASESINI`), `metaDescription` (`135–160 chars`, contains main TH+EN keyword), `tag`, `readingTime` (`อ่าน 4 นาที` / `อ่าน 5 นาที`)
  - `directAnswer`: 50–70 คำ ภาษาไทยล้วน สรุปชัดว่ามีอะไรใหม่ จุดเด่นคืออะไร และทำไมน่าสนใจ
  - `keywords`: 8–12 คีย์เวิร์ดผสมไทย+อังกฤษที่คนไทยค้นจริง
  - `sections` (**4–5 หัวข้อย่อย H2**):
    1. **มีอะไรใหม่? สรุปไฮไลต์สำคัญ** (เกริ่นนำ + Bullet 3–4 ข้อ)
    2. **เจาะลึกสเปกและเทคโนโลยีที่น่าสนใจ** (ตัวเลข/สเปกจริงจากข่าว + รูปประกอบจากข่าวต้นทางถ้ามี)
    3. **จุดเด่นในการใช้งานจริง & สิ่งที่ต่างจากรุ่นทั่วไป** (อธิบายเป็นภาษาคนอ่านง่าย ไม่ใช่ภาษาสเปกแห้งๆ)
    4. **เหมาะกับใคร & ข้อควรรู้ก่อนตัดสินใจซื้อในไทย** (เชื่อมโยงบริบทผู้ใช้ไทยอย่างเป็นธรรมชาติ)
  - Optional `comparisonRows` (ใส่เมื่อข่าวเทียบ 2 รุ่นหรือรุ่นใหม่ vs รุ่นเดิมอย่างชัดเจน)
  - `faqs`: **3 คำถามที่คนไทยค้นจริง** + คำตอบกระชับตรงประเด็น
- **`en_content`**: Clean symmetric English SEO version (concise 3–4 sections + 2–3 FAQs).
- **`facebook_caption`** (**100% Natural Thai** for **`https://www.facebook.com/casesini`**):
  - บรรทัดแรก: Hook ภาษาไทยที่ชวนหยุดอ่านทันที
  - ย่อหน้าสั้น 2 บรรทัด + สรุปจุดเด่น `✅` 3–4 ข้อ
  - CTA ลิงก์อ่านต่อ `https://casesini.com/th/guides/<slug>` + แฮชแท็กไทยและอังกฤษ 4–6 คำ

---

## Step 4 — Save Draft via MCP & Stop for Admin Review
1. Call **`content_create_article_draft`** with all fields above + mirrored `cover_image_url` + `source_references[]` + `related_product_slugs[]` + `facebook_caption` + `facebook_post_format: "photo"`.
2. Return a concise review summary in Thai + direct link to **`https://casesini.com/th/admin?tab=content`** so Admin can read the preview, edit if needed, and schedule Website + Facebook Page publishing (or fan out to Instagram / TikTok / Pinterest / Google Business Profile via **`/casesini-social article <slug>`** or Simplified CSV Export in the Channels tab).
