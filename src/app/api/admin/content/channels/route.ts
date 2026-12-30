import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/auth";
import {
  listPublicChannelStatuses,
  updateChannelSetting,
} from "@/lib/content/channels";
import { resolveGlobalGptConfig } from "@/lib/content/globalgpt";

export const dynamic = "force-dynamic";

const patchChannelSchema = z.object({
  id: z.enum(["facebook_page", "webhook", "globalgpt_ai"]),
  is_enabled: z.boolean().optional(),
  page_url: z.string().url().nullable().optional(),
  page_id: z.string().max(120).nullable().optional(),
  token: z.string().max(2000).nullable().optional(),
  clear_token: z.boolean().optional(),
  webhook_url: z.string().url().nullable().optional(),
  default_hashtags: z.string().max(400).nullable().optional(),
});

export async function GET(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [channels, gg] = await Promise.all([
    listPublicChannelStatuses(),
    resolveGlobalGptConfig(),
  ]);
  return NextResponse.json({
    channels,
    globalgpt_configured: Boolean(gg.is_enabled && gg.api_key),
    globalgpt_chat_model: gg.chat_model,
    globalgpt_image_model: gg.image_model,
    gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    cron_secret_configured: Boolean(process.env.CRON_SECRET?.trim()),
  });
}

export async function PATCH(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const raw = await request.json();
    const parsed = patchChannelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const updated = await updateChannelSetting(parsed.data);
    return NextResponse.json({ channel: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save channel settings",
      },
      { status: 400 }
    );
  }
}
