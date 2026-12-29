"use client";

import React, { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { Link, useRouter } from "./navigation";
import { useStore } from "./StoreProviders";
import { FacebookIcon, GoogleIcon, LineIcon } from "./SocialBrandIcons";
import type { ConfiguredOAuthMap } from "@/lib/oauth";
import type { OAuthProvider } from "@/db/schema";

interface AuthClientProps {
  initialMode?: "login" | "register";
  configuredOAuth: ConfiguredOAuthMap;
  initialError?: string | null;
  initialErrorProvider?: string | null;
  nextPath?: string | null;
}

export function AuthClient({
  initialMode = "login",
  configuredOAuth,
  initialError = null,
  initialErrorProvider = null,
  nextPath = null,
}: AuthClientProps) {
  const t = useTranslations("account");
  const locale = useLocale() as "th" | "en";
  const router = useRouter();
  const { refreshCustomer, showToast } = useStore();

  const [mode, setMode] = useState<"login" | "register" | "forgot">(initialMode);
  const [forgotSent, setForgotSent] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (!initialError) return null;
    const prov = initialErrorProvider ? initialErrorProvider.toUpperCase() : "OAuth";
    if (initialError === "oauth_not_configured") {
      return t("oauthNotConfiguredError", { provider: prov });
    }
    if (initialError === "oauth_cancelled") {
      return t("oauthCancelledError", { provider: prov });
    }
    if (initialError === "account_disabled") {
      return t("errorAccountDisabled");
    }
    return t("oauthGenericError", { provider: prov });
  });

  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : `/${locale}/account`;

  const getOAuthHref = (provider: OAuthProvider) => {
    const params = new URLSearchParams({
      locale,
      next: safeNext,
    });
    return `/api/auth/oauth/${provider}?${params.toString()}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "forgot") {
      if (!email.trim() || !email.includes("@")) {
        setError(t("errorEmailRequired"));
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), locale }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data?.error || t("errorGeneric"));
          return;
        }
        setForgotSent(true);
      } catch {
        setError(t("errorGeneric"));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "register" && name.trim().length < 2) {
      setError(t("errorNameRequired"));
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError(t("errorEmailRequired"));
      return;
    }
    if (password.length < (mode === "register" ? 8 : 1)) {
      setError(t("errorPasswordLength"));
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? {
              name: name.trim(),
              email: email.trim(),
              password,
              phone: phone.trim() || undefined,
            }
          : {
              email: email.trim(),
              password,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 409) {
          setError(t("errorEmailExists"));
        } else if (res.status === 401) {
          setError(t("errorInvalidCredentials"));
        } else {
          setError(data?.error || t("errorGeneric"));
        }
        return;
      }

      await refreshCustomer();
      showToast(
        mode === "register" ? t("toastRegistered") : t("toastSignedIn"),
        "success"
      );
      if (safeNext.startsWith(`/${locale}/`)) {
        const relative = safeNext.slice(locale.length + 1) || "/account";
        router.replace(relative);
      } else {
        window.location.assign(safeNext);
      }
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  const socialButtons: Array<{
    provider: OAuthProvider;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      provider: "google",
      label: t("continueWithGoogle"),
      icon: <GoogleIcon className="h-4.5 w-4.5 shrink-0" />,
    },
    {
      provider: "line",
      label: t("continueWithLine"),
      icon: <LineIcon className="h-4.5 w-4.5 shrink-0" />,
    },
    {
      provider: "facebook",
      label: t("continueWithFacebook"),
      icon: <FacebookIcon className="h-4.5 w-4.5 shrink-0" />,
    },
  ];

  return (
    <div className="container-lab py-10 sm:py-14">
      <div className="mx-auto max-w-md space-y-6">
        {/* Heading */}
        <div className="text-center space-y-2">
          <span className="badge-mcp inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t("memberBadge")}
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink-primary)]">
            {mode === "login" ? t("loginTitle") : t("registerTitle")}
          </h1>
          <p className="thai-copy text-sm text-[var(--ink-muted)]">
            {mode === "login" ? t("loginSubtitle") : t("registerSubtitle")}
          </p>
        </div>

        {/* Auth Card */}
        <div className="surface-card rounded-2xl p-6 sm:p-7 space-y-6">
          {/* Mode Switcher */}
          <div
            role="group"
            aria-label={t("authModeGroup")}
            className="surface-elevated grid grid-cols-2 rounded-xl p-1"
          >
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              aria-pressed={mode === "login"}
              className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                mode === "login"
                  ? "bg-[var(--bg-active-pill)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("tabLogin")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              aria-pressed={mode === "register"}
              className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors ${
                mode === "register"
                  ? "bg-[var(--bg-active-pill)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("tabRegister")}
            </button>
          </div>

          {/* Social OAuth Buttons (Google, LINE, Facebook) */}
          <div className="space-y-2.5">
            {socialButtons.map(({ provider, label, icon }) => {
              const ready = configuredOAuth[provider];
              if (ready) {
                return (
                  <a
                    key={provider}
                    href={getOAuthHref(provider)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--bg-elevated-hover)]"
                  >
                    <span className="flex items-center gap-3">
                      {icon}
                      <span>{label}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-[var(--ink-subtle)]" />
                  </a>
                );
              }
              return (
                <button
                  key={provider}
                  type="button"
                  onClick={() =>
                    setError(
                      t("oauthNotConfiguredError", {
                        provider: provider.toUpperCase(),
                      })
                    )
                  }
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-4 py-2.5 text-sm font-semibold text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)]"
                >
                  <span className="flex items-center gap-3">
                    {icon}
                    <span>{label}</span>
                  </span>
                  <span className="badge-spec text-[10px]">
                    {t("oauthSetupBadge")}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Divider */}
          <div className="relative flex items-center justify-center">
            <span className="w-full border-t border-[var(--border-hairline)]" />
            <span className="absolute bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-subtle)]">
              {t("orWithEmail")}
            </span>
          </div>

          {/* Error Banner */}
          {error ? (
            <div role="alert" className="callout-rose flex items-start gap-2.5 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-rose-text)]" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" ? (
              <div>
                <label htmlFor="auth-name" className="field-label">
                  {t("fieldName")}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("placeholderName")}
                    className="field-input pl-10"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="auth-email" className="field-label">
                {t("fieldEmail")}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="field-input pl-10"
                />
              </div>
            </div>

            {mode === "register" ? (
              <div>
                <label htmlFor="auth-phone" className="field-label">
                  {t("fieldPhoneOptional")}
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                  <input
                    id="auth-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="081-234-5678"
                    className="field-input pl-10"
                  />
                </div>
              </div>
            ) : null}

            {mode !== "forgot" ? (
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="field-label">
                    {t("fieldPassword")}
                  </label>
                  {mode === "login" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setForgotSent(false);
                        setError(null);
                      }}
                      className="text-[11px] font-semibold text-[var(--accent-cyan-text)] hover:underline"
                    >
                      {t("forgotPasswordLink")}
                    </button>
                  ) : null}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink-subtle)]" />
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "register" ? 8 : 1}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("placeholderPassword")}
                    className="field-input pl-10 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                    className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            ) : forgotSent ? (
              <div className="callout-emerald text-xs text-[var(--ink-primary)]">
                {t("forgotPasswordSent")}
              </div>
            ) : (
              <p className="thai-copy text-xs text-[var(--ink-muted)]">
                {t("forgotPasswordDesc")}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || (mode === "forgot" && forgotSent)}
              className="btn-primary w-full"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t("submitting")}</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "forgot"
                      ? t("forgotPasswordSubmit")
                      : mode === "login"
                        ? t("submitLogin")
                        : t("submitRegister")}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {mode === "forgot" ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setForgotSent(false);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-[var(--accent-cyan-text)] hover:underline"
                >
                  {t("backToLogin")}
                </button>
              </div>
            ) : null}
          </form>

          <p className="text-center text-xs text-[var(--ink-muted)]">
            {t("guestTrackHint")}{" "}
            <Link
              href="/track"
              className="font-semibold text-[var(--accent-amber-text)] hover:underline"
            >
              {t("guestTrackLink")} →
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
