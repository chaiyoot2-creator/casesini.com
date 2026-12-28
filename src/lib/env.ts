import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  CASESINI_MCP_ADMIN_TOKEN: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_SESSION_SECRET: z.string().min(16).optional(),
  UPLOAD_DIR: z.string().default("./uploads"),
  SEED_DEMO_DATA: z.string().optional(),

  // PaySolutions (Thailand)
  PAYSOLUTIONS_MERCHANT_ID: z.string().optional(),
  PAYSOLUTIONS_API_KEY: z.string().optional(),
  PAYSOLUTIONS_SECRET_KEY: z.string().optional(),
  PAYSOLUTIONS_BASE_URL: z
    .string()
    .url()
    .default("https://apis.paysolutions.asia"),

  // PayPal Checkout v2
  PAYPAL_CLIENT_ID: z.string().optional(),
  PAYPAL_CLIENT_SECRET: z.string().optional(),
  PAYPAL_WEBHOOK_ID: z.string().optional(),
  PAYPAL_ENV: z.enum(["sandbox", "live"]).optional(),
  PAYPAL_MODE: z.enum(["sandbox", "live"]).default("sandbox"),
  NEXT_PUBLIC_PAYPAL_CLIENT_ID: z.string().optional(),

  // Notifications (Resend Email & LINE OA Messaging API)
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  LINE_CHANNEL_ACCESS_TOKEN: z.string().optional(),
  LINE_CHANNEL_SECRET: z.string().optional(),
  NEXT_PUBLIC_LINE_OA_ID: z.string().optional(),

  // Owner Procurement Link Alerts (when a customer pays)
  ADMIN_NOTIFY_EMAIL: z.string().email().optional(),
  ADMIN_LINE_USER_ID: z.string().optional(),

  // SEO & Indexing (IndexNow for Bing / ChatGPT Search + Search Console verification)
  INDEXNOW_API_KEY: z.string().min(8).max(128).optional(),
  GOOGLE_SITE_VERIFICATION: z.string().optional(),
  BING_SITE_VERIFICATION: z.string().optional(),

  // UX Analytics: Plerdy (Heatmaps, Session Replay, Funnels, SEO)
  PLERDY_SITE_HASH_CODE: z.string().optional(),
  PLERDY_SUID: z.string().optional(),
  PLERDY_SCRIPT_HOST: z.string().optional(),
  NEXT_PUBLIC_PLERDY_SITE_HASH_CODE: z.string().optional(),
  NEXT_PUBLIC_PLERDY_SUID: z.string().optional(),
  NEXT_PUBLIC_PLERDY_SCRIPT_HOST: z.string().optional(),
  PLERDY_MCP_URL: z.string().url().optional(),
  PLERDY_MCP_TOKEN: z.string().optional(),

  // SEO News & Content Studio (Scheduled Auto-Publisher + Social Channels + Optional AI Draft)
  CRON_SECRET: z.string().min(12).optional(),
  CONTENT_ENCRYPTION_KEY: z.string().min(16).optional(),
  FACEBOOK_PAGE_ID: z.string().optional(),
  FACEBOOK_PAGE_ACCESS_TOKEN: z.string().optional(),
  SOCIAL_WEBHOOK_URL: z.string().url().optional(),
  SOCIAL_WEBHOOK_SECRET: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cachedEnv && process.env.NODE_ENV === "production") {
    return cachedEnv;
  }
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.warn(
      "[env] Invalid environment configuration:",
      parsed.error.flatten().fieldErrors
    );
    return serverEnvSchema.parse({});
  }
  if (process.env.NODE_ENV === "production") {
    cachedEnv = parsed.data;
  }
  return parsed.data;
}

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || "pglite://./.pglite-data";
}

export function isPostgresUrl(url: string): boolean {
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return raw ? raw.replace(/\/+$/, "") : "http://localhost:3000";
}

export function getUploadDir(): string {
  return process.env.UPLOAD_DIR?.trim() || "./uploads";
}

export function shouldSeedDemoData(): boolean {
  const flag = process.env.SEED_DEMO_DATA?.trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "no") return false;
  if (flag === "true" || flag === "1" || flag === "yes") return true;
  return process.env.NODE_ENV !== "production";
}
