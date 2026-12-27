import { NextResponse } from "next/server";
import { getIndexNowKey } from "@/lib/seo/indexnow";

export const dynamic = "force-dynamic";

/**
 * Serves the IndexNow verification key at `/indexnow-key.txt` when configured
 * via INDEXNOW_API_KEY in `.env`.
 */
export async function GET() {
  const key = getIndexNowKey();
  if (!key) {
    return new NextResponse("IndexNow key not configured", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new NextResponse(key, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
