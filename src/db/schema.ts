import {
  pgTable,
  text,
  numeric,
  integer,
  boolean,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";

export type ProductCategory =
  | "mini-pc"
  | "edge-ai"
  | "local-ai"
  | "lab-outlet"
  | "ai-companions"
  | "ai-robotics"
  | "gadgets"
  | "phone-cases"
  | "accessories";

export type ProductStatus = "draft" | "published" | "archived";
export type SourcePlatform = "taobao" | "tmall" | "alibaba" | "1688" | "manual";
export type SourceCurrency = "CNY" | "USD";
export type StockStatus = "available" | "preorder" | "out_of_stock";
export type RoundingThb = "nearest_10" | "end_90";
export type PreorderStage =
  | "ordered"
  | "china_warehouse"
  | "in_transit"
  | "arrived_th"
  | "shipped"
  | "delivered";
export type TransportMode =
  | "hand_carry_air"
  | "air_cargo"
  | "sea_freight"
  | "land_freight"
  | "other";
export type NotificationChannel = "email" | "line_oa";
export type NotificationStatus = "sent" | "mock_sent" | "skipped" | "failed";
export type ProcurementStatus =
  | "pending"
  | "bought"
  | "cn_shipped"
  | "qc_passed"
  | "issue";
export type FulfillmentStage =
  | "awaiting_payment"
  | "pending_procurement"
  | PreorderStage;
export type PaymentProvider = "paysolutions" | "paypal";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "refunded";
export type OAuthProvider = "google" | "line" | "facebook";
export type Locale = "th" | "en";
export type Currency = "THB" | "USD";
export type ArticleType = "buying_guide" | "news_seo";
export type ArticleStatus = "draft" | "scheduled" | "published" | "archived";
export type NewsItemStatus = "new" | "drafted" | "dismissed";
export type SocialPlatform = "facebook_page" | "webhook" | "line_oa";
export type SocialJobStatus =
  | "draft"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "cancelled";
export type FacebookPostFormat = "photo" | "link";

export interface ArticleComparisonRow {
  spec: string;
  colA: string;
  colB: string;
}

export interface ArticleSection {
  heading: string;
  body: string;
  bullets?: string[];
  image_url?: string;
  image_alt?: string;
}

export interface ArticleFaqItem {
  question: string;
  answer: string;
}

export interface ArticleLocalizedContent {
  title: string;
  metaTitle: string;
  metaDescription: string;
  tag: string;
  readingTime: string;
  directAnswer: string;
  keywords?: string[];
  comparisonTitle?: string;
  comparisonColA?: string;
  comparisonColB?: string;
  comparisonRows?: ArticleComparisonRow[];
  sections: ArticleSection[];
  faqs?: ArticleFaqItem[];
}

export interface ArticleSourceRef {
  title: string;
  url: string;
  publisher: string;
  published_at?: string;
}

export type BenchmarkSourceType =
  | "lab_tested"
  | "manufacturer"
  | "chip_reference";

export type BenchmarkCategory =
  | "cpu"
  | "ai"
  | "gpu"
  | "storage"
  | "thermal"
  | "power"
  | "reliability";

export type ModelFitRating =
  | "optimal"
  | "good"
  | "tight"
  | "not_recommended";

export interface ProductBenchmarkItem {
  category: BenchmarkCategory;
  metric: string;
  value: string;
  tool?: string;
  note?: string;
  source_type: BenchmarkSourceType;
}

export interface ProductModelFitItem {
  model_tier: string;
  rating: ModelFitRating;
  est_speed?: string;
  note?: string;
}

export interface ProductCpuTierItem {
  cpu: string;
  tdp: string;
  r23_multi?: string;
  best_for: string;
  score_pct: number;
}

export interface ProductAiProfile {
  profile_type: "mini-pc" | "local-pc" | "edge-ai" | "local-ai";
  npu_tops?: string;
  igpu_tops?: string;
  total_tops?: string;
  memory_bandwidth_gbs?: string;
  max_ram_gb?: number;
  ram_upgradeable?: boolean;
  max_shared_vram?: string;
  tdp_profile?: string;
  noise_db?: string;
  operating_temp?: string;
  storage_speed?: string;
  upgrade_access?: string;
  offline_ready?: boolean;
  supported_runtimes?: string[];
  reliability_badges?: string[];
  model_fit?: ProductModelFitItem[];
  cpu_tiers?: ProductCpuTierItem[];
}

export interface ProductLocalizedContent {
  title: string;
  meta_title: string;
  meta_description: string;
  intro: string;
  bullets: string[];
  specs: Record<string, string>;
  target_audience: string;
  keywords: string[];
  image_alts?: Record<string, string>;
  benchmarks?: ProductBenchmarkItem[];
  ai_profile?: ProductAiProfile;
}

export interface TierPrice {
  min_qty: number;
  unit_price: number;
  currency?: SourceCurrency;
}

export interface WholesaleTierThb {
  min_qty: number;
  unit_price_thb: number;
  unit_price_usd: number;
  source_unit_price: number;
  source_currency: SourceCurrency;
}

export interface ShippingAddress {
  line1: string;
  line2?: string;
  district: string;
  province: string;
  postal_code: string;
  country_code: string;
}

export const fxRules = pgTable("fx_rules", {
  id: text("id").primaryKey(),
  cny_to_thb: numeric("cny_to_thb", { precision: 12, scale: 4 }).notNull(),
  usd_to_thb: numeric("usd_to_thb", { precision: 12, scale: 4 }).notNull(),
  china_domestic_cny: numeric("china_domestic_cny", { precision: 12, scale: 2 })
    .notNull()
    .default("12"),
  shipping_thb_per_kg: numeric("shipping_thb_per_kg", { precision: 12, scale: 2 })
    .notNull()
    .default("180"),
  customs_vat_buffer_pct: numeric("customs_vat_buffer_pct", {
    precision: 6,
    scale: 2,
  })
    .notNull()
    .default("7"),
  gateway_fee_buffer_pct: numeric("gateway_fee_buffer_pct", {
    precision: 6,
    scale: 2,
  })
    .notNull()
    .default("3.6"),
  category_margins: jsonb("category_margins")
    .$type<Record<string, number>>()
    .notNull(),
  category_default_weights_g: jsonb("category_default_weights_g")
    .$type<Record<string, number>>()
    .notNull(),
  rounding_thb: text("rounding_thb").$type<RoundingThb>().notNull().default("end_90"),
  is_active: boolean("is_active").notNull().default(true),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProductVideoSubtitles = {
  th?: string | null;
  en?: string | null;
};

export type ThMarketCondition = "new" | "used";
export type ThMarketSourceType = "ecommerce" | "retail_web" | "social" | "other";
export type ThMarketVerdict =
  | "cheaper"
  | "competitive"
  | "more_expensive"
  | "no_comparable"
  | "unchecked";
export type ThMarketRecommendation =
  | "keep"
  | "lower_price"
  | "hide_variant"
  | "hide_product"
  | "unique_import";

export interface ThMarketCompListing {
  source_name: string;
  source_type: ThMarketSourceType;
  url?: string | null;
  title?: string | null;
  condition: ThMarketCondition;
  price_thb: number;
  seller_note?: string | null;
  observed_at?: string | null;
}

export interface ThMarketCompareData {
  condition: ThMarketCondition;
  status: Exclude<ThMarketVerdict, "unchecked">;
  th_min_thb: number | null;
  th_median_thb: number | null;
  th_max_thb: number | null;
  delta_thb: number | null;
  delta_pct: number | null;
  listings: ThMarketCompListing[];
  searched_channels: string[];
  recommendation: ThMarketRecommendation | null;
  note?: string | null;
  checked_at: string;
}

export interface ProductThMarketSummary {
  condition: ThMarketCondition;
  checked_variants: number;
  total_variants: number;
  cheaper_count: number;
  competitive_count: number;
  more_expensive_count: number;
  no_comparable_count: number;
  unchecked_count: number;
  worst_delta_thb: number | null;
  worst_delta_pct: number | null;
  best_delta_thb: number | null;
  best_delta_pct: number | null;
  th_min_thb: number | null;
  th_max_thb: number | null;
  checked_at: string;
}

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  category: text("category").$type<ProductCategory>().notNull(),
  status: text("status").$type<ProductStatus>().notNull().default("draft"),
  source_platform: text("source_platform")
    .$type<SourcePlatform>()
    .notNull()
    .default("manual"),
  source_url: text("source_url"),
  source_item_id: text("source_item_id"),
  source_endpoint_used: text("source_endpoint_used"),
  source_fetched_at: timestamp("source_fetched_at", { withTimezone: true }),
  source_price_range: text("source_price_range"),
  eta_min_days: integer("eta_min_days").notNull().default(7),
  eta_max_days: integer("eta_max_days").notNull().default(15),
  th_content: jsonb("th_content").$type<ProductLocalizedContent>().notNull(),
  en_content: jsonb("en_content").$type<ProductLocalizedContent>().notNull(),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  video_url: text("video_url"),
  video_subtitles: jsonb("video_subtitles").$type<ProductVideoSubtitles | null>(),
  auto_price_sync: boolean("auto_price_sync").notNull().default(true),
  last_price_synced_at: timestamp("last_price_synced_at", { withTimezone: true }),
  last_sync_status: text("last_sync_status"),
  th_market_status: text("th_market_status")
    .$type<ThMarketVerdict>()
    .notNull()
    .default("unchecked"),
  th_market_checked_at: timestamp("th_market_checked_at", { withTimezone: true }),
  th_market_summary: jsonb("th_market_summary").$type<ProductThMarketSummary | null>(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const productVariants = pgTable("product_variants", {
  id: text("id").primaryKey(),
  product_id: text("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  sku: text("sku").notNull().unique(),
  supplier_sku_id: text("supplier_sku_id"),
  source_variant_name: text("source_variant_name"),
  name_th: text("name_th").notNull(),
  name_en: text("name_en").notNull(),
  attributes: jsonb("attributes").$type<Record<string, string>>().notNull().default({}),
  source_price: numeric("source_price", { precision: 12, scale: 2 }).notNull(),
  source_regular_price: numeric("source_regular_price", { precision: 12, scale: 2 }),
  source_promo_price: numeric("source_promo_price", { precision: 12, scale: 2 }),
  source_currency: text("source_currency").$type<SourceCurrency>().notNull().default("CNY"),
  moq: integer("moq").notNull().default(1),
  tier_prices: jsonb("tier_prices").$type<TierPrice[] | null>(),
  wholesale_tiers_thb: jsonb("wholesale_tiers_thb").$type<WholesaleTierThb[] | null>(),
  weight_g: integer("weight_g"),
  weight_estimated: boolean("weight_estimated").notNull().default(true),
  stock_status: text("stock_status").$type<StockStatus>().notNull().default("preorder"),
  source_image_url: text("source_image_url"),
  hosted_image_url: text("hosted_image_url"),
  override_thb: numeric("override_thb", { precision: 12, scale: 2 }),
  override_usd: numeric("override_usd", { precision: 12, scale: 2 }),
  compare_at_thb: numeric("compare_at_thb", { precision: 12, scale: 2 }),
  compare_at_usd: numeric("compare_at_usd", { precision: 12, scale: 2 }),
  price_thb: numeric("price_thb", { precision: 12, scale: 2 }).notNull(),
  price_usd: numeric("price_usd", { precision: 12, scale: 2 }).notNull(),
  est_margin_pct: numeric("est_margin_pct", { precision: 6, scale: 2 }).notNull(),
  th_market_compare: jsonb("th_market_compare").$type<ThMarketCompareData | null>(),
  sort_order: integer("sort_order").notNull().default(0),
});

export const preorderBatches = pgTable("preorder_batches", {
  id: text("id").primaryKey(),
  batch_code: text("batch_code").notNull().unique(),
  supplier_po_refs: jsonb("supplier_po_refs").$type<string[]>().notNull().default([]),
  warehouse_code: text("warehouse_code"),
  shipping_agent: text("shipping_agent"),
  cn_master_tracking: text("cn_master_tracking"),
  transport_mode: text("transport_mode")
    .$type<TransportMode>()
    .notNull()
    .default("hand_carry_air"),
  carrier_person: text("carrier_person"),
  flight_or_round: text("flight_or_round"),
  notes: text("notes"),
  stage: text("stage").$type<PreorderStage>().notNull().default("ordered"),
  eta_arrival_th: text("eta_arrival_th"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  order_number: text("order_number").notNull().unique(),
  customer_name: text("customer_name").notNull(),
  customer_email: text("customer_email").notNull(),
  customer_phone: text("customer_phone").notNull(),
  customer_id: text("customer_id").references(() => customerUsers.id, {
    onDelete: "set null",
  }),
  shipping_address: jsonb("shipping_address").$type<ShippingAddress>().notNull(),
  locale: text("locale").$type<Locale>().notNull().default("th"),
  currency: text("currency").$type<Currency>().notNull().default("THB"),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
  shipping_fee: numeric("shipping_fee", { precision: 12, scale: 2 })
    .notNull()
    .default("0"),
  total_amount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
  payment_provider: text("payment_provider").$type<PaymentProvider>().notNull(),
  payment_status: text("payment_status")
    .$type<PaymentStatus>()
    .notNull()
    .default("pending"),
  payment_ref: text("payment_ref").notNull().unique(),
  gateway_transaction_id: text("gateway_transaction_id"),
  payment_meta: jsonb("payment_meta").$type<Record<string, unknown> | null>(),
  preorder_consent_at: timestamp("preorder_consent_at", { withTimezone: true }).notNull(),
  batch_id: text("batch_id").references(() => preorderBatches.id, {
    onDelete: "set null",
  }),
  fulfillment_stage: text("fulfillment_stage")
    .$type<FulfillmentStage>()
    .notNull()
    .default("awaiting_payment"),
  tracking_number: text("tracking_number"),
  carrier: text("carrier"),
  line_user_id: text("line_user_id"),
  line_linked_at: timestamp("line_linked_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey(),
  order_id: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  product_id: text("product_id")
    .notNull()
    .references(() => products.id),
  variant_id: text("variant_id")
    .notNull()
    .references(() => productVariants.id),
  sku: text("sku").notNull(),
  supplier_sku_id: text("supplier_sku_id"),
  source_url: text("source_url"),
  source_variant_name: text("source_variant_name"),
  title_snapshot: text("title_snapshot").notNull(),
  qty: integer("qty").notNull(),
  unit_price: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
  currency: text("currency").$type<Currency>().notNull(),
  source_price_snapshot: numeric("source_price_snapshot", {
    precision: 12,
    scale: 2,
  }).notNull(),
  source_currency_snapshot: text("source_currency_snapshot")
    .$type<SourceCurrency>()
    .notNull(),
  procurement_status: text("procurement_status")
    .$type<ProcurementStatus>()
    .notNull()
    .default("pending"),
  supplier_po_ref: text("supplier_po_ref"),
  cn_tracking_number: text("cn_tracking_number"),
  actual_source_cost: numeric("actual_source_cost", { precision: 12, scale: 2 }),
  procurement_note: text("procurement_note"),
  bought_at: timestamp("bought_at", { withTimezone: true }),
  qc_passed_at: timestamp("qc_passed_at", { withTimezone: true }),
});

export const orderTimelineEvents = pgTable("order_timeline_events", {
  id: text("id").primaryKey(),
  order_id: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  stage: text("stage").$type<FulfillmentStage>().notNull(),
  note_th: text("note_th"),
  note_en: text("note_en"),
  tracking_number: text("tracking_number"),
  carrier: text("carrier"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const customerUsers = pgTable("customer_users", {
  id: text("id").primaryKey(),
  email: text("email").unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  avatar_url: text("avatar_url"),
  password_hash: text("password_hash"),
  email_verified_at: timestamp("email_verified_at", { withTimezone: true }),
  default_shipping_address: jsonb("default_shipping_address").$type<ShippingAddress | null>(),
  line_user_id: text("line_user_id").unique(),
  token_version: integer("token_version").notNull().default(1),
  is_active: boolean("is_active").notNull().default(true),
  last_login_at: timestamp("last_login_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const customerOauthAccounts = pgTable("customer_oauth_accounts", {
  id: text("id").primaryKey(),
  customer_id: text("customer_id")
    .notNull()
    .references(() => customerUsers.id, { onDelete: "cascade" }),
  provider: text("provider").$type<OAuthProvider>().notNull(),
  provider_account_id: text("provider_account_id").notNull(),
  provider_email: text("provider_email"),
  provider_name: text("provider_name"),
  provider_avatar_url: text("provider_avatar_url"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminUsers = pgTable("admin_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  password_hash: text("password_hash").notNull(),
  role: text("role").$type<"owner" | "staff">().notNull().default("owner"),
  is_active: boolean("is_active").notNull().default(true),
  token_version: integer("token_version").notNull().default(1),
  last_login_at: timestamp("last_login_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentWebhookLogs = pgTable("payment_webhook_logs", {
  id: text("id").primaryKey(),
  provider: text("provider").$type<PaymentProvider>().notNull(),
  event_id: text("event_id").unique(),
  raw_payload: text("raw_payload").notNull(),
  verified: boolean("verified").notNull().default(false),
  processed: boolean("processed").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FxRuleRow = typeof fxRules.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type ProductVariantRow = typeof productVariants.$inferSelect;
export type PreorderBatchRow = typeof preorderBatches.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderTimelineEventRow = typeof orderTimelineEvents.$inferSelect;
export const notificationLogs = pgTable("notification_logs", {
  id: text("id").primaryKey(),
  order_id: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  stage: text("stage").$type<FulfillmentStage>().notNull(),
  channel: text("channel").$type<NotificationChannel>().notNull(),
  recipient: text("recipient"),
  status: text("status").$type<NotificationStatus>().notNull(),
  subject_or_title: text("subject_or_title"),
  payload_preview: text("payload_preview"),
  provider_message_id: text("provider_message_id"),
  error_message: text("error_message"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const newsSources = pgTable("news_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").$type<ProductCategory>().notNull(),
  feed_url: text("feed_url").notNull().unique(),
  site_url: text("site_url").notNull(),
  trust_tier: text("trust_tier").$type<"tier1" | "tier2">().notNull().default("tier1"),
  is_enabled: boolean("is_enabled").notNull().default(true),
  last_fetched_at: timestamp("last_fetched_at", { withTimezone: true }),
  last_error: text("last_error"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const newsItems = pgTable("news_items", {
  id: text("id").primaryKey(),
  source_id: text("source_id").references(() => newsSources.id, {
    onDelete: "set null",
  }),
  source_name: text("source_name").notNull(),
  category: text("category").$type<ProductCategory>().notNull(),
  title: text("title").notNull(),
  url: text("url").notNull().unique(),
  summary: text("summary"),
  image_url: text("image_url"),
  published_at: timestamp("published_at", { withTimezone: true }),
  status: text("status").$type<NewsItemStatus>().notNull().default("new"),
  article_id: text("article_id"),
  fetched_at: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const articles = pgTable("articles", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  article_type: text("article_type").$type<ArticleType>().notNull().default("news_seo"),
  category: text("category").$type<ProductCategory>().notNull(),
  status: text("status").$type<ArticleStatus>().notNull().default("draft"),
  cover_image_url: text("cover_image_url"),
  cover_image_alt_th: text("cover_image_alt_th"),
  cover_image_alt_en: text("cover_image_alt_en"),
  th_content: jsonb("th_content").$type<ArticleLocalizedContent>().notNull(),
  en_content: jsonb("en_content").$type<ArticleLocalizedContent>().notNull(),
  related_product_slugs: jsonb("related_product_slugs")
    .$type<string[]>()
    .notNull()
    .default([]),
  related_categories: jsonb("related_categories")
    .$type<string[]>()
    .notNull()
    .default([]),
  source_references: jsonb("source_references")
    .$type<ArticleSourceRef[]>()
    .notNull()
    .default([]),
  scheduled_at: timestamp("scheduled_at", { withTimezone: true }),
  published_at: timestamp("published_at", { withTimezone: true }),
  auto_indexnow: boolean("auto_indexnow").notNull().default(true),
  indexnow_pinged_at: timestamp("indexnow_pinged_at", { withTimezone: true }),
  created_by: text("created_by").notNull().default("admin"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const socialPublishJobs = pgTable("social_publish_jobs", {
  id: text("id").primaryKey(),
  article_id: text("article_id")
    .notNull()
    .references(() => articles.id, { onDelete: "cascade" }),
  platform: text("platform").$type<SocialPlatform>().notNull(),
  post_format: text("post_format")
    .$type<FacebookPostFormat>()
    .notNull()
    .default("photo"),
  sync_with_article: boolean("sync_with_article").notNull().default(true),
  status: text("status").$type<SocialJobStatus>().notNull().default("draft"),
  caption: text("caption").notNull(),
  link_url: text("link_url"),
  image_url: text("image_url"),
  scheduled_at: timestamp("scheduled_at", { withTimezone: true }),
  published_at: timestamp("published_at", { withTimezone: true }),
  external_post_id: text("external_post_id"),
  external_post_url: text("external_post_url"),
  attempt_count: integer("attempt_count").notNull().default(0),
  last_error: text("last_error"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentChannelSettings = pgTable("content_channel_settings", {
  id: text("id").primaryKey(),
  is_enabled: boolean("is_enabled").notNull().default(false),
  page_url: text("page_url"),
  page_id: text("page_id"),
  encrypted_token: text("encrypted_token"),
  webhook_url: text("webhook_url"),
  default_hashtags: text("default_hashtags"),
  last_tested_at: timestamp("last_tested_at", { withTimezone: true }),
  last_test_status: text("last_test_status"),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export interface PlerdyProgressSnapshot {
  site_id: number;
  synced_at: string;
  period: {
    from: string;
    to: string;
    days_with_data: number;
  };
  totals: {
    sessions: number;
    pageviews: number;
    unique_visitors: number;
    pageviews_per_session: number;
    new_visitors: number;
    returning_visitors: number;
    new_share_pct: number;
  };
  daily: Array<{
    date: string;
    sessions: number;
    pageviews: number;
  }>;
  devices: Array<{
    device: string;
    sessions: number;
    share_pct: number;
  }>;
  channels: Array<{
    channel: string;
    pageviews: number;
    share_pct: number;
  }>;
  countries: Array<{
    country: string;
    sessions: number;
  }>;
  seo: {
    scan_date: string | null;
    pages_with_issues: number;
    total_issues: number;
    issue_tally: Record<string, number>;
    pages: Array<{
      url: string;
      issues: string[];
    }>;
  };
}

export const analyticsSnapshots = pgTable("analytics_snapshots", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  site_id: integer("site_id").notNull(),
  period_from: text("period_from").notNull(),
  period_to: text("period_to").notNull(),
  payload: jsonb("payload").$type<PlerdyProgressSnapshot>().notNull(),
  synced_at: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PaymentWebhookLogRow = typeof paymentWebhookLogs.$inferSelect;
export type AdminUserRow = typeof adminUsers.$inferSelect;
export type CustomerUserRow = typeof customerUsers.$inferSelect;
export type CustomerOauthAccountRow = typeof customerOauthAccounts.$inferSelect;
export type NotificationLogRow = typeof notificationLogs.$inferSelect;
export type NewsSourceRow = typeof newsSources.$inferSelect;
export type NewsItemRow = typeof newsItems.$inferSelect;
export type ArticleRow = typeof articles.$inferSelect;
export type SocialPublishJobRow = typeof socialPublishJobs.$inferSelect;
export type ContentChannelSettingRow = typeof contentChannelSettings.$inferSelect;
export type AnalyticsSnapshotRow = typeof analyticsSnapshots.$inferSelect;
