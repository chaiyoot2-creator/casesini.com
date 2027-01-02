<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

## CASESINI Project Guide (for DeepSeek Harness, Antigravity & Coding Agents)

- **Production URL:** `https://casesini.com` (canonical `301` from `www.casesini.com` and `casesini.skillhall.art`)
- **Repository:** `https://github.com/chaiyoot2-creator/casesini.com` (`main` branch)
- **VPS Location:** `/opt/casesini` on `VPS120` (`168.222.27.68`)
- **Stack:** Next.js `16.5.3` (App Router, `src/proxy.ts`, `output: "standalone"`), React 19, Tailwind CSS v4, `next-intl` (`th` default / `en`), Drizzle ORM (PostgreSQL 16 in production, PGlite in local dev/tests), native Streamable HTTP MCP (`@modelcontextprotocol/sdk`), Vitest.

### 1. Non-Negotiable Privacy & Security Guardrails
1. **Never expose internal sourcing or logistics on public routes:** Public storefront pages, `/api/mcp/public`, `/llms.txt`, `/llms-full.txt`, `/feed/products.xml`, JSON-LD, `/track`, and customer Email/LINE notifications MUST NEVER leak:
   - Supplier URLs (`source_url`, `taobao.com`, `tmall.com`, `1688.com`, `alibaba.com`), supplier SKUs, `source_price`, or profit margins (`est_margin_pct`).
   - China→Thailand transport details (`transport_mode`, `hand_carry_air`, `carrier_person`, `flight_or_round`). These are strictly Admin-only.
2. **Never commit or print secrets:** Never edit/commit `.env`, `.env.local`, real API keys, tokens, or VPS credentials.
3. **Human approval before publishing products:** Listing skills create `draft` products first and wait for user approval before calling `catalog_publish_product`.
4. **Never bypass anti-bot/CAPTCHA:** Pause cleanly for human QR login on Taobao/Tmall/1688/Alibaba.
5. **Compare Thai prices before listing approval:** For every new draft or material SKU/spec/condition change, run the [Thai price comparison skill](.agents/skills/casesini-th-price-compare/SKILL.md) before requesting publication approval. Save only verified same-spec, same-condition offers or documented no-match findings to Admin. Flag unresolved SKUs; do not automatically reprice, hide, or publish.

### 2. UI, i18n & Theme Rules
- **Bilingual parity:** Every new UI string must be added symmetrically to both `messages/th.json` and `messages/en.json` with identical key sets.
- **Dark & Light themes:** Never hardcode dark-only hex colors (e.g. `#0B0D10`). Always use semantic CSS tokens from `src/styles/tokens.css` (`var(--bg-canvas)`, `var(--bg-surface)`, `var(--bg-elevated)`, `var(--ink-primary)`, `var(--ink-muted)`, `var(--border-strong)`, `var(--accent-*-text)`, etc.).
- **6-Stage Customer Workflow:** `pending_procurement -> ordered -> china_warehouse -> arrived_th -> shipped -> delivered` (forward-only; `in_transit` kept only for backward compatibility).

### 3. Project Map & Custom Skills
- **Storefront & SEO/GEO:** `src/app/[locale]/` (home, `products`, `category/[category]`, `guides`, `checkout`, `track`, `admin`), `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/llms.txt/route.ts`, `src/app/llms-full.txt/route.ts`, `src/app/feed/products.xml/route.ts`, `src/lib/seo/`.
- **MCP Servers:** `src/mcp/` (`23` Admin tools at `POST /api/mcp` with Bearer auth; `3` Public read-only tools at `POST /api/mcp/public`).
- **Payments & Notifications:** `src/lib/payments/` (PaySolutions S2S verified + PayPal Orders v2), `src/lib/notifications/` (Resend Email + LINE OA Messaging API + owner-only paid-order buy-link alert).
- **Custom Skills (`.agents/skills/`):** `taobao-search`, `tabao-listing`, `taobao-image-localize`, `taobao-video-extract`, `casesini-listing`, `casesini-th-price-compare`, `casesini-news`, `casesini-seo`, `casesini-social`.

### 4. Mandatory Verification Before Deploy
Always run and pass all checks before pushing or rebuilding production:
```bash
pnpm typecheck && pnpm lint && pnpm test
```

### 5. Safe Production Deploy Workflow on VPS120 (`/opt/casesini`)
- **Do NOT leave `pnpm dev` running on VPS120** (shared 8 GB RAM host with 35+ services).
- **Do NOT touch ports `80`/`443` or other apps' Nginx configs** (`casesini-web` is pinned to `127.0.0.1:3150:3000`; host Nginx proxies `https://casesini.com` there).
- **Deploy after tests pass:**
  ```bash
  cd /opt/casesini
  git status -sb
  git push origin main
  docker compose up -d --build casesini-web
  curl -fsS https://casesini.com/api/health
  ```
- **Rollback if needed:**
  ```bash
  cd /opt/casesini && git revert HEAD --no-edit && docker compose up -d --build casesini-web
  ```
