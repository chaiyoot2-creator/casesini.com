import { and, asc, desc, eq, notInArray, sql, type SQL } from "drizzle-orm";
import * as schema from "@/db/schema";

export interface AdminProductFilterInput {
  status?: string | null;
  category?: string | null;
  auto_price_sync?: boolean | null;
  platform?: string | null;
  th_market_status?: string | null;
  query?: string | null;
  exclude_ids?: string[];
}

export type AdminProductSort =
  | "updated_desc"
  | "updated_asc"
  | "title_asc"
  | "sync_oldest"
  | "th_more_expensive_first";

const VALID_STATUSES = new Set<schema.ProductStatus>([
  "draft",
  "published",
  "archived",
]);

const VALID_CATEGORIES = new Set<schema.ProductCategory>([
  "mini-pc",
  "edge-ai",
  "local-ai",
  "lab-outlet",
  "ai-companions",
  "ai-robotics",
  "gadgets",
  "phone-cases",
  "accessories",
]);

const VALID_PLATFORMS = new Set<schema.SourcePlatform>([
  "1688",
  "taobao",
  "tmall",
  "alibaba",
  "manual",
]);

const VALID_TH_MARKET_STATUSES = new Set<schema.ThMarketVerdict>([
  "cheaper",
  "competitive",
  "more_expensive",
  "no_comparable",
  "unchecked",
]);

export function parseAutoPriceSyncParam(raw: string | null): boolean | null {
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return null;
}

export function buildAdminProductWhere(
  filter: AdminProductFilterInput
): SQL | undefined {
  const conditions: SQL[] = [];

  const status = filter.status?.trim();
  if (status && VALID_STATUSES.has(status as schema.ProductStatus)) {
    conditions.push(eq(schema.products.status, status as schema.ProductStatus));
  }

  const category = filter.category?.trim();
  if (category && VALID_CATEGORIES.has(category as schema.ProductCategory)) {
    conditions.push(
      eq(schema.products.category, category as schema.ProductCategory)
    );
  }

  if (typeof filter.auto_price_sync === "boolean") {
    conditions.push(
      eq(schema.products.auto_price_sync, filter.auto_price_sync)
    );
  }

  const platform = filter.platform?.trim();
  if (platform && VALID_PLATFORMS.has(platform as schema.SourcePlatform)) {
    conditions.push(
      eq(schema.products.source_platform, platform as schema.SourcePlatform)
    );
  }

  const thMarketStatus = filter.th_market_status?.trim();
  if (
    thMarketStatus &&
    VALID_TH_MARKET_STATUSES.has(thMarketStatus as schema.ThMarketVerdict)
  ) {
    conditions.push(
      eq(
        schema.products.th_market_status,
        thMarketStatus as schema.ThMarketVerdict
      )
    );
  }

  const query = filter.query?.trim().toLowerCase();
  if (query) {
    const escaped = query.replace(/[%_\\]/g, "\\$&");
    const likePattern = `%${escaped}%`;
    conditions.push(
      sql`(
        LOWER(${schema.products.slug}) LIKE ${likePattern} ESCAPE '\\'
        OR LOWER(COALESCE(${schema.products.source_url}, '')) LIKE ${likePattern} ESCAPE '\\'
        OR LOWER(COALESCE(${schema.products.source_item_id}, '')) LIKE ${likePattern} ESCAPE '\\'
        OR LOWER(COALESCE(${schema.products.th_content}->>'title', '')) LIKE ${likePattern} ESCAPE '\\'
        OR LOWER(COALESCE(${schema.products.en_content}->>'title', '')) LIKE ${likePattern} ESCAPE '\\'
        OR EXISTS (
          SELECT 1
          FROM ${schema.productVariants} pv
          WHERE pv.product_id = ${schema.products.id}
            AND LOWER(pv.sku) LIKE ${likePattern} ESCAPE '\\'
        )
      )`
    );
  }

  if (filter.exclude_ids && filter.exclude_ids.length > 0) {
    conditions.push(notInArray(schema.products.id, filter.exclude_ids));
  }

  if (conditions.length === 0) return undefined;
  return and(...conditions);
}

export function buildAdminProductOrderBy(sort: AdminProductSort) {
  switch (sort) {
    case "updated_asc":
      return [asc(schema.products.updated_at), asc(schema.products.id)];
    case "title_asc":
      return [
        sql`LOWER(COALESCE(${schema.products.th_content}->>'title', ${schema.products.slug})) ASC`,
        asc(schema.products.id),
      ];
    case "sync_oldest":
      return [
        sql`${schema.products.last_price_synced_at} ASC NULLS FIRST`,
        desc(schema.products.updated_at),
      ];
    case "th_more_expensive_first":
      return [
        sql`CASE WHEN ${schema.products.th_market_status} = 'more_expensive' THEN 0 WHEN ${schema.products.th_market_status} = 'competitive' THEN 1 WHEN ${schema.products.th_market_status} = 'no_comparable' THEN 2 WHEN ${schema.products.th_market_status} = 'cheaper' THEN 3 ELSE 4 END ASC`,
        desc(schema.products.updated_at),
      ];
    case "updated_desc":
    default:
      return [desc(schema.products.updated_at), desc(schema.products.id)];
  }
}
