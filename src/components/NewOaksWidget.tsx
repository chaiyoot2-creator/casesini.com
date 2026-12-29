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
}

export interface NewOaksWidgetProps {
  chatbotId: string;
  scriptUrl: string;
  siteUrl?: string;
}

const SCRIPT_ELEMENT_ID = "casesini-newoaks-embed";

/**
 * Privacy-guarded NewOaks AI floating chat bubble loader.
 * - Mounts ONLY on public storefront pages (never on /admin, /checkout, /account, /track, /login).
 * - If a user navigates via SPA into an excluded route after loading the widget,
 *   forces a clean hard reload so third-party scripts/DOM are completely unloaded.
 */
export function NewOaksWidget({
  chatbotId,
  scriptUrl,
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

    const script = document.createElement("script");
    script.id = SCRIPT_ELEMENT_ID;
    script.type = "module";
    script.async = true;
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.src = safeSrc;
    script.setAttribute("data-chatbot-id", cleanId);
    document.body.appendChild(script);
  }, [pathname, chatbotId, scriptUrl, siteUrl]);

  return null;
}
