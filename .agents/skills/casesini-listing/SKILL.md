---
name: casesini-listing
description: End-to-end `/casesini listing` skill to publish products extracted by `/tabao listing` onto casesini.com or casesini.skillhall.art with full TH/EN SEO, all variants, localized WebP images, video, and persistent backend source URL linking for automatic retail & wholesale promo price syncing — plus instant clickable supplier purchase links whenever customers place paid orders. Triggers on `/casesini-listing`, `/casesini listing`, `casesini listing`, `/casesini listing sync`, `/casesini listing orders`, or when the user asks to list a product onto CASESINI, sync supplier promo/wholesale prices, or grab Taobao/Alibaba buy links for customer orders.
---

# `/casesini listing` — Full SEO Listing, Auto Price Sync & Supplier-Link Ops

Connects directly to the **CASESINI Admin MCP Server**:
- **Staging / Live:** `https://casesini.skillhall.art/api/mcp`
- **Custom Domain Alias:** `https://casesini.com/api/mcp` (env-driven via `NEXT_PUBLIC_SITE_URL`)
- **Local Dev:** `http://localhost:3000/api/mcp`
- **Auth:** `Authorization: Bearer <CASESINI_MCP_ADMIN_TOKEN>` (read from env or MCP client config; never hardcode or echo secrets)

> **Strict Privacy Rule:** The backend `source.url`, `supplier_sku_id`, `source_variant_name`, `source_price`, `source_regular_price`, `source_promo_price`, and `est_margin_pct` are **100% private to Admin/Owner**. Never expose them on public storefront pages, customer emails, LINE messages, or `/api/mcp/public`.

---

## Mode A — Full SEO Product Listing (`/casesini listing`)

Use immediately after **`/tabao listing`** completes (or when the user supplies a complete extracted product package).

### Pre-Publish Checklist (Never Skip Any Field)
Verify the handoff package includes:
1. `source`: `{ platform, url, item_id, endpoint_used, fetched_at, price_range }` — **permanent backend link** required for auto price sync & instant customer-order buy links.
2. `slug`: clean lowercase SEO kebab-case URL slug (`<brand>-<model>-<product-type>`).
3. `category`: classify strictly using the 8-category rubric (never blindly copy the search term):
   - `local-ai`: Local LLM / ComfyUI / AI workstations (Ryzen AI 9 / AI Max, Core Ultra 45+ TOPS NPU, 32–128GB RAM, OCuLink eGPU, Dual 10GbE SFP+ AI nodes)
   - `edge-ai`: Edge AI dev kits & compute boards (NVIDIA Jetson Orin, RK3588, Hailo-8, Coral, fanless industrial vision boxes)
   - `ai-companions`: Consumer desktop AI companion robots & smart desk pets (voice/LLM companion bots with Global/EN app support; standard ETA `7–15 days`)
   - `ai-robotics`: Pro/developer AI robotics with open SDK/ROS2/Python API (6-DOF arms like LeRobot/myCobot, ROS2 mobile bases, Unitree quadrupeds; use true/volumetric weight & ETA `14–25 days` for heavy battery units)
   - `mini-pc`: Everyday office, multi-display, media, or compact budget/homelab Mini PCs (Intel N100/N150, Ryzen U-series, etc.)
   - `gadgets`: Standalone desk/tech gear (desktop HiFi speakers, eGPU docks, KVM switches, portable monitors, GaN chargers, USB4 hubs)
   - `phone-cases`: Smartphone cases (Aramid/Kevlar, CNC, MagSafe)
   - `accessories`: Cables, mounts, enclosures, adapters, and upgrade parts (OCuLink/SFP+ cables, NVMe enclosures, VESA brackets)
4. **Full TH & EN SEO blocks:**
   - `title`, `meta_title` (`≤ 50 chars` verified — **never append `| CASESINI`** since Next.js layout adds it automatically), `meta_description` (`140–160 chars` verified)
   - `intro` (2–3 sentences), **5 spec-grounded `bullets`**, merged `specs{}` (`text` + `image_ocr`), `target_audience`, **15 `keywords` each**, and `image_alts` per hosted image URL
   - For **`mini-pc`, `edge-ai`, and `local-ai`**, invoke **`casesini-hardware-benchmark`** so standardized bilingual benchmark keys (`AI Compute`, `Memory Bandwidth`, `LLM Model Fit`, `CPU Benchmark`, `Storage Speed`, `Thermal & Power`, `Reliability / 24-7`, `Local AI Stack`, `CPU Tier Guide`) and structured `benchmarks[]` / `ai_profile` are included with verified source tags (`lab_tested` / `manufacturer` / `chip_reference`).
5. **All Variants (`variants[]` — Complete, Clean Multi-Axis Matrix):**
   - `sku`, `supplier_sku_id`, exact Chinese/original `source_variant_name` (private Admin-only for fast ordering!)
   - Concise `name_th`, `name_en` (**≤ 48 chars**, e.g. `M10 DDR4 (ฟ้า) · 8GB + 128GB` — never jam full spec paragraphs into the name!)
   - Structured `attributes` for automatic 2-step storefront selector: `edition` (or `model`), `config` (or `storage`/`size`), plus concise verified per-option keys (`cpu`, `memory_type`, `network`, `storage_slots`, `wifi`, `color`, `extras`)
   - Complete option coverage: include real out-of-stock combos as `stock_status: "out_of_stock"` rather than silently omitting them
   - `source_price` (current effective price), `source_regular_price`, `source_promo_price` (if on promo/sale!), `source_currency` (`CNY|USD`)
   - **AliExpress Regular Price Rule (MANDATORY):** For AliExpress listings (`aliexpress.com`), **ALWAYS** use the standard **Regular Price** (non-Welcome-Deal price) for both `source_price` and `source_regular_price`, and set `source_promo_price: null`. **NEVER** import one-time "Welcome Deal" / "First-Order" guest discounts as `source_price` or `source_promo_price`, because repeat customer orders cannot be purchased at the one-time Welcome Deal price.
   - `moq`, `tier_prices[]` (wholesale breaks from Alibaba/1688/Taobao)
   - `weight_g`: always capture **Net Weight**, **Gross/Package Weight**, and **Package Dimensions (`W × L × H cm`)** (research via web/comparable hardware if omitted on source page; set `weight_estimated: true` when estimated). Always display `น้ำหนักตัวเครื่อง` / `ProductWeight`, `น้ำหนักรวมกล่อง` / `PackageWeight`, and `ขนาดกล่อง` / `PackageDimensions` in `th.specs` / `en.specs`.
     - If Gross/Package Weight **`≤ 5 kg`**: use standard `shipping_thb_per_kg` computed from `weight_g`.
     - If Gross/Package Weight **`> 5 kg`**: calculate **Sea Freight (tax-inclusive)** at **`6,500 THB / CBM`**: `shipping_thb = (W_cm × L_cm × H_cm / 1,000,000) × 6,500`, compute retail price `(base_cost_thb + shipping_thb) / (1 - margin_pct - gateway_pct)` rounded to `end_90`, and apply via `override_thb` / `override_usd`. **Set pre-order ETA to `25–45 days`** (`preorder: { eta_min_days: 25, eta_max_days: 45 }`).
     - If Gross/Package Weight **`> 5 kg`** and **Package Dimensions (`W × L × H cm`)** are unknown, **ask the user to provide `W × L × H (cm)`** before finalizing pricing.
   - `source_image_url` + mirrored option swatch `hosted_image_url` (so each model/color card displays its real photo)
6. **Localized SEO Media & MANDATORY Video:** all WebP images (`1200×900`, `≤ 250 KB`, `<slug>-01-hero.webp`, etc.) + **ALWAYS include `video_url` (`<slug>-demo.mp4`, `≤ 25 MB`) whenever the source listing has a downloadable video** (never silently skip it!) and bilingual `video_subtitles: { th, en }` (`<slug>-sub-th.vtt`, `<slug>-sub-en.vtt`).

### Execution Steps
1. Upload every optimized image via **`media_upload_base64`** (passing `filename_hint` = SEO base name) or **`media_upload_from_url`**. **ALWAYS upload the validated `.mp4`/`.webm` video** (`≤ 25 MB`) if present on the source listing.
   - **Browser-Admin Fallback (MANDATORY — NEVER ask the user to drag-and-drop images OR videos manually):** When uploading locally localized/optimized WebP images or `.mp4`/`.webm` demo videos via `media_upload_base64` is impractical (e.g., large binary payloads without a shell `CASESINI_MCP_ADMIN_TOKEN`), automatically stage the files as single-segment filenames into `<Artifact Directory Path>/browser_sandbox/uploads/`, invoke a `browser` subagent (`setInputFiles` / `fileChooser.setFiles`, using `input[type="file"][accept*="video/mp4"]` for videos) to upload and save them onto the product via `https://casesini.com/th/admin`, and verify all hosted `/api/media/products/...` image & `video_url` fields via `catalog_search_products`.
2. Call **`catalog_create_draft_product`** with `auto_price_sync: true`, permanent `source.url`, all variants (regular + promo + wholesale tiers), full TH/EN SEO, mirrored `images[]`, `video_url`, `video_subtitles: { th, en }`, and `preorder: { eta_min_days: 7, eta_max_days: 15 }`.
   - If `is_duplicate: true`, report the existing product and ask whether to update via `catalog_update_product` or sync via `pricing_sync_from_source`.
3. **Mandatory Thai market review before publication:** For every new listing or material SKU/spec/condition change, read and run [casesini-th-price-compare](../casesini-th-price-compare/SKILL.md) for every draft SKU using its calculated retail THB price. Use fresh, exact-condition and exact-spec Thai listings from Web/E-commerce and Social; do not reuse market ranges, stale prices, or mismatched configurations as listings. Save eligible results with `pricing_save_th_market_comparison` and read them back in Admin. If a previous workflow already completed the same verified comparison for the same draft, check the saved evidence and coverage instead of searching twice.
   - Show the user the complete **Draft Review Table** (SEO URLs, SEO/media checks, variant prices/margins and source link) plus the SKU market verdicts, evidence, coverage, and proposed price/visibility actions. Explicitly list unresolved SKUs and why; leave the affected product in draft unless the user explicitly waives the unresolved check for that product and separately approves publication. Do not automatically change prices, stock status, or visibility based on a verdict.
4. **HARD STOP — Approval Gate:** Do **NOT** call `catalog_publish_product` until the user explicitly approves (`อนุมัติเผยแพร่` / `publish`).
5. After approval, call `catalog_publish_product({ product_id, action: "publish" })`, return clickable live TH & EN storefront links, and offer 1-click multi-channel social drafting via **`/casesini-social product <slug>`** (sends tagged `CASESINI` drafts to Simplified Social Media Planner via `simplified` MCP).

---

## Mode B — Auto Retail & Wholesale Promo Price Sync (`/casesini listing sync [slug|all]`)

Automatically updates **retail promo prices (`price_thb` / `compare_at_thb`)** AND **wholesale tier prices (`wholesale_tiers_thb`)** whenever a linked Taobao/Tmall/1688/Alibaba supplier changes prices or runs a promotion!

### Execution Steps
1. Call **`pricing_list_sync_targets`** (pass `slug` for one product, or omit for all `auto_price_sync: true` products sorted oldest-synced first).
2. For each target product, open its saved `source_url` via **`taobao-anti-bot-fetch`** (API-first Tier 0/1 → Tier 2 validated DOM).
   - **Anti-Bot / QR Scan Rule:** Never solve CAPTCHAs. If login/QR scan appears, pause cleanly in the open browser tab and ask the user to scan manually, then resume in the same tab.
   - Extract current `source_regular_price`, `source_promo_price` (if discounted), wholesale `tier_prices[]`, and `stock_status` per `supplier_sku_id`.
   - **AliExpress Regular Price Rule (MANDATORY during sync):** When syncing an `aliexpress.com` product, **ALWAYS** anchor pricing on **Regular Price** (`source_price = source_regular_price`, `source_promo_price = null`) and ignore one-time guest "Welcome Deal" / "First-Order" discounts so margin is never eroded on repeat orders. Products locked with `auto_price_sync: false` are automatically skipped by `pricing_list_sync_targets` (unless explicitly targeted by `slug`).
3. Preview changes first by calling **`pricing_sync_from_source`** with **`dry_run: true`**:
   ```json
   {
     "product_id": "<id>",
     "dry_run": true,
     "respect_overrides": true,
     "variants": [
       {
         "supplier_sku_id": "...",
         "source_price": 459,
         "source_regular_price": 529,
         "source_promo_price": 459,
         "source_currency": "CNY",
         "tier_prices": [{ "min_qty": 5, "unit_price": 420, "currency": "CNY" }],
         "stock_status": "preorder"
       }
     ]
   }
   ```
4. Present a crisp **Price Sync Diff Table** (`SKU | Old Source → New Source | Old THB → New THB | Compare-At | Wholesale Tiers | Promo Active?`).
5. Apply via **`pricing_sync_from_source({ ..., dry_run: false })`** (auto-updates storefront prices, strikethrough compare-at promo prices, landed wholesale tiers, and `last_price_synced_at`).
   - *Tip:* The user can also automate periodic checks by pairing `/casesini listing sync` with **`/schedule`** (e.g. daily/weekly price check).

---

## Mode C — Instant Customer Order Supplier Links (`/casesini listing orders`)

Whenever a customer pays, CASESINI automatically triggers **owner-only alerts** (`notifyAdminNewPaidOrder` via `ADMIN_NOTIFY_EMAIL` / `ADMIN_LINE_USER_ID`) AND records the items in Admin Tab 3 (`/th/admin?tab=procurement`, which also has a 1-click **`ก๊อปลิงก์สั่งซื้อทั้งหมด`** button).

When the user asks `/casesini listing orders`:
1. Call **`orders_list_pending_procurement`**.
2. Return a ready-to-buy checklist with **clickable supplier links** pasted right in chat:

| # | Product / SKU | Qty | Exact Chinese Variant | Est. Cost | Order #(s) | Clickable Supplier Link |
| - | ------------- | --- | --------------------- | --------- | ---------- | ----------------------- |
| 1 | `...` | `×2` | `标准版 ...` | `CNY 918` | `CSN-...` | [Open Taobao/1688](https://...) |

3. After the user places the supplier order(s), offer to log PO numbers, CN tracking, and batch them immediately using **`procurement_update_item`** and **`preorder_create_batch`** (with internal-only `transport_mode: "hand_carry_air"`, `carrier_person`, `flight_or_round`).
