---
name: casesini-seo
description: End-to-end SEO, AEO, and GEO operations skill for CASESINI (casesini.com): audits technical SEO & AI crawler visibility, runs Thai keyword research & clustering in WriterZen, upgrades published guides with Scalenut Content Optimizer NLP terms, monitors live UX/traffic/SEO via Plerdy MCP, writes AI-citable bilingual TH/EN hardware buying guides grounded in live catalog specs, validates Schema.org JSON-LD, verifies /llms.txt & /feed/products.xml privacy, and triggers IndexNow pings. Triggers on `/casesini-seo`, `/casesini seo`, `casesini seo`, `audit casesini seo`, `write casesini guide`, `/casesini-seo keyword`, `/casesini-writerzen`, `/casesini-seo optimize`, `/casesini-scalenut`, `/casesini-seo report`, `/casesini-plerdy`, or when the user asks to improve Google/Bing rankings, keywords, NLP score, UX analytics, or AI visibility for CASESINI.
---

# CASESINI SEO, AEO, GEO & Analytics Operations Skill (`/casesini-seo`)

Manage the complete closed-loop SEO/GEO pipeline for **CASESINI** (`https://casesini.com`):
**WriterZen** (keyword discovery & SERP clustering) → **CASESINI MCP / Content Studio** (bilingual TH/EN articles grounded in live catalog specs) → **Scalenut Content Optimizer** (NLP key terms & AI prompt gaps) → **IndexNow** (fast Bing & ChatGPT Search indexing) → **Plerdy + `/th/admin`** (live traffic, heatmaps, session replay & on-page SEO audit).

## Hard Privacy & Integrity Rules (Never Violate)
1. **Zero Internal Leakage:** `/llms.txt`, `/llms-full.txt`, `/feed/products.xml`, JSON-LD, category pages, buying guides, and social posts MUST NEVER expose supplier URLs (`taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`), supplier SKUs, `source_price`, margins, or internal China→Thailand transport methods (`hand_carry_air`, `carrier_person`, `flight_or_round`).
2. **Verified Facts Only:** Never invent reviews, star ratings, benchmark FPS/tokens-per-second numbers, wattage, or guarantees of #1 rankings or AI citations. Match JSON-LD strictly to visible content on the page.
3. **Metadata Length Discipline:** Never append `| CASESINI` to `metaTitle` (Next.js appends it automatically). Keep `metaTitle + " | CASESINI" <= 60` chars (so `metaTitle <= 49` chars) and `metaDescription` between `135–160` chars.
4. **Human Approval Before Publishing New Content:** Draft new articles via `CASESINI MCP` (`content_create_article_draft`) in `draft` status and show the review summary before publishing or scheduling unless the user explicitly approves publishing.
5. **No Credentials in Repo & No Cross-Site Side Effects:** Never store passwords, Bearer tokens, or MCP URLs/keys in skill files. Never touch other sites in shared SaaS accounts (`888bike.net`, `theeratfeed.co.th`, `theeratfeed.com`) or bypass anti-bot/CAPTCHA gates (pause for human login if prompted).

---

## Companion Skills & MCP Tools
- **`get-cited-by-ai`**: Read before writing or revising any `/guides` buying guide so copy opens with a direct answer, uses human voice, cuts AI slop, and cites specific catalog specs.
- **`schema-markup`**: Read before modifying `src/lib/seo/schema.ts` or auditing JSON-LD eligibility.
- **`technical-seo-audit`**: Read before running a full site crawlability/indexability review.
- **`casesini` MCP**: `catalog_search_products`, `content_list_articles`, `content_create_article_draft`, `content_update_article`, `content_schedule_publish`.
- **`plerdy` MCP** (read-only, Site ID `85647`, **10 requests/day shared quota**): `get_traffic_overview`, `get_seo_issues`, `get_top_pages`, `get_form_analytics`, `get_site_errors`, `find_sessions`.
- **`whywontai` MCP** (if connected): `check_robots`, `ai-visibility-scan`, `get_action_plan`.
- **`semrush` MCP** (if signed in): `keyword-research`, `serp-analysis`, `competitor-gap`.

---

## Modes

### Mode 1 — Full Technical & AI Visibility Audit (`/casesini-seo audit`)
1. Verify all machine-readable endpoints on `https://casesini.com`:
   - `GET /robots.txt` — confirms `Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Claude-SearchBot` are allowed on `/` and `/admin`, `/checkout`, `/track`, `/api/` are disallowed.
   - `GET /sitemap.xml` — confirms all published products, 6 `/category/*` pages, and `/guides/*` articles are listed with TH/EN alternates, and zero `draft` or `archived` products appear.
   - `GET /llms.txt` & `GET /llms-full.txt` — confirms accurate live product prices/URLs and **zero** leaked sourcing/cost/hand-carry strings.
   - `GET /feed/products.xml` — confirms valid XML RSS 2.0 with `g:availability` = `preorder`, `g:price` in `THB`, and zero internal leaks.
   - `GET /indexnow-key.txt` — confirms `INDEXNOW_API_KEY` is served cleanly when configured.
2. Verify `<title>` (`<= 60` chars, no duplicate `| CASESINI`) and `<meta name="description">` (`70–160` chars) on key pages (`/th`, `/en`, `/th/category/*`).
3. If `whywontai` MCP is available, call `check_robots` and report crawler access + AI visibility findings.
4. Report findings ranked by impact (P0 Indexing Blockers → P1 Schema/Metadata → P2 Content/GEO Gaps).

### Mode 2 — Write a New AI-Citable Buying Guide (`/casesini-seo guide <topic>`)
1. Read `get-cited-by-ai` (`SKILL.md`) first.
2. Fetch real published products from CASESINI (`catalog_search_products({ status: "published" })`) so every model name, variant, THB/USD price, image URL, and slug is 100% verified.
3. Draft a bilingual TH/EN guide matching the exact schema of **Content Studio** (`content_create_article_draft` with `article_type: "buying_guide"`, preferred for live DB publishing & Facebook auto-post) or `src/lib/seo/guides.ts`:
   - **Title:** Starts with the buyer's real decision or comparison question.
   - **Direct Answer:** 40–65 word opening paragraph naming the exact CASESINI hardware picks and the condition under which each option wins.
   - **Comparison Table:** Side-by-side verified specs/prices from real catalog items.
   - **Actionable Sections + 3–5 Visible FAQs:** Generates matching `Article`, `BreadcrumbList`, and `FAQPage` JSON-LD automatically.
   - **`related_product_slugs`:** Exact slugs from CASESINI so live THB/USD `ProductCard`s render below the guide.
   - **`metaTitle`:** `<= 49` chars (so `+ " | CASESINI" <= 60`); **`metaDescription`:** `135–160` chars.
4. Present the draft summary (title, slug, target query, referenced product slugs, comparison table, and Facebook caption) for approval before publishing or scheduling.

### Mode 3 — Trigger Fast Indexing (`/casesini-seo ping`)
1. Call `POST /api/admin/seo/indexnow` (authenticated) or click **Ping IndexNow ทันที** inside **Admin**.
2. Confirm `INDEXNOW_API_KEY` is set in production `.env` and `NEXT_PUBLIC_SITE_URL` points to `https://casesini.com`.
3. Remind the user of Search Console / Bing Webmaster / Google Merchant Center submissions if not yet verified:
   - Google Search Console: `https://casesini.com/sitemap.xml`
   - Bing Webmaster Tools (feeds ChatGPT Search): `https://casesini.com/sitemap.xml`
   - Google Merchant Center (Free Listings): `https://casesini.com/feed/products.xml`

### Mode 4 — Keyword Research & Clustering via WriterZen (`/casesini-seo keyword <category>` | `/casesini-writerzen`)
- **Workspace Context:** `casesini1@gmail.com` (`STACKSOCIAL · Lifetime`, `40,000` Keyword Credits/mo resetting the 3rd of each month UTC, `75` lookups/day, `70` articles/mo, `50` Keyword Lists, `NLP Credit = 0/0`). Never store passwords or purchase add-ons.
- **Note:** WriterZen has no public REST API/MCP and does **not** run automatically when products are added — run it periodically per category (or when launching a new category).
- **Workflow (via `browser` subagent if user is logged in; pause cleanly on login/CAPTCHA):**
  1. Open **Keyword Explorer** (`https://app.writerzen.net`) with `Location: Thailand` and `Language: Thai` (or English if explicitly requested).
  2. Query category seed keywords (e.g., `mini pc` + `มินิพีซี`).
  3. **Filter before spending credits:** Apply `Volume >= 50` (adjust to keep ~80–350 relevant keywords and stay under ~2,000 credits per run).
  4. Run **Golden Filter** and save into a category Keyword List named `CASESINI-<Category>-TH` (e.g. `CASESINI-MiniPC-TH`).
  5. Run **Keyword Clustering** (SERP similarity level 3) in Keyword Planner.
  6. **Thai `Allintitle` Caveat:** WriterZen may return `Allintitle = 0` across all Thai keywords (artifact of non-English checks). Never claim literal zero competition; rank opportunities by **Search Volume + commercial/buying intent + direct match to live `CASESINI MCP` products**.
  7. Report exact credit spend/remaining, top clusters mapped to real product slugs, and recommended next Buying Guide.

### Mode 5 — On-Page & NLP Upgrade via Scalenut Content Optimizer (`/casesini-seo optimize <slug-or-url>` | `/casesini-scalenut`)
- **Workspace Context:** `888BIKE` workspace (`GEO Core: Individual Plus LIFETIME` — `10` Content Optimizer reports/mo, domain-agnostic, resets monthly; `GEO Watchtower LIFETIME` is bound to `888bike.net`; `OnPage Pro` is bound to `theeratfeed.co.th`).
- **Hard Guardrails:**
  - **NEVER** remove, edit, or migrate `GEO Watchtower` (`888bike.net`) or `OnPage Pro` (`theeratfeed.co.th`).
  - Use **Content Optimizer** (`https://app.scalenut.com/admin/audit`) only — it accepts any `casesini.com` URL without touching other domains.
  - **NEVER** use Cruise Mode to auto-publish or invent hardware specs/benchmarks/prices.
- **Workflow:**
  1. Run **1** Content Optimizer report on the target live URL (e.g., `https://casesini.com/en/guides/<slug>`) with its exact target keyword (`Location: Thailand`).
  2. Extract: current SEO Score vs competitor avg / top SERP, missing exact-match keyword placements, **Top 20 Missing NLP Key Terms**, **missing AI Prompts**, and competitor H2/FAQ gaps.
  3. Weave **only factually accurate, relevant** NLP terms and missing prompt answers naturally into both `en_content` and `th_content` via `casesini` MCP **`content_update_article`** (preserving verified prices/specs, `metaTitle + " | CASESINI" <= 60`, `metaDescription` `135–160` chars, and zero internal leaks).
  4. Verify live TH & EN URLs return HTTP `200`, check `<title>` / `<meta description>` lengths and `LEAKS=[]`, and ping **IndexNow** for the updated URLs.
  5. Report remaining monthly Content Optimizer credits and before/after coverage.

### Mode 6 — Live Behavior & SEO Audit Report via Plerdy MCP (`/casesini-seo report` | `/casesini-plerdy`)
- **Account Context:** `casesini.com` Site ID **`85647`** (`Appsumo 1 · Lifetime`, `GMT+7:00`, **10 MCP calls/day shared quota**). Session Replay is restricted to `/products/` & `/checkout` (`Skip bounces`) to conserve lifetime video quota. `PlerdyTracker` blocks `/admin`, `/account`, `/login`, `/register`, `/track`, and forces a hard reload on client-side SPA entry into excluded routes.
- **Quota & Tool Discipline:**
  - Read local MCP schemas in `C:\Users\chaiy\.gemini\antigravity\mcp\plerdy` before calling tools.
  - Spend **at most 2–4 MCP calls per report** (`get_traffic_overview`, `get_seo_issues`, and optionally `get_form_analytics` / `get_site_errors` / `find_sessions` when investigating checkout friction).
  - Always state the exact date period covered (`from` – `to`), and never invent metrics when sample size is small/zero.
  - Remind the user that the **UX & SEO Analytics (Plerdy)** panel in `/th/admin` caches a 14-day snapshot in PostgreSQL (`2` MCP calls per manual sync) so repeated admin views spend `0` quota.
  - Because `X-Frame-Options: SAMEORIGIN` stays enabled for security, view Heatmaps via Plerdy **On-Page View** or the **Plerdy Chrome Extension**.

---

## Key Project Files
- Technical SEO & IndexNow: `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/indexnow-key.txt/route.ts`, `src/lib/seo/indexnow.ts`, `src/app/api/admin/seo/indexnow/route.ts`
- AI Discovery & Feed: `src/app/llms.txt/route.ts`, `src/app/llms-full.txt/route.ts`, `src/app/feed/products.xml/route.ts`
- Metadata & JSON-LD: `src/lib/seo/metadata.ts`, `src/lib/seo/schema.ts`, `messages/th.json`, `messages/en.json`, `src/app/layout.tsx`, `src/app/[locale]/page.tsx`
- Category Landing Pages & Guides: `src/lib/seo/categories.ts`, `src/lib/seo/guides.ts`, `src/app/[locale]/category/[category]/page.tsx`, `src/app/[locale]/guides/page.tsx`, `src/app/[locale]/guides/[slug]/page.tsx`
- Plerdy Tracker & Admin Panel: `src/lib/analytics/plerdy.ts`, `src/lib/analytics/plerdy-mcp.ts`, `src/components/PlerdyTracker.tsx`, `src/components/AdminPlerdyPanel.tsx`, `src/app/api/admin/analytics/plerdy/route.ts`
- Verification Tests: `tests/seo.test.ts`, `tests/plerdy.test.ts`
