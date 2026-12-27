import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { ensureDbReady, getDbDriver } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  const isProd = process.env.NODE_ENV === "production";
  try {
    const db = await ensureDbReady();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({
      status: "ok",
      db: "connected",
      ...(isProd ? {} : { driver: getDbDriver() }),
      timestamp,
    });
  } catch (error) {
    console.error("[api/health] Database health check failed:", error);
    return NextResponse.json(
      {
        status: "error",
        db: "disconnected",
        ...(isProd ? {} : { driver: getDbDriver() }),
        timestamp,
      },
      { status: 503 }
    );
  }
}
