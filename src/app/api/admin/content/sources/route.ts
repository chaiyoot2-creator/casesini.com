import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { assertSafeExternalUrl } from "@/lib/content/crypto";

export const dynamic = "force-dynamic";

const createSourceSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.enum([
    "mini-pc",
    "edge-ai",
    "local-ai",
    "lab-outlet",
    "ai-companions",
    "ai-robotics",
    "gadgets",
    "phone-cases",
    "accessories",
  ]),
  feed_url: z.string().url(),
  site_url: z.string().url().optional(),
  trust_tier: z.enum(["tier1", "tier2"]).default("tier1"),
  is_enabled: z.boolean().default(true),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = await ensureDbReady();
  const sources = await db
    .select()
    .from(schema.newsSources)
    .orderBy(asc(schema.newsSources.category), asc(schema.newsSources.name));
  return NextResponse.json({ sources });
}

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const raw = await request.json();
    const parsed = createSourceSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const feedUrl = assertSafeExternalUrl(parsed.data.feed_url);
    const siteUrl = parsed.data.site_url
      ? assertSafeExternalUrl(parsed.data.site_url).origin
      : feedUrl.origin;

    const db = await ensureDbReady();
    const id = `src_${crypto.randomBytes(6).toString("hex")}`;
    const [created] = await db
      .insert(schema.newsSources)
      .values({
        id,
        name: parsed.data.name.trim(),
        category: parsed.data.category,
        feed_url: feedUrl.toString(),
        site_url: siteUrl,
        trust_tier: parsed.data.trust_tier,
        is_enabled: parsed.data.is_enabled,
        created_at: new Date(),
      })
      .returning();

    return NextResponse.json({ source: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add source" },
      { status: 400 }
    );
  }
}
