---
name: taobao-video-extract
description: Detect, download, verify, localize cover posters, generate bilingual Thai/English WebVTT subtitles (.vtt), and upload Taobao/Tmall/1688/Alibaba product demo videos (.mp4/.webm) for CASESINI product detail pages. Use whenever a marketplace product link includes a product video during listing creation or when the user asks to import/replace a product video, subtitles, or cover image.
---

# Taobao / Marketplace Video Extract, Bilingual Subtitles & Cover Localizer

Handles product demonstration videos found on **Taobao, Tmall, 1688, or Alibaba** listings and prepares them cleanly for **CASESINI** (`products.video_url` + `products.video_subtitles` on PDP gallery).

## When to use

- Automatically invoked by **`tabao-listing`** in Stage 4 whenever a product page exposes a video (`itemVideo`, `<video src=...>`, `cloud.video.taobao.com`, `.mp4`, `.m3u8`).
- Directly when the user asks to extract, download, generate bilingual **Thai (`th`) & English (`en`) subtitles**, replace the thumbnail/cover, or attach a product video to a listing.

## Step 1 — Detect Video Source & Format

Inspect the authenticated page's JSON/network response (`mtop` / `itemVideo` / `videoInfo` / `<video>` element) for:
- `video_url` (prefer direct `.mp4` or `.webm` over `.m3u8` HLS)
- `poster_url` / `cover_url` (the video thumbnail/cover image)
- `duration_sec` (if reported)

> **Privacy & Anti-Bot Rule:** Never bypass DRM, encrypted streams, or anti-bot gates. Use only the user's already-authenticated browser session or direct public video URLs returned by the listing page.

## Step 2 — Localize the Video Cover / Poster Image

If `poster_url` exists:
1. Download the cover image to the staging folder.
2. Hand it to **`taobao-image-localize`** with `--labels "video-cover-en"` so any Chinese title/overlay text on the video thumbnail is replaced with clean English (or promo badges removed) and optimized to WebP (`<seo-slug>-video-cover-en.webp`, `1200×900`, `≤ 250 KB`).
3. Keep the localized cover ready to upload alongside gallery images.

## Step 3 — Download & Validate Video (Max 25 MB)

- **Case A — Direct `.mp4` or `.webm` URL (preferred — MANDATORY to attach whenever available):**
  1. Download via `curl -L -H "Referer: https://detail.1688.com/"` (or `https://item.taobao.com/` / `https://www.alibaba.com/` matching the source platform — required for `cloud.video.taobao.com`!) or authenticated browser context / MCP `media_upload_from_url`.
  2. Verify valid magic bytes (`ftyp` for MP4 or `1A 45 DF A3` for WebM) and file size **`≤ 25 MB`**.
  3. If `> 25 MB`, report the file size and re-encode to 720p H.264 MP4 (`≤ 20 MB`) if `ffmpeg` is installed (`ffmpeg -i input.mp4 -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 28 -preset medium -movflags +faststart output.mp4`; never assume `ffmpeg` is installed).
- **Case B — HLS `.m3u8` or Protected/HTTP 490 Stream:**
  - Report honestly in the review summary: `"Video detected (HLS/protected stream) — manual upload or optional MP4 file requested"` and include the detected poster/cover URL. Do **not** fabricate or attach a broken video link.

## Step 4 — Generate Bilingual Subtitles (Thai `th` + English `en` WebVTT `.vtt`) — MANDATORY

Whenever a validated `.mp4`/`.webm` video is ready to attach to a listing, generate **symmetric bilingual WebVTT subtitle tracks** so customers can switch between **ไทย (TH)**, **English (EN)**, or **ปิด (Off)** directly on the CASESINI product page:

1. **Inspect Video Content & Timing:**
   - Call `read_file` on the downloaded `.mp4`/`.webm` with `VideoOptions` (`ContentLayers: ["frames", "transcript"]` or `["frames", "audio"]`, `FPS: 0.5`) to inspect both spoken audio and on-screen Chinese feature callouts with exact timestamps.
2. **Author Paired `.vtt` Files (UTF-8, valid `WEBVTT` header):**
   - **Thai track:** `<seo-slug>-sub-th.vtt` — natural, concise Thai cues (1–2 lines per cue, synced to scenes/speech).
   - **English track:** `<seo-slug>-sub-en.vtt` — symmetric, crisp English cues matching the exact timestamps of the Thai track.
   - **Factual Accuracy Rule:** Every spec, port, wattage, dimension, or feature mentioned in subtitles MUST match verified product specs from the video or listing — never fabricate claims.
   - Example format:
     ```vtt
     WEBVTT

     00:00:00.000 --> 00:00:04.500
     ACEMAGIC W1 มินิพีซีขนาดกะทัดรัด 0.68 ลิตร ขับเคลื่อนด้วย AMD Ryzen 3 5400U
     ```
3. **Host Subtitle Tracks:**
   - Save under `public/videos/products/<short-slug>/<seo-slug>-sub-th.vtt` and `<seo-slug>-sub-en.vtt` (or upload via MCP when supported), yielding public paths:
     ```json
     "video_subtitles": {
       "th": "/videos/products/<short-slug>/<seo-slug>-sub-th.vtt",
       "en": "/videos/products/<short-slug>/<seo-slug>-sub-en.vtt"
     }
     ```
   - **Strict Privacy Rule:** Never include supplier store names, Taobao/Tmall promo banners, or internal prices in subtitle text.

## Step 5 — Upload to CASESINI & Attach (MANDATORY — Never Ask User to Upload Manually)

1. Upload/stage the validated video with SEO filename `<seo-slug>-demo.mp4` and its paired `.vtt` subtitle tracks (`<seo-slug>-sub-th.vtt`, `<seo-slug>-sub-en.vtt`).
   - **Browser-Admin Fallback (MANDATORY):** When uploading a local `.mp4`/`.webm` via `media_upload_base64` is impractical (large binary without a shell `CASESINI_MCP_ADMIN_TOKEN`), automatically stage `<seo-slug>-demo.mp4` as a single-segment filename into `<Artifact Directory Path>/browser_sandbox/uploads/`, invoke a `browser` subagent (`setInputFiles` on `input[type="file"][accept*="video/mp4"]`) in `https://casesini.com/th/admin`, save the product, and verify `video_url` via `catalog_search_products`.
2. Pass both `video_url` and `video_subtitles: { th, en }` into **`catalog_create_draft_product`** (or **`catalog_update_product`**).
3. The CASESINI PDP automatically renders native `<track kind="subtitles">` elements (defaulting to the visitor's active locale `th` or `en`) plus a 1-click **คำบรรยาย / Subtitles: `ไทย` | `EN` | `ปิด`** toggle right below the video player.

## Important Honest Caveat

This skill localizes the **video cover/poster image**, generates **bilingual TH/EN `.vtt` subtitle tracks**, and attaches the **product video**. If the raw video also contains baked-in Chinese voiceover or hard-subtitled frames, note that clearly in the Stage 7 Review Package (alongside the generated TH/EN subtitle cue count and sample cues) so the user can decide whether to keep with TH/EN subtitles, mute, or replace it during review.
