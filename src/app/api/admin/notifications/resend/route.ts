import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { notifyOrderStageChange } from "@/lib/notifications/dispatcher";

export const dynamic = "force-dynamic";

const resendSchema = z.object({
  order_id: z.string().trim().min(1),
  stage: z
    .enum([
      "awaiting_payment",
      "pending_procurement",
      "ordered",
      "china_warehouse",
      "in_transit",
      "arrived_th",
      "shipped",
      "delivered",
    ])
    .optional(),
  channels: z.array(z.enum(["email", "line_oa"])).optional(),
});

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = resendSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, parsed.data.order_id))
    .limit(1);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const stage = parsed.data.stage ?? order.fulfillment_stage;
  const results = await notifyOrderStageChange({
    orderId: order.id,
    stage,
    channels: parsed.data.channels,
  });

  return NextResponse.json({
    ok: true,
    order_number: order.order_number,
    stage,
    results,
  });
}
