---
name: casesini-news
description: End-to-end `/casesini-news` workflow that discovers trending hardware & AI news from trusted tech sources across CASESINI's 6 product categories, writes high-quality bilingual TH/EN SEO/GEO articles with verified citations and live catalog product links, generates clean editorial WebP cover images with SEO filenames & Alt text, drafts a Thai Facebook Page post for https://www.facebook.com/casesini, and saves everything as a DRAFT via CASESINI MCP for human review and scheduled auto-publishing in /th/admin. Triggers on `/casesini-news`, `/casesini news`, `casesini news`, or when the user asks to find tech news and write an SEO article for CASESINI.
---

# `/casesini-news` — Trusted Tech News → Bilingual SEO Article + Auto Cover Image + Facebook Draft

Trigger examples:
- `/casesini-news` (picks the strongest breaking news across all 6 categories)
- `/casesini-news mini-pc` (or `edge-ai`, `local-ai`, `gadgets`, `phone-cases`, `accessories`)

## Hard Editorial, Privacy & Approval Guardrails
1. **Zero Fabricated Facts:** Never invent benchmarks, FPS, TOPS, release dates, or prices absent from verified primary sources. Cite every source URL in `source_references[]`.
2. **Zero Internal Leakage:** Never mention Taobao, Tmall, 1688, Alibaba, supplier SKUs, source prices, margins, or China→Thailand hand-carry transport in any article, alt text, or Facebook caption.
3. **Never Append `| CASESINI` to `metaTitle`:** Next.js appends `| CASESINI` automatically. Keep `metaTitle` ≤ 55 characters.
4. **Always Stop in `draft` for Human Review:** Save via `content_create_article_draft` (`status: "draft"`). Never call `content_schedule_publish` unless the user explicitly gives a date/time and approves.

---

## Step 1 — Discover Fresh News from Trusted Sources
1. Call Admin MCP **`content_list_news({ category, refresh: true, status: "new", limit: 15 })`** to pull fresh RSS/Atom items from CASESINI's curated Tier-1 sources (Liliputing, CNX Software, ServeTheHome, NVIDIA Blog, Hackster, Hugging Face, Simon Willison, The Verge, Yanko Design, 9to5Mac, Android Authority, Tom's Hardware, VideoCardz).
2. Supplement/cross-verify the top candidate story with **`search_web`** (or Exa if available) so specs, dates, and product names are corroborated by at least 1–2 primary sources.
3. Call **`catalog_list_products({ status: "published" })`** to identify 1–3 real published CASESINI product slugs relevant to the story (`related_product_slugs`).

---

## Step 2 — Generate Clean Editorial Cover Image (Zero Watermarks / Copyright Issues)
1. Invoke **`image-generator`** to create a clean, original 16:9 editorial hardware illustration/photograph relevant to the article topic (modern precision tech lab aesthetic, NO baked-in random text, NO watermarks, NO copyrighted logos).
2. Optimize to `1200×675` WebP (`≤ 220 KB`) and upload via Admin MCP **`media_upload_base64`** with a descriptive SEO `filename_hint` (e.g., `amd-ryzen-ai-max-mini-pc-2026-cover`).
3. Write descriptive bilingual `cover_image_alt_th` and `cover_image_alt_en` for SEO & accessibility.

---

## Step 3 — Draft Bilingual TH/EN SEO/GEO Article + Facebook Page Caption
Follow **`get-cited-by-ai`** principles (human voice, zero AI slop, direct answer first):
- **`slug`**: lowercase English kebab-case (`≤ 60 chars`, keyword-rich)
- **`th_content` & `en_content`**:
  - `title`, `metaTitle` (`≤ 55 chars`, no `| CASESINI`), `metaDescription` (`130–160 chars`), `tag`, `readingTime`
  - `directAnswer`: 40–60 word direct takeaway answering why this news matters right now
  - `keywords`: 6–12 natural search keywords
  - `sections`: 3–4 crisp sections (`heading`, `body`, `bullets`) grounded in verified facts
  - Optional `comparisonRows` (only if comparing two verified products/chips)
  - `faqs`: 2–3 real buyer questions (auto-generates matching `FAQPage` JSON-LD)
- **`facebook_caption`**: Engaging Thai Facebook Page post for **`https://www.facebook.com/casesini`** (strong opening hook + 2–3 bullet highlights + CTA link to `https://casesini.com/th/guides/<slug>` + relevant hashtags).

---

## Step 4 — Save Draft via MCP & Stop for Admin Review
1. Call **`content_create_article_draft`** with all fields above + `source_references[]` + `related_product_slugs[]` + `cover_image_url` + `facebook_caption` + `facebook_post_format: "photo"`.
2. Return a concise review summary in Thai containing:
   - Article ID, Category, TH/EN Title, SEO Slug & Meta char counts
   - Source References cited & Related CASESINI Products linked
   - Cover Image URL + TH/EN Alt SEO
   - Facebook Post Caption preview
   - Direct link to **`https://casesini.com/th/admin?tab=content`** so the owner can preview, edit, and set the exact Website + Facebook Page publish schedule (or reply with the desired date/time for immediate scheduling).
