import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady, ensureDefaultFxRules, fxRowToInput } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

const updateFxSchema = z.object({
  cny_to_thb: z.number().positive().max(1000).optional(),
  usd_to_thb: z.number().positive().max(1000).optional(),
  china_domestic_cny: z.number().min(0).max(10000).optional(),
  shipping_thb_per_kg: z.number().min(0).max(10000).optional(),
  customs_vat_buffer_pct: z.number().min(0).max(60).optional(),
  gateway_fee_buffer_pct: z.number().min(0).max(30).optional(),
  category_margins: z.record(z.string(), z.number().min(0).max(85)).optional(),
  category_default_weights_g: z
    .record(z.string(), z.number().int().min(1).max(100000))
    .optional(),
  rounding_thb: z.enum(["nearest_10", "end_90"]).optional(),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await ensureDbReady();
  const row = await ensureDefaultFxRules(db);
  return NextResponse.json({
    id: row.id,
    ...fxRowToInput(row),
    is_active: row.is_active,
    updated_at: row.updated_at.toISOString(),
  });
}

export async function PUT(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateFxSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const existing = await ensureDefaultFxRules(db);
  const current = fxRowToInput(existing);
  const patch = parsed.data;

  const mergedMargins = patch.category_margins
    ? { ...current.category_margins, ...patch.category_margins }
    : current.category_margins;

  const mergedWeights = patch.category_default_weights_g
    ? {
        ...current.category_default_weights_g,
        ...patch.category_default_weights_g,
      }
    : current.category_default_weights_g;

  const gatewayPct =
    patch.gateway_fee_buffer_pct ?? current.gateway_fee_buffer_pct;

  for (const [cat, margin] of Object.entries(mergedMargins)) {
    if (margin + gatewayPct >= 95) {
      return NextResponse.json(
        {
          error: `Category "${cat}" margin (${margin}%) + gateway buffer (${gatewayPct}%) must be < 95%`,
        },
        { status: 400 }
      );
    }
  }

  const [updated] = await db
    .update(schema.fxRules)
    .set({
      cny_to_thb: String(patch.cny_to_thb ?? current.cny_to_thb),
      usd_to_thb: String(patch.usd_to_thb ?? current.usd_to_thb),
      china_domestic_cny: String(
        patch.china_domestic_cny ?? current.china_domestic_cny
      ),
      shipping_thb_per_kg: String(
        patch.shipping_thb_per_kg ?? current.shipping_thb_per_kg
      ),
      customs_vat_buffer_pct: String(
        patch.customs_vat_buffer_pct ?? current.customs_vat_buffer_pct
      ),
      gateway_fee_buffer_pct: String(gatewayPct),
      category_margins: mergedMargins,
      category_default_weights_g: mergedWeights,
      rounding_thb: patch.rounding_thb ?? current.rounding_thb,
      updated_at: new Date(),
    })
    .where(eq(schema.fxRules.id, existing.id))
    .returning();

  const saved = updated ?? existing;
  return NextResponse.json({
    ok: true,
    id: saved.id,
    ...fxRowToInput(saved),
    is_active: saved.is_active,
    updated_at: saved.updated_at.toISOString(),
  });
}
