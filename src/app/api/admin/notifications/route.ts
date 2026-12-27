import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { isEmailConfigured } from "@/lib/notifications/email";
import { isLineConfigured } from "@/lib/notifications/line";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const logs = await db
    .select()
    .from(schema.notificationLogs)
    .orderBy(desc(schema.notificationLogs.created_at))
    .limit(50);

  const orderIds = Array.from(new Set(logs.map((l) => l.order_id)));
  const orders =
    orderIds.length > 0
      ? await db
          .select({
            id: schema.orders.id,
            order_number: schema.orders.order_number,
          })
          .from(schema.orders)
          .where(inArray(schema.orders.id, orderIds))
      : [];
  const orderMap = new Map(orders.map((o) => [o.id, o.order_number]));

  return NextResponse.json({
    config: {
      email_configured: isEmailConfigured(),
      line_configured: isLineConfigured(),
      line_oa_id: process.env.NEXT_PUBLIC_LINE_OA_ID?.trim() || null,
    },
    logs: logs.map((l) => ({
      ...l,
      order_number: orderMap.get(l.order_id) ?? l.order_id,
      created_at: l.created_at.toISOString(),
    })),
  });
}
