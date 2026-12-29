import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import * as schema from "@/db/schema";
import { getSiteUrl } from "@/lib/env";
import { createPasswordResetToken } from "@/lib/customer-auth";
import { sendResendEmail } from "@/lib/notifications/email";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const forgotSchema = z.object({
  email: z.string().trim().email().max(200),
  locale: z.enum(["th", "en"]).optional().default("th"),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit({
    key: `forgot-pw-ip:${ip}`,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: "Too many reset requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(ipRl.retryAfterSeconds) } }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = forgotSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const emailRl = checkRateLimit({
    key: `forgot-pw-email:${normalizedEmail}`,
    limit: 3,
    windowMs: 15 * 60 * 1000,
  });
  if (!emailRl.allowed) {
    // Still return 200 to avoid account enumeration
    return NextResponse.json({ ok: true });
  }

  const db = await ensureDbReady();
  const [user] = await db
    .select()
    .from(schema.customerUsers)
    .where(sql`LOWER(${schema.customerUsers.email}) = ${normalizedEmail}`)
    .limit(1);

  if (user && user.is_active && user.email) {
    const token = createPasswordResetToken({
      id: user.id,
      email: user.email,
      ver: user.token_version ?? 1,
    });
    const siteUrl = getSiteUrl();
    const resetUrl = `${siteUrl}/${parsed.data.locale}/reset-password?token=${encodeURIComponent(token)}`;

    const isTh = parsed.data.locale === "th";
    const subject = isTh
      ? "รีเซ็ตรหัสผ่านบัญชี CASESINI"
      : "Reset your CASESINI password";
    const html = isTh
      ? `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;">
          <h2>รีเซ็ตรหัสผ่านบัญชี CASESINI</h2>
          <p>เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับอีเมลนี้ กดปุ่มด้านล่างเพื่อดำเนินการ (ลิงก์หมดอายุใน 30 นาที):</p>
          <p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#f59e0b;color:#111;text-decoration:none;border-radius:8px;font-weight:bold;">ตั้งรหัสผ่านใหม่</a></p>
          <p style="font-size:12px;color:#666;">หากคุณไม่ได้เป็นผู้ส่งคำขอ สามารถเพิกเฉยอีเมลนี้ได้อย่างปลอดภัย</p>
        </div>`
      : `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;">
          <h2>Reset your CASESINI password</h2>
          <p>We received a request to reset the password for your account. Click the button below within 30 minutes:</p>
          <p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#f59e0b;color:#111;text-decoration:none;border-radius:8px;font-weight:bold;">Set New Password</a></p>
          <p style="font-size:12px;color:#666;">If you did not request this, you can safely ignore this email.</p>
        </div>`;

    await sendResendEmail({
      to: user.email,
      subject,
      html,
    }).catch((err) => {
      console.error("[auth/forgot-password] Email send error:", err);
    });
  }

  return NextResponse.json({ ok: true });
}
