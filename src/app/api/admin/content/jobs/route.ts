import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { upsertSocialJobForArticle } from "@/lib/content/scheduler";

export const dynamic = "force-dynamic";

const upsertJobSchema = z.object({
  article_id: z.string().min(1),
  platform: z.enum(["facebook_page", "webhook", "line_oa"]),
  post_format: z.enum(["photo", "link"]).default("photo"),
  sync_with_article: z.boolean().default(true),
  status: z.enum(["draft", "scheduled", "cancelled"]).default("scheduled"),
  caption: z.string().min(1).max(4000),
  link_url: z.string().url().nullable().optional(),
  image_url: z.string().max(500).nullable().optional(),
  scheduled_at: z.string().datetime().nullable().optional(),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const articleId = searchParams.get("article_id")?.trim();

  const db = await ensureDbReady();
  const jobs = await db
    .select()
    .from(schema.socialPublishJobs)
    .where(
      articleId ? eq(schema.socialPublishJobs.article_id, articleId) : undefined
    )
    .orderBy(desc(schema.socialPublishJobs.updated_at));

  return NextResponse.json({ jobs });
}

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const raw = await request.json();
    const parsed = upsertJobSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const job = await upsertSocialJobForArticle({
      articleId: d.article_id,
      platform: d.platform,
      post_format: d.post_format,
      sync_with_article: d.sync_with_article,
      status: d.status,
      caption: d.caption,
      link_url: d.link_url,
      image_url: d.image_url,
      scheduled_at: d.scheduled_at ? new Date(d.scheduled_at) : null,
    });
    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save job" },
      { status: 400 }
    );
  }
}
