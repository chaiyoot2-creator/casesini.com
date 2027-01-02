/**
 * Idempotent PostgreSQL DDL executed by ensureDbReady() on both
 * node-postgres (production VPS) and PGlite (local dev & tests).
 */
export const SCHEMA_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS fx_rules (
    id TEXT PRIMARY KEY,
    cny_to_thb NUMERIC(12, 4) NOT NULL,
    usd_to_thb NUMERIC(12, 4) NOT NULL,
    china_domestic_cny NUMERIC(12, 2) NOT NULL DEFAULT 12,
    shipping_thb_per_kg NUMERIC(12, 2) NOT NULL DEFAULT 180,
    customs_vat_buffer_pct NUMERIC(6, 2) NOT NULL DEFAULT 7,
    gateway_fee_buffer_pct NUMERIC(6, 2) NOT NULL DEFAULT 3.6,
    category_margins JSONB NOT NULL,
    category_default_weights_g JSONB NOT NULL,
    rounding_thb TEXT NOT NULL DEFAULT 'end_90',
    is_active BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    source_platform TEXT NOT NULL DEFAULT 'manual',
    source_url TEXT,
    source_item_id TEXT,
    source_endpoint_used TEXT,
    source_fetched_at TIMESTAMPTZ,
    source_price_range TEXT,
    eta_min_days INTEGER NOT NULL DEFAULT 7,
    eta_max_days INTEGER NOT NULL DEFAULT 15,
    th_content JSONB NOT NULL,
    en_content JSONB NOT NULL,
    images JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sku TEXT NOT NULL UNIQUE,
    supplier_sku_id TEXT,
    source_variant_name TEXT,
    name_th TEXT NOT NULL,
    name_en TEXT NOT NULL,
    attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_price NUMERIC(12, 2) NOT NULL,
    source_currency TEXT NOT NULL DEFAULT 'CNY',
    moq INTEGER NOT NULL DEFAULT 1,
    tier_prices JSONB,
    weight_g INTEGER,
    weight_estimated BOOLEAN NOT NULL DEFAULT true,
    stock_status TEXT NOT NULL DEFAULT 'preorder',
    source_image_url TEXT,
    hosted_image_url TEXT,
    override_thb NUMERIC(12, 2),
    override_usd NUMERIC(12, 2),
    price_thb NUMERIC(12, 2) NOT NULL,
    price_usd NUMERIC(12, 2) NOT NULL,
    est_margin_pct NUMERIC(6, 2) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS preorder_batches (
    id TEXT PRIMARY KEY,
    batch_code TEXT NOT NULL UNIQUE,
    supplier_po_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    warehouse_code TEXT,
    stage TEXT NOT NULL DEFAULT 'ordered',
    eta_arrival_th TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    shipping_address JSONB NOT NULL,
    locale TEXT NOT NULL DEFAULT 'th',
    currency TEXT NOT NULL DEFAULT 'THB',
    subtotal NUMERIC(12, 2) NOT NULL,
    shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12, 2) NOT NULL,
    payment_provider TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    payment_ref TEXT NOT NULL UNIQUE,
    gateway_transaction_id TEXT,
    payment_meta JSONB,
    preorder_consent_at TIMESTAMPTZ NOT NULL,
    batch_id TEXT REFERENCES preorder_batches(id) ON DELETE SET NULL,
    fulfillment_stage TEXT NOT NULL DEFAULT 'awaiting_payment',
    tracking_number TEXT,
    carrier TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    variant_id TEXT NOT NULL REFERENCES product_variants(id),
    sku TEXT NOT NULL,
    supplier_sku_id TEXT,
    source_url TEXT,
    source_variant_name TEXT,
    title_snapshot TEXT NOT NULL,
    qty INTEGER NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    currency TEXT NOT NULL,
    source_price_snapshot NUMERIC(12, 2) NOT NULL,
    source_currency_snapshot TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS order_timeline_events (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    note_th TEXT,
    note_en TEXT,
    tracking_number TEXT,
    carrier TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner',
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS payment_webhook_logs (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    event_id TEXT UNIQUE,
    raw_payload TEXT NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT false,
    processed BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE INDEX IF NOT EXISTS idx_products_category_status ON products(category, status);`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_fulfillment_stage ON orders(fulfillment_stage);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_batch_id ON orders(batch_id);`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);`,
  `CREATE INDEX IF NOT EXISTS idx_order_timeline_order_id ON order_timeline_events(order_id);`,

  // Additive upgrades for China procurement & batch tracking (safe on existing DBs)
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS procurement_status TEXT NOT NULL DEFAULT 'pending';`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS supplier_po_ref TEXT;`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS cn_tracking_number TEXT;`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS actual_source_cost NUMERIC(12, 2);`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS procurement_note TEXT;`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS bought_at TIMESTAMPTZ;`,
  `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS qc_passed_at TIMESTAMPTZ;`,

  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS shipping_agent TEXT;`,
  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS cn_master_tracking TEXT;`,
  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS transport_mode TEXT NOT NULL DEFAULT 'hand_carry_air';`,
  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS carrier_person TEXT;`,
  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS flight_or_round TEXT;`,
  `ALTER TABLE preorder_batches ADD COLUMN IF NOT EXISTS notes TEXT;`,

  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS line_user_id TEXT;`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS line_linked_at TIMESTAMPTZ;`,

  `CREATE TABLE IF NOT EXISTS notification_logs (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    channel TEXT NOT NULL,
    recipient TEXT,
    status TEXT NOT NULL,
    subject_or_title TEXT,
    payload_preview TEXT,
    provider_message_id TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `ALTER TABLE products ADD COLUMN IF NOT EXISTS video_url TEXT;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS video_subtitles JSONB;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS auto_price_sync BOOLEAN NOT NULL DEFAULT true;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS last_price_synced_at TIMESTAMPTZ;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS last_sync_status TEXT;`,

  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS source_regular_price NUMERIC(12, 2);`,
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS source_promo_price NUMERIC(12, 2);`,
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS compare_at_thb NUMERIC(12, 2);`,
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS compare_at_usd NUMERIC(12, 2);`,
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS wholesale_tiers_thb JSONB;`,

  `CREATE INDEX IF NOT EXISTS idx_order_items_procurement_status ON order_items(procurement_status);`,
  `CREATE INDEX IF NOT EXISTS idx_notification_logs_order_id ON notification_logs(order_id);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_line_user_id ON orders(line_user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_gateway_txn_id ON orders(gateway_transaction_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_fx_rules_single_active ON fx_rules(is_active) WHERE is_active = true;`,
  `ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;`,

  // Customer Membership & Social OAuth (Google, LINE, Facebook)
  `CREATE TABLE IF NOT EXISTS customer_users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    name TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    password_hash TEXT,
    default_shipping_address JSONB,
    line_user_id TEXT UNIQUE,
    token_version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS customer_oauth_accounts (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customer_users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    provider_account_id TEXT NOT NULL,
    provider_email TEXT,
    provider_name TEXT,
    provider_avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_account_id)
  );`,

  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id TEXT REFERENCES customer_users(id) ON DELETE SET NULL;`,
  `ALTER TABLE customer_users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;`,
  `CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);`,
  `CREATE INDEX IF NOT EXISTS idx_customer_oauth_customer_id ON customer_oauth_accounts(customer_id);`,

  // SEO News & Content Studio
  `CREATE TABLE IF NOT EXISTS news_sources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    feed_url TEXT NOT NULL UNIQUE,
    site_url TEXT NOT NULL,
    trust_tier TEXT NOT NULL DEFAULT 'tier1',
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    last_fetched_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS news_items (
    id TEXT PRIMARY KEY,
    source_id TEXT REFERENCES news_sources(id) ON DELETE SET NULL,
    source_name TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    summary TEXT,
    image_url TEXT,
    published_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'new',
    article_id TEXT,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS articles (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    article_type TEXT NOT NULL DEFAULT 'news_seo',
    category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    cover_image_url TEXT,
    cover_image_alt_th TEXT,
    cover_image_alt_en TEXT,
    th_content JSONB NOT NULL,
    en_content JSONB NOT NULL,
    related_product_slugs JSONB NOT NULL DEFAULT '[]'::jsonb,
    related_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    scheduled_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    auto_indexnow BOOLEAN NOT NULL DEFAULT true,
    indexnow_pinged_at TIMESTAMPTZ,
    created_by TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS social_publish_jobs (
    id TEXT PRIMARY KEY,
    article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    post_format TEXT NOT NULL DEFAULT 'photo',
    sync_with_article BOOLEAN NOT NULL DEFAULT true,
    status TEXT NOT NULL DEFAULT 'draft',
    caption TEXT NOT NULL,
    link_url TEXT,
    image_url TEXT,
    scheduled_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    external_post_id TEXT,
    external_post_url TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (article_id, platform)
  );`,

  `CREATE TABLE IF NOT EXISTS content_channel_settings (
    id TEXT PRIMARY KEY,
    is_enabled BOOLEAN NOT NULL DEFAULT false,
    page_url TEXT,
    page_id TEXT,
    encrypted_token TEXT,
    webhook_url TEXT,
    default_hashtags TEXT,
    last_tested_at TIMESTAMPTZ,
    last_test_status TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE INDEX IF NOT EXISTS idx_news_items_category_status ON news_items(category, status);`,
  `CREATE INDEX IF NOT EXISTS idx_news_items_published_at ON news_items(published_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_articles_status_scheduled ON articles(status, scheduled_at);`,
  `CREATE INDEX IF NOT EXISTS idx_articles_category_status ON articles(category, status);`,
  `CREATE INDEX IF NOT EXISTS idx_social_jobs_status_scheduled ON social_publish_jobs(status, scheduled_at);`,

  `CREATE TABLE IF NOT EXISTS analytics_snapshots (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    site_id INTEGER NOT NULL,
    period_from TEXT NOT NULL,
    period_to TEXT NOT NULL,
    payload JSONB NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  // Phase 1 Catalog Scale Indexes (PostgreSQL 16 + PGlite compatible)
  `CREATE INDEX IF NOT EXISTS idx_products_status_updated ON products(status, updated_at DESC, id DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_products_category_status ON products(category, status, updated_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_products_sync_queue ON products(last_price_synced_at ASC) WHERE auto_price_sync = true AND source_url IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_product_sort ON product_variants(product_id, sort_order);`,

  // Thailand Market Price Comparison (Admin-only, additive & idempotent)
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS th_market_compare JSONB;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS th_market_status TEXT NOT NULL DEFAULT 'unchecked';`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS th_market_checked_at TIMESTAMPTZ;`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS th_market_summary JSONB;`,
  `CREATE INDEX IF NOT EXISTS idx_products_th_market_status ON products(th_market_status);`,
];
