import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { assertNoInternalLeak } from "@/lib/content/crypto";

export const dynamic = "force-dynamic";

const patchJobSchema = z.object({
  action: z.enum(["retry", "cancel"]).optional(),
  status: z.enum(["draft", "scheduled", "cancelled"]).optional(),
  post_format: z.enum(["photo", "link"]).optional(),
  sync_with_article: z.boolean().optional(),
  caption: z.string().min(1).max(4000).optional(),
  scheduled_at: z.string().datetime().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const raw = await request.json();
    const parsed = patchJobSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.caption) assertNoInternalLeak(d.caption);

    const db = await ensureDbReady();
    const now = new Date();
    const updates: Partial<typeof schema.socialPublishJobs.$inferInsert> = {
      updated_at: now,
    };

    if (d.action === "retry") {
      updates.status = "scheduled";
      updates.attempt_count = 0;
      updates.last_error = null;
      updates.scheduled_at = d.scheduled_at ? new Date(d.scheduled_at) : now;
    } else if (d.action === "cancel") {
      updates.status = "cancelled";
    } else {
      if (d.status !== undefined) updates.status = d.status;
      if (d.post_format !== undefined) updates.post_format = d.post_format;
      if (d.sync_with_article !== undefined)
        updates.sync_with_article = d.sync_with_article;
      if (d.caption !== undefined) updates.caption = d.caption;
      if (d.scheduled_at !== undefined)
        updates.scheduled_at = d.scheduled_at ? new Date(d.scheduled_at) : null;
    }

    const [updated] = await db
      .update(schema.socialPublishJobs)
      .set(updates)
      .where(eq(schema.socialPublishJobs.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    return NextResponse.json({ job: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update job" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const db = await ensureDbReady();
  const [deleted] = await db
    .delete(schema.socialPublishJobs)
    .where(eq(schema.socialPublishJobs.id, id))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id: deleted.id });
}
