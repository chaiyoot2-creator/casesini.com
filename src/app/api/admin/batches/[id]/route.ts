import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const updateBatchSchema = z.object({
  warehouse_code: z.string().trim().max(64).nullable().optional(),
  shipping_agent: z.string().trim().max(120).nullable().optional(),
  cn_master_tracking: z.string().trim().max(120).nullable().optional(),
  transport_mode: z
    .enum(["hand_carry_air", "air_cargo", "sea_freight", "land_freight", "other"])
    .optional(),
  carrier_person: z.string().trim().max(120).nullable().optional(),
  flight_or_round: z.string().trim().max(120).nullable().optional(),
  eta_arrival_th: z.string().trim().max(32).nullable().optional(),
  supplier_po_refs: z.array(z.string().trim().min(1)).optional(),
  notes: z.string().trim().max(600).nullable().optional(),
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
    return NextResponse.json({ error: "Missing batch id" }, { status: 400 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateBatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [existing] = await db
    .select()
    .from(schema.preorderBatches)
    .where(eq(schema.preorderBatches.id, id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Batch not found" }, { status: 404 });
  }

  const input = parsed.data;
  const updates: Partial<typeof schema.preorderBatches.$inferInsert> = {
    updated_at: new Date(),
  };

  if (input.warehouse_code !== undefined) {
    updates.warehouse_code = input.warehouse_code || null;
  }
  if (input.shipping_agent !== undefined) {
    updates.shipping_agent = input.shipping_agent || null;
  }
  if (input.cn_master_tracking !== undefined) {
    updates.cn_master_tracking = input.cn_master_tracking || null;
  }
  if (input.transport_mode !== undefined) {
    updates.transport_mode = input.transport_mode;
  }
  if (input.carrier_person !== undefined) {
    updates.carrier_person = input.carrier_person || null;
  }
  if (input.flight_or_round !== undefined) {
    updates.flight_or_round = input.flight_or_round || null;
  }
  if (input.eta_arrival_th !== undefined) {
    updates.eta_arrival_th = input.eta_arrival_th || null;
  }
  if (input.supplier_po_refs !== undefined) {
    updates.supplier_po_refs = input.supplier_po_refs;
  }
  if (input.notes !== undefined) {
    updates.notes = input.notes || null;
  }

  const [updated] = await db
    .update(schema.preorderBatches)
    .set(updates)
    .where(eq(schema.preorderBatches.id, id))
    .returning();

  return NextResponse.json({
    ok: true,
    batch: {
      ...updated,
      created_at: updated.created_at.toISOString(),
      updated_at: updated.updated_at.toISOString(),
    },
  });
}
