import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getUploadDir } from "@/lib/env";
import {
  detectMediaMimeFromMagicBytes,
  EXT_TO_MIME,
  resolveSafeMediaPath,
  type AllowedMediaMime,
} from "@/mcp/media";

export const dynamic = "force-dynamic";

interface VerifiedMediaFile {
  realFile: string;
  size: number;
  mime: AllowedMediaMime;
}

type ResolveMediaResult =
  | { ok: true; file: VerifiedMediaFile }
  | { ok: false; response: Response };

async function resolveVerifiedMediaFile(
  request: Request,
  segments: string[]
): Promise<ResolveMediaResult> {
  // Block raw URL-encoded traversal attempts before segment decoding
  try {
    const rawPathname = new URL(request.url).pathname;
    if (
      rawPathname.includes("..") ||
      /%2e%2e/i.test(rawPathname) ||
      /%2f/i.test(rawPathname) ||
      /%5c/i.test(rawPathname) ||
      rawPathname.includes("\\")
    ) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Invalid media path" }, { status: 400 }),
      };
    }
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid request URL" }, { status: 400 }),
    };
  }

  const safePath = resolveSafeMediaPath(segments);
  if (!safePath) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden media path" }, { status: 403 }),
    };
  }

  try {
    const lstat = await fs.lstat(safePath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Media file not found" }, { status: 404 }),
      };
    }
    const realBase = await fs.realpath(path.resolve(getUploadDir()));
    const realFile = await fs.realpath(safePath);
    const rel = path.relative(realBase, realFile);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Forbidden media path" }, { status: 403 }),
      };
    }

    // Sniff only the first 64 bytes instead of buffering the entire file into RAM
    const headerBuf = Buffer.alloc(64);
    const handle = await fs.open(realFile, "r");
    let bytesRead = 0;
    try {
      const readRes = await handle.read(headerBuf, 0, 64, 0);
      bytesRead = readRes.bytesRead;
    } finally {
      await handle.close();
    }

    const ext = path.extname(safePath).toLowerCase();
    const mime =
      detectMediaMimeFromMagicBytes(headerBuf.subarray(0, bytesRead)) ??
      EXT_TO_MIME[ext];

    if (!mime) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Unsupported media type" }, { status: 415 }),
      };
    }

    return { ok: true, file: { realFile, size: lstat.size, mime } };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return {
        ok: false,
        response: NextResponse.json({ error: "Media file not found" }, { status: 404 }),
      };
    }
    return {
      ok: false,
      response: NextResponse.json({ error: "Failed to read media file" }, { status: 500 }),
    };
  }
}

function parseSingleByteRange(
  rangeHeader: string,
  fileSize: number
): { start: number; end: number } | null {
  if (fileSize <= 0) return null;
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    // Suffix range: bytes=-N
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, fileSize - suffixLength);
    return { start, end: fileSize - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) {
    return null;
  }

  if (!rawEnd) {
    return { start, end: fileSize - 1 };
  }

  const parsedEnd = Number.parseInt(rawEnd, 10);
  if (!Number.isSafeInteger(parsedEnd) || parsedEnd < start) {
    return null;
  }

  return { start, end: Math.min(parsedEnd, fileSize - 1) };
}

function baseMediaHeaders(file: VerifiedMediaFile): Record<string, string> {
  return {
    "Content-Type": file.mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: segments } = await context.params;
  const resolved = await resolveVerifiedMediaFile(request, segments);
  if (!resolved.ok) return resolved.response;

  return new Response(null, {
    status: 200,
    headers: {
      ...baseMediaHeaders(resolved.file),
      "Content-Length": String(resolved.file.size),
    },
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path: segments } = await context.params;
  const resolved = await resolveVerifiedMediaFile(request, segments);
  if (!resolved.ok) return resolved.response;

  const { realFile, size } = resolved.file;
  const rangeHeader = request.headers.get("range");

  if (rangeHeader) {
    const parsed = parseSingleByteRange(rangeHeader, size);
    if (!parsed) {
      return new Response(null, {
        status: 416,
        headers: {
          ...baseMediaHeaders(resolved.file),
          "Content-Range": `bytes */${size}`,
        },
      });
    }

    const { start, end } = parsed;
    const chunkSize = end - start + 1;
    const stream = Readable.toWeb(
      fsSync.createReadStream(realFile, { start, end })
    ) as ReadableStream;

    return new Response(stream, {
      status: 206,
      headers: {
        ...baseMediaHeaders(resolved.file),
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(chunkSize),
      },
    });
  }

  const stream = Readable.toWeb(
    fsSync.createReadStream(realFile)
  ) as ReadableStream;

  return new Response(stream, {
    status: 200,
    headers: {
      ...baseMediaHeaders(resolved.file),
      "Content-Length": String(size),
    },
  });
}
