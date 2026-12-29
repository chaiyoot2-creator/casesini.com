"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";
import { Link } from "./navigation";

export function ResetPasswordClient() {
  const t = useTranslations("account");
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : t("resetTokenInvalid")
  );
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError(t("resetTokenInvalid"));
      return;
    }
    if (password.length < 8) {
      setError(t("errorPasswordLength"));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.code === "INVALID_RESET_TOKEN"
            ? t("resetTokenInvalid")
            : data.error || t("errorGeneric")
        );
        return;
      }
      setDone(true);
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container-lab py-10 sm:py-14">
      <div className="mx-auto max-w-md space-y-6">
        <div className="text-center space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink-primary)]">
            {t("resetPasswordTitle")}
          </h1>
          <p className="thai-copy text-sm text-[var(--ink-muted)]">
            {t("resetPasswordDesc")}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-4">
          {done ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--accent-emerald-border)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald-text)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <p className="thai-copy text-sm text-[var(--ink-primary)]">
                {t("resetPasswordSuccess")}
              </p>
              <Link href="/login" className="btn-primary w-full justify-center">
                {t("backToLogin")}
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error ? (
                <div className="callout-rose flex items-start gap-2 text-xs text-[var(--accent-rose-text)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div>
                <label htmlFor="reset-password" className="field-label">
                  {t("fieldNewPassword")}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                  <input
                    id="reset-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("placeholderPassword")}
                    minLength={8}
                    required
                    className="field-input pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)]"
                    aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !token}
                className="btn-primary w-full justify-center"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                <span>{t("resetPasswordSubmit")}</span>
              </button>

              <div className="text-center">
                <Link
                  href="/login"
                  className="text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline"
                >
                  {t("backToLogin")}
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
