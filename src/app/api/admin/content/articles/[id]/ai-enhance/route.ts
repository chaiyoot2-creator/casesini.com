import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/auth";
import { enhanceArticleWithGlobalGpt } from "@/lib/content/draft-generator";

export const dynamic = "force-dynamic";

const aiEnhanceSchema = z.object({
  instruction: z.string().max(600).optional(),
  model: z.string().max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const raw = await request.json().catch(() => ({}));
    const parsed = aiEnhanceSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const result = await enhanceArticleWithGlobalGpt(id, parsed.data);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to enhance article with GlobalGPT";
    return NextResponse.json(
      { error: message },
      { status: message.includes("not found") ? 404 : 400 }
    );
  }
}
