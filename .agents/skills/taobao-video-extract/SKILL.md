---
name: taobao-video-extract
description: Detect, download, verify, localize cover posters, and upload Taobao/Tmall/1688/Alibaba product demo videos (.mp4/.webm) for CASESINI product detail pages. Use whenever a marketplace product link includes a product video during listing creation or when the user asks to import/replace a product video and cover image.
---

# Taobao / Marketplace Video Extract & Cover Localizer

Handles product demonstration videos found on **Taobao, Tmall, 1688, or Alibaba** listings and prepares them cleanly for **CASESINI** (`products.video_url` on PDP gallery).

## When to use

- Automatically invoked by **`tabao-listing`** in Stage 4 whenever a product page exposes a video (`itemVideo`, `<video src=...>`, `cloud.video.taobao.com`, `.mp4`, `.m3u8`).
- Directly when the user asks to extract, download, replace the thumbnail/cover, or attach a product video to a listing.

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

- **Case A — Direct `.mp4` or `.webm` URL (preferred):**
  1. Download via the authenticated browser context (or MCP `media_upload_from_url` if publicly reachable without IP block).
  2. Verify valid magic bytes (`ftyp` for MP4 or `1A 45 DF A3` for WebM) and file size **`≤ 25 MB`**.
  3. If `> 25 MB`, report the file size and recommend trimming or re-encoding to 720p H.264 MP4 before upload (e.g. `ffmpeg -i input.mp4 -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 28 -preset medium -an output.mp4` if `ffmpeg` is installed on the machine; never assume it is installed).
- **Case B — HLS `.m3u8` or Protected/No Direct Download:**
  - Report honestly in the review summary: `"Video detected (HLS/protected stream) — manual upload or optional MP4 file requested"` and include the detected poster/cover URL. Do **not** fabricate or attach a broken video link.

## Step 4 — Upload to CASESINI MCP & Attach

1. Upload validated video with SEO filename hint `<seo-slug>-demo.mp4` via **`media_upload_from_url`** or **`media_upload_base64`** (supports up to **25 MB** for `video/mp4` and `video/webm`).
2. Save the returned `/api/media/products/<seo-slug>-demo-<hash>.mp4` URL.
3. Pass `video_url` into **`catalog_create_draft_product`** (or **`catalog_update_product`**). The CASESINI PDP automatically displays a **VIDEO** thumbnail toggle in the product gallery.

## Important Honest Caveat

This skill localizes the **video cover/poster image** and extracts/uploads the **product video**. If the video itself contains baked-in Chinese voiceover or hard-subtitled frames, note that clearly in the Stage 7 Review Package (e.g. `"Video has embedded Chinese text/audio — consider muting or replacing with EN promo clip"`) so the user can decide whether to keep, mute, or replace it during review.
