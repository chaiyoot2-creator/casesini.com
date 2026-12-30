import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/auth";
import { testFacebookChannel } from "@/lib/content/facebook";
import { testGlobalGptChannel } from "@/lib/content/globalgpt";
import { testWebhookChannel } from "@/lib/content/webhook";

export const dynamic = "force-dynamic";

const testChannelSchema = z.object({
  channel: z.enum(["facebook_page", "webhook", "globalgpt_ai"]),
});

export async function POST(request: Request) {
  if (!verifyAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = await request.json();
  const parsed = testChannelSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  if (parsed.data.channel === "facebook_page") {
    const result = await testFacebookChannel();
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  if (parsed.data.channel === "globalgpt_ai") {
    const result = await testGlobalGptChannel();
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  const result = await testWebhookChannel();
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
