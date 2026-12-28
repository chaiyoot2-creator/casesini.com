---
name: taobao-image-localize
description: Inspect Chinese Taobao/Tmall/1688/Alibaba product images and video covers, translate embedded Chinese text/callouts into accurate English using image generation/editing, verify visual fidelity, optimize to web-ready WebP dimensions, and rename files with clean SEO filenames. Use whenever product images contain Chinese text, promotional badges, or need resizing/SEO naming for CASESINI.
---

# Taobao Image Localize & Web Optimizer

Transforms raw Chinese marketplace product images (and video cover posters) into crisp, **English-localized**, **web-optimized (`WebP`, ≤250 KB)**, **SEO-named** storefront assets ready for **CASESINI**.

## When to use

- Called from **`tabao-listing`** during Stage 3 (product images) and Stage 4 (video cover poster).
- Whenever a user asks to translate Chinese product images into English, remove Chinese promo clutter (`双11`, `包邮`, `爆款`, `限时特惠`), resize images for the website, or rename images with SEO filenames.

## Step 1 — Visual Inspection & Classification (Mandatory)

Inspect **every** candidate image via `read_file` before deciding whether to edit it. Classify into one of 4 buckets:

| Bucket | Example | Action |
| --- | --- | --- |
| `clean_photo` | Plain studio product shot with zero Chinese text | Keep original product fidelity; skip regeneration → go straight to **Step 3 (Optimize & SEO Rename)** |
| `has_chinese_text` | Infographic, feature callout, dimension diagram, port map, box contents | **Extract exact Chinese facts** (specs, numbers, units, ports) → **Step 2 (Localize to English)** |
| `promo_clutter` | Heavy red/yellow Taobao sale frames, QR codes, shipping badges, coupons | Remove promo overlays via **Step 2** and restore clean minimalist Precision Hardware background |
| `skip` | Seller notice, warranty/after-sales card in Chinese only, store banner, review watermark | Exclude from listing gallery (log why in the audit table) |

> **Factual Rule:** Extract every technical number, port name, watt rating, dimension, and weight verbatim from the image before translating. Never invent specifications that are not visible on the product or graphic.

## Step 2 — Localize Chinese Graphics to Clean English (`image-generator`)

For each `has_chinese_text` or `promo_clutter` image (and any video cover with Chinese text):

1. Invoke the **`image-generator`** subagent (Nano Banana edit mode), passing the **exact source image path** as reference.
2. Prompt template (fill strictly with verified translations from Step 1):
   - Keep the **exact hardware product geometry, color, ports, logos, and proportions** 100% unchanged.
   - Replace every Chinese text label strictly with the verified English translation table (`"<CN>" → "<EN>"`).
   - Remove all Taobao/Tmall promotional stickers, price tags, QR codes, and watermarks (`双11`, `包邮`, `热卖`, etc.).
   - Use crisp modern sans-serif typography (`Space Grotesk` / `Inter` style) on clean neutral studio background (`#F6F7F9` or matching dark studio surface).
   - **HERO CARD TOP SAFE ZONE RULE (MANDATORY for `01-hero`):** The CASESINI storefront `ProductCard` overlays the ETA badge (`7–15 วัน`) in the **top-left** and the Category pill (`MINI-PC` / `LOCAL-AI`) in the **top-right** across the top `18%` of the `4:3` card thumbnail. Therefore, **`01-hero` MUST be clean product photography with ZERO text, logos, or callout badges inside the top 18% safe zone** (prefer zero text overlays on `01-hero` altogether; place feature headlines and spec callouts on slides `02`–`NN` instead!).
3. **Visual QA Gate (Mandatory):** Call `read_file` on the generated image and verify:
   - Zero leftover Chinese characters or garbled glyphs.
   - For `01-hero`: verify the top 18% strip has **no text or logos** that would collide with storefront corner badges.
   - Every English word, number, and unit is spelled accurately and matches verified specs.
   - The product itself still looks identical to the real item (no hallucinated ports/buttons).
   - If any error appears, regenerate once with a tighter correction prompt. If still imperfect, flag it clearly in the final review table for the user.

## Step 3 — Web-Ready Resize, WebP Compression & SEO Filename

Run the bundled optimizer script [`scripts/optimize-media.mjs`](./scripts/optimize-media.mjs) using Node + `sharp` (installed in the CASESINI workspace):

```powershell
node ".agents/skills/taobao-image-localize/scripts/optimize-media.mjs" `
  --input "<dir-or-file>" `
  --output "<output-dir>" `
  --slug "<seo-product-slug>" `
  --ratio "4:3" `
  --width 1200 `
  --quality 84 `
  --max-kb 250 `
  --labels "hero,angle,specs-en,ports-en,dimensions-en,box-contents"
```

### Website Standards
- **Format:** `WebP` (EXIF stripped, auto-oriented)
- **Aspect ratio:** `4:3` (`1200×900`) — matches CASESINI Product Cards & PDP Gallery without cropping hardware edges (`contain` matte padding on `#F6F7F9`), or `1:1` (`1200×1200`) if requested
- **Budget:** Target `≤ 250 KB` per image (script automatically steps down quality if needed)
- **SEO Naming Convention:** `<seo-slug>-<01..NN>-<role>.webp`
  - Example: `minisforum-ai-x1-pro-01-hero.webp`, `minisforum-ai-x1-pro-02-ports-en.webp`, `minisforum-ai-x1-pro-03-dimensions-en.webp`

## Step 4 — Output Audit Table

Return this table to `tabao-listing` (and the user review gate):

| # | Bucket | Source Text (CN) | Localized EN Text | SEO Filename | Dimensions | Size (KB) | QA |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `clean_photo` | — | — | `<slug>-01-hero.webp` | `1200×900` | `142` | PASS |
| 2 | `has_chinese_text` | `双USB4 / OCuLink` | `Dual USB4 / OCuLink` | `<slug>-02-ports-en.webp` | `1200×900` | `168` | PASS |
