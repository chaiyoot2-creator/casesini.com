---
name: taobao-search
description: Search Taobao and Tmall for products to source and sell on CASESINI (`casesini.com`). Translates Thai/English product queries into native Chinese Taobao keywords, fetches live search results safely via API-first / browser with mandatory human QR login pause on anti-bot gates, filters out bait prices/deposits, scores stores by Tmall Flagship / Gold & Blue Crown / Diamond / DSR trustworthiness first, estimates landed retail THB prices using CASESINI FX rules, and outputs Top 5 ranked tables for Best Sellers, Lowest Price, and Newest Arrivals with product & store links ready for 1-click handoff to `/tabao listing`. Triggers on `/taobao search`, `/taobao-search`, `/tabao search`, `taobao search`, or when the user asks to search Taobao for products to source or sell.
---

# `/taobao search` — Trust-First Taobao & Tmall Product Sourcing Skill

Trigger examples:
- `/taobao search มินิพีซี Ryzen AI 9 HX 370`
- `/taobao search เคส aramid iphone 16 pro ขายดีที่สุด`
- `/taobao-search oculink egpu dock --tmall-only --min-price=300 --max-price=1800`
- `/tabao search จอ telemetry usb-c`

Pipeline connection:
```
/taobao search <สินค้า> ──▶ User picks #N ──▶ /tabao listing <URL> ──▶ /casesini listing (Publish)
```

---

## Hard Safety & Privacy Guardrails (Never Violate)
1. **Zero Anti-Bot / CAPTCHA Bypass:** Never solve, automate, click through, or bypass CAPTCHAs, sliders, `punish`, or `FAIL_SYS_USER_VALIDATE`. If Taobao/Tmall prompts for login or QR scan, **STOP immediately**, keep the browser tab open, and ask the user in Thai:
   > *"หน้าค้นหา Taobao ขอให้สแกน QR / ยืนยันตัวตนด้วยตนเอง กรุณาสแกนในหน้าเบราว์เซอร์ที่เปิดอยู่ เมื่อเห็นผลการค้นหาแล้วพิมพ์ **`สแกนแล้ว`** เพื่อทำงานต่อในแท็บเดิมครับ"*
   Resume inside the exact same authenticated browser tab once confirmed.
2. **Zero Fabricated Listings:** Every product title, CNY price, sales count, store name, store tier, product URL, and shop URL MUST come strictly from verified live search responses. If a field (e.g., DSR score or exact shop URL) is missing in the response, display `—` rather than guessing.
3. **Internal Sourcing Only:** Taobao/Tmall URLs, shop links, and CNY source prices are strictly for the store owner's sourcing decisions and backend linking — NEVER expose them on public storefront pages, `/llms.txt`, `/feed/products.xml`, or customer messages.

---

## Stage 1 — Parse Intent & Build Native Chinese Search Query

1. Parse user request:
   - **Query:** Product name / model / category (TH, EN, or ZH).
   - **Sort mode(s):** Default = **all 3 rankings** (`sales`, `price`, `new`). If the user specifies only one (e.g., `ขายดีที่สุด` → `sales`, `ราคาถูกที่สุด` → `price`, `ออกใหม่ล่าสุด` → `new`), prioritize that mode.
   - **Optional filters:** `--top=5` (default `5`), `--tmall-only`, `--min-price=<CNY>`, `--max-price=<CNY>`, `--category=<mini-pc|edge-ai|local-ai|gadgets|phone-cases|accessories>`.
2. **Smart Thai/English → Native Chinese Query Translation:**
   - Convert Thai/English terms into exact Taobao merchant keywords while keeping brand/chip model numbers intact (English/digits):
     - `มินิพีซี / mini pc` → `迷你主机`
     - `เคสอะรามิด 600D / aramid case` → `芳纶纤维 600D 凯夫拉 手机壳`
     - `จอ telemetry / จอวัดอุณหภูมิคอม` → `桌面 副屏 监控屏 Type-C`
     - `eGPU dock OCuLink` → `OCuLink 显卡坞`
     - `บอร์ด Edge AI / Jetson` → `Jetson Orin Nano Super 开发板`
     - `คีย์บอร์ดหมุนปุ่ม / macro knob deck` → `自定义 旋钮 宏键盘 CNC`
   - Always show the exact Chinese query used in the final output so the user can refine it if needed.

---

## Stage 2 — Safe Live Fetch (API-First, Same-Tab Browser Session)

Follow **`taobao-anti-bot-fetch`** discipline:
1. Reuse an already-authenticated browser session if open; otherwise open `https://s.taobao.com/search?q=<URL_ENCODED_ZH_QUERY>`.
2. **Check for Login / Anti-Bot Gate First:** If redirected to `login.taobao.com`, `sec.taobao.com`, or slider/QR challenge → pause cleanly per Hard Guardrail #1.
3. **Collect Candidates Across the Requested Sort Modes:**
   - **Best Sellers (`sales`):** `https://s.taobao.com/search?q=<Q>&sort=sale-desc`
   - **Lowest Price (`price`):** `https://s.taobao.com/search?q=<Q>&sort=price-asc` *(apply `--min-price` / `--max-price` if provided, or collect top 30 items for anti-bait filtering)*
   - **Newest Arrivals (`new`):** `https://s.taobao.com/search?q=<Q>&sort=date-desc` *(or filter items tagged `新品` / `新款`)*
   - *(Optional `--tmall-only`)*: append `&tab=mall` (or filter `is_tmall === true`).
4. **Extract Structured Fields Per Item** (preferring intercepted search JSON such as `mtop.relationrecommend.wirelessrecommend.recommend` / `window.g_page_config` / `itemsArray`, falling back to validated visible DOM cards):
   - `item_id`
   - `title_zh`
   - `product_url` (clean canonical `https://item.taobao.com/item.htm?id=<id>` or `https://detail.tmall.com/item.htm?id=<id>`)
   - `price_cny` (numeric)
   - `sales_text` & `sales_count` (numeric parsed from e.g. `1万+人付款` → `10000`, `500+人付款` → `500`)
   - `shop_name`
   - `shop_url` (store homepage URL if present, e.g. `https://shop<id>.taobao.com` or `https://<brand>.tmall.com`)
   - `is_tmall` (boolean)
   - `is_flagship` (boolean — `旗舰店` / `官方旗舰店` / `品牌直营`)
   - `shop_level` (`tmall_flagship | tmall | gold_crown | blue_crown | diamond | heart | unknown`)
   - `shop_level_count` (1–5 for crowns/diamonds/hearts when visible)
   - `dsr_desc`, `dsr_service`, `dsr_logistics` (0–5.0 when visible)
   - `repeat_buyer_text` (e.g. `回头客`, `好评率99%` when visible)
   - `is_new_arrival` (boolean — `新品` / `2026新款` / from `date-desc`)
   - `source_sort` (`sales | price | new`)

---

## Stage 3 — Trust-First Scoring, Anti-Bait Price Filter & THB Landed Estimate

Run the deterministic local scorer script on extracted items (or apply the exact same rules):
```bash
node .agents/skills/taobao-search/scripts/score-results.mjs \
  --input "<scratch>/search-raw.json" \
  --category "<category>" \
  --top 5
```
*(If CASESINI MCP is connected, call `pricing_get_fx_rules` first and pass `--cny-rate`, `--margin-pct`, etc. so the estimated THB retail prices match live store rules!)*

### Store Trust Tier Priority (Built into `score-results.mjs`)
1. **🥇 Tmall Official Flagship (`tmall_flagship`):** +100 base trust score (official brand store, highest reliability)
2. **🥇 Tmall Store (`tmall`):** +88 base trust score
3. **🥈 Taobao Gold Crown (`gold_crown`, `金冠` 1–5):** +82–90 trust score
4. **🥈 Taobao Blue Crown (`blue_crown`, `皇冠` 1–5):** +70–78 trust score
5. **🥉 Taobao Diamond (`diamond`, `钻` 3–5):** +52–60 trust score (1–2 diamonds: +40–45)
6. **⚠️ Taobao Heart / New Shop (`heart`, `心` 1–5):** +15–25 trust score — flagged with `⚠️ ร้านใหม่/ดาวน้อย` and never ranked above Crown/Tmall stores in Best Sellers or Lowest Price unless no trusted stores exist.
7. **DSR & Popularity Bonuses:** `+8` when average DSR ≥ 4.8 (`+4` when ≥ 4.7), `+6` when high repeat-buyer tag (`回头客`) or sales ≥ 100.

### Anti-Bait Filter (Mandatory for Lowest Price Mode)
Automatically exclude non-product / bait listings before picking the Lowest Price Top 5:
- Titles containing deposit/filler terms: `定金`, `预付款`, `补差价`, `邮费`, `运费`, `专拍`, `赠品`, `空盒`, `配件专拍`, `链接补拍`, `咨询客服改价`
- Extreme bait prices: items priced below **35% of the median CNY price** of the Best Sellers set (unless the user explicitly passed `--min-price` below that threshold).

---

## Stage 4 — Present Ranked Results in Thai + 1-Click Handoff

Present a concise, scannable Thai report:
1. **Search Summary:** Thai/English query → Chinese Taobao query used, active filters, FX rate used (`1 CNY ≈ X.XX THB`).
2. **Three Ranked Tables (Top 5 each, or the requested mode only):**
   - **🏆 อันดับขายดีที่สุด (Best Sellers — คัดร้านยอดนิยม/ดาวสูงก่อน)**
   - **💰 อันดับราคาถูกที่สุด (Lowest Price — กรองราคาหลอก/มัดจำแล้ว)**
   - **🆕 อันดับสินค้าออกใหม่ล่าสุด (Newest Arrivals)**

Each table row includes:
| # | สินค้า (สรุปไทย + จีน) | ราคาจีน (CNY) | ราคาขายไทยประมาณ (THB) | ยอดขาย | ร้านค้า & ความน่าเชื่อถือ | ลิงก์สินค้า & ลิงก์ร้าน |
|---|---|---|---|---|---|---|

3. **Store Owner Recommendation (1–2 sentences):** Highlight the single best overall pick balancing store trust (Tmall Flagship / Gold Crown), sales velocity, and landed margin.
4. **1-Click Next Action Prompt:**
   > *"พิมพ์หมายเลขที่ต้องการนำมาลงขาย เช่น **`ลงขาย #1`** หรือ **`/tabao listing <URL>`** เพื่อให้ผมดึงสเปกละเอียด, แปลรูปเป็นภาษาอังกฤษ, ทำ SEO 2 ภาษา และสร้าง Draft บน `casesini.com` ต่อทันทีครับ"*
