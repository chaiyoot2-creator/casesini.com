#!/usr/bin/env node
/**
 * CASESINI Web-Ready Product Image Optimizer & SEO Renamer
 *
 * Converts raw/localized images into website-optimal WebP files with clean
 * SEO filenames (<slug>-01-hero.webp, <slug>-02-specs-en.webp, etc.), strips
 * EXIF metadata, enforces target dimensions & max file size (default 250 KB),
 * and emits a JSON audit report to stdout.
 *
 * Usage:
 *   node optimize-media.mjs --input <dir-or-file> --output <dir> --slug <seo-slug> \
 *     [--ratio 4:3|1:1|contain] [--width 1200] [--quality 84] [--max-kb 250] \
 *     [--labels "hero,angles,specs-en,ports-en,box-contents"]
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);

function parseArgs(argv) {
  const args = {
    input: "",
    output: "",
    slug: "product",
    ratio: "4:3",
    width: 1200,
    quality: 84,
    maxKb: 250,
    labels: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === "--input" && v) {
      args.input = v;
      i++;
    } else if (k === "--output" && v) {
      args.output = v;
      i++;
    } else if (k === "--slug" && v) {
      args.slug = v;
      i++;
    } else if (k === "--ratio" && v) {
      args.ratio = v;
      i++;
    } else if (k === "--width" && v) {
      args.width = Math.max(400, Math.min(2400, Number.parseInt(v, 10) || 1200));
      i++;
    } else if (k === "--quality" && v) {
      args.quality = Math.max(50, Math.min(95, Number.parseInt(v, 10) || 84));
      i++;
    } else if (k === "--max-kb" && v) {
      args.maxKb = Math.max(50, Number.parseInt(v, 10) || 250);
      i++;
    } else if (k === "--labels" && v) {
      args.labels = v.split(",").map((s) => sanitizeSlug(s)).filter(Boolean);
      i++;
    }
  }
  args.slug = sanitizeSlug(args.slug) || "product";
  return args;
}

function sanitizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

function targetDimensions(width, ratio) {
  if (ratio === "1:1") return { width, height: width };
  if (ratio === "16:9") return { width, height: Math.round((width * 9) / 16) };
  if (ratio === "contain") return { width, height: width };
  // Default 4:3 (matches CASESINI ProductCard & PDP gallery)
  return { width, height: Math.round((width * 3) / 4) };
}

async function listInputs(inputPath) {
  const stat = await fs.stat(inputPath);
  if (stat.isFile()) return [inputPath];
  const entries = await fs.readdir(inputPath, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(inputPath, e.name))
    .sort((a, b) => a.localeCompare(b));
}

async function optimizeOne(filePath, outDir, seoBase, dims, startQuality, maxBytes, ratio) {
  const fitMode = ratio === "contain" ? "inside" : "contain";
  let quality = startQuality;
  let outputBuffer;
  let info;

  while (quality >= 52) {
    const pipeline = sharp(filePath)
      .rotate() // auto-orient before stripping EXIF
      .resize({
        width: dims.width,
        height: dims.height,
        fit: fitMode,
        withoutEnlargement: false,
        background: { r: 246, g: 247, b: 249, alpha: 1 }, // Precision Lab Daylight subtle matte
      });

    if (ratio !== "contain") {
      pipeline.flatten({ background: { r: 246, g: 247, b: 249 } });
    }

    const res = await pipeline
      .webp({ quality, effort: 5 })
      .toBuffer({ resolveWithObject: true });

    outputBuffer = res.data;
    info = res.info;
    if (outputBuffer.byteLength <= maxBytes || quality <= 55) break;
    quality -= 7;
  }

  const seoFilename = `${seoBase}.webp`;
  const targetPath = path.join(outDir, seoFilename);
  await fs.writeFile(targetPath, outputBuffer);

  return {
    source_file: path.basename(filePath),
    seo_filename: seoFilename,
    output_path: targetPath,
    format: "webp",
    width: info.width,
    height: info.height,
    size_bytes: outputBuffer.byteLength,
    size_kb: Math.round((outputBuffer.byteLength / 1024) * 10) / 10,
    quality_used: quality,
    within_budget: outputBuffer.byteLength <= maxBytes,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.output) {
    console.error(
      "Usage: node optimize-media.mjs --input <file-or-dir> --output <dir> --slug <seo-slug>"
    );
    process.exit(1);
  }

  const inputs = await listInputs(args.input);
  if (inputs.length === 0) {
    console.error("No supported image files found in:", args.input);
    process.exit(1);
  }

  await fs.mkdir(args.output, { recursive: true });
  const dims = targetDimensions(args.width, args.ratio);
  const maxBytes = args.maxKb * 1024;
  const results = [];

  for (let i = 0; i < inputs.length; i++) {
    const seq = String(i + 1).padStart(2, "0");
    const defaultLabel = i === 0 ? "hero" : `detail-${seq}`;
    const label = args.labels[i] || defaultLabel;
    const seoBase = `${args.slug}-${seq}-${label}`;
    const item = await optimizeOne(
      inputs[i],
      args.output,
      seoBase,
      dims,
      args.quality,
      maxBytes,
      args.ratio
    );
    results.push(item);
  }

  console.log(
    JSON.stringify(
      {
        slug: args.slug,
        ratio: args.ratio,
        target_dimensions: dims,
        max_kb: args.maxKb,
        count: results.length,
        files: results,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("[optimize-media] error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
