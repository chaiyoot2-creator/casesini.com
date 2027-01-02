---
name: casesini-th-price-compare
description: Compare CASESINI product prices (every category, every variant/SKU, both NEW and USED conditions) against live Thailand market prices across retail websites, Thai e-commerce marketplaces, and social channels (Facebook Marketplace/Groups, Pantip Market, TikTok Shop, IG shops). Persists Admin-only comparisons and pricing verdicts (`cheaper`, `competitive`, `more_expensive`, `no_comparable`) via CASESINI MCP so `/th/admin` clearly alerts overpriced items to reprice, hide, or archive — and explicitly flags `ไม่มีคู่เทียบในไทย` when no matching listing exists. Triggers on `/casesini-th-price`, `/th-price`, `/compare-th-price`, `เทียบราคาไทย`, `เช็กราคาในไทย`, `เปรียบเทียบราคาในไทย`, or when checking whether CASESINI prices are competitive in Thailand.
---

# `/casesini-th-price` — Thailand Market Price Comparison Skill

Compares **every product type** (`mini-pc`, `edge-ai`, `local-ai`, `lab-outlet`, `ai-companions`, `ai-robotics`, `gadgets`, `phone-cases`, `accessories`), **every variant/SKU**, and **both conditions** (`new` / มือหนึ่ง & `used` / มือสอง) against verified Thailand market prices across **Websites, Marketplaces, and Social Channels**.

> **Strict Admin-Only Privacy Rule:** All comparison records (`th_market_compare`, `th_market_status`, `th_market_summary`, competitor links, and deltas) are **100% private to Admin/Owner** in `/th/admin` and Admin MCP (`POST /api/mcp`). Never expose them on public storefront pages, `/api/mcp/public`, `/llms.txt`, `/feed/products.xml`, JSON-LD, or customer notifications.

---

## Connected MCP Tools (`casesini` Admin MCP)

- `catalog_search_products` — load product(s), exact `variants[]` (`sku`, `name_th`, `name_en`, `price_thb`, `est_margin_pct`, `stock_status`)
- `pricing_save_th_market_comparison` — persist verified Thailand market listings (or explicit `no_comparable: true`) per variant and automatically roll up product-level alerts (`th_market_status` / `th_market_summary`)
- `pricing_list_th_market_alerts` — list products flagged as `more_expensive`, `cheaper`, `competitive`, `no_comparable`, or `unchecked`
- `catalog_update_product` — adjust `override_thb` / `stock_status: "out_of_stock"` only after user confirms (or let the user click directly inside `https://casesini.com/th/admin`)

---

## 3 Operating Modes

### Mode A — Compare a Specific CASESINI Product (`/th-price <slug|product_id>`)
1. Call `catalog_search_products` by slug; if given a product ID, match it exactly from the Admin catalog results. Fetch the current THB price and SKU identity for every variant.
2. Determine condition from explicit product/variant evidence (`new` or `used`); `lab-outlet` and grade percentages are clues, not a substitute for evidence. Within `used`, match the relevant grade and distinguish refurbished, open-box, and ordinary used units. Mark missing condition/specification as unresolved rather than defaulting to `new`.
3. Search Thailand market prices for **every variant/SKU** using the Multi-Channel Search Protocol below.
4. Save only verified matches or properly documented no-match findings via **`pricing_save_th_market_comparison`**. Read back the results and do not overwrite a checked row with weaker or unverified data.
5. Output the **Thailand Price Comparison & Decision Report** in Thai.

### Mode B — Batch Compare or Refresh (`/th-price all` | `/th-price drafts` | `/th-price unchecked`)
1. For `all`, enumerate with `catalog_search_products({ limit: 100 })` and verify the product and SKU counts. Include every status, including previously checked products; for `drafts`, filter `status: "draft"`. If a result reaches the cap, split by category/status; if any slice still reaches the cap, use authorized Admin pagination or explicitly report truncated coverage. For `unchecked`, inspect per-SKU comparisons, since a product with some checked SKUs can have a checked product-level status.
2. Keep a checklist by product ID and SKU. Group searches only when the exact comparison key is identical (brand/model/generation, condition, size/config/bundle and other price-relevant options). Cover all SKUs; record out-of-stock or archived entries separately in the report, without bringing them back for sale. Query the market again when refreshing; reverify any old links before reusing them.
3. Save eligible rows in per-product batches via `pricing_save_th_market_comparison`. Verify `updated_count`, `unmatched_skus`, the saved evidence, and the product status by reading back through Admin MCP. Never mark an unchecked row as complete or let a product-level badge stand in for full SKU coverage.
4. Present verified matches, searched-but-no-exact-match, unresolved, and outdated prior findings separately. Do not make retail price, stock, archive, or publication changes unless the user approves those changes specifically.

### Mode C — Pre-Sourcing Ad-Hoc Check (Before Creating a Draft)
1. When the user pastes a product name/specs or asks whether an item is worth importing, search Thailand Web + E-Commerce + Social channels for the matching condition (`new` or `used`).
2. Compare against estimated landed THB cost/retail price and give a clear Go / Reprice / Skip / Unique Import verdict (no DB write required until a draft product exists).

---

## Multi-Channel Thailand Search Protocol (Anti-Bot Safe)

Always search **BOTH** Tier 1 and Tier 2 before declaring `no_comparable`!

### Tier 1 — Thai Retail Websites & E-Commerce (`source_type: "retail_web"` | `"ecommerce"`)
- Use `search_web` with exact Thai + English model/CPU/RAM/SSD queries (add `ราคา` / `มือสอง` / `บาท` / `THB`).
- Prioritize reputable Thai retail & comparison sites:
  - **Tech & IT Retail:** `advice.co.th`, `jib.co.th`, `bnn.in.th` (BaNANA IT), `studio7thailand.com`, `istudio.store`, `mercular.com`, `itcity.in.th`, `powerbuy.co.th`, `apple.com/th`
  - **Marketplaces & Classifieds:** `shopee.co.th`, `lazada.co.th`, `kaidee.com`, `priceza.com`, `overclockzone.com`, specialty Thai Mini PC / Robotics / MacBook resellers
- Record `source_name`, `source_type` (`retail_web` or `ecommerce`), `url`, `title`, `condition`, `price_thb`, and `seller_note` (e.g., warranty/grade/condition notes).

### Tier 2 — Social & Secondhand Community Channels (`source_type: "social"`)
- Use `search_web` (and `browser-search` / `browser` subagent when inspecting public pages or user-authenticated sessions) targeting:
  - `Facebook Marketplace` (`site:facebook.com/marketplace` or model + `ราคา` + `มือสอง`)
  - `Facebook Groups` (Thai enthusiast/secondhand groups, e.g. MacBook มือสอง, Mini PC Thailand, AI Robotics TH)
  - `Pantip Market` (`pantipmarket.com`)
  - `TikTok Shop TH` (`shop.tiktok.com`)
  - `Instagram` Thai shops (`site:instagram.com` + model + `ราคา`)
- **MANDATORY ANTI-BOT & LOGIN RULE:** Never solve, bypass, or automate CAPTCHAs, sliders, or login gates. If a site requires sign-in, rely on publicly indexed search snippets or pause cleanly and ask the user to log in manually.

---

## Apples-to-Apples Matching & Anti-Bait Rules (CRITICAL)

1. **Condition parity:** Never use a different condition in a comparison or price verdict. New/refurbished/open-box/used listings may be noted separately for context, but not submitted as same-condition listings. Verify condition from the SKU and the listing; do not assume unknown condition. Separate retail and bundle/wholesale offers.
2. **Exact spec parity:** Match brand, model series, screen size (if applicable), CPU/chip tier, RAM, and SSD/storage tier. If a Thai listing is a different configuration (e.g., `8GB/256GB` vs `16GB/512GB`), **do NOT mix it** into that SKU's comparison.
3. **Anti-bait filter:** Discard obvious bait prices:
   - Deposit/booking fees (`มัดจำ`, `จอง`)
   - Monthly installment amounts (`ผ่อนเดือนละ...`)
   - Empty boxes, cables, cases, replacement batteries/screens, broken/for-parts (`อะไหล่`, `ซาก`, `พัง`, `ติด iCloud`)
4. **Verify each offer:** Open the actual listing or product/variant page and verify the purchasable exact option, full THB price, Thailand seller/availability, and stock or live sale status. Capture its direct URL, exact title, condition, and real observation time. Reject homepage/search links, snippets alone, estimates, sold/expired listings, overseas-only offers, and cheaper but different SKUs. Honor login, anti-bot, and origin restrictions; do not attempt alternate access when a resource is gated.
5. **Honest `no_comparable` rule:** After a documented search of **both** Web/E-commerce and accessible Social sources for an identified SKU, if no exact active match is found, save `no_comparable: true`, `listings: []`, and only channels actually checked. Report **`ไม่มีคู่เทียบในไทย (จากแหล่งที่ตรวจ)`**. Missing SKU specifications, inaccessible sources, ambiguous variants, and insufficient search are **`ยังยืนยันไม่ได้`**: report the reason and do not write a price or a `no_comparable` finding. Flag old unverified quotes for review and never use them to recommend price changes.
6. **Required for future listings:** Both `/tabao listing` and `/casesini listing` run this check before the publication approval gate. Save only eligible findings and report remaining evidence gaps while keeping the draft pending.

---

## Verdict Thresholds & Recommendations (Matches `src/lib/th-market.ts`)

| Delta vs TH Lowest Verified Price | `status` | Thai Badge in `/th/admin` | Default Recommendation |
| --- | --- | --- | --- |
| `delta_pct < -3%` | `cheaper` | `ถูกกว่าไทย` (Emerald) | `keep` — ขายได้ตามราคาที่ตั้ง |
| `-3% <= delta_pct <= +3%` | `competitive` | `เท่าตลาดไทย` (Cyan) | `keep` — แข่งขันได้ |
| `+3% < delta_pct <= +15%` | `more_expensive` | `แพงกว่าไทย` (Rose) | `lower_price` — พิจารณาปรับต่ำกว่าไทย |
| `delta_pct > +15%` | `more_expensive` | `แพงกว่าไทย` (Rose) | `hide_variant` — พิจารณาซ่อน SKU หรือ Archive สินค้า |
| No verified match in Thailand | `no_comparable` | `ไม่มีคู่เทียบในไทย` (Cyan) | `unique_import` — ตั้งราคาตาม Target Margin ได้ |

---

## Required Thai Output Format

After calling `pricing_save_th_market_comparison`, present one crisp table in Thai:

| SKU | ตัวเลือก / สภาพ | ราคา CASESINI (THB) | ต่ำสุดไทย (THB) | ส่วนต่าง | ช่องทาง & ลิงก์อ้างอิง | คำแนะนำ |
| --- | --- | :---: | :---: | :---: | --- | --- |
| `...` | `... (มือสอง)` | `฿...` | `฿...` | `+12.4% (+฿1,200)` | [Shopee TH](https://...) · [FB](https://...) | ปรับราคา / ซ่อน SKU |
| `...` | `... (มือหนึ่ง)` | `฿...` | `—` | `—` | ค้นหาแล้ว: Advice, JIB, Shopee, Lazada, FB | **ไม่มีคู่เทียบในไทย** |

And finish with a direct pointer to review/act in **`https://casesini.com/th/admin`** (filter pill **`แพงกว่าไทย`**, **`ถูกกว่าไทย`**, **`ไม่มีคู่เทียบ`**, or open the product's Review Modal → Tab **`Variants & Pricing`** for 1-click **`ปรับต่ำกว่าไทย`**, **`ซ่อน SKU`**, **`ซ่อนตัวเลือกแพงกว่าไทยทั้งหมด`**, or **`ซ่อนสินค้า (Archive)`**).
