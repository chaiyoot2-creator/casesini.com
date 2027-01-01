import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { assertSafeExternalUrl } from "@/lib/content/crypto";

export const dynamic = "force-dynamic";

const patchSourceSchema = z.object({
  name: z.string().min(2).max(120).optional(),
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
  feed_url: z.string().url().optional(),
  is_enabled: z.boolean().optional(),
  trust_tier: z.enum(["tier1", "tier2"]).optional(),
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
    const parsed = patchSourceSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const updates: Partial<typeof schema.newsSources.$inferInsert> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.category !== undefined) updates.category = parsed.data.category;
    if (parsed.data.is_enabled !== undefined) updates.is_enabled = parsed.data.is_enabled;
    if (parsed.data.trust_tier !== undefined) updates.trust_tier = parsed.data.trust_tier;
    if (parsed.data.feed_url !== undefined) {
      const safe = assertSafeExternalUrl(parsed.data.feed_url);
      updates.feed_url = safe.toString();
      updates.site_url = safe.origin;
    }

    const db = await ensureDbReady();
    const [updated] = await db
      .update(schema.newsSources)
      .set(updates)
      .where(eq(schema.newsSources.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Source not found" }, { status: 404 });
    }
    return NextResponse.json({ source: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update source" },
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
    .delete(schema.newsSources)
    .where(eq(schema.newsSources.id, id))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Source not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id: deleted.id });
}
