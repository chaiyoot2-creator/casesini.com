import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUploadDir } from "@/lib/env";
import {
  detectMediaMimeFromMagicBytes,
  EXT_TO_MIME,
  resolveSafeMediaPath,
} from "@/mcp/media";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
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
      return NextResponse.json({ error: "Invalid media path" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid request URL" }, { status: 400 });
  }

  const { path: segments } = await context.params;
  const safePath = resolveSafeMediaPath(segments);
  if (!safePath) {
    return NextResponse.json({ error: "Forbidden media path" }, { status: 403 });
  }

  try {
    const lstat = await fs.lstat(safePath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      return NextResponse.json({ error: "Media file not found" }, { status: 404 });
    }
    const realBase = await fs.realpath(path.resolve(getUploadDir()));
    const realFile = await fs.realpath(safePath);
    const rel = path.relative(realBase, realFile);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      return NextResponse.json({ error: "Forbidden media path" }, { status: 403 });
    }

    const bytes = await fs.readFile(realFile);
    const ext = path.extname(safePath).toLowerCase();
    const mime = detectMediaMimeFromMagicBytes(bytes) ?? EXT_TO_MIME[ext];

    if (!mime) {
      return NextResponse.json({ error: "Unsupported media type" }, { status: 415 });
    }

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.byteLength),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return NextResponse.json({ error: "Media file not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Failed to read media file" }, { status: 500 });
  }
}
