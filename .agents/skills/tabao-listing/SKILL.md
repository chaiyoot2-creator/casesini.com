---
name: tabao-listing
description: End-to-end `/tabao listing` workflow to fetch a Taobao, Tmall, 1688, or Alibaba product URL (pausing cleanly for manual QR login if anti-bot appears), extract text + image-OCR specs + gallery images + video, localize Chinese images to English, resize to web-ready WebP with SEO filenames, generate full bilingual TH/EN SEO listing copy (titles, meta, descriptions, 15 keywords, URL slug), create a DRAFT via CASESINI MCP, and STOP for mandatory human review before publishing. Triggers on `/tabao-listing`, `/tabao listing`, `/taobao listing`, `tabao listing`, `taobao listing`, or when the user pastes a Taobao/Tmall/1688/Alibaba link to list on the website.
---

# `/tabao listing` — Complete Taobao / Tmall / 1688 / Alibaba → CASESINI Skill

Trigger examples:
- `/tabao listing https://item.taobao.com/item.htm?id=...`
- `/tabao-listing https://detail.tmall.com/item.htm?id=...`
- `/taobao listing https://detail.1688.com/offer/...`

This orchestrator executes **7 strict stages** and **ALWAYS STOPS at Stage 7 for user review before publishing**.

## Connected Skills & Endpoints

- **Anti-bot fetch rules:** `taobao-anti-bot-fetch` (API-first Tier 0–3, zero CAPTCHA bypass)
- **Thai SEO rules:** `taobao-product-seo` (strict char counts & zero fabricated specs)
- **Image localization + resize + SEO naming:** `taobao-image-localize` (plus [`scripts/optimize-media.mjs`](../taobao-image-localize/scripts/optimize-media.mjs))
- **Video + cover localization:** `taobao-video-extract`
- **CASESINI MCP Endpoint:** `https://casesini.skillhall.art/api/mcp` (local dev: `http://localhost:3000/api/mcp`, alias `https://casesini.com/api/mcp`) with `Authorization: Bearer <CASESINI_MCP_ADMIN_TOKEN>`

---

## Stage 1 — Fetch with Human-in-the-Loop QR Login (Anti-Bot Safe)

1. Follow **`taobao-anti-bot-fetch`** strictly (Tier 0/1 `mtop.*` network JSON intercept → Tier 2 validated DOM).
2. **MANDATORY ANTI-BOT & QR LOGIN RULE:**
   - **Never** solve, bypass, wait out, or automate CAPTCHAs, sliders, or anti-bot gates.
   - If Taobao / Tmall / 1688 / Alibaba redirects to login, QR scan, or shows `FAIL_SYS_USER_VALIDATE` / slider verification:
     - **STOP immediately**, keep the browser tab open, and message the user in Thai:
       > *"หน้าเว็บ Taobao/Tmall ขอให้สแกน QR / เข้าสู่ระบบด้วยตนเอง กรุณาสแกนและยืนยันในหน้าเบราว์เซอร์ที่เปิดอยู่ เมื่อเข้าหน้าสินค้าแล้วพิมพ์บอกผมว่า **`สแกนแล้ว`** เพื่อดำเนินการต่อในแท็บเดิมครับ"*
     - Once the user confirms, **resume inside the exact same authenticated browser tab** (never open a fresh unauthenticated tab!).
3. Save session-verified evidence of: `source_url`, `platform`, `item_id`, `fetched_by_tier`, `endpoint_used`.

---

## Stage 2 — Deep Multi-Modal Extraction (Text + Image OCR + Video)

1. **From JSON / DOM text:** extract original `title`, `variants[]` (`supplier_sku_id`, `source_variant_name`, `source_price`, `source_currency` `CNY|USD`, `moq`, `tier_prices[]`, `source_image_url`), `price_range`, `specs{}`, all gallery `image_urls[]`, and detail-description `detail_image_urls[]`.
2. **From Product Images (Vision OCR — Mandatory):**
   - Download main gallery images + key Chinese specification infographic images to a scratch folder (`<scratch>/<item_id>/raw/`).
   - Call **`read_file`** on those images to read specs hidden inside Chinese graphics (CPU/GPU/NPU TOPS, RAM/SSD slots, ports, dimensions `mm`, wattage `W`, weight `g`, material, box contents).
   - Merge image-verified specs with text specs and tag each source (`text` vs `image_ocr`) so nothing is missed and **nothing is ever fabricated**.
   - If `weight_g` is nowhere in text or images, leave `weight_g: null` and `weight_estimated: true`.
3. **Video Detection:** check `itemVideo`, `videoInfo`, `<video>` elements, and network `.mp4` / `.m3u8` URLs. Record `has_video`, `video_source_url`, and `poster_url`.

---

## Stage 3 — Image Localization, Web Optimization & SEO Filenames

Invoke **`taobao-image-localize`**:
1. Classify every downloaded image (`clean_photo`, `has_chinese_text`, `promo_clutter`, `skip`).
2. Translate Chinese callouts/diagrams/promo badges into crisp, factually accurate **English** using `image-generator` (referencing the original raw image so the real product never changes), then visually QA every localized image via `read_file`.
3. Run `optimize-media.mjs` to output web-ready **WebP** (`1200×900` 4:3, `≤ 250 KB`, EXIF stripped) with clean **SEO filenames** (`<seo-slug>-01-hero.webp`, `<seo-slug>-02-ports-en.webp`, etc.).

---

## Stage 4 — Video Handling (Run only if `has_video === true`)

Invoke **`taobao-video-extract`**:
1. Localize the video cover/poster image to English via `taobao-image-localize`.
2. Download & validate direct `.mp4`/`.webm` (`≤ 25 MB`). If HLS/protected/oversized, note clearly for manual replacement rather than inventing a link.
3. Keep the validated video ready for MCP upload (`<seo-slug>-demo.mp4`).

---

## Stage 5 — Complete Bilingual SEO Listing Package

Build and **verify exact character counts** before creating the draft:

1. **SEO URL Slug & Store Links:**
   - Lowercase English kebab-case slug containing brand/model/product-type (e.g. `minisforum-ai-x1-pro-ryzen-ai-9-hx-370`)
   - Thai URL: `<SITE_URL>/th/products/<slug>`
   - English URL: `<SITE_URL>/en/products/<slug>`
   - Category: one of `mini-pc | edge-ai | local-ai | gadgets | phone-cases | accessories`
2. **Thai (`th`) SEO Block** (per `taobao-product-seo`):
   - `title`: crisp TH/EN model title
   - `meta_title`: **≤ 60 characters**
   - `meta_description`: **140–160 characters**
   - `intro`: 2–3 natural Thai sentences
   - `bullets`: **5 factual bullets** from verified `text` + `image_ocr` specs
   - `specs`: exact numbers & units
   - `target_audience`: 1 sentence
   - `keywords`: **15 comma-separated keywords**
3. **English (`en`) SEO Block** (symmetric to `th`, zero superlatives):
   - `title`, `meta_title` (**≤ 60 chars**), `meta_description` (**140–160 chars**), `intro`, **5 `bullets`**, `specs`, `target_audience`, **15 `keywords`**.
4. **Image & Video SEO Map:** every image has a clean SEO filename + descriptive EN/TH alt text idea.

---

## Stage 6 — Upload Media & Create DRAFT on CASESINI MCP

1. Upload every optimized WebP image via **`media_upload_base64`** (passing `filename_hint` = SEO filename without `.webp` so `/api/media/products/<seo-slug>-01-hero-<hash>.webp` stays readable!) — or `media_upload_from_url` for clean direct URLs.
2. If a validated video exists, upload it with `filename_hint: "<seo-slug>-demo"`.
3. Call **`catalog_create_draft_product`** with `status: "draft"`, full `source` traceability, symmetric `th`/`en` blocks, `variants[]` (including `source_image_url` + mirrored `hosted_image_url`), `images[]`, optional `video_url`, and `preorder: { eta_min_days: 7, eta_max_days: 15 }`.
   - If `is_duplicate: true`, report the existing product and ask whether to update instead of overwriting.

---

## Stage 7 — MANDATORY HUMAN REVIEW GATE (HARD STOP)

**STOP HERE. NEVER call `catalog_publish_product` until the user explicitly approves.**

Present one crisp **Product Review Package** in Thai containing:

1. **Draft Summary & SEO URLs:** Product ID, Category, ETA `7–15 วัน`, `/th/products/<slug>`, `/en/products/<slug>`, Admin Draft Link (`<SITE_URL>/th/admin`).
2. **SEO Meta & Keywords Check:** Exact `th` / `en` `meta_title` (`XX/60 chars`), `meta_description` (`XXX/160 chars`), full Descriptions/5 Bullets, and 15 Keywords each.
3. **Specs Extracted (with Source Tag):** Table showing each spec and whether it came from `text` or `image_ocr` (and listing any missing fields left `null` honestly).
4. **Image Audit Table:** Every image's bucket, CN→EN translation summary, SEO filename, dimensions (`1200×900`), file size (`KB`), hosted URL, and QA status (display localized previews where helpful).
5. **Video Status:** Uploaded `video_url` + localized cover (or note if HLS/protected/has baked-in Chinese audio/subtitles).
6. **Pricing & Margin Table (from MCP):**

| SKU | Variant (TH / EN) | Source Cost | Weight | Retail THB | Retail USD | Est. Margin % |
| --- | --- | --- | --- | --- | --- | --- |

7. **Explicit Review Prompt:**
   > *"กรุณารีวิวข้อมูลด้านบนครับ — พิมพ์ **`อนุมัติเผยแพร่`** เพื่อ Publish ขึ้นหน้าร้านจริง หรือแจ้งจุดที่ต้องการแก้ไข (ราคา, คำแปล, รูปภาพ, วิดีโอ, หรือคีย์เวิร์ด) ได้เลยครับ"*

Only after explicit user approval, call `catalog_publish_product({ product_id, action: "publish" })` and return the live clickable `/th/products/<slug>` and `/en/products/<slug>` URLs.
