import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const patchNewsSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["new", "drafted", "dismissed"]),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category")?.trim();
  const status = searchParams.get("status")?.trim();
  const limitRaw = Number.parseInt(searchParams.get("limit") ?? "40", 10);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(limitRaw, 1), 100)
    : 40;

  const db = await ensureDbReady();
  const conditions = [];
  if (category && category !== "all") {
    conditions.push(
      eq(schema.newsItems.category, category as schema.ProductCategory)
    );
  }
  if (status && status !== "all") {
    conditions.push(
      eq(schema.newsItems.status, status as schema.NewsItemStatus)
    );
  }

  const items = await db
    .select()
    .from(schema.newsItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.newsItems.published_at), desc(schema.newsItems.fetched_at))
    .limit(limit);

  return NextResponse.json({ items });
}

export async function PATCH(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = await request.json();
  const parsed = patchNewsSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const db = await ensureDbReady();
  const [updated] = await db
    .update(schema.newsItems)
    .set({ status: parsed.data.status })
    .where(eq(schema.newsItems.id, parsed.data.id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "News item not found" }, { status: 404 });
  }
  return NextResponse.json({ item: updated });
}
