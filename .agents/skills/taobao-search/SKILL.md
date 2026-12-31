---
name: taobao-search
description: Multi-marketplace product sourcing search for CASESINI (`casesini.com`) across Taobao/Tmall, 1688, Alibaba, and AliExpress in one command. Translates Thai/English queries into native Chinese keywords (for Taobao/Tmall/1688) and English export keywords (for Alibaba/AliExpress), fetches live results safely with mandatory human QR/login pause on anti-bot gates, filters out bait prices/deposits, scores store trustworthiness per platform (Tmall Flagship, Taobao Crowns, 1688 Super Factory/Power Merchant, Alibaba Verified Supplier/Trade Assurance, AliExpress Official/Choice), normalizes CNY/USD into estimated landed THB prices, and outputs Top 5 (or adaptive) ranked tables for Best Sellers, Lowest Price, and Newest Arrivals with product & store links ready for 1-click handoff to `/tabao listing`. Triggers on `/taobao search`, `/taobao-search`, `/tabao search`, `taobao search`, `/1688 search`, `/alibaba search`, `/aliexpress search`, or when the user asks to search China marketplaces for products to source or sell.
---

# `/taobao search` — Multi-Platform Trust-First Sourcing Skill (Taobao / Tmall / 1688 / Alibaba / AliExpress)

Trigger examples:
- `/taobao search มินิพีซี Ryzen AI 9 HX 370` *(ค้นหาข้ามแพลตฟอร์มตามความเหมาะสม หรือระบุแหล่งที่ต้องการ)*
- `/taobao search เคส aramid 600D iphone 16 pro --source=taobao,1688`
- `/taobao search jetson orin nano super --source=alibaba,aliexpress`
- `/taobao search oculink egpu dock ขายดีที่สุด --source=all --top=5`
- `/1688 search โคมไฟตั้งโต๊ะ CNC` / `/alibaba search mini pc ai` / `/aliexpress search telemetry screen`

Pipeline connection:
```
/taobao search <สินค้า>  ──▶  เทียบ 4 แพลตฟอร์ม + คัดร้านน่าเชื่อถือ  ──▶  คุณเลือก #N  ──▶  /tabao listing <URL>  ──▶  /casesini listing
```

---

## Hard Safety & Privacy Guardrails (Never Violate)
1. **Zero Anti-Bot / CAPTCHA Bypass — Antigravity Default Browser First, Selective Chrome Fallback:**
   - Never solve, automate, click through, or bypass CAPTCHAs, sliders (`slide to verify`), `punish`, or `FAIL_SYS_USER_VALIDATE` on Taobao, Tmall, 1688, Alibaba, or AliExpress.
   - **Step 1 — Always try Antigravity's built-in default browser first:**
     - Open and search all requested platforms on Antigravity's default browser.
     - If a platform prompts for a standard QR login / sign-in that works cleanly in the default browser, pause and let the user scan/sign in right inside the open default browser tab, then resume in that exact same tab.
   - **Step 2 — Selective Google Chrome fallback (ONLY for platform(s) that fail verification on the default browser):**
     - If a specific platform's verification (e.g., Alibaba's `slide to verify`) fails, loops, or cannot be completed on Antigravity's default browser:
       1. **STOP retrying** that specific platform on the default browser.
       2. **Open ONLY that failing platform's exact search URL(s) in real Google Chrome** (`Start-Process "chrome.exe" "<url>"` on Windows, or `open -a "Google Chrome" "<url>"` on macOS) AND display clickable links in chat for that platform.
       3. Tell the user in Thai:
          > *"เว็บ [ชื่อแพลตฟอร์ม] ไม่ผ่านการยืนยันตัวตนบนเบราว์เซอร์เริ่มต้นของ Antigravity ผมส่งและเปิดเฉพาะลิงก์ของ [ชื่อแพลตฟอร์ม] ไปที่ **Google Chrome** ให้แล้วครับ ส่วนแพลตฟอร์มอื่นที่ผ่านบนเบราว์เซอร์เริ่มต้นจะจัดอันดับแสดงผลตามปกติ"*
       4. Still complete scoring and output tables for every other platform that succeeded in Antigravity's default browser.
2. **Zero Fabricated Listings:** Every product title, CNY/USD price, MOQ, sales count, store name, trust badge, product URL, and shop URL MUST come strictly from verified live responses. Display `—` for any unavailable field.
3. **Internal Sourcing Only:** Marketplace URLs, shop links, MOQs, and CNY/USD source prices are strictly for owner sourcing decisions and backend linking — NEVER expose them on public storefront pages, `/llms.txt`, `/feed/products.xml`, or customer messages.

---

## Stage 1 — Parse Intent, Platform Scope & Dual-Language Keywords

1. **Parse Command Options:**
   - **Query:** Product name / chip / category (TH, EN, or ZH).
   - **Platforms (`--source`):**
     - Default: `taobao,1688,alibaba,aliexpress` (or focus on the subset explicitly named by the user, e.g., `--source=taobao,1688` for China domestic pricing or `--source=alibaba,aliexpress` for English/wholesale/global shipping).
     - Note: If one platform hits an unauthenticated login wall and the user chooses to skip it, clearly report which platforms succeeded and which were skipped.
   - **Sort mode(s):** Default = **all 3 rankings** (`sales`, `price`, `new`), or filter to one if requested (`ขายดีที่สุด` / `ราคาถูกที่สุด` / `ออกใหม่ล่าสุด`).
   - **Result Count (`--top`):** Default **Top 5 per category**, **adaptive to quality** — never pad a Top 5 list with low-trust/irrelevant/bait items just to reach 5; if only 3–4 genuinely qualified listings exist, show those 3–4 cleanly (and if user requests `--top=10`, expand up to 10).
   - **Optional Filters:** `--tmall-only`, `--verified-only` (only top-tier trusted stores across all 4 platforms), `--min-price=<num>`, `--max-price=<num>`, `--category=<mini-pc|edge-ai|local-ai|ai-companions|ai-robotics|gadgets|phone-cases|accessories>`.

2. **Generate Dual-Language Search Keywords Automatically:**
   - **Chinese Query (`ZH`) for Taobao / Tmall / 1688:** native merchant wording + exact model/chip identifiers (e.g., `迷你主机 Ryzen AI 9 HX370`, `芳纶纤维 600D 凯夫拉 手机壳 iPhone16Pro`, `OCuLink 显卡坞 CNC`).
   - **English Query (`EN`) for Alibaba / AliExpress:** clean export/manufacturer keywords (e.g., `Ryzen AI 9 HX 370 mini PC OCuLink`, `600D aramid fiber MagSafe case iPhone 16 Pro`, `OCuLink 64Gbps eGPU dock CNC`).
   - Always print both the ZH and EN queries used in the summary header.

---

## Stage 2 — Safe Live Multi-Platform Fetch (API-First, Same-Tab Browser)

For each active platform, reuse an already-authenticated browser session where available, intercept structured search JSON first before falling back to validated visible DOM, and pause cleanly on any login/QR gate:

| Platform | Query Lang | Currency | Search Entry & Sort Parameters |
|---|---|---|---|
| **Taobao / Tmall** | `ZH` | `CNY` | `https://s.taobao.com/search?q=<ZH>` (`sort=sale-desc`, `sort=price-asc`, `sort=date-desc`; `&tab=mall` for Tmall) |
| **1688** | `ZH` | `CNY` | `https://s.1688.com/selloffer/offer_search.htm?keywords=<ZH>` (Sort: `成交额/销量` Best Sellers, `价格从低到高` Lowest Price, `最新` Newest; prioritize `实力商家` / `超级工厂`) |
| **Alibaba** | `EN` | `USD` | `https://www.alibaba.com/trade/search?SearchText=<EN>` (Filters: `Verified Supplier`, `Trade Assurance`; Sort: Best Match/Most Popular, Price Low→High, Newest) |
| **AliExpress** | `EN` | `USD` | `https://www.aliexpress.com/w/wholesale-<EN-slug>.html` (`sortType=total_tranpro_desc` Orders/Sales, `price_asc` Lowest Price, `create_desc` Newest; prioritize `Choice` / `Official Store`) |

### Structured Fields to Extract Per Candidate
- `platform`: `taobao | tmall | 1688 | alibaba | aliexpress`
- `item_id`, `title_orig` (`title_zh` / `title_en`), `product_url` (canonical item URL)
- `price` (numeric) + `currency` (`CNY | USD`)
- `moq` (integer, default `1`; important for `1688` & `alibaba`) + `tier_summary` (e.g. `10+ pcs: ¥4,100` when shown)
- `sales_text` & `sales_count` (numeric)
- `shop_name`, `shop_url`
- Platform trust attributes (whatever is genuinely visible on the page):
  - **Taobao/Tmall:** `is_tmall`, `is_flagship`, `shop_level` (`tmall_flagship|tmall|gold_crown|blue_crown|diamond|heart`), `shop_level_count` (1–5), `dsr_desc`, `dsr_service`, `dsr_logistics`, `repeat_buyer_text`
  - **1688:** `is_super_factory` (`超级工厂`), `is_power_merchant` (`实力商家`), `years_active` (`诚信通 X年`), `repeat_rate_pct` (`回头率 %`)
  - **Alibaba:** `is_verified_supplier` (`Verified Supplier` / `Verified PRO`), `trade_assurance`, `years_active`, `rating` (0–5.0)
  - **AliExpress:** `is_official_store` (`Official Store` / `Brand+`), `is_choice` (`Choice`), `rating` (0–5.0), `positive_feedback_pct` (0–100)
- `is_new_arrival` (boolean), `source_sort` (`sales | price | new`)

---

## Stage 3 — Unified Trust Scoring, Anti-Bait Filter & Cross-Currency THB Landed Estimate

Run the deterministic multi-platform scorer script:
```bash
node .agents/skills/taobao-search/scripts/score-results.mjs \
  --input "<scratch>/search-raw.json" \
  --category "<category>" \
  --top 5
```
*(Optional flags: `--platforms taobao,tmall,1688,alibaba,aliexpress`, `--verified-only`, `--cny-rate 5.05`, `--usd-rate 35.5`, `--margin-pct 28`, `--min-price`, `--max-price`. If CASESINI MCP is connected, pull live `cny_to_thb` / `usd_to_thb` via `pricing_get_fx_rules` first.)*

### Platform-Specific Trust Tier Priority (Built into `score-results.mjs`)
- **Taobao / Tmall:** 🥇 `Tmall Official Flagship` (100) → 🥇 `Tmall` (88) → 🥈 `Gold Crown 金冠` (82–90) → 🥈 `Blue Crown 皇冠` (70–78) → 🥉 `Diamond 钻 3–5` (55–61) → ⚠️ `Heart 心` (16–24, flagged)
- **1688:** 🥇 `超级工厂 Super Factory` (98) → 🥇 `实力商家 Power Merchant` (90) → 🥈 `诚信通 ≥ 3 ปี + 回头率สูง` (72–84) → 🥉 `ร้าน 1688 ทั่วไป` (50) → ⚠️ `ร้านใหม่ < 1 ปี` (30, flagged)
- **Alibaba:** 🥇 `Verified Supplier + Trade Assurance` (96) → 🥈 `Gold Supplier + Trade Assurance` (82) → 🥉 `Trade Assurance` (68) → ⚠️ `Unverified Supplier` (32, flagged)
- **AliExpress:** 🥇 `Official Store / Brand+` (94) → 🥈 `AliExpress Choice / Top Brand` (82) → 🥉 `High Feedback ≥ 96%` (68) → ⚠️ `Low Feedback / Unrated` (30, flagged)

### Anti-Bait Filter (Applied Across All Platforms)
- Excludes Chinese & English bait/deposit/filler titles: `定金`, `订金`, `预付款`, `补差价`, `邮费`, `运费`, `专拍`, `赠品`, `空盒`, `deposit only`, `shipping fee link`, `vip link`, `extra fee`, `difference link`, `price difference`.
- Normalizes every price into **THB landed cost basis** before computing the median price floor (`35%` of median) so a `¥19` dust filter or `$1` fee link never pollutes either Best Sellers or Lowest Price — even when comparing CNY (Taobao/1688) and USD (Alibaba/AliExpress) side by side!

---

## Stage 4 — Present Ranked Results in Thai + 1-Click Handoff

Present a crisp, scannable Thai sourcing report:
1. **Search Summary:** คำค้นภาษาจีน (`ZH` สำหรับ Taobao/Tmall/1688) + คำค้นภาษาอังกฤษ (`EN` สำหรับ Alibaba/AliExpress), แพลตฟอร์มที่ค้นหาได้, อัตราแลกเปลี่ยนที่ใช้ (`1 CNY ≈ X.XX THB`, `1 USD ≈ X.XX THB`).
2. **Three Ranked Tables (Default Top 5 per category, adapted cleanly if fewer high-trust items exist):**
   - **🏆 อันดับขายดีที่สุด (Best Sellers — คัดร้านยอดนิยม/ดาวสูงก่อน)**
   - **💰 อันดับราคาถูกที่สุด (Lowest Price — เทียบข้ามแพลตฟอร์มหลังกรองราคาหลอก/มัดจำ)**
   - **🆕 อันดับสินค้าออกใหม่ล่าสุด (Newest Arrivals)**

Each table row includes:
| # | แพลตฟอร์ม | สินค้า (สรุปไทย + ชื่อเดิม) | ราคาต้นทาง (CNY/USD) & MOQ | ราคาขายไทยประมาณ (THB) | ยอดขาย | ร้านค้า & ระดับความน่าเชื่อถือ | ลิงก์สินค้า & ลิงก์ร้าน |
|---|---|---|---|---|---|---|---|

3. **Sourcing Strategy Summary (2–3 bullets):**
   - **คุ้มสุดสำหรับพรีออเดอร์รายชิ้น (MOQ 1):** แนะนำตัวเลือกที่ดีที่สุดจาก Taobao/Tmall หรือ AliExpress
   - **คุ้มสุดสำหรับสั่งจำนวน/ราคาส่ง (MOQ สูงกว่า):** แนะนำโรงงาน/ผู้ผลิตจาก 1688 หรือ Alibaba (พร้อมระบุ MOQ)
4. **1-Click Next Action Prompt:**
   > *"พิมพ์หมายเลขที่ต้องการนำมาลงขาย เช่น **`ลงขาย #1`** หรือ **`/tabao listing <URL>`** เพื่อดึงสเปกละเอียด, แปลรูปภาษาอังกฤษ, ทำ SEO 2 ภาษา และสร้าง Draft บน `casesini.com` ต่อทันทีครับ"*
