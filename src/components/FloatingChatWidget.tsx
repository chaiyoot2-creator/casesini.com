"use client";

import React, { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import {
  ExternalLink,
  Loader2,
  MessageCircle,
  Sparkles,
  X,
} from "lucide-react";
import {
  SOCIAL_CHAT_CHANNELS,
  type SocialChatChannelId,
} from "@/lib/social-channels";
import { isNewOaksExcludedPath } from "@/lib/integrations/newoaks";

export { SOCIAL_CHAT_CHANNELS };

export function LineIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
    </svg>
  );
}

export function FacebookIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.267h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
    </svg>
  );
}

export function WhatsAppIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.07 0C5.49 0 .14 5.35.14 11.93c0 2.1.55 4.15 1.59 5.96L0 24l6.28-1.65a11.9 11.9 0 0 0 5.79 1.48h.01c6.58 0 11.93-5.35 11.93-11.93 0-3.19-1.24-6.18-3.49-8.42zM12.08 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98.99-3.63-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.87-9.9 9.87zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35z" />
    </svg>
  );
}

function ChannelIcon({ id }: { id: SocialChatChannelId }) {
  if (id === "line") return <LineIcon className="h-5 w-5 text-white" />;
  if (id === "facebook") return <FacebookIcon className="h-5 w-5 text-white" />;
  return <WhatsAppIcon className="h-5 w-5 text-white" />;
}

export interface FloatingChatWidgetProps {
  aiChat?: {
    enabled: boolean;
    chatbotId?: string;
    domain?: string;
    iframeUrl: string | null;
    iframeScriptUrl?: string | null;
  };
}

declare global {
  interface Window {
    chatpilotIframeConfig?: {
      chatbotId: string;
      domain: string;
    };
  }
}

const NEWOAKS_IFRAME_SCRIPT_ID = "casesini-newoaks-iframe-script";

/**
 * Unified single bottom-right floating chat hub combining:
 * - Tab 1: NewOaks AI Assistant (lazy-loaded embed.iframe.js + iframe, excluded from sensitive routes)
 * - Tab 2: Direct human support channels (LINE Official, Facebook Page, WhatsApp)
 *
 * One clean button keeps both desktop and mobile screens uncluttered.
 */
export function FloatingChatWidget({ aiChat }: FloatingChatWidgetProps = {}) {
  const t = useTranslations("chatWidget");
  const pathname = usePathname();
  const canShowAi = Boolean(
    aiChat?.enabled &&
      aiChat.chatbotId &&
      aiChat.iframeUrl &&
      aiChat.iframeScriptUrl &&
      !isNewOaksExcludedPath(pathname)
  );

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"ai" | "channels">("ai");
  const [aiLoaded, setAiLoaded] = useState(false);
  const [loadedScriptUrl, setLoadedScriptUrl] = useState<string | null>(null);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [loadedIframeUrl, setLoadedIframeUrl] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const effectiveTab: "ai" | "channels" = canShowAi ? activeTab : "channels";
  const scriptReady = Boolean(
    aiChat?.iframeScriptUrl && loadedScriptUrl === aiChat.iframeScriptUrl
  );
  const iframeReady = Boolean(
    scriptReady && aiChat?.iframeUrl && loadedIframeUrl === aiChat.iframeUrl
  );

  useEffect(() => {
    if (!canShowAi || !aiLoaded || !aiChat?.chatbotId || !aiChat?.iframeScriptUrl) {
      return;
    }

    const scriptSrc = aiChat.iframeScriptUrl;
    const chatbotId = aiChat.chatbotId;
    const domain = aiChat.domain || "https://www.newoaks.ai";
    let cancelled = false;

    window.chatpilotIframeConfig = { chatbotId, domain };

    const handleLoad = () => {
      if (cancelled) return;
      const el = document.getElementById(NEWOAKS_IFRAME_SCRIPT_ID) as HTMLScriptElement | null;
      if (el) {
        el.dataset.loaded = "true";
      }
      setScriptFailed(false);
      setLoadedScriptUrl(scriptSrc);
    };

    const handleError = () => {
      if (cancelled) return;
      setScriptFailed(true);
    };

    const existing = document.getElementById(
      NEWOAKS_IFRAME_SCRIPT_ID
    ) as HTMLScriptElement | null;

    if (existing && existing.src === scriptSrc) {
      if (existing.dataset.loaded === "true") {
        Promise.resolve().then(() => {
          if (!cancelled) {
            setScriptFailed(false);
            setLoadedScriptUrl(scriptSrc);
          }
        });
        return () => {
          cancelled = true;
        };
      }
      existing.addEventListener("load", handleLoad);
      existing.addEventListener("error", handleError);
      return () => {
        cancelled = true;
        existing.removeEventListener("load", handleLoad);
        existing.removeEventListener("error", handleError);
      };
    }

    if (existing) {
      existing.remove();
    }

    const script = document.createElement("script");
    script.id = NEWOAKS_IFRAME_SCRIPT_ID;
    script.src = scriptSrc;
    script.async = true;
    script.charset = "utf-8";
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    document.body.appendChild(script);

    return () => {
      cancelled = true;
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };
  }, [canShowAi, aiLoaded, aiChat?.chatbotId, aiChat?.domain, aiChat?.iframeScriptUrl]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  // Keep Admin dashboards unobstructed
  if (pathname?.includes("/admin")) {
    return null;
  }

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next && canShowAi && effectiveTab === "ai") {
        setAiLoaded(true);
      }
      return next;
    });
  };

  const handleSelectTab = (tab: "ai" | "channels") => {
    setActiveTab(tab);
    if (tab === "ai" && canShowAi) {
      setAiLoaded(true);
    }
  };

  const panelWidthClass =
    canShowAi && effectiveTab === "ai"
      ? "w-[376px] max-w-[calc(100vw-2rem)]"
      : "w-[320px] max-w-[calc(100vw-2rem)]";

  return (
    <div
      ref={containerRef}
      className="fixed right-4 bottom-4 z-40 flex flex-col items-end gap-3 sm:right-6 sm:bottom-6"
    >
      {/* Unified Hub Popover (kept mounted once AI loads on public routes to preserve chat history) */}
      <div
        id="casesini-chat-popover"
        role="dialog"
        aria-label={t("title")}
        aria-hidden={!open}
        className={`${open ? "flex" : "hidden"} ${panelWidthClass} flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl transition-[width] duration-200`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                {t("title")}
              </p>
            </div>
            <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
              {t("subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="shrink-0 rounded-lg p-1 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
            aria-label={t("close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented 2-Tab Switcher (only shown when AI Assistant is enabled on public routes) */}
        {canShowAi ? (
          <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2">
            <button
              type="button"
              onClick={() => handleSelectTab("ai")}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                effectiveTab === "ai"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm ring-1 ring-[var(--border-strong)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-amber-text)]" />
              <span>{t("tabAi")}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab("channels")}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                effectiveTab === "channels"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm ring-1 ring-[var(--border-strong)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5 text-[var(--accent-emerald-text)]" />
              <span>{t("tabChannels")}</span>
            </button>
          </div>
        ) : null}

        {/* Tab 1: NewOaks AI Assistant (unmounted completely on excluded privacy routes) */}
        {canShowAi && aiLoaded && aiChat?.iframeUrl ? (
          <div
            className={`relative h-[460px] max-h-[62vh] w-full bg-white ${
              effectiveTab === "ai" ? "block" : "hidden"
            }`}
          >
            {scriptFailed ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--bg-surface)] px-6 text-center text-xs text-[var(--ink-muted)]">
                <p>{t("subtitle")}</p>
                <button
                  type="button"
                  onClick={() => handleSelectTab("channels")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-[#111318] transition-all hover:brightness-105"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{t("tabChannels")}</span>
                </button>
              </div>
            ) : (
              <>
                {!iframeReady ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--bg-surface)] text-xs text-[var(--ink-muted)]">
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-amber-text)]" />
                    <span>{t("aiLoading")}</span>
                  </div>
                ) : null}
                {scriptReady ? (
                  <iframe
                    id="chatbot-iframe"
                    src={aiChat.iframeUrl}
                    title="CASESINI AI Assistant"
                    className="h-full w-full border-0"
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={() => setLoadedIframeUrl(aiChat.iframeUrl)}
                  />
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {/* Tab 2: 3 Direct Social Channels */}
        <div className={effectiveTab === "channels" ? "block" : "hidden"}>
          <div className="space-y-2 p-3">
            {SOCIAL_CHAT_CHANNELS.map((ch) => (
              <a
                key={ch.id}
                href={ch.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="group flex min-h-[54px] items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm transition-transform group-hover:scale-105"
                  style={{ backgroundColor: ch.brandBg }}
                >
                  <ChannelIcon id={ch.id} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--ink-primary)]">
                      {t(`channels.${ch.id}.name`)}
                    </span>
                    {ch.recommended ? (
                      <span className="rounded-full bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald-text)]">
                        {t("recommendedBadge")}
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-xs text-[var(--ink-muted)]">
                    {t(`channels.${ch.id}.desc`)}
                  </p>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-[var(--ink-subtle)] transition-colors group-hover:text-[var(--ink-primary)]" />
              </a>
            ))}
          </div>

          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2 text-center text-[11px] text-[var(--ink-muted)]">
            {t("hoursNote")}
          </div>
        </div>
      </div>

      {/* Single Clean Bottom-Right Trigger Button */}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-controls="casesini-chat-popover"
        aria-label={open ? t("close") : t("fabLabel")}
        className="group inline-flex items-center gap-2 rounded-full border border-[var(--accent-amber)] bg-[var(--accent-amber)] px-4 py-3 text-sm font-semibold text-[#111318] shadow-[0_10px_30px_rgba(245,158,11,0.35)] transition-all hover:scale-[1.03] hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)] active:scale-95"
      >
        <span className="relative flex h-5 w-5 items-center justify-center">
          {open ? (
            <X className="h-5 w-5" />
          ) : (
            <>
              <MessageCircle className="h-5 w-5 fill-current" />
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-80" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full border border-[#111318] bg-emerald-500" />
              </span>
            </>
          )}
        </span>
        <span className="whitespace-nowrap">
          {open ? t("close") : t("fabLabel")}
        </span>
        {!open && canShowAi ? (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#111318]/15 px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#111318]">
            <Sparkles className="h-3 w-3" />
            {t("aiBadge")}
          </span>
        ) : null}
      </button>
    </div>
  );
}
