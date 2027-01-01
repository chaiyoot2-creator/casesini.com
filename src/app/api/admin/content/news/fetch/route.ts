import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/auth";
import { fetchNewsFromSources } from "@/lib/content/rss";

export const dynamic = "force-dynamic";

const fetchBodySchema = z
  .object({
    category: z
      .enum([
        "mini-pc",
        "edge-ai",
        "local-ai",
        "lab-outlet",
        "ai-companions",
        "ai-robotics",
        "gadgets",
        "phone-cases",
        "accessories",
      ])
      .optional(),
    source_id: z.string().optional(),
    max_per_source: z.number().int().min(1).max(25).optional(),
  })
  .optional();

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown = undefined;
  try {
    const text = await request.text();
    if (text.trim()) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = fetchBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const result = await fetchNewsFromSources({
    category: parsed.data?.category,
    sourceId: parsed.data?.source_id,
    maxPerSource: parsed.data?.max_per_source,
  });

  return NextResponse.json(result);
}
