import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { buildCoverImagePrompt } from "@/lib/content/draft-generator";
import { generateGlobalGptCoverImage } from "@/lib/content/globalgpt";

export const dynamic = "force-dynamic";

const aiCoverSchema = z.object({
  prompt: z.string().max(1000).optional(),
  model: z.string().max(120).optional(),
  filename_hint: z.string().max(100).optional(),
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
    const parsed = aiCoverSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const db = await ensureDbReady();
    const [article] = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, id))
      .limit(1);

    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const effectivePrompt =
      parsed.data.prompt?.trim() || buildCoverImagePrompt(article);
    const filenameHint =
      parsed.data.filename_hint?.trim() || `${article.slug}-ai-cover`;

    const generated = await generateGlobalGptCoverImage({
      prompt: effectivePrompt,
      filenameHint,
      model: parsed.data.model,
      aspectRatio: "16:9",
    });

    const nextAltTh =
      article.cover_image_alt_th?.trim() || article.th_content.title;
    const nextAltEn =
      article.cover_image_alt_en?.trim() || article.en_content.title;
    const now = new Date();

    await db
      .update(schema.articles)
      .set({
        cover_image_url: generated.url,
        cover_image_alt_th: nextAltTh,
        cover_image_alt_en: nextAltEn,
        updated_at: now,
      })
      .where(eq(schema.articles.id, article.id));

    await db
      .update(schema.socialPublishJobs)
      .set({
        image_url: generated.url,
        updated_at: now,
      })
      .where(
        and(
          eq(schema.socialPublishJobs.article_id, article.id),
          ne(schema.socialPublishJobs.status, "published")
        )
      );

    return NextResponse.json({
      url: generated.url,
      width: generated.width,
      height: generated.height,
      model: generated.model,
      taskId: generated.taskId,
      cover_image_alt_th: nextAltTh,
      cover_image_alt_en: nextAltEn,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate cover image";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
