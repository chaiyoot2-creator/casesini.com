# casesini.com — Architecture & Implementation Plan

## Vision
**casesini.com** is a bilingual (TH/EN), dual-currency (THB/USD) **Precision Hardware Lab** e-commerce platform selling Mini PCs, Edge AI kits, Local LLM workstations, desk telemetry gadgets, aramid phone cases, and accessories on a **7–15 day direct pre-order model** sourced from Taobao, Tmall, 1688, and Alibaba.

Its core moat is a native **Model Context Protocol (MCP)** server (`21` Admin tools at `POST /api/mcp` + `3` Public read-only tools at `POST /api/mcp/public` = `24` tools) paired with custom AI skills (`.agents/skills/`): `taobao-search`, `tabao-listing`, `taobao-image-localize`, `taobao-video-extract`, `casesini-listing`, `casesini-seo`, and `casesini-news`.

## Stack & Runtime
- **Framework**: Next.js `16.5.3` (App Router, `src/proxy.ts`, TypeScript, `output: "standalone"`), React 19, Tailwind CSS v4, `next-intl` (`th` default, `en`).
- **Database**: Drizzle ORM (`pg-core`) with dual-driver support:
  - Production / VPS120: PostgreSQL 16 via `node-postgres` (`pg`, tuned pool timeouts + `mem_limit: 384m`).
  - Local dev / tests (no Docker required): `@electric-sql/pglite` (`./.pglite-data` or `pglite://memory`).
- **Payments**:
  - **PaySolutions (Thailand)**: PromptPay QR (`expiredate` countdown) + hosted checkout + server-to-server Post Back verification (`POST https://apis.paysolutions.asia/order/orderdetailpost`).
  - **PayPal Checkout v2**: Live Orders API v2 + server-side capture verification + Seller Protection tracking push + webhook verification.
- **Content Studio & Auto-Publisher**: DB-backed `/guides` + RSS/Atom News Radar + Gemini Thai-first bilingual drafts + AES-256-GCM encrypted Facebook Page/Webhook tokens + 1-minute loopback VPS cron (`/api/cron/publish-scheduled`).
- **Media Streaming**: `GET`/`HEAD /api/media/[...path]` streams via `Readable.toWeb` with full HTTP `206 Partial Content` byte-range support and zero-base64 multipart uploads (`saveMediaFromBuffer`).

## Pre-Order Lifecycle (6-Stage Customer Workflow · 7–15 Days)
`pending_procurement` → `ordered` → `china_warehouse` → `arrived_th` → `shipped` → `delivered` (preceded by `awaiting_payment`; `in_transit` retained for backward compatibility).

- Customer consent timestamp (`preorder_consent_at`) recorded on every order.
- Each order item snapshots `supplier_sku_id`, `source_url`, `source_variant_name`, `source_price_snapshot`, and `source_currency_snapshot` strictly for Admin procurement.
- Public tracking, `/llms.txt`, `/feed/products.xml`, JSON-LD, and customer Email/LINE notifications never disclose supplier URLs, costs, margins, or China→Thailand transport methods.

## Landed Cost, Shipping & Wholesale Pricing
- `src/lib/pricing.ts`: converts `CNY`/`USD` supplier cost to `THB`/`USD` with China domestic freight, international weight-based freight, customs/VAT buffer, gateway fee buffer, `end_90` / `nearest_10` rounding, overrides, and `resolveWholesaleUnitPrice`.
- `src/lib/payments/shipping.ts`: pure single source of truth for `calculateShippingFee` and `MAX_CART_QTY_PER_VARIANT` (`50`).

## Security & VPS120 Resource Rules
- Never log, commit, or expose VPS credentials, API secrets, or payment keys.
- Fail closed on admin/MCP auth, require `email_verified_at` before auto-matching guest orders, enforce SSRF DNS + per-hop redirect validation (`safeFetchExternal`), and exclude `/checkout`, `/account`, `/admin` from Plerdy analytics.
- Pin `casesini-web` (`mem_limit: 768m`, `NODE_OPTIONS=--max-old-space-size=512`) and `casesini-db` (`mem_limit: 384m`) on shared 8 GB VPS120; never leave `pnpm dev` running on VPS.

## Module Boundaries
| Module | Owner Files |
| :--- | :--- |
| Design system | `design-system/**`, `src/styles/tokens.css` |
| Scaffold, DB, pricing, auth, i18n | `package.json`, `src/db/**`, `src/lib/{env,auth,customer-auth,oauth,pricing,rate-limit}.ts`, `src/i18n/**`, `src/proxy.ts` |
| Payments & shipping | `src/lib/payments/**`, `src/app/api/checkout/**`, `src/app/api/webhooks/**` |
| Content Studio & scheduler | `src/lib/content/**`, `src/app/api/admin/content/**`, `src/app/api/cron/**` |
| MCP server & media | `src/mcp/**`, `src/app/api/mcp/**`, `src/app/api/media/**` |
| Storefront, tracking & admin UI | `src/app/[locale]/**`, `src/components/**`, `messages/**` |
| Spec Kit & skills | `specs/**`, `.specify/**`, `.agents/skills/**` |
| VPS deployment | `docker-compose.yml`, `Dockerfile`, `deploy/**`, `.env.example` |
