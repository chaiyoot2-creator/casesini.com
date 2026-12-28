import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { parsePlerdySuid } from "@/lib/analytics/plerdy";
import { fetchPlerdySnapshotFromMcp } from "@/lib/analytics/plerdy-mcp";

export const dynamic = "force-dynamic";

function readPlerdyEnvConfig() {
  const suid = parsePlerdySuid(
    process.env.PLERDY_SUID || process.env.NEXT_PUBLIC_PLERDY_SUID
  );
  const hasHash = Boolean(
    (
      process.env.PLERDY_SITE_HASH_CODE ||
      process.env.NEXT_PUBLIC_PLERDY_SITE_HASH_CODE
    )?.trim()
  );
  const mcpUrl = process.env.PLERDY_MCP_URL?.trim() || "";
  const mcpToken = process.env.PLERDY_MCP_TOKEN?.trim() || "";
  return {
    suid,
    configured: Boolean(hasHash && suid),
    mcpConfigured: Boolean(mcpUrl && mcpToken),
    mcpUrl,
    mcpToken,
  };
}

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = readPlerdyEnvConfig();
  if (!cfg.suid) {
    return NextResponse.json({
      configured: cfg.configured,
      mcp_configured: cfg.mcpConfigured,
      suid: null,
      snapshot: null,
      synced_at: null,
    });
  }

  const db = await ensureDbReady();
  const snapshotId = `plerdy_${cfg.suid}`;
  const rows = await db
    .select()
    .from(schema.analyticsSnapshots)
    .where(eq(schema.analyticsSnapshots.id, snapshotId))
    .limit(1);

  const row = rows[0] ?? null;
  return NextResponse.json({
    configured: cfg.configured,
    mcp_configured: cfg.mcpConfigured,
    suid: cfg.suid,
    snapshot: row?.payload ?? null,
    synced_at: row?.synced_at ? row.synced_at.toISOString() : null,
  });
}

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = readPlerdyEnvConfig();
  if (!cfg.suid || !cfg.mcpConfigured) {
    return NextResponse.json(
      { error: "Plerdy MCP connector is not configured on the server" },
      { status: 400 }
    );
  }

  try {
    const snapshot = await fetchPlerdySnapshotFromMcp({
      mcpUrl: cfg.mcpUrl,
      mcpToken: cfg.mcpToken,
      siteId: cfg.suid,
      days: 14,
    });

    const db = await ensureDbReady();
    const snapshotId = `plerdy_${cfg.suid}`;
    const now = new Date();

    await db
      .insert(schema.analyticsSnapshots)
      .values({
        id: snapshotId,
        provider: "plerdy",
        site_id: cfg.suid,
        period_from: snapshot.period.from,
        period_to: snapshot.period.to,
        payload: snapshot,
        synced_at: now,
        updated_at: now,
      })
      .onConflictDoUpdate({
        target: schema.analyticsSnapshots.id,
        set: {
          period_from: snapshot.period.from,
          period_to: snapshot.period.to,
          payload: snapshot,
          synced_at: now,
          updated_at: now,
        },
      });

    return NextResponse.json({
      configured: cfg.configured,
      mcp_configured: true,
      suid: cfg.suid,
      snapshot,
      synced_at: now.toISOString(),
    });
  } catch (err) {
    console.error(
      "[admin/analytics/plerdy] Sync failed:",
      err instanceof Error ? err.message : "unknown error"
    );
    return NextResponse.json(
      { error: "Failed to sync analytics snapshot from Plerdy MCP" },
      { status: 502 }
    );
  }
}
