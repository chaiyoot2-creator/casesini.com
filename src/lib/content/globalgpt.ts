import { eq } from "drizzle-orm";
import sharp from "sharp";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { saveMediaFromBuffer, saveMediaFromUrl } from "@/mcp/media";
import {
  assertSafeExternalUrl,
  decryptSecret,
  safeFetchExternal,
} from "./crypto";

export const DEFAULT_GLOBALGPT_BASE_URL = "https://api.glbgpt.com/v1";
export const DEFAULT_GLOBALGPT_CHAT_MODEL = "gpt-5.4-mini";
export const DEFAULT_GLOBALGPT_IMAGE_MODEL = "gpt-image-2.5";

export const SUGGESTED_GLOBALGPT_CHAT_MODELS = [
  "gpt-5.4-mini",
  "gemini-3.8-flash",
  "gpt-4o",
  "claude-sonnet-5",
  "deepseek-v4.1-flash",
] as const;

export const SUGGESTED_GLOBALGPT_IMAGE_MODELS = [
  "gpt-image-2.5",
  "nano-banana-2.1",
  "flux-pro-1.1",
  "seedream-5-0-flash",
] as const;

export type GlobalGptCredentialSource = "db" | "env" | "none";

export interface ResolvedGlobalGptConfig {
  is_enabled: boolean;
  base_url: string;
  api_key: string | null;
  chat_model: string;
  image_model: string;
  credential_source: GlobalGptCredentialSource;
  last_tested_at: Date | null;
  last_test_status: string | null;
}

export interface PartitionedGlobalGptModels {
  chat: string[];
  image: string[];
  all_count: number;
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

/**
 * Validates that the GlobalGPT API base URL is a safe public HTTPS endpoint
 * and strips any trailing slashes.
 */
export function sanitizeGlobalGptBaseUrl(raw?: string | null): string {
  const candidate = raw?.trim() || DEFAULT_GLOBALGPT_BASE_URL;
  const parsed = assertSafeExternalUrl(candidate);
  if (parsed.protocol !== "https:") {
    throw new Error("GlobalGPT Base URL must use https://");
  }
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Resolves GlobalGPT runtime settings from `content_channel_settings` (`id = "globalgpt_ai"`)
 * with `.env` fallback (`GLOBALGPT_API_KEY`, `GLOBALGPT_BASE_URL`, `GLOBALGPT_CHAT_MODEL`, `GLOBALGPT_IMAGE_MODEL`).
 *
 * Column reuse (zero schema migration):
 * - page_url         -> Base URL (default https://api.glbgpt.com/v1)
 * - page_id          -> Chat model ID (default gpt-4o-mini)
 * - default_hashtags -> Image model ID (default gpt-image-2.5)
 * - encrypted_token  -> AES-256-GCM encrypted sk-glb-... API key
 */
export async function resolveGlobalGptConfig(): Promise<ResolvedGlobalGptConfig> {
  const db = await ensureDbReady();
  const [row] = await db
    .select()
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, "globalgpt_ai"))
    .limit(1);

  const dbKey = safeDecrypt(row?.encrypted_token);
  const envKey = process.env.GLOBALGPT_API_KEY?.trim() || null;
  const apiKey = dbKey || envKey;

  const rawBaseUrl =
    row?.page_url?.trim() ||
    process.env.GLOBALGPT_BASE_URL?.trim() ||
    DEFAULT_GLOBALGPT_BASE_URL;
  let baseUrl = DEFAULT_GLOBALGPT_BASE_URL;
  try {
    baseUrl = sanitizeGlobalGptBaseUrl(rawBaseUrl);
  } catch {
    baseUrl = DEFAULT_GLOBALGPT_BASE_URL;
  }

  const chatModel =
    row?.page_id?.trim() ||
    process.env.GLOBALGPT_CHAT_MODEL?.trim() ||
    DEFAULT_GLOBALGPT_CHAT_MODEL;

  const imageModel =
    row?.default_hashtags?.trim() ||
    process.env.GLOBALGPT_IMAGE_MODEL?.trim() ||
    DEFAULT_GLOBALGPT_IMAGE_MODEL;

  let credentialSource: GlobalGptCredentialSource = "none";
  if (dbKey) {
    credentialSource = "db";
  } else if (envKey) {
    credentialSource = "env";
  }

  return {
    is_enabled: row ? row.is_enabled : Boolean(envKey),
    base_url: baseUrl,
    api_key: apiKey,
    chat_model: chatModel,
    image_model: imageModel,
    credential_source: credentialSource,
    last_tested_at: row?.last_tested_at ?? null,
    last_test_status: row?.last_test_status ?? null,
  };
}

/**
 * Strips optional markdown code fences and extracts the outermost JSON object `{ ... }`.
 */
export function extractJsonObject(rawText: string): string {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return stripped;
  }
  return stripped.slice(firstBrace, lastBrace + 1);
}

/**
 * Partitions raw `/v1/models` items into clean `chat` and `image` model lists,
 * excluding video/audio/embedding models from the chat selector.
 */
export function partitionGlobalGptModels(
  items: Array<{
    id?: string;
    type?: string;
    category?: string;
    modality?: string;
    capabilities?: string[];
  }>
): PartitionedGlobalGptModels {
  const chatSet = new Set<string>();
  const imageSet = new Set<string>();
  let total = 0;

  for (const item of items) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    if (!id) continue;
    total += 1;

    const lowerId = id.toLowerCase();
    const meta = [
      item.type ?? "",
      item.category ?? "",
      item.modality ?? "",
      Array.isArray(item.capabilities) ? item.capabilities.join(" ") : "",
    ]
      .join(" ")
      .toLowerCase();

    const isVideo =
      /video|veo|sora|kling|runway|pika|luma|wan\d|hailuo|minimax-video|seedance/.test(
        lowerId
      ) || meta.includes("video");
    const isAudio =
      /audio|tts|whisper|music|suno|udio|elevenlabs|speech|transcrib/.test(
        lowerId
      ) || meta.includes("audio");
    const isEmbedding =
      /embed|rerank|moderation/.test(lowerId) || meta.includes("embedding");

    const isImage =
      /image|flux|imagen|dall-?e|midjourney|mj-|ideogram|recraft|seedream|nano-banana|banana|gpt-image|qwen-image|hidream|krea|grok-.*image/.test(
        lowerId
      ) || meta.includes("image");

    if (isImage && !isVideo) {
      imageSet.add(id);
      continue;
    }

    if (!isVideo && !isAudio && !isEmbedding) {
      chatSet.add(id);
    }
  }

  return {
    chat: Array.from(chatSet).sort((a, b) => a.localeCompare(b)),
    image: Array.from(imageSet).sort((a, b) => a.localeCompare(b)),
    all_count: total,
  };
}

async function recordGlobalGptTestStatus(statusText: string): Promise<void> {
  const db = await ensureDbReady();
  const now = new Date();
  const [existing] = await db
    .select({ id: schema.contentChannelSettings.id })
    .from(schema.contentChannelSettings)
    .where(eq(schema.contentChannelSettings.id, "globalgpt_ai"))
    .limit(1);

  if (existing) {
    await db
      .update(schema.contentChannelSettings)
      .set({
        last_tested_at: now,
        last_test_status: statusText.slice(0, 240),
        updated_at: now,
      })
      .where(eq(schema.contentChannelSettings.id, "globalgpt_ai"));
  } else {
    await db.insert(schema.contentChannelSettings).values({
      id: "globalgpt_ai",
      is_enabled: false,
      page_url: DEFAULT_GLOBALGPT_BASE_URL,
      page_id: DEFAULT_GLOBALGPT_CHAT_MODEL,
      default_hashtags: DEFAULT_GLOBALGPT_IMAGE_MODEL,
      last_tested_at: now,
      last_test_status: statusText.slice(0, 240),
      updated_at: now,
    });
  }
}

export async function testGlobalGptChannel(options?: {
  fetchImpl?: typeof fetch;
}): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
  models?: PartitionedGlobalGptModels;
}> {
  const cfg = await resolveGlobalGptConfig();
  if (!cfg.api_key) {
    const errMsg = "GlobalGPT API key is not configured";
    await recordGlobalGptTestStatus(`error: ${errMsg}`);
    return { ok: false, error: errMsg };
  }

  try {
    const baseUrl = sanitizeGlobalGptBaseUrl(cfg.base_url);
    const res = await safeFetchExternal(`${baseUrl}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.api_key}`,
        Accept: "application/json",
      },
      timeoutMs: 12_000,
      fetchImpl: options?.fetchImpl,
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      const snippet = bodyText.replace(/\s+/g, " ").slice(0, 140);
      const errMsg = `HTTP ${res.status}${snippet ? `: ${snippet}` : ""}`;
      await recordGlobalGptTestStatus(`error: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    const payload = (await res.json()) as {
      data?: Array<{
        id?: string;
        type?: string;
        category?: string;
        modality?: string;
        capabilities?: string[];
      }>;
      models?: Array<{
        id?: string;
        type?: string;
        category?: string;
        modality?: string;
        capabilities?: string[];
      }>;
    };

    const rawList = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.models)
        ? payload.models
        : [];
    const partitioned = partitionGlobalGptModels(rawList);
    const msg = `Connected (${partitioned.chat.length} chat, ${partitioned.image.length} image models)`;
    await recordGlobalGptTestStatus(`ok: ${msg}`);

    return {
      ok: true,
      message: msg,
      models: partitioned,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Connection failed";
    await recordGlobalGptTestStatus(`error: ${errMsg}`);
    return { ok: false, error: errMsg };
  }
}

export async function callGlobalGptChatJson<T>(options: {
  systemPrompt?: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ data: T; model: string }> {
  const cfg = await resolveGlobalGptConfig();
  if (!cfg.is_enabled || !cfg.api_key) {
    throw new Error("GlobalGPT AI is not enabled or API key is missing");
  }

  const baseUrl = sanitizeGlobalGptBaseUrl(cfg.base_url);
  const model = options.model?.trim() || cfg.chat_model;
  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  if (options.systemPrompt?.trim()) {
    messages.push({ role: "system", content: options.systemPrompt.trim() });
  }
  messages.push({ role: "user", content: options.userPrompt });

  const sendCompletion = async (withResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: options.temperature ?? 0.35,
      max_tokens: options.maxTokens ?? 4000,
    };
    if (withResponseFormat) {
      body.response_format = { type: "json_object" };
    }

    return await safeFetchExternal(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.api_key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      timeoutMs: 60_000,
      fetchImpl: options.fetchImpl,
    });
  };

  let res = await sendCompletion(true);
  // Some models/gateways reject `response_format: { type: "json_object" }` with HTTP 400
  if (res.status === 400) {
    res = await sendCompletion(false);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `GlobalGPT chat failed (HTTP ${res.status}): ${errText.replace(/\s+/g, " ").slice(0, 200)}`
    );
  }

  const json = (await res.json()) as {
    model?: string;
    choices?: Array<{
      message?: { content?: string | Array<{ text?: string }> };
    }>;
  };

  const rawContent = json.choices?.[0]?.message?.content;
  const textContent =
    typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((part) => part?.text ?? "").join("")
        : "";

  if (!textContent.trim()) {
    throw new Error("GlobalGPT returned an empty response");
  }

  const extracted = extractJsonObject(textContent);
  let parsed: T;
  try {
    parsed = JSON.parse(extracted) as T;
  } catch {
    throw new Error("GlobalGPT did not return valid JSON");
  }

  return {
    data: parsed,
    model: json.model || model,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTaskImageUrl(payload: Record<string, unknown>): string | null {
  const output = payload.output as Record<string, unknown> | undefined;
  if (output && typeof output === "object") {
    if (typeof output.url === "string" && output.url.trim()) {
      return output.url.trim();
    }
    if (Array.isArray(output.urls) && typeof output.urls[0] === "string") {
      return output.urls[0].trim();
    }
    if (Array.isArray(output.images)) {
      const first = output.images[0];
      if (typeof first === "string" && first.trim()) return first.trim();
      if (
        first &&
        typeof first === "object" &&
        typeof (first as { url?: unknown }).url === "string"
      ) {
        return ((first as { url: string }).url).trim();
      }
    }
  }
  if (Array.isArray(payload.data)) {
    const first = payload.data[0];
    if (
      first &&
      typeof first === "object" &&
      typeof (first as { url?: unknown }).url === "string"
    ) {
      return ((first as { url: string }).url).trim();
    }
  }
  if (typeof payload.url === "string" && payload.url.trim()) {
    return payload.url.trim();
  }
  return null;
}

/**
 * Generates a cover image via GlobalGPT's async submit-then-poll Tasks API (`POST /v1/tasks`).
 * Never automatically re-submits a failed or timed-out task to avoid double-billing credits.
 */
export async function generateGlobalGptCoverImage(options: {
  prompt: string;
  filenameHint: string;
  model?: string;
  aspectRatio?: string;
  pollIntervalMs?: number;
  maxPolls?: number;
  fetchImpl?: typeof fetch;
}): Promise<{
  url: string;
  width: number | null;
  height: number | null;
  model: string;
  taskId: string;
}> {
  const cfg = await resolveGlobalGptConfig();
  if (!cfg.is_enabled || !cfg.api_key) {
    throw new Error("GlobalGPT AI is not enabled or API key is missing");
  }

  const prompt = options.prompt.trim();
  if (!prompt) {
    throw new Error("Cover image prompt is required");
  }

  const baseUrl = sanitizeGlobalGptBaseUrl(cfg.base_url);
  const model = options.model?.trim() || cfg.image_model;
  const aspectRatio = options.aspectRatio?.trim() || "16:9";
  const pollIntervalMs = options.pollIntervalMs ?? 2_000;
  const maxPolls = options.maxPolls ?? 45;

  // 1. Submit generation task ONCE (never retry automatically)
  const submitRes = await safeFetchExternal(`${baseUrl}/tasks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.api_key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model,
      prompt,
      aspect_ratio: aspectRatio,
    }),
    timeoutMs: 30_000,
    fetchImpl: options.fetchImpl,
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    throw new Error(
      `GlobalGPT task submit failed (HTTP ${submitRes.status}): ${errText.replace(/\s+/g, " ").slice(0, 200)}`
    );
  }

  const submitJson = (await submitRes.json()) as Record<string, unknown>;
  const dataObj = submitJson.data as Record<string, unknown> | undefined;
  const taskId = String(
    submitJson.id ?? submitJson.task_id ?? dataObj?.id ?? ""
  ).trim();

  if (!taskId) {
    throw new Error("GlobalGPT task API did not return a task ID");
  }

  // 2. Poll until succeeded or failed
  let finalPayload: Record<string, unknown> = submitJson;
  let status = String(
    finalPayload.status ?? dataObj?.status ?? "queued"
  ).toLowerCase();

  for (let poll = 0; poll < maxPolls; poll += 1) {
    if (status === "succeeded" || status === "completed") {
      break;
    }
    if (status === "failed" || status === "canceled" || status === "cancelled" || status === "error") {
      const errDetail =
        (finalPayload.error as { message?: string } | string | undefined) ??
        (dataObj?.error as { message?: string } | string | undefined);
      const errStr =
        typeof errDetail === "string"
          ? errDetail
          : typeof errDetail?.message === "string"
            ? errDetail.message
            : "Task failed";
      throw new Error(`GlobalGPT image generation failed: ${errStr}`);
    }

    if (pollIntervalMs > 0) {
      await sleep(pollIntervalMs);
    }

    const pollRes = await safeFetchExternal(
      `${baseUrl}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.api_key}`,
          Accept: "application/json",
        },
        timeoutMs: 15_000,
        fetchImpl: options.fetchImpl,
      }
    );

    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      throw new Error(
        `GlobalGPT task poll failed (HTTP ${pollRes.status}): ${errText.replace(/\s+/g, " ").slice(0, 160)}`
      );
    }

    finalPayload = (await pollRes.json()) as Record<string, unknown>;
    const innerData = finalPayload.data as Record<string, unknown> | undefined;
    status = String(
      finalPayload.status ?? innerData?.status ?? "processing"
    ).toLowerCase();
  }

  if (status !== "succeeded" && status !== "completed") {
    throw new Error(
      `GlobalGPT image task timed out (status: ${status}, taskId: ${taskId}). Do not retry blindly—check your GlobalGPT task history.`
    );
  }

  const imageUrl =
    extractTaskImageUrl(finalPayload) ??
    (finalPayload.data && typeof finalPayload.data === "object"
      ? extractTaskImageUrl(finalPayload.data as Record<string, unknown>)
      : null);

  if (!imageUrl) {
    throw new Error("GlobalGPT succeeded but returned no output image URL");
  }

  assertSafeExternalUrl(imageUrl);

  // 3. Persist locally (use mock-compatible fetch path in unit tests; socket-pinned saveMediaFromUrl in prod)
  let savedUrl: string;
  let width: number | null = null;
  let height: number | null = null;

  if (options.fetchImpl) {
    const imgRes = await safeFetchExternal(imageUrl, {
      method: "GET",
      timeoutMs: 20_000,
      fetchImpl: options.fetchImpl,
    });
    if (!imgRes.ok) {
      throw new Error(`Failed to download generated image (HTTP ${imgRes.status})`);
    }
    const rawBuf = Buffer.from(await imgRes.arrayBuffer());
    const webpBuf = await sharp(rawBuf)
      .resize(1280, 720, { fit: "cover" })
      .webp({ quality: 84 })
      .toBuffer();
    const meta = await sharp(webpBuf).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
    const saved = await saveMediaFromBuffer(webpBuf, options.filenameHint, "image/webp");
    savedUrl = saved.url;
  } else {
    const saved = await saveMediaFromUrl(imageUrl, options.filenameHint);
    savedUrl = saved.url;
  }

  return {
    url: savedUrl,
    width,
    height,
    model,
    taskId,
  };
}
