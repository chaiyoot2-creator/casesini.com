import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/auth";
import {
  saveMediaFromBase64,
  saveMediaFromUrl,
  type AllowedMediaMime,
} from "@/mcp/media";

export const dynamic = "force-dynamic";

const remoteUploadSchema = z.object({
  url: z.string().url(),
  filename_hint: z.string().max(120).optional(),
});

const ALLOWED_MIMES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
]);

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const filenameHintRaw = formData.get("filename_hint");
      const filenameHint =
        typeof filenameHintRaw === "string" && filenameHintRaw.trim()
          ? filenameHintRaw.trim()
          : undefined;

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "File field is required" },
          { status: 400 }
        );
      }

      const arrayBuf = await file.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString("base64");
      const mimeCandidate = file.type?.split(";")[0].trim().toLowerCase();
      const expectedMime = ALLOWED_MIMES.has(mimeCandidate)
        ? (mimeCandidate as AllowedMediaMime)
        : undefined;

      const baseHint =
        filenameHint ||
        file.name.replace(/\.[^.]+$/, "").trim() ||
        "product-media";

      const saved = await saveMediaFromBase64(base64, baseHint, expectedMime);
      return NextResponse.json(saved, { status: 201 });
    }

    const raw = await request.json();
    const parsed = remoteUploadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid upload request",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const saved = await saveMediaFromUrl(
      parsed.data.url,
      parsed.data.filename_hint
    );
    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to upload media file",
      },
      { status: 400 }
    );
  }
}
