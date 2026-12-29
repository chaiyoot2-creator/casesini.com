"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  isNewOaksExcludedPath,
  isValidNewOaksChatbotId,
  sanitizeNewOaksScriptUrl,
} from "@/lib/integrations/newoaks";

interface NewOaksWindow extends Window {
  __casesiniNewOaksLoaded?: boolean;
  chatpilotConfig?: {
    chatbotId: string;
    domain: string;
    chatModeOnly?: boolean;
  };
}

export interface NewOaksWidgetProps {
  chatbotId: string;
  scriptUrl: string;
  domain?: string;
  chatModeOnly?: boolean;
  siteUrl?: string;
}

const SCRIPT_ELEMENT_ID = "casesini-newoaks-embed";

/**
 * Privacy-guarded NewOaks AI floating chat bubble loader (matches live `embed.min.js` + `window.chatpilotConfig`).
 * - Mounts ONLY on public storefront pages (never on /admin, /checkout, /account, /track, /login).
 * - If a user navigates via SPA into an excluded route after loading the widget,
 *   forces a clean hard reload so third-party scripts/DOM are completely unloaded.
 */
export function NewOaksWidget({
  chatbotId,
  scriptUrl,
  domain,
  chatModeOnly = true,
  siteUrl,
}: NewOaksWidgetProps) {
  const pathname = usePathname();

  useEffect(() => {
    const cleanId = chatbotId.trim();
    const safeSrc = sanitizeNewOaksScriptUrl(scriptUrl, siteUrl);

    if (!isValidNewOaksChatbotId(cleanId) || !safeSrc) {
      return;
    }

    const w = window as NewOaksWindow;

    if (isNewOaksExcludedPath(pathname)) {
      if (w.__casesiniNewOaksLoaded) {
        window.location.replace(window.location.href);
      }
      return;
    }

    if (w.__casesiniNewOaksLoaded || document.getElementById(SCRIPT_ELEMENT_ID)) {
      return;
    }

    w.__casesiniNewOaksLoaded = true;
    const resolvedDomain = domain?.trim() || new URL(safeSrc).origin;
    w.chatpilotConfig = {
      chatbotId: cleanId,
      domain: resolvedDomain,
      ...(chatModeOnly ? { chatModeOnly: true } : {}),
    };

    const script = document.createElement("script");
    script.id = SCRIPT_ELEMENT_ID;
    script.src = safeSrc;
    script.charset = "utf-8";
    script.defer = true;
    script.referrerPolicy = "strict-origin-when-cross-origin";
    document.body.appendChild(script);
  }, [pathname, chatbotId, scriptUrl, domain, chatModeOnly, siteUrl]);

  return null;
}
