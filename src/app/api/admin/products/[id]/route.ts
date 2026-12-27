import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { toNumeric } from "@/lib/pricing";
import { triggerIndexNowForProduct } from "@/lib/seo/indexnow";

export const dynamic = "force-dynamic";

const patchProductSchema = z.object({
  action: z.enum(["publish", "unpublish", "archive"]).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  eta_min_days: z.number().int().min(1).max(90).optional(),
  eta_max_days: z.number().int().min(1).max(120).optional(),
});

function safeRevalidate(slug: string, category?: string): void {
  try {
    revalidatePath("/");
    revalidatePath("/th");
    revalidatePath("/en");
    revalidatePath("/th/products");
    revalidatePath("/en/products");
    revalidatePath(`/th/products/${slug}`);
    revalidatePath(`/en/products/${slug}`);
    if (category) {
      revalidatePath(`/th/category/${category}`);
      revalidatePath(`/en/category/${category}`);
    }
    revalidatePath("/sitemap.xml");
    revalidatePath("/llms.txt");
    revalidatePath("/llms-full.txt");
    revalidatePath("/feed/products.xml");
  } catch {
    // No Next.js static generation store during Vitest / standalone script execution
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Product ID is required" }, { status: 400 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchProductSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const db = await ensureDbReady();
  const [product] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, id))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  let targetStatus: schema.ProductStatus | undefined = parsed.data.status;
  if (parsed.data.action === "publish") targetStatus = "published";
  else if (parsed.data.action === "unpublish") targetStatus = "draft";
  else if (parsed.data.action === "archive") targetStatus = "archived";

  if (targetStatus === "published") {
    const variants = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.product_id, product.id));

    const problems: string[] = [];
    if (!product.th_content?.title?.trim()) problems.push("Missing TH title");
    if (!product.en_content?.title?.trim()) problems.push("Missing EN title");
    if (!product.th_content?.meta_title?.trim())
      problems.push("Missing TH meta_title");
    if (!product.en_content?.meta_title?.trim())
      problems.push("Missing EN meta_title");
    if (variants.length === 0) problems.push("At least 1 variant is required");
    for (const v of variants) {
      if (toNumeric(v.price_thb, 0) <= 0 || toNumeric(v.price_usd, 0) <= 0) {
        problems.push(`Variant ${v.sku} must have positive THB and USD prices`);
      }
    }

    if (problems.length > 0) {
      return NextResponse.json(
        { error: "Product failed publish validation", problems },
        { status: 400 }
      );
    }
  }

  const updateFields: Partial<typeof schema.products.$inferInsert> = {
    updated_at: new Date(),
  };
  if (targetStatus) updateFields.status = targetStatus;
  if (parsed.data.eta_min_days !== undefined)
    updateFields.eta_min_days = parsed.data.eta_min_days;
  if (parsed.data.eta_max_days !== undefined)
    updateFields.eta_max_days = parsed.data.eta_max_days;

  const [updated] = await db
    .update(schema.products)
    .set(updateFields)
    .where(eq(schema.products.id, product.id))
    .returning();

  safeRevalidate(product.slug, product.category);
  if (targetStatus === "published") {
    triggerIndexNowForProduct(product.slug, product.category);
  }

  return NextResponse.json({ ok: true, product: updated });
}
