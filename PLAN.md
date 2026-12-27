# casesini.com — Architecture & Implementation Plan

## Vision
**casesini.com** is a bilingual (TH/EN), dual-currency (THB/USD) **Precision Hardware Lab** e-commerce platform selling Mini PCs, Edge AI kits, Local LLM workstations, desk telemetry gadgets, and aramid phone cases on a **7–15 day direct pre-order model** sourced from Taobao, Tmall, 1688, and Alibaba.

Its core moat is a native **Model Context Protocol (MCP)** server (`/api/mcp`) paired with a custom AI publishing skill (`casesini-product-publisher`) that turns verified supplier listings into bilingual SEO product drafts, computes landed-cost FX margins, and runs the 5-stage China-to-Thailand pre-order batch pipeline.

## Stack & Runtime
- **Framework**: Next.js (App Router, TypeScript, `output: "standalone"`), Tailwind CSS v4, `next-intl` (`th` default, `en`).
- **Database**: Drizzle ORM (`pg-core`) with dual-driver support:
  - Production / VPS: PostgreSQL via `node-postgres` (`pg`).
  - Local dev / tests (no Docker required): `@electric-sql/pglite` (`./.pglite-data` or `pglite://memory`).
- **Payments**:
  - **PaySolutions (Thailand)**: PromptPay QR (`expiredate` countdown) + hosted checkout + server-to-server Post Back verification (`POST https://apis.paysolutions.asia/order/orderdetailpost`).
  - **PayPal Checkout v2**: Orders API v2 + `@paypal/paypal-js` Smart Buttons (with TH domestic THB guardrail & pre-order consent capture).
- **MCP Server**: `@modelcontextprotocol/sdk` Streamable HTTP endpoint at `/api/mcp` protected by constant-time Bearer token auth (`CASESINI_MCP_ADMIN_TOKEN`).

## Pre-Order Lifecycle (7–15 Days)
`awaiting_payment` → `pending_procurement` → `ordered` → `china_warehouse` → `in_transit` → `arrived_th` → `shipped`

- Customer consent timestamp (`preorder_consent_at`) recorded on every order.
- Each order item snapshots `supplier_sku_id`, `source_url`, `source_variant_name`, `source_price_snapshot`, and `source_currency_snapshot` for reliable China procurement.
- Public tracking endpoint displays bilingual milestone notes without exposing sensitive customer/supplier PII.

## Landed Cost & FX Pricing Engine (`src/lib/pricing.ts`)
- Converts `CNY` or `USD` supplier cost to `THB` and `USD`.
- Adds China domestic shipping (`china_domestic_cny`), international shipping (`weight_g` or `category_default_weights_g`), customs/VAT buffer (`customs_vat_buffer_pct`), and gateway fee buffer (`gateway_fee_buffer_pct`).
- Supports `end_90` and `nearest_10` THB rounding, manual `override_thb` / `override_usd`, and outputs estimated net margin %.

## Security Rules
- Never log, commit, or expose VPS credentials, API secrets, or payment keys.
- Exclude `/api/*` from `next-intl` locale routing so POST webhooks and MCP requests are never redirected.
- Fail closed on admin/MCP auth when `CASESINI_MCP_ADMIN_TOKEN` is missing.
- Verify all webhook callbacks server-to-server before marking orders paid.

## Module Boundaries
| Module | Owner Files |
| :--- | :--- |
| Design system | `design-system/**`, `src/styles/tokens.css` |
| Scaffold, DB, pricing, auth, i18n | `package.json`, `src/db/**`, `src/lib/{env,auth,pricing}.ts`, `src/i18n/**`, `src/proxy.ts` / `middleware.ts`, `src/app/{layout.tsx,globals.css}` |
| Payments & webhooks | `src/lib/payments/**`, `src/app/api/payments/**`, `src/app/api/webhooks/**` |
| MCP server & product publisher skill | `src/mcp/**`, `src/app/api/mcp/**`, `src/app/api/media/**`, `skills/**` |
| Storefront, tracking & admin UI | `src/app/[locale]/**`, `src/components/**`, `messages/**` |
| VPS deployment | `deploy/**`, `Dockerfile`, `.env.example` |
