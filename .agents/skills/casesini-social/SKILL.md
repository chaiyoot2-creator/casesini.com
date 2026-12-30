---
name: casesini-social
description: End-to-end `/casesini-social` multi-channel social media workflow connecting CASESINI (`casesini.com`) with Simplified Social Media Planner via Official MCP (`casesini` / `casesini-public` MCP → `simplified` MCP). Pulls verified live specs, THB/USD prices, localized WebP images, and demo MP4 videos from CASESINI, drafts Thai-first social posts (Photo Carousel + Short-Form Video for FB/IG/TikTok/YouTube Shorts/Pinterest/Google Business Profile) tagged with `CASESINI`, enforces strict cross-account isolation so non-CASESINI business accounts are never touched, and stops in `draft` for human review before scheduling. Triggers on `/casesini-social`, `/casesini social`, `casesini social`, `โพสต์ Simplified`, `ส่งเข้า Simplified`, `คิวโพสต์ CASESINI`, or when the user asks to create or schedule social media posts for CASESINI in Simplified.
---

# `/casesini-social` — CASESINI ↔ Simplified Multi-Channel Social Media Skill

Connects **CASESINI** (`casesini` / `casesini-public` MCP) directly to **Simplified Social Media Planner** (`simplified` MCP via `mcp-remote` → `https://apikit.simplified.com/mcp`, included free on LTD 1 with OAuth).

```
CASESINI Live Catalog / Content Studio (MCP)
        │
        ▼  (Verified public specs, live THB/USD prices, hosted WebP + MP4)
Simplified MCP (Brand Book: Casesini · Tag: CASESINI)
        │
        ▼  (Unassigned or CASESINI-only Draft → Human Approval → Schedule)
Facebook · Instagram · TikTok · YouTube Shorts · Pinterest · Google Business Profile
```

---

## Hard Safety, Privacy & Cross-Account Guardrails (NEVER Violate)

1. **Strict Cross-Account Isolation (CRITICAL):**
   - The shared Simplified workspace (`chaiyoot.punyasit workspace`) also manages other businesses (`888bike`, `หจก.ธีรัตม์อาหารสัตว์`, `ร้าน ธีรัตม์อาหารสัตว์`, personal LinkedIn, etc.).
   - **NEVER** draft, queue, schedule, or publish CASESINI content to any account that is not explicitly a **CASESINI** channel.
   - Always call `social_getSocialMediaAccounts()` first and verify every target `account_id` belongs to CASESINI.
   - If no CASESINI social account is linked yet (or the target channel is ambiguous), save strictly as an **accountless draft** (`action: "draft"`, omit `account_ids`) tagged with **`CASESINI`** so zero other business channels can ever be affected.
2. **Zero Internal Sourcing or Logistics Leakage:**
   - Captions, comments, alt text, tags, and media attachments MUST NEVER expose supplier URLs (`taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`), supplier store names, supplier SKUs, `source_price`, CNY/USD sourcing costs, profit margins (`est_margin_pct`), or China→Thailand transport details (`hand_carry_air`, `carrier_person`, `flight_or_round`).
3. **Verified Live Facts Only:**
   - Always pull product specs, live THB/USD prices, ETA (`7–15 วัน`), and public hosted media URLs (`https://casesini.com/api/media/products/...`) directly from `casesini-public` (`store_get_product` / `store_search_catalog`) or `casesini` (`content_list_articles`).
   - Never fabricate wattage, TOPS, FPS, dimensions, weights, or discounts.
4. **Draft-First Human Approval Gate:**
   - Always create posts with **`action: "draft"`** first and present a clear review summary (Draft IDs, attached media, caption, target channels).
   - **NEVER** call `publish_now`, `schedule`, `add_to_queue`, or `social_scheduleSocialMediaDraft` unless the user explicitly approves the draft AND specifies the target CASESINI account(s) and schedule time (`Asia/Bangkok`, GMT+7).
5. **No Secrets in Repo or Chat Logs:**
   - Never hardcode, commit, or echo OAuth tokens, Bearer tokens, or API keys in skill files or responses.

---

## Workspace & Brand Constants (Non-Secret IDs)

- **Simplified Brand Book:** `Casesini` (V2, `brand_id: 786f2306-765d-4dea-b818-5a74f3f1cc02`)
- **Simplified Social Tag:** `CASESINI` (`tag_id: 19159`, `#F59E0B`) — call `social_listSocialMediaTags({ product: "social_media", pagination: "false" })` first to verify or reuse if running in another workspace.
- **Public Site Base URL:** `https://casesini.com`
- **Official Store Links:**
  - Website: `https://casesini.com`
  - Facebook Page: `https://www.facebook.com/casesini`
  - LINE OA: `https://lin.ee/ytiGk2H`

---

## Modes

### Mode A — Product Launch Social Kit (`/casesini-social product <slug>`)
Use right after publishing a product via `/casesini-listing` (or for any live published product on `casesini.com`):

1. Call `casesini-public` **`store_get_product({ slug })`** to fetch verified `th`/`en` specs, live `price_thb` / `price_usd`, `images[]`, and `video_url`.
2. Call `simplified` **`social_getSocialMediaAccounts()`** to check if any verified CASESINI account IDs are connected.
3. Verify tag `CASESINI` (`19159`) via **`social_listSocialMediaTags({ product: "social_media", pagination: "false" })`**.
4. Build natural Thai-first social copy following CASESINI Brand Voice (clear, factual, precision hardware editorial, zero hype):
   - Hook (1–2 lines)
   - 3–4 verified `✅` spec bullets (exact numbers & units from catalog)
   - Live price in THB (`฿X,XXX`), 36-month PaySolutions installment option, and `7–15 วัน` pre-order ETA
   - Direct product URL: `https://casesini.com/th/products/<slug>`
   - 5–6 relevant TH/EN hashtags starting with `#CASESINI`
5. Call `simplified` **`social_createSocialMediaPost`** with `action: "draft"` and `tags: [19159]`:
   - **Draft 1 (Photo Carousel):** Attach 3–4 best localized WebP URLs (`https://casesini.com/...`) for Facebook / Instagram Carousel / Pinterest.
   - **Draft 2 (Short-Form Video — only if `video_url` exists):** Attach `[{ url: "https://casesini.com<video_url>", thumbUrl: "https://casesini.com<cover_url>" }]` with tight Reels/TikTok/Shorts copy.
6. Present the Draft Review Summary (Draft IDs, caption preview, attached media, and direct link to `https://app.simplified.com/publishing`) and **STOP** for human review before scheduling.

### Mode B — News / Buying Guide Social Fan-Out (`/casesini-social article <slug>`)
Use after drafting or publishing a guide/news story via `/casesini-news` or `/casesini-seo`:

1. Fetch the published article via `casesini` MCP **`content_list_articles`**.
2. Verify `status === "published"` (or warn clearly if still `draft`) and read `th_content.title`, `th_content.directAnswer`, `cover_image_url`, and `slug`.
3. Create a tagged **`CASESINI`** draft via `simplified` **`social_createSocialMediaPost({ action: "draft", ... })`** linking to `https://casesini.com/th/guides/<slug>` with the mirrored cover image.
4. Stop and return Draft ID + review summary.

### Mode C — Schedule Approved Drafts (`/casesini-social schedule <draft_id>`)
Run ONLY after explicit user approval:

1. Call `simplified` **`social_getSocialMediaAccounts()`** and confirm the target `account_ids` belong strictly to **CASESINI**.
2. If no CASESINI account is connected yet, report clearly and link `https://app.simplified.com/settings/social-accounts` — do NOT substitute another business's account.
3. Schedule using **`social_scheduleSocialMediaDraft`** with explicit `date` (`YYYY-MM-DD HH:MM`) and `timezone: "Asia/Bangkok"`.
4. Confirm the scheduled timestamp, target channel names, and post IDs.

### Mode D — CSV Bulk Export Fallback (Zero-MCP Admin UI Path)
Admin users can also export published products or articles directly from **`/th/admin?tab=content` → Channels (`ช่องทางโพสต์`) → Simplified Social Studio** (`GET /api/admin/content/simplified-export?scope=articles|products`) as UTF-8 BOM CSV files ready for Simplified's **Bulk Import Posts** dialog.
