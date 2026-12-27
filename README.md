# CASESINI

Bilingual (TH/EN), dual-currency (THB/USD) **Precision Hardware Lab** e-commerce platform selling Mini PCs, Edge AI developer kits, local LLM workstations, desk telemetry gadgets, and aramid phone cases on a **7–15 day direct pre-order model** sourced from Taobao, Tmall, 1688, and Alibaba.

- **Primary domain:** `https://casesini.com` (env-driven via `NEXT_PUBLIC_SITE_URL`, with canonical 301 redirects from `www.casesini.com` and `casesini.skillhall.art`)
- **Payments:** PaySolutions (PromptPay QR, Card, Installment, TrueMoney) & PayPal Checkout v2 (with TH domestic THB guardrail)
- **AI & SEO Integration:** Built-in Streamable HTTP **MCP server** (`/api/mcp` & `/api/mcp/public`), `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/feed/products.xml`, IndexNow auto-ping, and custom Antigravity skills (`/tabao-listing`, `/casesini-listing`, `/casesini-seo`)

---

## Local Quickstart (Windows PowerShell — No Docker Required)

Uses embedded **PGlite** (`./.pglite-data`) and mock payment mode out of the box.

```powershell
# 1. Install dependencies (pnpm 12 note: strict-dep-builds flag for prebuilt binaries)
pnpm install --config.strict-dep-builds=false

# 2. Configure local env
Copy-Item .env.example .env.local
# Edit .env.local:
#   DATABASE_URL=pglite://./.pglite-data
#   NEXT_PUBLIC_SITE_URL=http://localhost:3000
#   CASESINI_MCP_ADMIN_TOKEN=dev-admin-token-change-me
#   ADMIN_EMAIL=admin@casesini.com
#   ADMIN_PASSWORD=your-strong-dev-password
#   ADMIN_SESSION_SECRET=dev-session-secret-change-me
#   UPLOAD_DIR=./uploads/products
#   SEED_DEMO_DATA=true
#   PAYMENT_MOCK_MODE=true
#   NEXT_PUBLIC_PAYMENT_MOCK_MODE=true
#   ALLOW_PAYMENT_MOCK=true

# 3. Seed demo catalog (idempotent — also runs automatically on first PGlite boot)
pnpm db:seed

# 4. Run dev server
pnpm dev
```

Open `http://localhost:3000` (defaults to Thai `/th`, switch to English `/en`).

---

## Scripts & Verification

```powershell
pnpm test          # Run Vitest suite (uses in-memory PGlite)
pnpm typecheck     # TypeScript check (tsc --noEmit)
pnpm lint          # ESLint
pnpm build         # Production Next.js standalone build
pnpm db:seed       # Idempotent demo catalog seed
```

---

## MCP Endpoints

| Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `POST /api/mcp` | `Authorization: Bearer <CASESINI_MCP_ADMIN_TOKEN>` | Admin & importer tools: media upload/mirror, draft/update/publish products, FX rules & batch recalculation, procurement list, pre-order batch & 5-stage tracking |
| `POST /api/mcp/public` | None (read-only) | Public shopping & tracking tools (`store_search_catalog`, `store_get_product`, `store_track_preorder`) — strictly strips supplier URLs, costs, SKUs, and margins |

---

## Custom Product-Listing Skill

Use `skills/casesini-product-publisher/SKILL.md` (mirrored to `C:\Users\<USER>\.agents\skills\casesini-product-publisher\SKILL.md`) to turn Taobao, Tmall, 1688, or Alibaba links into bilingual TH/EN SEO product drafts, mirror images to `/api/media/products/*`, preview landed-cost margins & 7–15 day ETA, and publish only after explicit user approval.

---

## Architecture & Production Deployment

- Architecture plan: [PLAN.md](PLAN.md)
- VPS deployment runbook (Docker Compose, Postgres 16, Nginx 1.24 + Let's Encrypt SSL for `casesini.com`, webhooks, and SEO/IndexNow launch): [deploy/DEPLOY_VPS.md](deploy/DEPLOY_VPS.md)
- Nginx config (primary `casesini.com` + `www` & `casesini.skillhall.art` 301 redirects): [deploy/nginx/casesini.com.conf](deploy/nginx/casesini.com.conf)
- Environment template: [.env.example](.env.example)

> **Security:** Never commit `.env` files, real payment keys, admin tokens, or VPS credentials.
