# CASESINI SEO News & Content Studio — Design Specification

**Date:** 2026-12-27
**Status:** Approved by User (2026-12-27)
**Project:** CASESINI (`https://casesini.com`) — Next.js 16.5.3 App Router, Drizzle ORM (PostgreSQL 16 / PGlite), `next-intl` (TH/EN), Native Streamable HTTP MCP.

---

## 1. Intent & Why

CASESINI sells curated pre-order hardware across 6 categories (`mini-pc`, `edge-ai`, `local-ai`, `gadgets`, `phone-cases`, `accessories`). Today, `/[locale]/guides` holds 3 static TypeScript articles (`src/lib/seo/guides.ts`) with no database backing, no images, no admin editor, and no social distribution.

The owner wants an end-to-end **SEO News & Content Studio** that:
1. Discovers trending, noteworthy news per product category from trustworthy tech sources.
2. Transforms selected news into high-quality bilingual (TH/EN) SEO/AEO/GEO articles with automatic relevant visuals (cover + optional section images with SEO filenames & Alt text) and natural links to relevant CASESINI products.
3. Lets Admin read, preview, edit, and approve every article inside `/[locale]/admin`.
4. Accurately schedules and auto-publishes approved content to:
   - **CASESINI Website** (`https://casesini.com/th/guides` & `/en/guides`, dynamically updating `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, and auto-pinging IndexNow), and
   - **CASESINI Facebook Page** (`https://www.facebook.com/casesini`), with clean extensibility for Webhook (Make/n8n/Zapier) and future LINE OA broadcasts.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Dynamic DB-Backed Guides:** Move `/[locale]/guides` and `/[locale]/guides/[slug]` to PostgreSQL (`articles` table), automatically seeding the 3 existing `BUYING_GUIDES` on startup so zero existing URLs break.
- **Trusted News Radar per Category:** Curated, admin-manageable RSS/Atom feeds covering all 6 product categories, with deduplication, freshness filtering, and clickable source attribution.
- **Hybrid AI Content & Auto-Image Creation (Zero Mandatory Server AI Fees):**
  - **Primary:** `/casesini-news` Antigravity skill + MCP tools (`content_*`) that researches trusted tech news, writes bilingual TH/EN SEO/GEO articles, generates original clean WebP visuals (via `image-generator` + `media_upload_base64` with SEO filenames), drafts a Facebook Thai caption, and saves as `draft` for human review.
  - **Secondary (In-Browser Admin):** Admin can fetch fresh RSS headlines directly in `/[locale]/admin` and click "สร้างร่างบทความ (Create Draft)" — if `GEMINI_API_KEY` is configured in `.env`, the server drafts via Gemini API; otherwise it builds a structured bilingual starter draft from the RSS metadata + source link ready for manual editing or `/casesini-news` enrichment.
- **Full Admin Editorial & Preview Experience:** Read formatted article preview (TH/EN) + Facebook post preview, edit all SEO & body fields, upload/replace/delete cover & section images with SEO filenames & bilingual Alt text (reusing `/api/admin/media`), and link related CASESINI catalog products.
- **Exact Minute-Level Scheduled Auto-Publishing:** Admin picks exact publish date & time in `Asia/Bangkok` (stored as UTC `timestamptz`) independently or synced for Website and Facebook Page. A 1-minute VPS cron invokes `POST /api/cron/publish-scheduled` to publish due articles, ping IndexNow, and post to Facebook Page reliably without double-posting.
- **Official & Resilient Facebook Publishing:** Supports **Meta Graph API** (`POST /{PAGE_ID}/photos` or `/{PAGE_ID}/feed`) as primary, plus an optional **Signed Webhook** target (for Make.com / n8n / Zapier) if the owner prefers webhook-driven multi-platform fan-out.

### Non-Goals
- No bypassing paywalls, login walls, or CAPTCHAs on news sites.
- No headless-browser / DOM automation posting to `facebook.com` (violates Meta TOS and breaks frequently).
- No auto-publishing raw AI output directly to live public channels without Admin review/scheduling.
- No rich WYSIWYG raw-HTML storage that risks XSS; articles use structured JSON sections rendered safely via React components.

### Anti-Goals (Failure Conditions Even If Code Runs)
- Leaking any internal sourcing or logistics data (Taobao/Tmall/1688/Alibaba URLs, `source_price`, `est_margin_pct`, `hand_carry_air`, `carrier_person`, `flight_or_round`) into public articles, feeds, JSON-LD, or Facebook posts.
- Publishing unverified fabricated benchmarks, star ratings, or broken product slugs.
- Double-posting the same Facebook post due to overlapping cron runs.
- Storing or returning plaintext secrets (Facebook Page Access Token, Webhook Secret, `CRON_SECRET`, `GEMINI_API_KEY`) to the browser or git.
- Breaking Light/Dark theme tokens (`src/styles/tokens.css`), TH/EN i18n key parity, or existing `tests/seo.test.ts` assertions.

---

## 3. Approaches Considered & Selection

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **1. Hybrid (Admin CMS + VPS Scheduler + Antigravity/MCP Skill)** | DB-backed `/guides` + full Admin Content Studio + 1-min VPS cron for Website & Facebook Graph API/Webhook; AI news research, writing & original image generation run via `/casesini-news` skill & MCP (with optional in-app RSS + `GEMINI_API_KEY` fallback). | Best editorial & visual quality; zero mandatory monthly server LLM/image API fees; full control in `/th/admin`; seamless optional upgrade to in-browser AI via `GEMINI_API_KEY`. | **Selected by User** |
| **2. 100% Server-Side Autonomous Pipeline** | Docker container runs RSS + paid Gemini/OpenAI + paid Image API entirely on VPS. | 1-click AI generation from mobile browser without Antigravity, but requires paid external LLM & image API keys and ongoing per-article cost. | Not selected |
| **3. External n8n / Make Orchestration** | External SaaS handles news scraping, writing, and Facebook posting; CASESINI only stores articles. | Easier OAuth setup for social apps, but fragments editorial review, scheduling, and error visibility across two dashboards. | Not selected (Webhook option kept as optional bridge) |

---

## 4. Architecture & Data Model

### 4.1 Database Tables (`src/db/schema.ts` & `src/db/migrate.ts`)
All new tables are created idempotently in `SCHEMA_DDL_STATEMENTS` (`CREATE TABLE IF NOT EXISTS ...`) so both PostgreSQL 16 (production) and PGlite (local dev/Vitest) stay in sync with zero manual migration steps.

1. **`news_sources`** — Curated trusted sources per category
   - `id` (`text` PK)
   - `name` (`text` NOT NULL) — e.g., `"Liliputing"`, `"CNX Software"`, `"ServeTheHome"`, `"VideoCardz"`, `"Hugging Face Blog"`, `"The Verge"`, `"9to5Mac"`
   - `category` (`text` NOT NULL — `ProductCategory`)
   - `feed_url` (`text` NOT NULL UNIQUE) — RSS 2.0 / Atom URL
   - `site_url` (`text` NOT NULL)
   - `trust_tier` (`text` NOT NULL DEFAULT `'tier1'`) — `'tier1' | 'tier2'`
   - `is_enabled` (`boolean` NOT NULL DEFAULT `true`)
   - `last_fetched_at` (`timestamptz`)
   - `last_error` (`text`)
   - `created_at` (`timestamptz` NOT NULL DEFAULT NOW)

2. **`news_items`** — Fetched & deduplicated news headlines awaiting curation
   - `id` (`text` PK)
   - `source_id` (`text` REFERENCES `news_sources.id` ON DELETE SET NULL)
   - `source_name` (`text` NOT NULL)
   - `category` (`text` NOT NULL — `ProductCategory`)
   - `title` (`text` NOT NULL)
   - `url` (`text` NOT NULL UNIQUE) — canonicalized URL for deduplication
   - `summary` (`text`)
   - `image_url` (`text`) — original og:image / RSS enclosure preview (reference only; never hotlinked into published articles without mirroring or generating original cover)
   - `published_at` (`timestamptz`)
   - `status` (`text` NOT NULL DEFAULT `'new'`) — `'new' | 'drafted' | 'dismissed'`
   - `article_id` (`text`) — linked draft article ID if drafted
   - `fetched_at` (`timestamptz` NOT NULL DEFAULT NOW)

3. **`articles`** — Unified DB storage for `/guides` & news-based SEO articles
   - `id` (`text` PK)
   - `slug` (`text` NOT NULL UNIQUE)
   - `article_type` (`text` NOT NULL DEFAULT `'news_seo'`) — `'buying_guide' | 'news_seo'`
   - `category` (`text` NOT NULL — `ProductCategory`)
   - `status` (`text` NOT NULL DEFAULT `'draft'`) — `'draft' | 'scheduled' | 'published' | 'archived'`
   - `cover_image_url` (`text`) — hosted `/api/media/products/...` WebP/JPG path
   - `cover_image_alt_th` (`text`)
   - `cover_image_alt_en` (`text`)
   - `th_content` (`jsonb` NOT NULL) — `ArticleLocalizedContent`
   - `en_content` (`jsonb` NOT NULL) — `ArticleLocalizedContent`
   - `related_product_slugs` (`jsonb` NOT NULL DEFAULT `'[]'`) — `string[]`
   - `related_categories` (`jsonb` NOT NULL DEFAULT `'[]'`) — `string[]`
   - `source_references` (`jsonb` NOT NULL DEFAULT `'[]'`) — `Array<{ title: string; url: string; publisher: string; published_at?: string }>`
   - `scheduled_at` (`timestamptz`) — when `status = 'scheduled'`, auto-publish target (UTC)
   - `published_at` (`timestamptz`)
   - `auto_indexnow` (`boolean` NOT NULL DEFAULT `true`)
   - `indexnow_pinged_at` (`timestamptz`)
   - `created_by` (`text` NOT NULL DEFAULT `'admin'`) — `'admin' | 'mcp_skill' | 'seed'`
   - `created_at` (`timestamptz` NOT NULL DEFAULT NOW)
   - `updated_at` (`timestamptz` NOT NULL DEFAULT NOW)

   **`ArticleLocalizedContent` JSONB structure** (backward-compatible superset of `GuideLocalizedContent`):
   ```ts
   export interface ArticleSection {
     heading: string;
     body: string;
     bullets?: string[];
     image_url?: string;
     image_alt?: string;
   }
   export interface ArticleLocalizedContent {
     title: string;
     metaTitle: string;
     metaDescription: string;
     tag: string;
     readingTime: string;
     directAnswer: string;
     keywords?: string[];
     comparisonTitle?: string;
     comparisonColA?: string;
     comparisonColB?: string;
     comparisonRows?: Array<{ spec: string; colA: string; colB: string }>;
     sections: ArticleSection[];
     faqs?: Array<{ question: string; answer: string }>;
   }
   ```

4. **`social_publish_jobs`** — Multi-platform scheduled auto-publishing queue (strictly **one active/managed job per `(article_id, platform)`** via `UNIQUE(article_id, platform)` for v1 simplicity and zero duplicate-post risk)
   - `id` (`text` PK)
   - `article_id` (`text` NOT NULL REFERENCES `articles.id` ON DELETE CASCADE)
   - `platform` (`text` NOT NULL) — `'facebook_page' | 'webhook' | 'line_oa'`
   - `post_format` (`text` NOT NULL DEFAULT `'photo'`) — `'photo' | 'link'` (for `facebook_page`: `'photo'` uploads full-size JPEG/PNG photo via `/{pageId}/photos` with caption + article URL; `'link'` posts a clickable `casesini.com` link card via `/{pageId}/feed`)
   - `sync_with_article` (`boolean` NOT NULL DEFAULT `true`) — when `true`, rescheduling the article moves `scheduled_at` in lockstep, and reverting the article to `draft`/`archived` pauses pending jobs back to `draft`
   - `status` (`text` NOT NULL DEFAULT `'draft'`) — `'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'cancelled'`
   - `caption` (`text` NOT NULL) — platform-tailored post copy (Thai/bilingual hook + CTA + hashtags)
   - `link_url` (`text`) — defaults to `${siteUrl}/th/guides/${slug}`
   - `image_url` (`text`) — defaults to article `cover_image_url`
   - `scheduled_at` (`timestamptz`)
   - `published_at` (`timestamptz`)
   - `external_post_id` (`text`) — e.g. Facebook Post/Photo ID
   - `external_post_url` (`text`) — e.g. `https://www.facebook.com/{post_id}`
   - `attempt_count` (`integer` NOT NULL DEFAULT `0`)
   - `last_error` (`text`)
   - `created_at` (`timestamptz` NOT NULL DEFAULT NOW)
   - `updated_at` (`timestamptz` NOT NULL DEFAULT NOW)

5. **`content_channel_settings`** — Singleton/keyed publishing channel configuration
   - `id` (`text` PK) — `'facebook_page' | 'webhook'`
   - `is_enabled` (`boolean` NOT NULL DEFAULT `false`) — seeded `true` only if corresponding `.env` credentials exist, otherwise `false`; Admin can toggle ON/OFF anytime
   - `page_url` (`text`) — default `'https://www.facebook.com/casesini'` for `facebook_page`
   - `page_id` (`text`) — Meta Page ID (**Precedence:** non-empty Admin DB value overrides `.env` `FACEBOOK_PAGE_ID` so Admin can rotate 60-day tokens from UI without redeploying)
   - `encrypted_token` (`text`) — AES-256-GCM encrypted token/secret (never returned plaintext; non-empty DB value overrides `.env` `FACEBOOK_PAGE_ACCESS_TOKEN` / `SOCIAL_WEBHOOK_SECRET`)
   - `webhook_url` (`text`) — optional Make/n8n/Zapier endpoint (non-empty DB value overrides `.env` `SOCIAL_WEBHOOK_URL`)
   - `default_hashtags` (`text`) — e.g. `#CASESINI #MiniPC #LocalAI #EdgeAI`
   - `last_tested_at` (`timestamptz`)
   - `last_test_status` (`text`)
   - `updated_at` (`timestamptz` NOT NULL DEFAULT NOW)

### 4.2 Seeding Existing Guides & Trusted Sources
- On `ensureDbReady()` (idempotent `onConflictDoNothing`), seed:
  1. The 3 existing `BUYING_GUIDES` from `src/lib/seo/guides.ts` into `articles` with `status: "published"`, `article_type: "buying_guide"`, `created_by: "seed"`. This guarantees 100% continuity of all existing URLs and `tests/seo.test.ts`.
  2. Default curated `news_sources` (2–3 verified public RSS/Atom feeds per category across all 6 categories, e.g., Liliputing & CNX Software for `mini-pc`, NVIDIA Blog & Edge Impulse / Hackster for `edge-ai`, Hugging Face Blog & Simon Willison / Ollama blog for `local-ai`, The Verge / Yanko Design for `gadgets`, 9to5Mac & Android Authority for `phone-cases`, Tom's Hardware & ServeTheHome for `accessories`).

---

## 5. Public Storefront & SEO/GEO Integration

- **`/[locale]/guides`**: Reads `articles` where `status = 'published'` ordered by `published_at DESC`, adds category filter chips, displays cover thumbnail with localized `alt`, category tag, reading time, and `directAnswer` excerpt.
- **`/[locale]/guides/[slug]`**: Reads published article from DB (returns `404` for `draft`, `scheduled`, or `archived`). Renders:
  - Hero cover image (`<img src={cover_image_url} alt={cover_image_alt} />`)
  - Direct Answer highlight card
  - Optional Comparison Table (rendered only when `comparisonRows.length > 0`)
  - Structured sections (with optional per-section inline `<figure><img ... /><figcaption>` when `section.image_url` is set)
  - Related CASESINI `ProductCard`s (strictly published products matching `related_product_slugs`)
  - Optional Visible FAQs (rendered only when `faqs.length > 0`, paired with `FAQPage` JSON-LD)
  - Source References card ("แหล่งข่าวอ้างอิง / References") with `rel="noopener noreferrer nofollow"` links to original trusted publishers
  - Updated JSON-LD (`buildArticleSchema` includes `image`, `articleSection`, `datePublished`, `dateModified`)
- **`/sitemap.xml`, `/llms.txt`, `/llms-full.txt`**: Query published `articles` from DB dynamically (never exposing `draft`/`scheduled`/`archived` articles).
- **`src/app/robots.ts`**: Explicitly add `allow: ["/", "/api/media/"]` alongside `disallow: ["/api/", ...]` so Google Images, OpenGraph (`facebookexternalhit`), and LINE link previews can crawl `/api/media/products/...` cover images cleanly while all other `/api/*` endpoints remain disallowed.
- **OpenGraph `og:image`**: When `cover_image_url` is set on a published article, pass it into `buildSocialMetadata` so Facebook Link Card previews and LINE shares display the article cover image.

---

## 6. Scheduled Auto-Publishing Engine

### 6.1 Cron Endpoint (`POST /api/cron/publish-scheduled`) & Lifecycle Rules
- **Auth:** Requires `Authorization: Bearer <CRON_SECRET>` (or valid Admin session for manual "Run Scheduler Now" testing in Admin). Returns `401` otherwise.
- **Article ↔ Social Lifecycle Coupling (Design Call):**
  - **Reschedule / Revert Cascade:** Whenever an article is rescheduled via `PATCH /api/admin/content/articles/[id]`, any pending (`draft`/`scheduled`) social jobs with `sync_with_article = true` automatically adopt the new `scheduled_at`. Whenever an article is reverted to `draft` or `archived`, pending `scheduled` jobs automatically pause back to `draft` (zero failed attempts).
  - **Immediate Publish (`POST /api/admin/content/articles/[id]/publish-now`):** Accepts optional `{ publish_social?: boolean }` (UI checkbox defaulted ON when Facebook is enabled with `sync_with_article = true`). Website always publishes first (+ IndexNow ping). If `publish_social` is true, synced social jobs execute immediately with isolated error handling: if Facebook fails, the Website stays published and the Facebook job records `failed` + `last_error` with 1-click Retry.
- **Step 1 — Due Website Articles:**
  - Find `articles` where `status = 'scheduled'` AND `scheduled_at <= NOW()`.
  - Atomically update to `status = 'published'`, `published_at = COALESCE(published_at, NOW())`, `updated_at = NOW()`.
  - If `auto_indexnow = true`, ping IndexNow for both `/th/guides/${slug}` and `/en/guides/${slug}` and record `indexnow_pinged_at`.
- **Step 2 — Due Social Publish Jobs (`facebook_page`, `webhook`):**
  - Query/claim ONLY due jobs whose parent `articles.status = 'published'` (`INNER JOIN articles` condition `articles.status = 'published' AND social_publish_jobs.status = 'scheduled' AND social_publish_jobs.scheduled_at <= NOW()`), atomically updating `status = 'publishing'`, `attempt_count = attempt_count + 1` via `RETURNING *`. Jobs whose parent article is not published are never claimed and never burn `attempt_count`.
  - **Facebook Page Publisher (`src/lib/content/facebook.ts`):**
    - Resolves `pageId` and `accessToken` (non-empty Admin DB value overrides `.env` `FACEBOOK_PAGE_ID`/`FACEBOOK_PAGE_ACCESS_TOKEN`).
    - **`post_format === 'photo'` (Default — highest organic reach on Thai Facebook Pages):**
      - Reads the hosted image file from `UPLOAD_DIR` (or mirrors allowed URL), converts WebP/AVIF to **JPEG** via already-installed `sharp` (`quality: 90`), and uploads as multipart `FormData` (`source` blob + `caption` containing caption + `link_url` + `published=true`) to `https://graph.facebook.com/v22.0/${pageId}/photos`.
      - Extracts `post_id ?? id` from response and derives `external_post_url = https://www.facebook.com/${post_id ?? id}`.
    - **`post_format === 'link'` (Clickable `casesini.com` Link Card):**
      - Posts `message` (caption) + `link` (`link_url`) to `https://graph.facebook.com/v22.0/${pageId}/feed` so Facebook scrapes `og:image` and renders a clickable link card.
    - Saves `external_post_id` and `external_post_url`, setting `status = 'published'`, `published_at = NOW()`.
  - **Webhook Publisher (`src/lib/content/webhook.ts`):**
    - Sends `POST` JSON payload (`event: "article.social_publish"`, `platform`, `post_format`, `article`, `caption`, `image_url`, `link_url`) with optional HMAC-SHA256 `X-CASESINI-Signature` header (using DB secret or `.env` `SOCIAL_WEBHOOK_SECRET`).
  - **Retry Policy:** On transient network/5xx failure when `attempt_count < 3`, reschedule `status = 'scheduled'`, `scheduled_at = NOW() + 5 min` and store `last_error`. At `attempt_count >= 3`, mark `status = 'failed'` for Admin review & manual retry button.

### 6.2 In-Browser News-to-Draft Behavior (`POST /api/admin/content/news/[id]/draft`)
- When Admin clicks "สร้างร่างบทความ" on an RSS `news_item`:
  - **Without `GEMINI_API_KEY`:** Creates a clean bilingual starter `draft` pre-populated with the source title, summary, category, `source_references`, suggested slug, and structured placeholder sections ready for manual editing or `/casesini-news` enrichment.
  - **With `GEMINI_API_KEY`:** Performs a best-effort SSRF-guarded plain-text excerpt fetch of the public source URL (capped at 4,000 chars, graceful fallback to RSS title + summary if blocked/paywalled) and prompts Gemini with strict anti-hallucination guardrails (never invent specs/prices/benchmarks absent from the source text; mark missing details as `[รอตรวจสอบข้อมูลเพิ่มเติม]`). Deep multi-source research + Nano Banana cover generation remains `/casesini-news`'s primary workflow.

### 6.3 VPS120 Production Schedule
- Add a lightweight host cron / systemd timer on VPS120 calling `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3150/api/cron/publish-scheduled` every 1 minute (using loopback `127.0.0.1:3150`, zero public exposure, ~5ms when queue is empty).

---

## 7. Admin UI (`/[locale]/admin` — New Tab 5: `บทความ & ข่าว` / `News & Articles`)

Add a 5th tab to `AdminClient.tsx` (`content`) using existing semantic design tokens (`src/styles/tokens.css`, supporting both Light and Dark themes) and symmetric TH/EN keys in `messages/th.json` and `messages/en.json`:

1. **Sub-Tab A — คลังบทความ & ตารางเวลา (Articles & Schedule):**
   - Summary KPI strip (`Draft`, `Scheduled`, `Published`, `FB Queue / Failed`).
   - Filter by status and product category + button **`+ สร้างบทความใหม่`** + button **`รันคิวตั้งเวลาตอนนี้`**.
   - Table/Card list showing cover thumbnail, TH/EN title, category badge, website status & scheduled time (Asia/Bangkok), Facebook job status/time + clickable FB post link, and action buttons (`อ่าน / แก้ไข & ตั้งเวลา`, `เผยแพร่ทันที`, `ลบ`).

2. **Sub-Tab B — เรดาร์ข่าวเด่น (Trusted News Radar):**
   - Category filter pills + **`ดึงข่าวล่าสุดจากทุกแหล่ง`** button (`POST /api/admin/content/news/fetch`).
   - Headline feed cards showing publisher name, category, publish timestamp, summary, external source link, and actions: **`สร้างร่างบทความ`** (`POST /api/admin/content/news/[id]/draft`) or **`ซ่อนข่าว`**.
   - Expandable RSS source manager (enable/disable or add new trusted RSS URLs).

3. **Sub-Tab C — ช่องทางโพสต์อัตโนมัติ (Publishing Channels):**
   - **Facebook Page (`https://www.facebook.com/casesini`)** card: Page URL, Page ID, Page Access Token input (write-only masked display, never returns plaintext), default hashtags, **`ทดสอบเชื่อมต่อ`** button (calls Graph API `GET /v22.0/{pageId}?fields=id,name` to verify token), and concise setup guide notes.
   - **Webhook Bridge (Make / n8n / Zapier)** card: toggle, webhook URL, secret input, **`ส่ง Test Payload`** button.

4. **Article Reader, Editor & Scheduler Modal (`AdminArticleEditorModal.tsx`):**
   - **Tab 1 — อ่านตัวอย่าง (Preview):** Clean formatted preview of the article (switch TH/EN) + live **Facebook Post Preview card** matching the selected `post_format` (Full Photo post with caption + link, or Clickable Link Card with cover image).
   - **Tab 2 — เนื้อหา & SEO (TH / EN):** Edit slug, category, tag, reading time, title, meta title, meta description, keywords, direct answer, sections (add/reorder/remove sections, bullets, inline image), optional comparison table, FAQs, related product multi-select, and source references.
   - **Tab 3 — รูปภาพ & Alt SEO:** Upload cover/section image from disk or URL via existing `/api/admin/media` with editable SEO filename hint + TH/EN Alt text.
   - **Tab 4 — ตั้งเวลาโพสต์ (Schedule & Platforms):**
     - **Website (`casesini.com/guides`):** Save as Draft / Schedule (`datetime-local` in `Asia/Bangkok`) / Publish Immediately + Auto-IndexNow checkbox.
     - **Facebook Page (`casesini`):** Toggle ON/OFF, post format selector (`Photo Post (แนะนำ)` vs `Link Card`), editable Thai/bilingual post caption with character count & 1-click "สร้างแคปชันจากบทความ", schedule mode ("เวลาเดียวกับหน้าเว็บ" / "กำหนดเวลาเอง" / "โพสต์ทันที"), status badge, error details + Retry button, and external FB post link.
     - **Webhook (Optional):** Toggle ON/OFF + schedule time if Webhook channel is enabled.

---

## 8. Admin MCP Tools & `/casesini-news` Skill

### 8.1 New Admin MCP Tools (`src/mcp/tools/content.ts`)
Registered inside `createAdminMcpServer()` (Bearer-authenticated at `POST /api/mcp`):
1. `content_list_news` — List recent `news_items` (optionally triggering RSS refresh) filtered by `category` and `status`.
2. `content_create_article_draft` — Create a new bilingual TH/EN `draft` article with `cover_image_url`, TH/EN `alt` text, structured sections, FAQs, `source_references`, `related_product_slugs`, and an optional pre-filled `draft` Facebook caption job.
3. `content_update_article` — Update article fields, cover/inline images, or content.
4. `content_list_articles` — List articles by `status`/`category` with their scheduled website & Facebook job statuses.
5. `content_schedule_publish` — Schedule (or reschedule) an article and/or its Facebook/Webhook publish job for an exact ISO-8601 timestamp (only invoked when explicitly instructed by the user).

### 8.2 Custom Skill (`.agents/skills/casesini-news/SKILL.md`)
- Trigger: `/casesini-news [category|all]` (and compatible with scheduled Antigravity Automation).
- Workflow:
  1. Fetch fresh news from trusted sources via `content_list_news` + `search_web` (cross-verifying facts across primary publisher sources).
  2. Read live published CASESINI products via `catalog_list_products` so `related_product_slugs` are 100% real and relevant.
  3. Follow `get-cited-by-ai` voice guidelines (direct answer upfront, zero AI fluff, zero invented benchmarks, zero internal sourcing leaks).
  4. Generate a clean, original editorial 16:9 WebP cover image (and optional 1–2 explanatory visuals) using `image-generator` with zero copyrighted watermarks, convert/resize to web-ready WebP, and upload via `media_upload_base64` with SEO filename.
  5. Save the full bilingual TH/EN article + tailored Thai Facebook Page caption via `content_create_article_draft` as **`draft`**.
  6. Present a concise review summary + direct link to `https://casesini.com/th/admin` so Admin reads, edits, and sets the publish schedule.

---

## 9. Security, Privacy & Env Configuration

- **New Optional Env Vars (`src/lib/env.ts`):**
  - `CRON_SECRET` — Bearer token protecting `POST /api/cron/publish-scheduled`
  - `CONTENT_ENCRYPTION_KEY` — Dedicated secret for AES-256-GCM encryption of DB-stored social/webhook tokens (falls back to `ADMIN_SESSION_SECRET` / `CASESINI_MCP_ADMIN_TOKEN` only if unset, so rotating session secrets does not invalidate stored Facebook tokens)
  - `FACEBOOK_PAGE_ID` — Meta Page ID for `https://www.facebook.com/casesini`
  - `FACEBOOK_PAGE_ACCESS_TOKEN` — Long-lived Page Access Token
  - `SOCIAL_WEBHOOK_URL` & `SOCIAL_WEBHOOK_SECRET` — Optional Make/n8n/Zapier bridge
  - `GEMINI_API_KEY` — Optional in-browser AI draft generator key
- **Token Encryption at Rest & Precedence:** Any token saved via Admin UI into `content_channel_settings.encrypted_token` is encrypted with AES-256-GCM using a key derived via `scryptSync` from `CONTENT_ENCRYPTION_KEY` (fallback `ADMIN_SESSION_SECRET` / `CASESINI_MCP_ADMIN_TOKEN`). Non-empty DB values override `.env` so Admin can rotate tokens directly from the UI without SSH/redeploy; API responses return only `has_token: boolean`, `credential_source: "db" | "env" | "none"`, and masked last 4 chars.
- **SSRF Protection:** Both RSS feed fetching and Webhook dispatch validate URLs (HTTPS/HTTP only, blocking loopback/RFC1918/link-local/metadata IPs).
- **Zero Sourcing Leaks:** Validation guard strips/rejects supplier domains (`taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`) and internal transport terms from published articles and social captions.

---

## 10. Left to the Builder

- Exact RSS/Atom XML parser implementation (e.g., lightweight regex/XML parser or adding `fast-xml-parser` if preferred — keep bundle lean).
- Exact Tailwind v4 component layout details, responsive breakpoints, and icon choices (strictly using `src/styles/tokens.css` variables for Light/Dark mode).
- Unit & integration test suite (`tests/content-studio.test.ts`) covering DB seeding, SSRF blocking, article CRUD, atomic cron claiming (no double-post), mocked Facebook Graph API & Webhook delivery, retry/fail logic, privacy leak checks, and MCP `content_*` tools.
- Exact VPS120 systemd timer / cron installation command during production deploy.
