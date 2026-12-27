<!--
Sync Impact Report:
- Version change: template (unratified) -> 1.0.0
- Modified principles: Initial ratification from AGENTS.md and PLAN.md
- Added sections:
  - I. Non-Negotiable Privacy & Sourcing Isolation
  - II. Security, Auth & Payment Verification (Fail-Closed)
  - III. Bilingual & Dual-Theme Parity (TH/EN + Dark/Light)
  - IV. Forward-Only Pre-Order Fulfillment & Pricing Integrity
  - V. Human-in-the-Loop Publishing & Verification Gates
  - Technology Stack & Infrastructure Constraints
  - Development Workflow & Quality Gates
- Removed sections: None
- Deferred TODOs: None
-->

# CASESINI Constitution

## Core Principles

### I. Non-Negotiable Privacy & Sourcing Isolation
Public storefront pages, `/api/mcp/public`, `/api/orders/track`, `/api/orders/status`,
`/llms.txt`, `/llms-full.txt`, `/feed/products.xml`, Schema.org JSON-LD, and customer
Email/LINE notifications MUST NEVER expose internal sourcing or cross-border logistics data.
Specifically, supplier URLs (`source_url`, `taobao.com`, `tmall.com`, `1688.com`,
`alibaba.com`), supplier SKUs, `source_price`, `est_margin_pct`, and China-to-Thailand
transport details (`transport_mode`, `hand_carry_air`, `carrier_person`, `flight_or_round`)
MUST remain strictly Admin-only.

### II. Security, Auth & Payment Verification (Fail-Closed)
All admin APIs (`/api/admin/*`) and the Admin MCP endpoint (`/api/mcp`) MUST fail closed
when credentials or tokens are missing or invalid. Secrets, `.env`, `.env.local`, API keys,
tokens, and VPS credentials MUST NEVER be committed, edited by agents, or printed in logs.
All payment webhooks (PaySolutions S2S, PayPal Orders v2, LINE) MUST be verified
server-to-server with idempotent settlement before marking orders paid, and payment mock
flags MUST NEVER be active in production. Anti-bot/CAPTCHA gates on external marketplaces
MUST NEVER be bypassed; agents MUST pause for human login.

### III. Bilingual & Dual-Theme Parity (TH/EN + Dark/Light)
Every user-facing UI string MUST be added symmetrically to both `messages/th.json` and
`messages/en.json` with identical key sets; raw hardcoded UI copy MUST NOT bypass `next-intl`.
All UI components MUST support both Dark and Light themes using semantic CSS custom
properties from `src/styles/tokens.css` (`var(--bg-canvas)`, `var(--bg-surface)`,
`var(--bg-elevated)`, `var(--ink-primary)`, `var(--ink-muted)`, `var(--border-strong)`,
`var(--accent-*-text)`, etc.) and MUST NOT hardcode dark-only hex colors.

### IV. Forward-Only Pre-Order Fulfillment & Pricing Integrity
Customer pre-order fulfillment MUST enforce the 6-stage forward-only lifecycle:
`pending_procurement -> ordered -> china_warehouse -> arrived_th -> shipped -> delivered`
(`in_transit` is retained solely for backward compatibility). Landed-cost FX pricing
(`src/lib/pricing.ts`) MUST preserve dual-currency (`THB`/`USD`) accuracy, explicit rounding
rules, and immutable per-order procurement snapshots.

### V. Human-in-the-Loop Publishing & Verification Gates
Automated product listing workflows MUST create products in `draft` status first and MUST
obtain explicit human approval before calling `catalog_publish_product`. Every code change
MUST pass `pnpm typecheck && pnpm lint && pnpm test` prior to pushing to `main` or
rebuilding production.

## Technology Stack & Infrastructure Constraints

- **Runtime & Stack:** Next.js `16.5.3` (App Router, `src/proxy.ts`, `output: "standalone"`),
  React 19, Tailwind CSS v4, `next-intl` (`th` default / `en`), Drizzle ORM (PostgreSQL 16
  in production, PGlite in local dev/tests), native Streamable HTTP MCP
  (`@modelcontextprotocol/sdk`), Vitest.
- **Routing Isolation:** `/api/*` routes MUST be excluded from `next-intl` locale redirection
  so POST webhooks and MCP calls are never redirected.
- **VPS120 Production Constraints (`/opt/casesini`):** Shared 8 GB RAM host running 35+
  services. `pnpm dev` MUST NOT be left running on VPS120. Ports `80`/`443` and other
  applications' Nginx configs MUST NOT be modified; `casesini-web` is pinned to
  `127.0.0.1:3150:3000` behind host Nginx (`https://casesini.com`).

## Development Workflow & Quality Gates

- **Mandatory Pre-Push / Pre-Deploy Gate:** `pnpm typecheck && pnpm lint && pnpm test` MUST
  exit 0 before `git push origin main` or `docker compose up -d --build casesini-web`.
- **Health Verification:** Production deploys MUST verify `curl -fsS https://casesini.com/api/health`
  immediately after container rebuild.
- **Rollback Procedure:** Failed production releases MUST be rolled back via
  `git revert HEAD --no-edit && docker compose up -d --build casesini-web`.

## Governance

This Constitution supersedes ad-hoc practices and is synchronized with `AGENTS.md` and
`PLAN.md`. Amendments require documented rationale, semantic version bumping
(`MAJOR` for breaking principle removals/redefinitions, `MINOR` for new principles or
material expansions, `PATCH` for clarifications), and compliance verification in code
reviews and Spec Kit `/speckit-analyze` audits.

**Version**: 1.0.0 | **Ratified**: 2026-12-27 | **Last Amended**: 2026-12-27
