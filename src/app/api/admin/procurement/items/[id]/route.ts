import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const updateItemSchema = z.object({
  procurement_status: z
    .enum(["pending", "bought", "cn_shipped", "qc_passed", "issue"])
    .optional(),
  supplier_po_ref: z.string().trim().max(120).nullable().optional(),
  cn_tracking_number: z.string().trim().max(120).nullable().optional(),
  actual_source_cost: z.number().nonnegative().nullable().optional(),
  procurement_note: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing order item id" }, { status: 400 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateItemSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [existing] = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Order item not found" }, { status: 404 });
  }

  const now = new Date();
  const input = parsed.data;
  const nextStatus = input.procurement_status ?? existing.procurement_status;

  const updates: Partial<typeof schema.orderItems.$inferInsert> = {};

  if (input.procurement_status !== undefined) {
    updates.procurement_status = input.procurement_status;
    if (
      (nextStatus === "bought" ||
        nextStatus === "cn_shipped" ||
        nextStatus === "qc_passed") &&
      !existing.bought_at
    ) {
      updates.bought_at = now;
    }
    if (nextStatus === "qc_passed" && !existing.qc_passed_at) {
      updates.qc_passed_at = now;
    }
  }
  if (input.supplier_po_ref !== undefined) {
    updates.supplier_po_ref = input.supplier_po_ref || null;
  }
  if (input.cn_tracking_number !== undefined) {
    updates.cn_tracking_number = input.cn_tracking_number || null;
  }
  if (input.actual_source_cost !== undefined) {
    updates.actual_source_cost =
      input.actual_source_cost != null ? String(input.actual_source_cost) : null;
  }
  if (input.procurement_note !== undefined) {
    updates.procurement_note = input.procurement_note || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({
      ok: true,
      item: {
        ...existing,
        actual_source_cost:
          existing.actual_source_cost != null
            ? toNumeric(existing.actual_source_cost, 0)
            : null,
      },
    });
  }

  const [updated] = await db
    .update(schema.orderItems)
    .set(updates)
    .where(eq(schema.orderItems.id, id))
    .returning();

  return NextResponse.json({
    ok: true,
    item: {
      ...updated,
      actual_source_cost:
        updated.actual_source_cost != null
          ? toNumeric(updated.actual_source_cost, 0)
          : null,
      bought_at: updated.bought_at ? updated.bought_at.toISOString() : null,
      qc_passed_at: updated.qc_passed_at
        ? updated.qc_passed_at.toISOString()
        : null,
    },
  });
}
