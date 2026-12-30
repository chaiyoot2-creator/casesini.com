import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import {
  assertSafeExternalUrl,
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "./crypto";

import {
  resolveGlobalGptConfig,
  sanitizeGlobalGptBaseUrl,
} from "./globalgpt";

export type CredentialSource = "db" | "env" | "none";
export type ChannelSettingId = "facebook_page" | "webhook" | "globalgpt_ai";

export interface ResolvedFacebookChannel {
  is_enabled: boolean;
  page_url: string;
  page_id: string | null;
  access_token: string | null;
  default_hashtags: string;
  credential_source: CredentialSource;
  last_tested_at: Date | null;
  last_test_status: string | null;
}

export interface ResolvedWebhookChannel {
  is_enabled: boolean;
  webhook_url: string | null;
  secret: string | null;
  default_hashtags: string;
  credential_source: CredentialSource;
  last_tested_at: Date | null;
  last_test_status: string | null;
}

export interface PublicChannelStatus {
  id: ChannelSettingId;
  is_enabled: boolean;
  page_url: string | null;
  page_id: string | null;
  webhook_url: string | null;
  default_hashtags: string | null;
  has_token: boolean;
  masked_token: string | null;
  credential_source: CredentialSource;
  last_tested_at: string | null;
  last_test_status: string | null;
}

function safeDecrypt(encrypted: string | null | undefined): string | null {
  if (!encrypted || !encrypted.trim()) return null;
  try {
    const plain = decryptSecret(encrypted);
    return plain.trim() || null;
  } catch {
    return null;
  }
}

export async function resolveFacebookChannel(): Promise<ResolvedFacebookChannel> {
  const db = await ensureDbReady();
  const [row] = await db
    .select()
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, "facebook_page"))
    .limit(1);

  const dbPageId = row?.page_id?.trim() || null;
  const dbToken = safeDecrypt(row?.encrypted_token);
  const envPageId = process.env.FACEBOOK_PAGE_ID?.trim() || null;
  const envToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() || null;

  // Admin DB non-empty values take precedence over .env (allows 60-day token rotation without redeploy)
  const pageId = dbPageId || envPageId;
  const accessToken = dbToken || envToken;

  let credentialSource: CredentialSource = "none";
  if (dbToken || dbPageId) {
    credentialSource = "db";
  } else if (envToken || envPageId) {
    credentialSource = "env";
  }

  return {
    is_enabled: row ? row.is_enabled : Boolean(envPageId && envToken),
    page_url: row?.page_url?.trim() || "https://www.facebook.com/casesini",
    page_id: pageId,
    access_token: accessToken,
    default_hashtags:
      row?.default_hashtags?.trim() ||
      "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews",
    credential_source: credentialSource,
    last_tested_at: row?.last_tested_at ?? null,
    last_test_status: row?.last_test_status ?? null,
  };
}

export async function resolveWebhookChannel(): Promise<ResolvedWebhookChannel> {
  const db = await ensureDbReady();
  const [row] = await db
    .select()
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, "webhook"))
    .limit(1);

  const dbUrl = row?.webhook_url?.trim() || null;
  const dbSecret = safeDecrypt(row?.encrypted_token);
  const envUrl = process.env.SOCIAL_WEBHOOK_URL?.trim() || null;
  const envSecret = process.env.SOCIAL_WEBHOOK_SECRET?.trim() || null;

  const webhookUrl = dbUrl || envUrl;
  const secret = dbSecret || envSecret;

  let credentialSource: CredentialSource = "none";
  if (dbUrl || dbSecret) {
    credentialSource = "db";
  } else if (envUrl || envSecret) {
    credentialSource = "env";
  }

  return {
    is_enabled: row ? row.is_enabled : Boolean(envUrl),
    webhook_url: webhookUrl,
    secret,
    default_hashtags: row?.default_hashtags?.trim() || "#CASESINI #TechNews",
    credential_source: credentialSource,
    last_tested_at: row?.last_tested_at ?? null,
    last_test_status: row?.last_test_status ?? null,
  };
}

export async function listPublicChannelStatuses(): Promise<PublicChannelStatus[]> {
  const [fb, wh, gg] = await Promise.all([
    resolveFacebookChannel(),
    resolveWebhookChannel(),
    resolveGlobalGptConfig(),
  ]);

  return [
    {
      id: "facebook_page",
      is_enabled: fb.is_enabled,
      page_url: fb.page_url,
      page_id: fb.page_id,
      webhook_url: null,
      default_hashtags: fb.default_hashtags,
      has_token: Boolean(fb.access_token),
      masked_token: maskSecret(fb.access_token),
      credential_source: fb.credential_source,
      last_tested_at: fb.last_tested_at?.toISOString() ?? null,
      last_test_status: fb.last_test_status,
    },
    {
      id: "webhook",
      is_enabled: wh.is_enabled,
      page_url: null,
      page_id: null,
      webhook_url: wh.webhook_url,
      default_hashtags: wh.default_hashtags,
      has_token: Boolean(wh.secret),
      masked_token: maskSecret(wh.secret),
      credential_source: wh.credential_source,
      last_tested_at: wh.last_tested_at?.toISOString() ?? null,
      last_test_status: wh.last_test_status,
    },
    {
      id: "globalgpt_ai",
      is_enabled: gg.is_enabled,
      page_url: gg.base_url,
      page_id: gg.chat_model,
      webhook_url: null,
      default_hashtags: gg.image_model,
      has_token: Boolean(gg.api_key),
      masked_token: maskSecret(gg.api_key),
      credential_source: gg.credential_source,
      last_tested_at: gg.last_tested_at?.toISOString() ?? null,
      last_test_status: gg.last_test_status,
    },
  ];
}

export async function updateChannelSetting(input: {
  id: ChannelSettingId;
  is_enabled?: boolean;
  page_url?: string | null;
  page_id?: string | null;
  token?: string | null;
  clear_token?: boolean;
  webhook_url?: string | null;
  default_hashtags?: string | null;
}): Promise<PublicChannelStatus> {
  const db = await ensureDbReady();
  const [existing] = await db
    .select()
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, input.id))
    .limit(1);

  if (input.webhook_url && input.webhook_url.trim()) {
    assertSafeExternalUrl(input.webhook_url.trim());
  }
  let normalizedPageUrl =
    input.page_url !== undefined
      ? input.page_url?.trim() || null
      : (existing?.page_url ?? null);

  if (input.id === "globalgpt_ai" && input.page_url && input.page_url.trim()) {
    normalizedPageUrl = sanitizeGlobalGptBaseUrl(input.page_url.trim());
  } else if (input.page_url && input.page_url.trim()) {
    assertSafeExternalUrl(input.page_url.trim());
  }

  let encryptedToken = existing?.encrypted_token ?? null;
  if (input.clear_token) {
    encryptedToken = null;
  } else if (typeof input.token === "string" && input.token.trim()) {
    encryptedToken = encryptSecret(input.token.trim());
  }

  const now = new Date();
  const values = {
    id: input.id,
    is_enabled:
      input.is_enabled !== undefined
        ? input.is_enabled
        : (existing?.is_enabled ?? false),
    page_url: normalizedPageUrl,
    page_id:
      input.page_id !== undefined
        ? input.page_id?.trim() || null
        : (existing?.page_id ?? null),
    encrypted_token: encryptedToken,
    webhook_url:
      input.webhook_url !== undefined
        ? input.webhook_url?.trim() || null
        : (existing?.webhook_url ?? null),
    default_hashtags:
      input.default_hashtags !== undefined
        ? input.default_hashtags?.trim() || null
        : (existing?.default_hashtags ?? null),
    updated_at: now,
  };

  if (existing) {
    await db
      .update(schema.contentChannelSettings)
      .set(values)
      .where(eq(schema.contentChannelSettings.id, input.id));
  } else {
    await db.insert(schema.contentChannelSettings).values(values);
  }

  const statuses = await listPublicChannelStatuses();
  return statuses.find((s) => s.id === input.id)!;
}
