---
name: casesini-seo
description: End-to-end SEO, AEO, and GEO operations skill for CASESINI (casesini.com / casesini.skillhall.art): audits technical SEO & AI crawler visibility, writes AI-citable bilingual TH/EN hardware buying guides grounded in live catalog specs, validates Schema.org JSON-LD, verifies /llms.txt & /feed/products.xml privacy, and triggers IndexNow pings for fast Bing & ChatGPT Search indexing. Triggers on `/casesini-seo`, `/casesini seo`, `casesini seo`, `audit casesini seo`, `write casesini guide`, or when the user asks to improve Google/Bing rankings or AI visibility for CASESINI.
---

# CASESINI SEO, AEO & GEO Operations Skill (`/casesini-seo`)

Manage technical SEO, Google Shopping feeds, AI answer-engine discoverability (`llms.txt`, Schema.org JSON-LD, buying comparisons), and fast indexing (IndexNow) for **CASESINI**.

## Hard Privacy & Integrity Rules (Never Violate)
1. **Zero Internal Leakage:** `/llms.txt`, `/llms-full.txt`, `/feed/products.xml`, JSON-LD, category pages, and buying guides MUST NEVER expose supplier URLs (`taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`), supplier SKUs, `source_price`, margins, or internal China→Thailand transport methods (`hand_carry_air`, `carrier_person`, `flight_or_round`).
2. **Verified Facts Only:** Never invent reviews, star ratings, benchmark FPS/tokens-per-second numbers, or guarantees of #1 rankings or AI citations. Match JSON-LD strictly to visible content on the page.
3. **Human Approval Before Publishing New Content:** When drafting a new buying guide or modifying live production SEO copy, show the draft summary (title, slug, target query, referenced product slugs, and comparison table) and wait for user approval before committing/deploying.

---

## Companion Skills & Plugins (Use When Installed)
- **`get-cited-by-ai`**: Read before writing or revising any `/guides` buying guide so copy opens with a direct answer, uses human voice, cuts AI slop, and cites specific catalog specs.
- **`schema-markup`**: Read before modifying `src/lib/seo/schema.ts` or auditing JSON-LD eligibility.
- **`technical-seo-audit`**: Read before running a full site crawlability/indexability review.
- **`whywontai` MCP tools** (if connected): Run `check_robots`, `ai-visibility-scan`, and `get_action_plan` against the live HTTPS domain (`https://casesini.skillhall.art` or `https://casesini.com`) once valid SSL is active.
- **`semrush` MCP tools** (if signed in): Run `keyword-research`, `serp-analysis`, and `competitor-gap` to pick high-intent TH/EN hardware keywords before adding new guides.

---

## Modes

### Mode 1 — Full Technical & AI Visibility Audit (`/casesini-seo audit`)
1. Verify all machine-readable endpoints on the target host:
   - `GET /robots.txt` — confirms `Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Claude-SearchBot` are allowed on `/` and `/admin`, `/checkout`, `/track`, `/api/` are disallowed.
   - `GET /sitemap.xml` — confirms all published products, 6 `/category/*` pages, and `/guides/*` articles are listed with TH/EN alternates, and zero `draft` or `archived` products appear.
   - `GET /llms.txt` & `GET /llms-full.txt` — confirms accurate live product prices/URLs and **zero** leaked sourcing/cost/hand-carry strings.
   - `GET /feed/products.xml` — confirms valid XML RSS 2.0 with `g:availability` = `preorder`, `g:price` in `THB`, and zero internal leaks.
   - `GET /indexnow-key.txt` — confirms `INDEXNOW_API_KEY` is served cleanly when configured.
2. Check HTTPS / SSL certificate validity on the live domain (e.g., `casesini.skillhall.art` / `casesini.com`). Flag TLS errors as P0 blockers before Search Console submission.
3. If `whywontai` MCP is available, call `check_robots` and report crawler access + AI visibility findings.
4. Report findings ranked by impact (P0 Indexing Blockers → P1 Schema/Metadata → P2 Content/GEO Gaps).

### Mode 2 — Write a New AI-Citable Buying Guide (`/casesini-seo guide <topic>`)
1. Read `get-cited-by-ai` (`SKILL.md`) first.
2. Fetch real published products from CASESINI (`src/db/seed-data.ts` or Public/Admin MCP `store_search_catalog` / `catalog_list_products`) so every model name, spec, and slug is 100% verified.
3. Draft a new `BuyingGuide` entry for `src/lib/seo/guides.ts` in both **Thai (`th`)** and **English (`en`)**:
   - **Title:** Starts with the buyer's real decision or comparison question.
   - **Direct Answer:** 40–60 word opening paragraph naming the exact CASESINI hardware pick and the condition under which each option wins.
   - **Comparison Table:** Side-by-side verified specs from real catalog items.
   - **Actionable Sections + 2–3 Visible FAQs:** Automatically generates matching `Article`, `BreadcrumbList`, and `FAQPage` JSON-LD.
   - **`relatedProductSlugs`:** Exact slugs from CASESINI so live THB/USD `ProductCard`s render below the guide.
4. Present the draft to the user for approval before editing `src/lib/seo/guides.ts` and running `pnpm typecheck; pnpm test`.

### Mode 3 — Trigger Fast Indexing (`/casesini-seo ping`)
1. Call `POST /api/admin/seo/indexnow` (authenticated) or click **Ping IndexNow ทันที** inside **Admin → แท็บ `ออเดอร์ & MCP` → SEO & AI Discovery Health**.
2. Confirm `INDEXNOW_API_KEY` is set in production `.env` and `NEXT_PUBLIC_SITE_URL` points to the live HTTPS domain.
3. Remind the user of the one-time Search Console / Bing Webmaster / Google Merchant Center feed submission steps if not yet verified:
   - Google Search Console: submit `https://<domain>/sitemap.xml`
   - Bing Webmaster Tools (feeds ChatGPT Search): submit `https://<domain>/sitemap.xml` (or import from GSC)
   - Google Merchant Center (Free Listings): add scheduled fetch `https://<domain>/feed/products.xml`

---

## Key Project Files
- Technical SEO & IndexNow: `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/indexnow-key.txt/route.ts`, `src/lib/seo/indexnow.ts`, `src/app/api/admin/seo/indexnow/route.ts`
- AI Discovery & Feed: `src/app/llms.txt/route.ts`, `src/app/llms-full.txt/route.ts`, `src/app/feed/products.xml/route.ts`
- Metadata & JSON-LD: `src/lib/seo/metadata.ts`, `src/lib/seo/schema.ts`
- Category Landing Pages & Guides: `src/lib/seo/categories.ts`, `src/lib/seo/guides.ts`, `src/app/[locale]/category/[category]/page.tsx`, `src/app/[locale]/guides/page.tsx`, `src/app/[locale]/guides/[slug]/page.tsx`
- Verification Tests: `tests/seo.test.ts`
