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
- **Hardware benchmark & AI readiness (`mini-pc`, `edge-ai`, `local-ai`):** `casesini-hardware-benchmark`
- **Thailand market price comparison (Web + E-Commerce + Social, New & Used):** `casesini-th-price-compare` (`/th-price`)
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

## Stage 2 — Deep Multi-Modal Extraction (Text + Complete Option Matrix + Image OCR + Video)

1. **Complete Multi-Axis Variant & Option Matrix Extraction (CRITICAL):**
   - Extract **ALL real option axes** from Taobao / Tmall / 1688 / Alibaba (e.g., Axis 1 `颜色分类` / `型号` / `版本` + Axis 2 `套餐类型` / `内存容量` / `尺码`), covering **every real SKU combination** on the product page.
   - If a real combination exists on the page with `stock = 0`, **include it** with `stock_status: "out_of_stock"` rather than silently dropping it, so the storefront option matrix stays complete and trustworthy.
   - **Never lose per-option specs or bonuses:** Read the full Chinese text of every option (e.g., `M10 DDR4 【双网2.5G 双通道内存 双硬盘位】（冰河蓝） 送WiFi5+电源适`, `N100旗舰版 DDR5 【双硬盘位 双网2.5G WIFI 6】（钛金灰） 送WiFi6+...`) and map every verified detail into **clean structured `attributes`** so CASESINI renders a crisp 2-step flagship selector instead of a 30-row truncated list:
     - **Primary Axis (`edition` or `model`):** Short, scannable model label (`M10 DDR4`, `N100 Flagship DDR5`, `L10-12450H DDR4`, `U10-125H DDR5`) — **≤ 24 chars**.
     - **Secondary Axis (`config` or `storage` / `size`):** Ultra-clean pill label (`Barebone`, `8GB + 128GB`, `16GB + 512GB`, `16GB + 2TB`) — **≤ 22 chars**.
     - **Structured Per-Option Spec Keys (shown neatly as badges on the model card & selected-option summary):**
       - `cpu`: exact CPU & core count if stated (e.g., `AMD R2314`, `Intel N100`, `Core i5-12450H (8-Core)`, `Core Ultra 5 125H (14-Core)`)
       - `memory_type`: e.g., `Dual-Ch DDR4`, `DDR5`
       - `network`: e.g., `Dual 2.5G LAN`, `Dual 1G LAN`
       - `storage_slots`: e.g., `Dual M.2`
       - `wifi`: e.g., `WiFi 6`, `WiFi 5`
       - `color`: clean bilingual-friendly color name (e.g., `Glacier Blue`, `Titanium Gray`, `Avocado Green`, `Emerald Green`)
       - `extras`: verified included items from option text (e.g., `WiFi 5 + Power Adapter`, `WiFi 6 + Power Adapter`)
   - **Per-Option Swatch Thumbnails (`source_image_url` → `hosted_image_url`):** Extract the swatch thumbnail image for every distinct Color / Model in `颜色分类` (when present) so each model card displays its real chassis/color photo and switches the main preview on click.
   - Extract original `title`, `supplier_sku_id`, exact raw Chinese `source_variant_name` (private Admin-only for fast supplier ordering), `source_price`, `source_regular_price`, `source_promo_price`, `source_currency` (`CNY|USD`), `moq`, `tier_prices[]`, `price_range`, `specs{}`, all gallery `image_urls[]`, and detail-description `detail_image_urls[]`.
   - **AliExpress Regular Price Rule (MANDATORY):** When extracting from `aliexpress.com`, **ALWAYS** record the standard **Regular Price** as `source_price` and `source_regular_price` with `source_promo_price: null` — **NEVER** use one-time "Welcome Deal" / "First-Order" guest promo prices as the effective sourcing price.
2. **From Product Images (Vision OCR — Mandatory):**
   - Download main gallery images + key Chinese specification infographic images to a scratch folder (`<scratch>/<item_id>/raw/`).
   - Call **`read_file`** on those images to read specs hidden inside Chinese graphics (CPU/GPU/NPU TOPS, RAM/SSD slots, ports, dimensions `mm`, wattage `W`, weight `g`, material, box contents).
   - Merge image-verified specs with text specs and tag each source (`text` vs `image_ocr`) so nothing is missed and **nothing is ever fabricated**.
   - **Mandatory Dual-Weight, Box Dimensions & Sea Freight (> 5 kg) Rule:** Always capture (from listing `text` / `image_ocr`, or research via web & comparable hardware models when omitted on the source page) **ALL THREE**: Net Product Weight (`น้ำหนักตัวเครื่อง` / `ProductWeight`), Gross/Package Weight (`น้ำหนักรวมกล่อง` / `PackageWeight`), and Package Dimensions (`W × L × H cm` / `ขนาดกล่อง`).
     - If Gross/Package Weight **`≤ 5 kg`**: set `variants[].weight_g` to **Gross/Package Weight (รวมกล่อง)** so standard `shipping_thb_per_kg` is computed automatically (setting `weight_estimated: true` whenever estimated from comparable products).
     - If Gross/Package Weight **`> 5 kg`**: calculate **Sea Freight (tax-inclusive)** at **`6,500 THB / CBM`**:
       `shipping_thb = (W_cm × L_cm × H_cm / 1,000,000) × 6,500`, then compute retail price `(base_cost_thb + shipping_thb) / (1 - margin_pct - gateway_pct)` rounded to `end_90` and store via `override_thb` / `override_usd`. **Set pre-order ETA to `25–45 days`** (`preorder: { eta_min_days: 25, eta_max_days: 45 }`).
     - If Gross/Package Weight **`> 5 kg`** and **Package Dimensions (`W × L × H cm`)** are unknown on the source page or web, **STOP and ask the user to fill in `W × L × H (cm)`** before finalizing the price.
     - Always include Net Weight, Gross/Package Weight, and Package Dimensions (when known) in `th.specs` & `en.specs`.
3. **Video Detection:** check `itemVideo`, `videoInfo`, `<video>` elements, and network `.mp4` / `.m3u8` URLs. Record `has_video`, `video_source_url`, and `poster_url`.

---

## Stage 3 — Image Localization, Web Optimization & SEO Filenames

Invoke **`taobao-image-localize`**:
1. Classify every downloaded image (`clean_photo`, `has_chinese_text`, `promo_clutter`, `skip`).
2. Translate Chinese callouts/diagrams/promo badges into crisp, factually accurate **English** using `image-generator` (referencing the original raw image so the real product never changes), then visually QA every localized image via `read_file`.
3. Run `optimize-media.mjs` to output web-ready **WebP** (`1200×900` 4:3, `≤ 250 KB`, EXIF stripped) with clean **SEO filenames** (`<seo-slug>-01-hero.webp`, `<seo-slug>-02-ports-en.webp`, etc.).

---

## Stage 4 — Video Handling & Bilingual Subtitles (MANDATORY whenever `has_video === true`)

Invoke **`taobao-video-extract`**:
1. Localize the video cover/poster image to English via `taobao-image-localize`.
2. **ALWAYS download & validate direct `.mp4`/`.webm` (`≤ 25 MB`, valid `ftyp`/WebM magic bytes) and attach `video_url` on every listing — NEVER silently skip a product video!**
   - For 1688/Taobao `cloud.video.taobao.com` URLs, pass `Referer: https://detail.1688.com/` (or `https://item.taobao.com/`) when downloading.
   - If `> 25 MB`, re-encode to 720p H.264 MP4 (`≤ 20 MB`) if `ffmpeg` is available. If HLS/protected/still blocked (e.g. HTTP 490), note transparently in Stage 7 rather than inventing a broken link.
3. Generate **bilingual WebVTT subtitle tracks** (`<seo-slug>-sub-th.vtt` for Thai and `<seo-slug>-sub-en.vtt` for English) by inspecting the video frames/audio via `read_file`, syncing accurate cues with zero fabricated specs.
4. Keep the validated video (`<seo-slug>-demo.mp4`) and `video_subtitles: { th, en }` ready for CASESINI upload/staging.

---

## Stage 5 — Complete Bilingual SEO Listing Package

Build and **verify exact character counts** before creating the draft:

1. **SEO URL Slug, Category Classification & Store Links:**
   - Lowercase English kebab-case slug containing brand/model/product-type (e.g. `minisforum-ai-x1-pro-ryzen-ai-9-hx-370`)
   - Thai URL: `<SITE_URL>/th/products/<slug>`
   - English URL: `<SITE_URL>/en/products/<slug>`
   - **Category Auto-Classification Rubric (MANDATORY — evaluate hardware intent, never default blindly to search keyword):**
     - `local-ai`: Mini workstations & AI PCs built for **Local LLM / ComfyUI / On-device AI** (e.g., Ryzen AI 9 HX 370/470, Ryzen AI Max 395, Intel Core Ultra with 45+ TOPS NPU / vPro, 32GB–128GB RAM capacity, dedicated OCuLink eGPU port, or Dual 10GbE SFP+ AI-node specs).
     - `edge-ai`: Embedded AI dev kits, robotics compute boards & industrial vision boxes (e.g., NVIDIA Jetson Orin Nano/NX/AGX, Hailo-8, RK3588/RK3576, Coral TPU, fanless industrial Edge AI computers).
     - `ai-companions`: Ready-to-use consumer **Desktop AI Companion Robots & Smart Desk Pets** controlled via voice/app without coding (e.g., Loona, EMO, Eilik, desk voice-AI / LLM companion bots; must verify Global/EN app support & non-region-locked firmware; standard ETA `7–15 days`).
     - `ai-robotics`: Serious **Developer & Pro AI Robotics** with open SDK/ROS2/Python/API support (e.g., 6-DOF robotic arms like LeRobot SO-ARM100/101 & Elephant myCobot, ROS2+Jetson mobile robots, quadruped/humanoid robots like Unitree Go2; verify true/volumetric weight & set ETA `14–25 days` for heavy/large battery units).
     - `mini-pc`: General-purpose, office, 3-display multitasking, media, or compact budget/homelab Mini PCs (e.g., Intel N100/N150, Ryzen 3/5 U-series, compact everyday Windows/Linux boxes without flagship AI NPU / OCuLink workstation positioning).
     - `gadgets`: Standalone desk/mobile tech devices (e.g., desktop HiFi speakers, eGPU docks, KVM switches, portable monitors, GaN chargers, USB4 hubs, macro pads, smart desk instruments).
     - `phone-cases`: Smartphone cases (e.g., Aramid/Kevlar fiber, CNC aluminum, MagSafe protective cases).
     - `accessories`: Cables, adapters, mounts, and upgrade parts (e.g., OCuLink cables, 10GbE SFP+ transceivers/cables, M.2 NVMe enclosures, VESA brackets, fans, thermal pads).
   - Always include **Category + 1-line Classification Rationale** in the Stage 7 Review Package so the user can confirm or override it before publishing.
2. **Thai (`th`) SEO Block** (per `taobao-product-seo`):
   - `title`: crisp TH/EN model title
   - `meta_title`: **≤ 50 characters** — **NEVER append `| CASESINI`** (Next.js layout appends `| CASESINI` automatically!)
   - `meta_description`: **140–160 characters**
   - `intro`: 2–3 natural Thai sentences
   - `bullets`: **5 factual bullets** from verified `text` + `image_ocr` specs
   - `specs`: exact numbers & units
   - `target_audience`: 1 sentence
   - `keywords`: **15 comma-separated keywords**
3. **English (`en`) SEO Block** (symmetric to `th`, zero superlatives):
   - `title`, `meta_title` (**≤ 50 chars**, **NEVER append `| CASESINI`**), `meta_description` (**140–160 chars**), `intro`, **5 `bullets`**, `specs`, `target_audience`, **15 `keywords`**.
4. **Concise, Scannable Variant Naming Rules (ANTI-BLOAT — MANDATORY):**
   - Keep `name_th` and `name_en` **short, clean, and ≤ 48 characters** so they never truncate awkwardly in Cart, Checkout, Emails, LINE, or Admin tables.
   - Standard pattern: `<Short Edition> (<Short Color>) · <Short Config>`
     - **Good TH:** `M10 DDR4 (ฟ้า) · 8GB + 128GB` / `U10-125H DDR5 (เขียวมรกต) · Barebone`
     - **Good EN:** `M10 DDR4 (Glacier Blue) · 8GB + 128GB` / `U10-125H DDR5 (Emerald) · Barebone`
     - **Bad (FORBIDDEN):** `M10 (AMD R2314 · DDR4 · Dual 2.5G · สีฟ้า Glacier Blue) — 8GB RAM + 128GB SSD` (too verbose — put `cpu`, `network`, `storage_slots`, `wifi`, `extras` inside `attributes` instead, where the storefront displays them cleanly as structured badges!).
   - **Mandatory Compute & AI Benchmark Enrichment (`mini-pc`, `edge-ai`, `local-ai`):** Before finalizing Stage 5, invoke **`casesini-hardware-benchmark`** to collect verified benchmarks (Cinebench R23 / PassMark, AI TOPS, Memory Bandwidth, Local LLM Model Fit Matrix, Thermal/TDP/Noise, Reliability badges, and CPU Tier Guide for multi-CPU SKUs). Merge the standardized bilingual keys into `th.specs` and `en.specs` (plus `benchmarks[]` and `ai_profile` when supported by MCP), strictly tagged `lab_tested` / `manufacturer` / `chip_reference` — **never fabricate scores**.
5. **Image & Video SEO Map:** every gallery image AND every unique option swatch image has a clean SEO filename + descriptive EN/TH alt text (`image_alts` map).

---

## Stage 6 — Upload Media & Create DRAFT on CASESINI MCP

1. Upload every optimized WebP image via **`media_upload_base64`** (passing `filename_hint` = SEO filename without `.webp` so `/api/media/products/<seo-slug>-01-hero-<hash>.webp` stays readable!) — or `media_upload_from_url` for clean direct URLs.
   - **Browser-Admin Fallback (MANDATORY — NEVER ask the user to drag-and-drop manually):** When uploading locally localized/optimized WebP files via `media_upload_base64` is impractical (e.g., large base64 payloads without a shell `CASESINI_MCP_ADMIN_TOKEN`), automatically stage the `.webp` files as single-segment filenames into `<Artifact Directory Path>/browser_sandbox/uploads/`, invoke a `browser` subagent (`setInputFiles` / `fileChooser.setFiles`) to upload and save them onto the product via `https://casesini.com/th/admin`, and verify all hosted `/api/media/products/...` URLs via `catalog_search_products`.
2. **MANDATORY Video Upload:** If a validated video (`<seo-slug>-demo.mp4` / `.webm`, `≤ 25 MB`) exists, ALWAYS upload it with `filename_hint: "<seo-slug>-demo"` and attach `video_url` (never ask the user to upload it manually).
   - **Browser-Admin Video Upload Fallback:** When uploading a local `.mp4`/`.webm` via `media_upload_base64` is impractical (large binary with no shell `CASESINI_MCP_ADMIN_TOKEN`), automatically stage `<seo-slug>-demo.mp4` as a single-segment filename into `<Artifact Directory Path>/browser_sandbox/uploads/`, invoke a `browser` subagent (`setInputFiles` on `input[type="file"][accept*="video/mp4"]`) in `https://casesini.com/th/admin`, save, and verify `video_url` via `catalog_search_products`.
3. Call **`catalog_create_draft_product`** with `status: "draft"`, full `source` traceability, symmetric `th`/`en` blocks, `variants[]` (including `source_image_url` + mirrored `hosted_image_url`), `images[]`, optional `video_url`, optional `video_subtitles: { th, en }`, and `preorder: { eta_min_days: 7, eta_max_days: 15 }`.
   - If `is_duplicate: true`, report the existing product and ask whether to update instead of overwriting.
4. **Mandatory Thai market review before the approval gate:** Run [casesini-th-price-compare](../casesini-th-price-compare/SKILL.md) for every actual draft SKU at its calculated THB retail price. Compare exact model/configuration and condition against recent Thai Web/E-commerce and Social offers. Save verified offers or documented `no_comparable` results to Admin MCP, read back the update, and report unresolved SKUs separately. Do not change price, stock, or visibility automatically. If evidence is incomplete, keep the product in draft unless the user explicitly waives the outstanding check for that product and separately approves publication.

---

## Stage 7 — MANDATORY HUMAN REVIEW GATE (HARD STOP)

**STOP HERE. NEVER call `catalog_publish_product` until the user explicitly approves.**

Present one crisp **Product Review Package** in Thai containing:

1. **Draft Summary, Category Rationale & SEO URLs:** Product ID, Category + 1-line classification rationale (per 6-category rubric), ETA `7–15 วัน`, `/th/products/<slug>`, `/en/products/<slug>`, Admin Draft Link (`<SITE_URL>/th/admin`).
2. **SEO Meta & Keywords Check:** Exact `th` / `en` `meta_title` (`XX/60 chars`), `meta_description` (`XXX/160 chars`), full Descriptions/5 Bullets, and 15 Keywords each.
3. **Specs Extracted (with Source Tag):** Table showing each spec and whether it came from `text` or `image_ocr` (and listing any missing fields left `null` honestly).
4. **Image Audit Table:** Every image's bucket, CN→EN translation summary, SEO filename, dimensions (`1200×900`), file size (`KB`), hosted URL, and QA status (display localized previews where helpful).
5. **Video & Bilingual Subtitles Status:** Uploaded `video_url`, localized cover, and paired **TH (`sub-th.vtt`) + EN (`sub-en.vtt`)** subtitle cue summary (or note if HLS/protected/has baked-in Chinese audio/subtitles).
6. **Pricing & Margin Table (from MCP):**

| SKU | Variant (TH / EN) | Source Cost | Weight | Retail THB | Retail USD | Est. Margin % |
| --- | --- | --- | --- | --- | --- | --- |

7. **Thai Market Review:** Include coverage by SKU, CASESINI price, verified Thai price and link, price gap, and action recommendations. Distinguish `ไม่มีคู่เทียบในไทย` (not found in checked sources) from `ยังยืนยันไม่ได้` (missing specs, blocked or incomplete search). Show Admin save/read-back status.
8. **Explicit Review Prompt:** Ask the owner to review the market verdicts and make a price/visibility decision before giving explicit publication approval. Keep the draft when the evidence is unresolved unless the owner explicitly waives that particular check and approves publication.

Only after explicit user approval, call `catalog_publish_product({ product_id, action: "publish" })` and return the live clickable `/th/products/<slug>` and `/en/products/<slug>` URLs.
