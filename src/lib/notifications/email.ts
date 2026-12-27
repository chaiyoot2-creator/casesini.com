export interface SendEmailResult {
  status: "sent" | "mock_sent" | "failed";
  providerMessageId?: string;
  errorMessage?: string;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.EMAIL_FROM?.trim() || "CASESINI <orders@casesini.com>";

  if (!apiKey) {
    return {
      status: "mock_sent",
      providerMessageId: `mock-email-${Date.now()}`,
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        status: "failed",
        errorMessage: `Resend HTTP ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return {
      status: "sent",
      providerMessageId: data.id,
    };
  } catch (err) {
    return {
      status: "failed",
      errorMessage:
        err instanceof Error ? err.message : "Failed to send email via Resend",
    };
  }
}
