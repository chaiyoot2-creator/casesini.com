# CASESINI SEO News & Content Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a hybrid News-to-SEO-Article Content Studio inside CASESINI with DB-backed bilingual `/guides`, trusted RSS news radar, Admin preview/editor/image-SEO/scheduler UI, minute-level auto-publishing to `casesini.com/guides` (+ IndexNow) and Facebook Page `https://www.facebook.com/casesini` (Meta Graph API + Webhook bridge), Admin MCP `content_*` tools, and the `/casesini-news` skill.

**Architecture:** Five idempotent PostgreSQL/PGlite tables (`news_sources`, `news_items`, `articles`, `social_publish_jobs`, `content_channel_settings`) power both public `/[locale]/guides` (auto-seeding existing 3 static guides) and Admin Tab 5 (`AdminContentPanel` + `AdminArticleEditorModal`). A Bearer-protected `POST /api/cron/publish-scheduled` endpoint atomically claims due articles and `UNIQUE(article_id, platform)` social jobs, transcoding WebP covers to JPEG via `sharp` for Facebook Photo posts (or posting Link Cards via `/feed`), and is triggered every 1 minute by a VPS120 loopback cron job.

**Tech Stack:** Next.js 16.5.3 (App Router, `output: "standalone"`), React 19, Drizzle ORM (PostgreSQL 16 + PGlite), `next-intl` (TH/EN), `sharp` (already installed), Zod v4, `@modelcontextprotocol/sdk`, Tailwind CSS v4 (`src/styles/tokens.css`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-27-seo-news-content-studio-design.md`

## Global Constraints

- Zero internal sourcing/logistics leakage (`taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`, `source_price`, `est_margin_pct`, `hand_carry_air`, `carrier_person`, `flight_or_round`) in public articles, feeds, JSON-LD, or Facebook posts.
- Zero plaintext secrets (`FACEBOOK_PAGE_ACCESS_TOKEN`, `SOCIAL_WEBHOOK_SECRET`, `CRON_SECRET`, `CONTENT_ENCRYPTION_KEY`, `GEMINI_API_KEY`) ever returned in API responses or committed to git.
- All new DB DDL must work identically on PostgreSQL 16 and PGlite via idempotent `CREATE TABLE IF NOT EXISTS` in `src/db/migrate.ts`.
- All new UI uses semantic CSS tokens from `src/styles/tokens.css` (Light + Dark mode) and 100% symmetric TH/EN keys in `messages/th.json` and `messages/en.json`.
- Zero raw `dangerouslySetInnerHTML` for article body text (render structured JSON sections with React text nodes only).
- `pnpm typecheck && pnpm lint && pnpm test` must exit 0 before pushing or deploying.

## Review Focus

- **Overlapping 1-minute cron ticks:** Two concurrent `POST /api/cron/publish-scheduled` calls must never double-post the same Facebook job; atomic claim `UPDATE ... WHERE status = 'scheduled' RETURNING *` guarantees single execution (tested in Task 7).
- **Unpublished parent article safety:** Reverting a scheduled article to `draft` pauses synced pending social jobs back to `draft`, and cron never claims social jobs whose parent article is not `published` (tested in Task 7).
- **WebP cover image compatibility with Meta Graph API:** `/{pageId}/photos` does not accept WebP; Facebook publisher transcodes WebP/AVIF to JPEG via `sharp` and uploads multipart `source`, while `robots.ts` allows `/api/media/` for Link Card `og:image` crawlers (tested in Task 7).
- **SSRF & credential masking:** RSS feed URLs and Webhook URLs reject private/loopback/non-HTTP(S) hosts; channel settings API returns only `has_token`, `masked_token`, and `credential_source: "db" | "env" | "none"` — never plaintext tokens (tested in Task 7).
- **Backward compatibility of `/guides` & SEO endpoints:** Existing 3 `BUYING_GUIDES` URLs remain live and `tests/seo.test.ts` continues passing unchanged, while `draft`/`scheduled` articles never leak into `/guides`, `/sitemap.xml`, `/llms.txt`, or `/llms-full.txt` (tested in Task 2 & Task 7).

---

### Task 1: Database Schema, Encryption Helper, Env Vars & Seed Data

**Files:**
- Modify: `src/lib/env.ts`
- Modify: `src/db/schema.ts`
- Modify: `src/db/migrate.ts`
- Create: `src/lib/content/crypto.ts`
- Create: `src/lib/content/seed.ts`
- Modify: `src/db/index.ts`

**Interfaces:**
- Produces:
  - Schema tables & types: `newsSources`, `newsItems`, `articles`, `socialPublishJobs`, `contentChannelSettings`, `ArticleLocalizedContent`, `ArticleSection`, `ArticleSourceRef`, `ArticleStatus`, `SocialPlatform`, `SocialJobStatus`, `FacebookPostFormat`.
  - `src/lib/content/crypto.ts`: `encryptSecret(plaintext: string): string`, `decryptSecret(ciphertext: string): string`, `maskSecret(secret: string): string`, `assertSafeExternalUrl(rawUrl: string): URL`.
  - `src/lib/content/seed.ts`: `seedDefaultContentData(db: AppDb): Promise<void>` (idempotently seeds the 3 `BUYING_GUIDES`, curated trusted RSS `news_sources` across all 6 categories, and default `content_channel_settings` rows).

- [ ] **Step 1:** Add optional env vars (`CRON_SECRET`, `CONTENT_ENCRYPTION_KEY`, `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN`, `SOCIAL_WEBHOOK_URL`, `SOCIAL_WEBHOOK_SECRET`, `GEMINI_API_KEY`) to `src/lib/env.ts`.
- [ ] **Step 2:** Define the 5 new tables and TypeScript interfaces in `src/db/schema.ts` and matching idempotent `CREATE TABLE IF NOT EXISTS` + indexes (including `UNIQUE(article_id, platform)` on `social_publish_jobs`) in `src/db/migrate.ts`.
- [ ] **Step 3:** Implement AES-256-GCM encryption/decryption (derived via `scryptSync` from `CONTENT_ENCRYPTION_KEY` -> `ADMIN_SESSION_SECRET` -> `CASESINI_MCP_ADMIN_TOKEN`), masking, and SSRF URL validator in `src/lib/content/crypto.ts`.
- [ ] **Step 4:** Implement `seedDefaultContentData(db)` in `src/lib/content/seed.ts` and call it inside `ensureDbReady()` in `src/db/index.ts`.
- [ ] **Step 5:** Run `pnpm typecheck` to verify clean compilation.

---

### Task 2: Public Articles Service, Dynamic `/guides`, `sitemap.xml`, `llms.txt`, `robots.ts` & JSON-LD

**Files:**
- Create: `src/lib/content/articles.ts`
- Modify: `src/lib/seo/schema.ts`
- Modify: `src/app/robots.ts`
- Modify: `src/app/[locale]/guides/page.tsx`
- Modify: `src/app/[locale]/guides/[slug]/page.tsx`
- Modify: `src/app/sitemap.ts`
- Modify: `src/app/llms.txt/route.ts`
- Modify: `src/app/llms-full.txt/route.ts`
- Modify: `src/app/api/admin/seo/indexnow/route.ts`

**Interfaces:**
- Consumes: `articles` table from Task 1.
- Produces: `getPublishedArticles(category?: string)`, `getPublishedArticleBySlug(slug: string)`, `getArticleLocalizedContent(article, locale)`, `sanitizePublicArticleCopy(text)` (privacy leak guard).

- [ ] **Step 1:** Implement `src/lib/content/articles.ts` with DB queries for published articles + fallback safety and privacy guard rejecting supplier/internal logistics strings.
- [ ] **Step 2:** Update `buildArticleSchema` in `src/lib/seo/schema.ts` to accept optional `imageUrl` and `articleSection`, and update `src/app/robots.ts` to include `allow: ["/", "/api/media/"]`.
- [ ] **Step 3:** Update `/[locale]/guides/page.tsx` (cover image cards, category filter pills, dynamic DB list) and `/[locale]/guides/[slug]/page.tsx` (dynamic DB lookup, 404 for non-published, hero cover image + localized alt, optional comparison table, section inline figures, related products, optional FAQs, source references card, OpenGraph `og:image`).
- [ ] **Step 4:** Update `sitemap.ts`, `llms.txt/route.ts`, `llms-full.txt/route.ts`, and `api/admin/seo/indexnow/route.ts` to read published DB articles.
- [ ] **Step 5:** Run `pnpm test tests/seo.test.ts` and verify all existing SEO assertions pass.

---

### Task 3: Trusted RSS/Atom News Radar & Draft Generator

**Files:**
- Create: `src/lib/content/rss.ts`
- Create: `src/lib/content/draft-generator.ts`
- Create: `src/app/api/admin/content/sources/route.ts`
- Create: `src/app/api/admin/content/sources/[id]/route.ts`
- Create: `src/app/api/admin/content/news/route.ts`
- Create: `src/app/api/admin/content/news/fetch/route.ts`
- Create: `src/app/api/admin/content/news/[id]/draft/route.ts`

**Interfaces:**
- Consumes: `newsSources`, `newsItems`, `articles`, `assertSafeExternalUrl`.
- Produces: `parseFeedXml(xml: string)`, `fetchNewsFromSources(options?)`, `createDraftFromNewsItem(newsItemId: string)` (grounded in RSS metadata + optional SSRF-guarded plain-text excerpt when `GEMINI_API_KEY` is configured).

- [ ] **Step 1:** Implement zero-dependency RSS 2.0 / Atom XML parser + SSRF-safe HTTP fetcher with timeout & URL canonicalization/deduplication in `src/lib/content/rss.ts`.
- [ ] **Step 2:** Implement `src/lib/content/draft-generator.ts` producing clean bilingual TH/EN SEO draft articles + auto-generated Thai Facebook caption (with optional `GEMINI_API_KEY` anti-hallucination prompt and reliable offline starter fallback).
- [ ] **Step 3:** Create Admin-authenticated API routes for `sources` CRUD, `news` listing/dismissing, `news/fetch`, and `news/[id]/draft`.
- [ ] **Step 4:** Run `pnpm typecheck`.

---

### Task 4: Articles CRUD, Channels, Facebook Graph API & Webhook Publishers, and Atomic Cron Scheduler

**Files:**
- Create: `src/lib/content/channels.ts`
- Create: `src/lib/content/facebook.ts`
- Create: `src/lib/content/webhook.ts`
- Create: `src/lib/content/scheduler.ts`
- Create: `src/app/api/admin/content/articles/route.ts`
- Create: `src/app/api/admin/content/articles/[id]/route.ts`
- Create: `src/app/api/admin/content/articles/[id]/publish-now/route.ts`
- Create: `src/app/api/admin/content/jobs/route.ts`
- Create: `src/app/api/admin/content/jobs/[id]/route.ts`
- Create: `src/app/api/admin/content/channels/route.ts`
- Create: `src/app/api/admin/content/channels/test/route.ts`
- Create: `src/app/api/cron/publish-scheduled/route.ts`

**Interfaces:**
- Consumes: `articles`, `socialPublishJobs`, `contentChannelSettings`, `encryptSecret`/`decryptSecret`/`maskSecret`, `pingIndexNow`, `sharp`.
- Produces:
  - `resolveChannelConfig(platform)` (Admin DB non-empty overrides `.env`, returns masked status + `credential_source`).
  - `publishToFacebookPage(job, article, config, fetchImpl?)` (`post_format: "photo"` transcodes WebP/AVIF to JPEG via `sharp` and uploads multipart to `/{pageId}/photos`; `post_format: "link"` posts to `/{pageId}/feed`).
  - `publishToWebhook(job, article, config, fetchImpl?)` (SSRF-guarded POST with optional HMAC-SHA256 `X-CASESINI-Signature`).
  - `runScheduledPublisher(options?)` (atomic due-article publish + IndexNow ping + atomic `RETURNING *` job claim for published articles only + 3-attempt retry backoff).

- [ ] **Step 1:** Implement `channels.ts`, `facebook.ts`, `webhook.ts`, and `scheduler.ts` with dependency-injectable `fetchImpl` for deterministic Vitest testing.
- [ ] **Step 2:** Create Admin-authenticated routes for `articles` CRUD (with reschedule/revert cascade into synced `social_publish_jobs`), `articles/[id]/publish-now`, `jobs` upsert/retry/cancel, and `channels` GET/PATCH/test.
- [ ] **Step 3:** Create `POST /api/cron/publish-scheduled` enforcing Bearer `CRON_SECRET` or Admin session auth.
- [ ] **Step 4:** Run `pnpm typecheck`.

---

### Task 5: Admin MCP Tools (`content_*`) & `/casesini-news` Custom Skill

**Files:**
- Create: `src/mcp/tools/content.ts`
- Modify: `src/mcp/server.ts`
- Create: `.agents/skills/casesini-news/SKILL.md` (and mirror to `C:\Users\chaiy\.agents\skills\casesini-news\SKILL.md`)

**Interfaces:**
- Produces 5 Admin MCP tools on `POST /api/mcp`: `content_list_news`, `content_create_article_draft`, `content_update_article`, `content_list_articles`, `content_schedule_publish`.

- [ ] **Step 1:** Implement `registerContentTools(server)` in `src/mcp/tools/content.ts` and register it inside `createAdminMcpServer()` in `src/mcp/server.ts`.
- [ ] **Step 2:** Create `.agents/skills/casesini-news/SKILL.md` documenting trusted-source news research, real product mapping, Nano Banana clean WebP cover generation (`media_upload_base64` with SEO filename), bilingual TH/EN SEO/GEO drafting, Thai Facebook caption drafting, and mandatory `draft` review stop.
- [ ] **Step 3:** Mirror skill to `C:\Users\chaiy\.agents\skills\casesini-news\SKILL.md`.

---

### Task 6: Admin Content Studio UI (Tab 5 + Preview/Editor/Scheduler Modal) & Bilingual i18n

**Files:**
- Create: `src/components/AdminArticleEditorModal.tsx`
- Create: `src/components/AdminContentPanel.tsx`
- Modify: `src/components/AdminClient.tsx`
- Modify: `messages/th.json`
- Modify: `messages/en.json`

**Interfaces:**
- Consumes: All `/api/admin/content/*`, `/api/admin/media`, `/api/admin/products`, `/api/cron/publish-scheduled`.
- Produces: 5th Admin tab (`content` — `บทความ & ข่าว` / `News & Articles`) with 3 sub-views (Articles & Schedule Queue, Trusted News Radar, Publishing Channels) and a 4-tab Reader/Editor/Image-SEO/Scheduler Modal.

- [ ] **Step 1:** Add symmetric TH/EN i18n keys under `admin.content.*` and `seoPages.*` in `messages/th.json` and `messages/en.json`.
- [ ] **Step 2:** Build `AdminArticleEditorModal.tsx` (Tab 1: TH/EN Article Preview + Facebook Photo/Link Card Preview; Tab 2: Bilingual SEO & Section/Comparison/FAQ/Products/Sources Editor; Tab 3: Cover & Section Image Upload/URL + SEO Filename + TH/EN Alt Text; Tab 4: Website + Facebook Page + Webhook exact Asia/Bangkok Scheduler, Caption Generator, Status/Error/Retry & live FB post link).
- [ ] **Step 3:** Build `AdminContentPanel.tsx` (KPIs, Articles Queue, Trusted News Radar + RSS Manager, Facebook Page & Webhook Channel Config + Test Connection).
- [ ] **Step 4:** Wire Tab 5 (`content`) cleanly into `AdminClient.tsx`.

---

### Task 7: Test Suite, Full Verification, Production Deploy & VPS120 1-Minute Cron

**Files:**
- Create: `tests/content-studio.test.ts`

- [ ] **Step 1:** Write `tests/content-studio.test.ts` covering all Review Focus scenarios:
  - Seeded guides + dynamic `/guides` rendering + draft non-leakage into `/sitemap.xml` & `/llms.txt`
  - RSS XML parsing + SSRF blocking on private IPs
  - Article CRUD + reschedule/revert cascade to synced social jobs
  - Channel encryption, DB-over-env precedence, and plaintext secret masking
  - Atomic cron claiming (no duplicate post), unpublished parent safety, WebP→JPEG `sharp` transcoding for Facebook Photo post, Link Card post, Webhook HMAC signature, and 3-attempt retry/fail transitions
  - Admin MCP `content_*` tools & privacy leak rejection
- [ ] **Step 2:** Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and TH/EN i18n key parity check — all must exit 0.
- [ ] **Step 3:** Commit cleanly, push to `origin main`, rebuild `casesini-web` on VPS120, add `CRON_SECRET` & `CONTENT_ENCRYPTION_KEY` (if missing) to `/opt/casesini/.env`, install the 1-minute loopback cron on VPS120 calling `POST http://127.0.0.1:3150/api/cron/publish-scheduled`, and verify `https://casesini.com/api/health`, `/th/guides`, `/robots.txt`, and cron execution!
