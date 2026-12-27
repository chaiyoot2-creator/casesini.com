import crypto from "node:crypto";

export interface SendLineResult {
  status: "sent" | "mock_sent" | "failed";
  providerMessageId?: string;
  errorMessage?: string;
}

export function isLineConfigured(): boolean {
  return Boolean(
    process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() &&
      process.env.LINE_CHANNEL_SECRET?.trim()
  );
}

/**
 * Constant-time verification of LINE webhook `x-line-signature` header.
 * Fails closed when LINE_CHANNEL_SECRET is unset or signature is missing/invalid.
 */
export function verifyLineWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET?.trim();
  if (!secret || !signatureHeader) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");

  try {
    const a = Buffer.from(signatureHeader.trim(), "base64");
    const b = Buffer.from(expected, "base64");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function pushLineFlexMessage(params: {
  lineUserId: string;
  altText: string;
  bubble: Record<string, unknown>;
}): Promise<SendLineResult> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!token) {
    return {
      status: "mock_sent",
      providerMessageId: `mock-line-${Date.now()}`,
    };
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: params.lineUserId,
        messages: [
          {
            type: "flex",
            altText: params.altText.slice(0, 400),
            contents: params.bubble,
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        status: "failed",
        errorMessage: `LINE push HTTP ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    const requestId = res.headers.get("x-line-request-id") ?? undefined;
    return { status: "sent", providerMessageId: requestId };
  } catch (err) {
    return {
      status: "failed",
      errorMessage:
        err instanceof Error ? err.message : "Failed to push LINE message",
    };
  }
}

export async function replyLineMessages(params: {
  replyToken: string;
  messages: Array<Record<string, unknown>>;
}): Promise<SendLineResult> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!token) {
    return {
      status: "mock_sent",
      providerMessageId: `mock-line-reply-${Date.now()}`,
    };
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        replyToken: params.replyToken,
        messages: params.messages,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        status: "failed",
        errorMessage: `LINE reply HTTP ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    const requestId = res.headers.get("x-line-request-id") ?? undefined;
    return { status: "sent", providerMessageId: requestId };
  } catch (err) {
    return {
      status: "failed",
      errorMessage:
        err instanceof Error ? err.message : "Failed to reply LINE message",
    };
  }
}
