import { NextResponse } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { verifyAdminRequest } from "@/lib/auth";
import { getSiteUrl } from "@/lib/env";
import { toNumeric } from "@/lib/pricing";
import { resolveFacebookChannel } from "@/lib/content/channels";
import {
  buildArticleSocialCaption,
  buildProductSocialCaption,
  buildSimplifiedBulkCsv,
  resolvePublicMediaUrl,
  type SimplifiedCsvRowInput,
} from "@/lib/content/simplified-csv";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") === "products" ? "products" : "articles";
  const locale: "th" | "en" = searchParams.get("locale") === "en" ? "en" : "th";
  const statusFilter = searchParams.get("status")?.trim() || "all";

  try {
    const db = await ensureDbReady();
    const siteUrl = getSiteUrl();
    const rows: SimplifiedCsvRowInput[] = [];

    if (scope === "articles") {
      const fbChannel = await resolveFacebookChannel();
      const allArticles = await db
        .select()
        .from(schema.articles)
        .orderBy(desc(schema.articles.updated_at))
        .limit(100);

      const filtered = allArticles.filter((a) => {
        if (statusFilter !== "all") return a.status === statusFilter;
        return a.status !== "archived";
      });

      const articleIds = filtered.map((a) => a.id);
      const jobs =
        articleIds.length > 0
          ? await db
              .select()
              .from(schema.socialPublishJobs)
              .where(inArray(schema.socialPublishJobs.article_id, articleIds))
          : [];

      const fbJobByArticle = new Map<string, schema.SocialPublishJobRow>();
      for (const job of jobs) {
        if (job.platform === "facebook_page") {
          fbJobByArticle.set(job.article_id, job);
        }
      }

      for (const art of filtered) {
        const fbJob = fbJobByArticle.get(art.id);
        const content = locale === "en" ? art.en_content : art.th_content;
        const articleUrl = `${siteUrl}/${locale}/guides/${art.slug}`;
        const message =
          locale === "th" && fbJob?.caption?.trim()
            ? fbJob.caption.trim()
            : buildArticleSocialCaption({
                locale,
                title: content.title,
                directAnswer: content.directAnswer,
                articleUrl,
                hashtags: fbChannel.default_hashtags,
              });

        rows.push({
          scheduledAt: fbJob?.scheduled_at ?? art.scheduled_at ?? null,
          message,
          linkUrl: articleUrl,
          mediaUrl: resolvePublicMediaUrl(
            siteUrl,
            fbJob?.image_url ?? art.cover_image_url
          ),
          postType: "post",
        });
      }
    } else {
      const publishedProducts = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.status, "published"))
        .orderBy(desc(schema.products.updated_at))
        .limit(100);

      const productIds = publishedProducts.map((p) => p.id);
      const variants =
        productIds.length > 0
          ? await db
              .select()
              .from(schema.productVariants)
              .where(inArray(schema.productVariants.product_id, productIds))
              .orderBy(asc(schema.productVariants.sort_order))
          : [];

      const variantsByProduct = new Map<string, schema.ProductVariantRow[]>();
      for (const v of variants) {
        const list = variantsByProduct.get(v.product_id) ?? [];
        list.push(v);
        variantsByProduct.set(v.product_id, list);
      }

      for (const prod of publishedProducts) {
        const pVariants = variantsByProduct.get(prod.id) ?? [];
        const thbPrices = pVariants
          .map((v) => toNumeric(v.price_thb, 0))
          .filter((n) => n > 0);
        const usdPrices = pVariants
          .map((v) => toNumeric(v.price_usd, 0))
          .filter((n) => n > 0);

        const minThb = thbPrices.length > 0 ? Math.min(...thbPrices) : 0;
        const minUsd = usdPrices.length > 0 ? Math.min(...usdPrices) : 0;
        const content = locale === "en" ? prod.en_content : prod.th_content;
        const productUrl = `${siteUrl}/${locale}/products/${prod.slug}`;
        const primaryImage =
          Array.isArray(prod.images) && prod.images.length > 0
            ? prod.images[0]
            : null;

        rows.push({
          scheduledAt: null,
          message: buildProductSocialCaption({
            locale,
            title: content.title,
            bullets: Array.isArray(content.bullets) ? content.bullets : [],
            minPriceThb: minThb,
            minPriceUsd: minUsd,
            etaMinDays: prod.eta_min_days,
            etaMaxDays: prod.eta_max_days,
            productUrl,
            category: prod.category,
          }),
          linkUrl: productUrl,
          mediaUrl: resolvePublicMediaUrl(siteUrl, primaryImage),
          postType: "post",
        });
      }
    }

    const csv = buildSimplifiedBulkCsv(rows);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `casesini-simplified-${scope}-${locale}-${stamp}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to export Simplified CSV",
      },
      { status: 500 }
    );
  }
}
