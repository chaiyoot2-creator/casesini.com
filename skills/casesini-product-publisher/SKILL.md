---
name: casesini-product-publisher
description: End-to-end workflow to source hardware or gadget products from Taobao, Tmall, Alibaba, or 1688, generate verified bilingual TH/EN SEO copy, mirror product images, calculate THB/USD pre-order pricing via the CASESINI MCP server, show a margin preview table, and publish after user approval. Use whenever the user shares a Taobao, Tmall, Alibaba, or 1688 product link to list on CASESINI, asks to import/add/publish a product to casesini.skillhall.art or casesini.com, wants to create a catalog draft via CASESINI MCP, or asks to update/price/publish store listings.
---

# CASESINI Product Publisher

Import verified hardware and gadget products from **Taobao, Tmall, Alibaba, or 1688** into **CASESINI** (`https://casesini.skillhall.art`, alias `https://casesini.com`) using the Admin MCP server, with strict factual accuracy, mirrored local media, automated THB/USD landed-cost pricing, and a mandatory human approval gate before publishing.

> **Full Multi-Modal Workflow:** For `/tabao listing <url>` requests (manual QR login pause, image OCR spec extraction, Chinese→English image localization via `taobao-image-localize`, WebP optimization + SEO filenames, and video extraction via `taobao-video-extract`), start with the **`tabao-listing`** skill, which delegates drafting/pricing/publishing here.

## MCP Connection

- **Default production endpoint:** `https://casesini.skillhall.art/api/mcp`
- **Custom domain alias (via `NEXT_PUBLIC_SITE_URL`):** `https://casesini.com/api/mcp`
- **Local development endpoint:** `http://localhost:3000/api/mcp`
- **Transport:** Stateless Streamable HTTP (`POST`, `Content-Type: application/json`, `Accept: application/json, text/event-stream`)
- **Auth:** `Authorization: Bearer <CASESINI_MCP_ADMIN_TOKEN>` (read from environment or MCP client config; never hardcode or echo secrets in replies or files)

Valid storefront categories: `mini-pc`, `edge-ai`, `local-ai`, `gadgets`, `phone-cases`, `accessories`.

---

## Step 1 — Extract Verified Source Data

Never fabricate prices, weights, specs, certifications, warranties, or brand names. Missing facts must be left null/omitted and reported clearly.

### Path A: Taobao or Tmall URL
1. Load and follow **`taobao-anti-bot-fetch`** (API-first Tier 0–3 ladder). Never solve CAPTCHAs; stop after 3 failed attempts per tier and report the exact blocker.
2. Collect the verified output contract: `title`, `variants[]` (including `supplier_sku_id` if present, `source_variant_name`, `source_price` in `CNY`), `price_range`, `specs{}`, `image_urls[]`, `source_url`, `fetched_by_tier`, `endpoint_used`.
3. Hand the verified contract directly to **`taobao-product-seo`** to generate the Thai SEO block:
   - `meta_title`: Thai, **≤ 60 characters**
   - `meta_description`: Thai, **140–160 characters**
   - `intro`: 2–3 natural Thai sentences
   - `bullets`: **5 bullets** derived strictly from verified `specs{}`
   - `specs`: key-value map preserving exact numbers and units
   - `target_audience`: 1 concise Thai sentence
   - `keywords`: **15 keywords**

### Path B: Alibaba or 1688 URL
1. Extract verified data from the listing (API/network JSON first, validated DOM second, never guessing):
   - `platform`: `"alibaba"` or `"1688"`
   - `source_url`, `item_id`, `endpoint_used`, `price_range`
   - `variants[]`: `supplier_sku_id`, `source_variant_name`, unit `source_price`, `source_currency` (`"USD"` for Alibaba or `"CNY"` for 1688), `moq`, and `tier_prices[]` (`{ min_qty, unit_price, currency }`) when listed
   - `specs{}` and `image_urls[]`
   - `weight_g`: record actual shipping/product weight in grams **only if explicitly stated**; otherwise set `weight_g: null` and `weight_estimated: true` so CASESINI's pricing engine safely applies the category default weight
2. Generate the Thai SEO block using the exact same factual rules and length limits as `taobao-product-seo`.

### Path C: User Provides Already-Extracted Product Data
Validate that `source.url`, `title`, at least one variant with `source_price` + `source_currency`, and `specs{}` exist. If any critical field is missing, tell the user what is missing instead of guessing.

---

## Step 2 — Produce Symmetric English (`en`) SEO Copy

Build `en` to mirror every verified fact in `th` without adding unsupported claims or superlatives ("best", "#1"):
- `title`: clear English hardware/product title retaining exact model codes
- `meta_title`: English, **≤ 60 characters**
- `meta_description`: English, **140–160 characters**
- `intro`: 2–3 concise sentences covering what it is, who it is for, and key verified benefit
- `bullets`: **5 factual bullets** matching `th.bullets`
- `specs`: identical factual key-value metrics/units
- `target_audience`: 1 English sentence matching `th.target_audience`
- `keywords`: relevant English/model-code search terms

---

## Step 3 — Mirror Product Images Locally

Never save external supplier CDN URLs (e.g., `img.alicdn.com`, `cbu01.alicdn.com`) into `images[]` or `hosted_image_url`, because supplier CDNs frequently expire or block cross-origin referrers.

1. For each verified image URL, call **`media_upload_from_url`**:
   ```json
   { "url": "https://...", "prefix": "<product-slug>" }
   ```
   Save the returned hosted path (`/api/media/products/<filename>`).
2. **Playwright base64 fallback:** If `media_upload_from_url` fails because the supplier CDN blocks datacenter IPs (HTTP 403/451/timeout), fetch the image bytes from the local Playwright browser session (which already holds valid cookies/referer), encode to base64, and call **`media_upload_base64`**:
   ```json
   {
     "data": "data:image/webp;base64,...",
     "filename_hint": "<product-slug>-01",
     "mime": "image/webp"
   }
   ```
3. Attach mirrored `/api/media/products/...` paths to `images[]` (and per-variant `hosted_image_url` while keeping original URL in `source_image_url` for procurement traceability).

---

## Step 4 — Create Draft & Show Pricing/Margin Preview Table

Call **`catalog_create_draft_product`** with the full contract:

```json
{
  "source": {
    "platform": "taobao | tmall | alibaba | 1688 | manual",
    "url": "https://...",
    "item_id": "...",
    "endpoint_used": "...",
    "fetched_at": "2026-12-27T00:00:00Z",
    "price_range": "CNY 2,999 - 3,899"
  },
  "slug": "url-safe-lowercase-slug",
  "category": "mini-pc",
  "th": {
    "title": "...",
    "meta_title": "... (<= 60 chars)",
    "meta_description": "... (140-160 chars)",
    "intro": "...",
    "bullets": ["...", "...", "...", "...", "..."],
    "specs": { "CPU": "..." },
    "target_audience": "...",
    "keywords": ["..."]
  },
  "en": {
    "title": "...",
    "meta_title": "... (<= 60 chars)",
    "meta_description": "... (140-160 chars)",
    "intro": "...",
    "bullets": ["...", "...", "...", "...", "..."],
    "specs": { "CPU": "..." },
    "target_audience": "...",
    "keywords": ["..."]
  },
  "variants": [
    {
      "sku": "CSN-MPC-MODEL-32G",
      "supplier_sku_id": "...",
      "source_variant_name": "...",
      "name_th": "...",
      "name_en": "...",
      "attributes": { "ram": "32GB", "storage": "1TB" },
      "source_price": 2999,
      "source_currency": "CNY",
      "moq": 1,
      "tier_prices": null,
      "weight_g": 1450,
      "weight_estimated": false,
      "stock_status": "preorder",
      "source_image_url": "https://...",
      "hosted_image_url": "/api/media/products/..."
    }
  ],
  "images": ["/api/media/products/..."],
  "preorder": { "eta_min_days": 7, "eta_max_days": 15 }
}
```

- **Duplicate handling:** `catalog_create_draft_product` deduplicates on `source.url`. If it returns `is_duplicate: true`, display the existing product summary and ask the user whether to update it via `catalog_update_product` instead.
- **Draft preview:** Present the returned draft and `pricing_breakdown` to the user in a clear preview table before publishing:

| SKU | Variant (TH / EN) | Source Cost | Weight | Retail THB | Retail USD | Est. Margin % |
| --- | --- | --- | --- | --- | --- | --- |
| `...` | `...` | `CNY/USD ...` | `...g (actual/est)` | `฿...` | `$...` | `...%` |

Include:
- Product ID, slug, category, pre-order ETA (`7–15 days`)
- Thai & English titles + meta lengths check (`meta_title` char count, `meta_description` char count)
- Mirrored image count & paths
- Traceability line: `source.platform`, `source.url`, `endpoint_used`

---

## Step 5 — Mandatory User Approval Gate → Publish

**Do not call `catalog_publish_product` until the user explicitly approves the draft preview.** Waiting for human review prevents accidental publication of wrong margins, mistranslated specs, or broken images.

1. Ask the user to confirm:
   - Publish as-is, OR
   - Adjust copy, `override_thb` / `override_usd`, weights, or images via **`catalog_update_product`** first.
2. Only after explicit user confirmation ("publish", "อนุมัติ", "ok publish it"), call:
   ```json
   { "product_id": "<id>", "action": "publish" }
   ```
3. Report the result with clickable storefront URLs:
   - Thai: `<SITE_URL>/th/products/<slug>`
   - English: `<SITE_URL>/en/products/<slug>`

---

## Companion Admin MCP Tools

- `catalog_search_products` — inspect existing drafts/published items before importing
- `pricing_get_fx_rules` / `pricing_update_fx_rules` — inspect or adjust FX rates, shipping/kg, customs/gateway buffers, or category margins
- `pricing_recalculate_batch` — always run with `dry_run: true` first to preview price diffs, then `dry_run: false` (keeping `respect_overrides: true` unless the user asks to wipe manual overrides)
- `orders_list_pending_procurement` → `preorder_create_batch` → `preorder_advance_stage` → `orders_get_status` — post-sale procurement and 5-stage fulfillment tracking
