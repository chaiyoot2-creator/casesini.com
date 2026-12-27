# Casesini Design System — `MASTER.md`

> **Single Source of Truth** for **CASESINI** (Precision Hardware Lab — primary staging/live `https://casesini.skillhall.art`, alias `casesini.com` via `NEXT_PUBLIC_SITE_URL`).
> Stack: Next.js 16 App Router + Tailwind CSS v4 + `next-intl` (`th` default / `en`) + `lucide-react` + `@paypal/paypal-js`.
> Token implementation: [`src/styles/tokens.css`](../../src/styles/tokens.css) (imported in `src/app/globals.css`).

---

## 1. Brand Aesthetic — Precision Hardware Lab

Casesini sells engineered computing hardware (Mini PCs, Edge AI boards, Local AI workstations), high-craft gadgets, and machined/tactile phone cases on a transparent **7–15 day pre-order** model sourced from Taobao/Tmall/Alibaba/1688 and connected natively via **MCP** for AI catalog & ops automation.

### Visual Direction
- **Dark-First Surface Hierarchy**: Deep obsidian canvas (`#0B0D10`) stepping up cleanly to graphite surfaces (`#13171D`) and anodized slate elevation (`#1A2029`). Depth comes from **tonal elevation + crisp 1px hairlines + top-edge machined sheen (`inset 0 1px 0 rgba(243,245,248,0.06)`)**, never muddy drop shadows.
- **Technical Subtlety**: Use `.tech-grid-bg` (24px micro-grid at 3.5% ink) and `.tech-radial-bg` (soft spotlight behind flagship hardware) sparingly on hero bays, schematic fallbacks, and MCP cards.
- **Zero Cheap Neon Clutter**: No glowing purple/pink cyber-gradients, no rainbow borders, no decorative blur blobs, and **no emojis as UI icons** (use `lucide-react` SVG icons at `1.75px` stroke exclusively).
- **Signal-Driven Color**: Color is reserved for meaning — **Amber** = pre-order cadence & primary purchase action, **Cyan** = AI/MCP & hardware telemetry, **Emerald** = verified payment & completed fulfillment, **Rose** = errors & expired QR codes.

---

## 2. Palette & Semantic Tokens

All colors live in `src/styles/tokens.css` under `:root`. **Never hardcode raw hex values in components** when a token or class exists.

| Role | Token | Hex / Value | Usage & Contrast Rule |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg-canvas` | `#0B0D10` | Page background (`17.8:1` vs primary ink) |
| Surface | `--bg-surface` | `#13171D` | Cards, panels, sticky header, modals (`16.2:1`) |
| Elevated | `--bg-elevated` | `#1A2029` | Card hover, inputs, segmented controls, code boxes (`14.5:1`) |
| Border Hairline | `--border-hairline` | `#1D232C` | Default 1px dividers, card outlines, spec table grids |
| Border Strong | `--border-strong` | `#2A323F` | Hover borders, active inputs, interactive card focus |
| Primary Ink | `--ink-primary` | `#F3F5F8` | Headings, product titles, primary values |
| Muted Ink | `--ink-muted` | `#9AA4B2` | Descriptions, labels, secondary currency (`6.8:1` on surface — AA+) |
| Subtle Ink | `--ink-subtle` | `#64748B` | Placeholders, disabled chrome, decorative grid coords |
| Inverse Ink | `--ink-inverse` | `#0B0D10` | **Mandatory** text color on solid Amber/Cyan/Emerald fills (`9.3:1` on Amber; NEVER white on Amber) |
| **Electric Amber** | `--accent-amber` | `#F59E0B` | Primary CTAs (`.btn-primary`), `Pre-Order 7–15d` pills (`.badge-preorder`), active stepper node |
| **Cyan-Teal** | `--accent-cyan` | `#06B6D4` | AI/MCP badges (`.badge-mcp`), keyboard focus rings, spec/telemetry accents (`#22D3EE` for small text) |
| **Emerald** | `--accent-emerald` | `#10B981` | Paid/verified badges (`.badge-verified`), QC passed, completed timeline steps (`#34D399` for small text) |
| **Rose** | `--accent-rose` | `#F43F5E` | Errors, expired PromptPay QR, out-of-stock, destructive buttons (`#FB7185` for small text) |

---

## 3. Typography (Bilingual TH / EN + Technical Mono)

Loaded via `next/font/google` in `src/app/layout.tsx` exposing CSS variables `--font-display` (`Space Grotesk`), `--font-thai` (`Noto Sans Thai`), and `--font-mono` (`JetBrains Mono`), mapped into composite stacks in `src/styles/tokens.css`:

| Family | Stack Token | Use Case |
| :--- | :--- | :--- |
| **Space Grotesk** | `--font-family-display` (`.font-display`) | Hero display, section headings, English product titles, wordmark |
| **Noto Sans Thai** | `--font-family-sans` (`font-sans`, `.thai-copy`) | Default body copy, Thai UI controls, descriptions, checkout forms |
| **JetBrains Mono** | `--font-family-mono` (`font-mono`, `.mono-num`) | Prices, SKUs, specs, order IDs (`CSN-...`), QR timers, MCP endpoints (`/api/mcp`) |

### Type Scale & Bilingual Thai Rules
- **Display Hero**: `clamp(2rem, 4vw, 3.25rem)` / `lh 1.12` (EN) or `1.28` (TH) / weight `700` / tracking `-0.025em` (EN only)
- **Page Heading (H1/H2)**: `1.5rem–2rem` (`24–32px`) / `lh 1.25` (EN) or `1.38` (TH) / weight `600`
- **Card Title (H3)**: `1rem–1.125rem` (`16–18px`) / `lh 1.45` / weight `600`
- **Body**: `0.9375rem–1rem` (`15–16px`) / `lh 1.65` (Thai) or `1.55` (EN) / weight `400`
- **UI Label / Nav / Button**: `0.875rem` (`14px`) / `lh 1.4` / weight `500–600`
- **Mono Telemetry / Badges**: `0.75rem–0.8125rem` (`12–13px`) / `lh 1.35` / `.mono-num` (`tabular-nums`)

**Critical Thai Typography Rules**:
1. **Zero letter-spacing on Thai**: Always keep `letter-spacing: 0` on Thai text (`html[lang="th"]`); positive/negative tracking detaches Thai vowels and tone marks.
2. **Vertical headroom**: Never apply `leading-none` or tight `overflow-hidden` to Thai text — upper tone marks (`ั ิ ี ึ ื ่ ้ ๊ ๋`) and lower vowels (`ุ ู`) will clip. Minimum line-height is `1.35` for pills/headings and `1.65` for paragraphs.
3. **Tabular numerals everywhere**: Apply `.mono-num` to all prices (`฿18,990` / `$549`), countdown timers (`14:59`), stock/MOQ counts, and admin metrics so updates never cause horizontal layout shift.

---

## 4. Layout, Spacing & Responsive Breakpoints

- **Grid & Container**: 4px spacing unit (`--space-1` = `4px`), centered `.container-lab` (`max-width: 1280px`, horizontal padding `16px` mobile / `24px` tablet / `32px` desktop).
- **Sticky Header Offset**: `--header-height: 64px`; `html` sets `scroll-padding-top: calc(var(--header-height) + 16px)` so anchored headings and keyboard focus are never obscured by the header (WCAG 2.2 AA).
- **Radii Discipline**: `4px` micro chips/inputs (`--radius-xs`), `8px` buttons/controls (`--radius-md`), `12px` product/info cards (`--radius-lg`), `16px` bento tiles & modals (`--radius-xl`), `9999px` status pills (`--radius-pill`).
- **Breakpoints (Mobile-First)**:
  - `375px` (base mobile): 1-col hero, 1–2 col compact catalog grid, sticky bottom thumb bar on PDP & Checkout (`safe-bottom-bar`), zero horizontal overflow.
  - `640px` (`sm`): 2-col product grid, inline footer columns.
  - `768px` (`md`): Horizontal 5-stage Pre-Order Timeline, 2-col checkout & spec matrix.
  - `1024px` (`lg`): 12-col Bento Hero, 3-col product grid, 7/5 PDP split, desktop header nav.
  - `1280px–1440px` (`xl+`): 4-col catalog grid (or 3-col with left filter rail), high-density Admin Ops Console tables.
- **Mobile Thumb Zone**: Primary actions on mobile PDP ("Add to Cart — ฿XX,XXX") and Checkout ("Pay Now") pin to the bottom safe area (`.safe-bottom-bar`), with `≥44×44px` tap targets and `≥8px` separation between adjacent controls.

---

## 5. 11-Point Consumer Polish Checklist

Every screen and flow must pass all 11 checks before shipping (`make-it-look-expensive` + `ui-ux-pro-max`):

| # | Bar | Concrete Requirement for `casesini.com` |
| :--- | :--- | :--- |
| 0 | **Never lose functionality** | Switching `TH/EN` or `THB/USD` preserves current route, cart contents, selected variant, and scroll context. |
| 1 | **No shoddy work** | Every route ships complete **loading** (`.skeleton-shimmer` reserving exact aspect ratio, CLS `<0.1`), **empty** (illustrated state + recovery CTA), and **error** (1-line reason + retry action) states. |
| 2 | **Finesse across the loop** | Tactile hover borders, aligned tabular prices, crisp hardware fallbacks when supplier photos aren't mirrored yet, localized Thai/English copy with zero raw i18n keys. |
| 3 | **Zero dead ends** | After Add to Cart → slide-over Cart Drawer + Checkout CTA; after QR expiry → "Generate New QR" button; after payment success → live Order Tracking page; empty search → "Reset Filters" + popular categories. |
| 4 | **Smart defaults** | Default locale `th`, currency `THB`, cheapest in-stock variant pre-selected on PDP, PromptPay QR pre-selected for `TH`/`THB` checkouts, active FX rules pre-filled in Admin. |
| 5 | **Consumer-first guardrails** | Ask once at decision time with clear recommendation (e.g. PaySolutions PromptPay badge "Instant · 0% Fee"); blocked PayPal USD-in-TH state explains why in 1 line and offers instant THB lock or PaySolutions switch. |
| 6 | **Less is more** | Icon buttons (`Search`, `ShoppingBag`, `Copy`, `X`) always carry `aria-label` + tooltip; desktop uses bento/grids and 2-col spec matrices instead of long single-column stacks. |
| 7 | **One design doc** | All visual tokens come from `src/styles/tokens.css` and this `MASTER.md`; reuse primitives (`.surface-card`, `.badge-*`, `.btn-*`) rather than inventing one-off styles. |
| 8 | **Every page is a route** | Category filters (`?category=mini-pc`), search (`?q=...`), PDP variant (`?sku=...`), order tracking (`/track/[orderNumber]`), and Admin tabs (`?tab=orders|batches|products|fx|mcp`) sync to URL so Back/Forward restores state. |
| 9 | **Every target viewport** | Verify `375px` mobile, `768px` tablet, `1024px` laptop, and `1440px` desktop with zero horizontal scroll and unobscured keyboard focus. |
| 10 | **Instant `<100ms` feedback** | Every tap/click transitions **pressed (`80ms`) → working (inline spinner on that control, never silent freeze) → done (`Added ✓` / `Copied ✓` / `Saved ✓`)**. |

---

## 6. Component Blueprints

### 6.1 Header (`<SiteHeader />`)
- **Surface**: Sticky `top-0 z-header h-16` (`64px`) `.surface-glass` + `.hairline-bottom`.
- **Desktop Layout** (`container-lab flex items-center justify-between gap-4`):
  - **Left**: Casesini wordmark (`Space Grotesk` bold uppercase tracking-wider + small geometric chip mark in Cyan `#06B6D4`) + compact category nav links (`Mini PC`, `Edge AI`, `Local AI`, `Gadgets`, `Cases`, `Track Order`).
  - **Right**:
    - Segmented **Locale Switcher** (`TH` | `EN`) inside `.surface-elevated` hairline pill; active state uses `--ink-primary` text on `#232B36`.
    - Segmented **Currency Switcher** (`฿ THB` | `$ USD`) with `.mono-num`; switching updates all displayed prices immediately without losing cart state.
    - **Cart Button** (`min-w-[44px] min-h-[44px]`): Lucide `ShoppingBag` + Amber count pill. Include a single screen-reader atomic status `<span role="status" aria-atomic="true" className="sr-only">3 items in cart</span>` (never announce a bare number).
- **Mobile Layout (`<1024px`)**: Hamburger drawer button (`44×44px`), centered wordmark, compact `TH/EN` toggle + Cart button. Locale/currency & category links also accessible inside slide-over nav drawer.

### 6.2 Bento Hero (`<BentoHero />`)
- **Grid**: `grid grid-cols-1 lg:grid-cols-12 gap-4` inside `.container-lab`.
- **Primary Tile (`lg:col-span-7`) — Flagship Hardware Showcase**:
  - `.surface-card .tech-grid-bg .tech-radial-bg rounded-2xl p-6 lg:p-8 relative overflow-hidden`.
  - Top row: `.badge-preorder` (`Pre-Order · 7–15 Days` / `พรีออเดอร์ 7–15 วัน`) + `.badge-spec` flagship category tag (`LOCAL AI WORKSTATION`).
  - Copy: Concise H1 (`Space Grotesk` / `Noto Sans Thai`), 1-line technical value prop (`#9AA4B2`), featured hardware visual (photo or crisp isometric SVG blueprint) with subtle machined frame.
  - Price & CTA bar: Active price in `.mono-num text-2xl font-bold` + secondary currency muted, `.btn-primary` ("Configure & Pre-Order") + `.btn-secondary` ("Browse Catalog").
- **Secondary Column (`lg:col-span-5 flex flex-col gap-4`)**:
  1. **7–15 Day Pre-Order Trust Strip Card** (`.surface-card p-5`): Title + 3-column mini telemetry row (`mono-num` numbers): `7–15d` Air/Land ETA, `100%` China Warehouse QC, `2x` Local TH Support & Tracking. Clear 1-line link to `/track` ("Track an existing pre-order →").
  2. **AI / MCP Native Storefront Card** (`.surface-card p-5` with Cyan hairline accent): `.badge-mcp` (`MCP READY · STREAMABLE HTTP`), 1-line explanation ("List & sync hardware directly from AI agents"), monospace endpoint chip (`/api/mcp` with 1-click Copy button), and Admin/Docs quick link.

### 6.3 Product Card (`<ProductCard />`)
- **Container**: `.surface-card-interactive rounded-xl flex flex-col overflow-hidden` (`cursor-pointer`).
- **Visual Bay (`aspect-[4/3] relative bg-[#0E1217] .hairline-bottom`)**:
  - Top-left overlay: `.badge-preorder` (`7–15d` / `พรีออเดอร์ 7–15 วัน`).
  - Top-right overlay: `.badge-spec` category code (`MINI-PC`, `EDGE-AI`, `LOCAL-AI`, `CASE`, `GADGET`).
  - **Fallback Hardware Visual (Mandatory when `images` is empty or fails to load)**:
    Render a dedicated crisp SVG technical schematic (`<HardwareFallbackVisual category={product.category} sku={defaultSku} />`) on `.tech-grid-bg` with `1px` Cyan/Slate vector geometry:
    - `mini-pc`: Chamfered aluminum chassis silhouette + front I/O ports (`USB4`, `2.5GbE`) + thermal vents.
    - `edge-ai`: Carrier board PCB trace outline + SoM heatsink grid + `TOPS` reticle.
    - `local-ai`: Dual-fan compact GPU/workstation tower + airflow arrows + VRAM block.
    - `phone-cases`: Precision-milled camera bump bezel + MagSafe magnetic ring geometry.
    - `gadgets` / `accessories`: Modular dock/interface blueprint + technical caliper ticks.
    - Bottom-right corner stamp in `JetBrains Mono` `10px` muted: `SCHEMATIC // PRE-ORDER SPEC`.
- **Content Body (`p-4 flex flex-col flex-1 gap-3`)**:
  - Title: `line-clamp-2` (`font-semibold text-[15px] leading-[1.45]`).
  - Quick-Spec Chips: `flex flex-wrap gap-1.5` up to 3 `.badge-spec` items (`nowrap`, `max-w-full truncate`, e.g., `Ryzen 7 8845HS`, `32GB DDR5`, `1TB NVMe`).
  - Footer (`mt-auto pt-3 .hairline-top flex items-end justify-between gap-2`):
    - Dual Price Stack: Primary active currency (`mono-num text-lg font-bold text-[#F3F5F8]`) + converted secondary currency (`mono-num text-xs text-[#9AA4B2]`, e.g. `≈ $549`).
    - Compact action button (`.btn-secondary` or icon+label `44px` height) with instant pressed → `Added ✓` feedback.

### 6.4 Product Detail Page — PDP (`<ProductDetail />`)
- **Layout**: `grid grid-cols-1 lg:grid-cols-12 gap-8` inside `.container-lab`.
- **Left (`lg:col-span-7`) — Visual Gallery & Spec Matrix**:
  - Main stage (`aspect-[4/3] .surface-card rounded-2xl overflow-hidden`) showing high-res image or `<HardwareFallbackVisual />`, plus horizontal thumbnail strip (`min-h-[56px]`, keyboard arrow navigable, active Cyan/Amber 2px border).
  - Below gallery (desktop; below CTA on mobile):
    - **Highlights**: Intro paragraph (`.thai-copy`) + 5 spec-grounded benefit bullets with Lucide `Check` in Emerald (`#10B981`).
    - **Technical Spec Matrix**: `.surface-card rounded-xl overflow-hidden`; 2-column hairline grid (label in `--ink-muted`, value in `.mono-num --ink-primary`). Render ONLY verified keys from `specs` (never invent missing specs).
    - **Target Audience Callout**: Clean `.surface-elevated` strip highlighting `target_audience`.
- **Right (`lg:col-span-5`) — Sticky Purchase Module (`lg:sticky lg:top-[88px]`)**:
  - Breadcrumb (`Home / Category / Model`) + `.badge-preorder` (`Pre-Order · 7–15 Days`) + stock status pill.
  - Title (`H1`) + Mono SKU (`SKU: CSN-...`) + Variant count.
  - **Price Block**: Large `.mono-num text-3xl font-bold` + secondary currency + `Includes China→TH logistics & customs buffer` micro-note.
  - **Variant Swatches / Config Selector**: Group of `44px`-min selectable cards/chips showing variant name (`name_th` / `name_en`), swatch image/dot if present, delta or exact price in `mono-num`, and `out_of_stock` disabled styling (`opacity-50 line-through`). Selection updates price, SKU, gallery image, and URL `?sku=...` immediately (`<100ms`).
  - **Pre-Order QC & Delivery Callout (`.callout-amber`)**:
    - Explains 7–15 day timeline concisely: Supplier Order → China Warehouse QC Photo/Check → Import Transit → Thailand Local Delivery.
    - Notes transparent **100% upfront pre-order** (v1) + full tracking via `/track/[orderNumber]`.
  - **Quantity & Primary CTA**: Quantity stepper (`-` / `mono-num` / `+`, `44×44px` buttons) + full-width `.btn-primary` (`Add to Cart — ฿XX,XXX`). Clicking transitions pressed → working → `Added to Cart ✓` and opens Cart Drawer (or shows direct Checkout button).
  - **Mobile Sticky Bottom Bar (`.safe-bottom-bar lg:hidden`)**: Shows active variant price (`mono-num`) + `.btn-primary` Add to Cart right in the thumb zone.

### 6.5 Checkout — PaySolutions + PayPal (`<CheckoutFlow />`)
- **Layout**: `grid grid-cols-1 lg:grid-cols-12 gap-8`. Left `lg:col-span-7` (Form + Payment), Right `lg:col-span-5` (Sticky Order Summary).
- **Form Discipline**: Every input has a visible `<label className="field-label">` above it, `.field-input` (`min-h-[44px]`), inline `.field-error` directly under the offending field, and `autoComplete` attributes.
- **Pre-Order Consent Gate (Required)**:
  - Dedicated `.callout-amber` checkbox card (`min-h-[44px]` hit area): *"I acknowledge this is a 7–15 day international pre-order sourced upon payment, with milestone tracking provided from supplier order through Thailand delivery."* Records `preorder_consent_at`. Payment submission stays clearly gated with inline 1-line explanation if unchecked.
- **Payment Method Selector** (2 clear provider cards with radio semantics):
  1. **PaySolutions (Thailand — Recommended for THB)**:
     - Sub-method tabs (`44px` height): **PromptPay QR** (default when `country === "TH"`, badged `Instant`), **Credit / Debit Card & Installment**, **TrueMoney Wallet**.
     - **PromptPay QR Modal**:
       - Centered `.surface-card rounded-2xl max-w-md w-full p-6` over `--bg-overlay` backdrop, focus-trapped, Escape-dismissable with confirmation.
       - **High-Contrast QR Frame (`.qr-frame`)**: Pure `#FFFFFF` card with `16px` quiet-zone padding around the QR code + Thai QR Payment header strip so mobile banking apps scan reliably in low light.
       - Exact THB amount (`mono-num text-2xl font-bold`), Order Number (`mono-num`), and live **Countdown Timer** (`Expires in 14:32` in `.mono-num`, shifts to Amber `<03:00`, Rose `00:00`).
       - Live status pill (`.badge-mcp` with subtle pulse): `"Waiting for server payment confirmation..."` (backed by PaySolutions `orderdetailpost` verification).
       - Actions: `"Save QR Image"` (`.btn-secondary`) + `"I've Paid — Check Now"` (`.btn-ghost`, triggers immediate verification poll).
       - **Expired QR State (`00:00` / `expired`)**: Dims QR behind a `.callout-rose` overlay (`"QR Code Expired — Reference no longer valid"`) + primary `"Generate New PromptPay QR"` button (`.btn-primary`) so user is never stuck.
  2. **PayPal Smart Buttons (`@paypal/paypal-js`)**:
     - **Mandatory TH Domestic THB Lock Notice**: Whenever buyer shipping/billing country is `TH`:
       - If storefront currency is `USD`, show `.callout-amber` directly above PayPal buttons: *"Thailand PayPal accounts settle domestic orders in THB. Your PayPal checkout total is locked to ฿XX,XXX THB."* Auto-force SDK/order currency to `THB`.
       - Include 1-line helper note: *"Thai debit cards cannot fund domestic PayPal — use PaySolutions PromptPay or Card for local debit cards."* with 1-click `"Switch to PaySolutions"` link.
     - Render PayPal Smart Buttons container inside a clean subtle frame (`min-h-[120px]` reserved to prevent CLS) with skeleton while SDK initializes.

### 6.6 5-Stage Pre-Order Timeline Stepper (`<PreOrderTimeline />`)
- **Pre-Stepper Order Banners** (shown when `fulfillment_stage` precedes procurement):
  - `awaiting_payment`: `.callout-amber` with `"Payment Pending"` + `"Complete Payment"` CTA (re-opens PaySolutions QR / PayPal flow).
  - `pending_procurement`: `.callout-emerald` / `.callout-cyan` with `"Payment Verified · Queued for Supplier Procurement"`.
- **Canonical 5-Stage Stepper** (`ordered` → `china_warehouse` → `in_transit` → `arrived_th` → `shipped`):
  - **Desktop (`md+`)**: 5 equal columns connected by `2px` horizontal track (`--border-hairline` pending, `--accent-emerald` done).
  - **Mobile (`<768px`)**: Vertical left-aligned timeline rail (`2px` connector) with generous touch spacing.
  - **Node Semantics**:
    - **Completed**: `32×32px` `.stepper-node-done` (`#10B981` solid circle + `#0B0D10` `Check` icon) + completion timestamp in `mono-num`.
    - **Active / Current**: `32×32px` `.stepper-node-active` (Amber `#F59E0B` 2px ring + Amber core dot + subtle motion-safe glow) + highlighted detail card showing localized `note_th` / `note_en` and ETA window.
    - **Upcoming**: `32×32px` `.stepper-node-pending` (`#13171D` fill + `#2A323F` border + step index `01..05` in `mono-num`).
  - **Stage Labels (Bilingual)**:
    1. `ordered` — `Ordered` / `สั่งซื้อแล้ว`
    2. `china_warehouse` — `China QC` / `โกดังจีน QC`
    3. `in_transit` — `In Transit` / `ขนส่งเข้าไทย`
    4. `arrived_th` — `Arrived TH` / `ถึงคลังไทย`
    5. `shipped` — `Shipped` / `จัดส่งในไทย`
  - **Tracking Card (on `shipped` or when `tracking_number` exists)**: `.surface-elevated` box with Carrier badge, `tracking_number` in `.mono-num`, and 1-click Copy button (`Copy` → `Copied ✓` within `<100ms`).

### 6.7 Admin Ops Console Tabs (`<AdminConsole />`)
- **Density**: High-density dashboard layout (`8–16px` compact spacing, full-width `1280px` container, tabular numbers everywhere).
- **Top KPI Strip**: 4 `.surface-card p-4` metric tiles: `Pending Procurement` (Amber if `>0`), `Active Batches` (Cyan), `Paid Orders` (Emerald), `Draft Catalog` (Muted).
- **URL-Synced Tab Bar (`?tab=...`, horizontal scroll on mobile with `whitespace-nowrap`, `min-h-[44px]`)**:
  1. `orders` — Order table + filter pills (`All`, `Awaiting Payment`, `Pending Procurement`, `In Progress`, `Shipped`), payment verification pill (`.badge-verified` / `.badge-danger`), inline stage updater + carrier/tracking form.
  2. `batches` — Pre-order batch manager: `batch_code` (`mono-num`), `warehouse_code`, `supplier_po_refs`, current 5-stage pill, ETA date, and one-click `"Advance Batch Stage"` with confirmation feedback.
  3. `products` — Catalog & Drafts: thumbnail or mini schematic badge, source platform chip (`Taobao`, `Tmall`, `Alibaba`, `1688`), status pill (`draft` Amber / `published` Emerald / `archived` Muted), `price_thb` / `price_usd`, `est_margin_pct` color-coded (`≥25%` Emerald, `15–24%` Amber, `<15%` Rose), quick Publish / Edit / Archive controls.
  4. `fx` — Landed-Cost FX Rules editor: 2-column form (`cny_to_thb`, `usd_to_thb`, `china_domestic_cny`, `shipping_thb_per_kg`, `customs_vat_buffer_pct`, `gateway_fee_buffer_pct`, `rounding_thb` radio) + live sample landed-cost preview + `"Save & Recalculate"` button with `"Respect manual price overrides"` toggle.
  5. `mcp` — MCP & Webhooks diagnostics: Streamable HTTP endpoint (`/api/mcp`) + copy button, auth status badge, registered MCP tool pills, and `payment_webhook_logs` table showing provider, `event_id`, `verified`, `processed`, and timestamp.

---

## 7. Utility & Class Quick Reference (`src/styles/tokens.css`)

`storefront-builder` should compose these pre-built classes (all layered in `@layer components` so Tailwind v4 utility overrides like `p-6`, `w-full`, `text-xs` always work cleanly):

- **Surfaces & Chrome**: `.surface-canvas`, `.surface-card`, `.surface-card-interactive`, `.surface-elevated`, `.surface-glass`, `.hairline`, `.hairline-top`, `.hairline-bottom`, `.tech-grid-bg`, `.tech-radial-bg`, `.qr-frame`, `.container-lab`, `.safe-bottom-bar`
- **Typography**: `.font-display`, `.font-mono-tech`, `.mono-num`, `.thai-copy`
- **Badges**: `.badge`, `.badge-preorder`, `.badge-mcp`, `.badge-verified`, `.badge-danger`, `.badge-spec`
- **Buttons**: `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.btn-sm`
- **Forms**: `.field-label`, `.field-input`, `.field-hint`, `.field-error`
- **Callouts**: `.callout`, `.callout-amber`, `.callout-cyan`, `.callout-emerald`, `.callout-rose`
- **Stepper**: `.stepper-node`, `.stepper-node-done`, `.stepper-node-active`, `.stepper-node-pending`, `.stepper-line-done`, `.stepper-line-pending`
- **Loading**: `.skeleton-shimmer`

---

## 8. Light Theme — Precision Lab Daylight (`html[data-theme="light"]`)

Activated via `<html data-theme="light">` (persisted in `localStorage` under `casesini_theme_v1` with a zero-FOUC inline `<head>` script in `src/app/layout.tsx`). All components and `ProductVisual.tsx` SVG schematics consume semantic CSS variables so both themes maintain WCAG 2.2 AA contrast.

| Role | Token | Light Value |
| :--- | :--- | :--- |
| Canvas / Subtle | `--bg-canvas` / `--bg-subtle` | `#f6f7f9` / `#edf1f6` |
| Surface / Elevated | `--bg-surface` / `--bg-elevated` | `#ffffff` / `#f1f4f8` |
| Active Pill / Hover | `--bg-active-pill` / `--bg-elevated-hover` | `#ffffff` / `#e6ecf3` |
| Hairline / Strong / Hover | `--border-hairline` / `--border-strong` / `--border-hover` | `#e2e7ef` / `#cbd5e1` / `#94a3b8` |
| Primary / Muted / Subtle Ink | `--ink-primary` / `--ink-muted` / `--ink-subtle` | `#0f172a` / `#475569` / `#64748b` |
| Accent Text (AA on White) | `--accent-amber-text` / `--accent-cyan-text` / `--accent-emerald-text` / `--accent-rose-text` | `#b45309` / `#0e7490` / `#047857` / `#be123c` |
