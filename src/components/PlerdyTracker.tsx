"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  buildPlerdyScriptUrl,
  isAllowedPlerdyHost,
  isPlerdyExcludedPath,
  parsePlerdySuid,
} from "@/lib/analytics/plerdy";

interface PlerdyWindow extends Window {
  __plerdyCode?: number;
  _protocol?: string;
  _site_hash_code?: string;
  _suid?: number;
}

export interface PlerdyTrackerProps {
  siteHashCode: string;
  suid: string;
  scriptHost?: string;
  siteUrl?: string;
}

const HASH_CODE_PATTERN = /^[a-f0-9]{16,64}$/i;

export function PlerdyTracker({
  siteHashCode,
  suid,
  scriptHost,
  siteUrl,
}: PlerdyTrackerProps) {
  const pathname = usePathname();

  useEffect(() => {
    const cleanHash = siteHashCode.trim();
    const parsedSuid = parsePlerdySuid(suid);

    if (!HASH_CODE_PATTERN.test(cleanHash) || parsedSuid === null) {
      return;
    }

    if (process.env.NODE_ENV !== "production") {
      return;
    }

    if (!isAllowedPlerdyHost(window.location.hostname, siteUrl)) {
      return;
    }

    if (isPlerdyExcludedPath(pathname)) {
      return;
    }

    const w = window as PlerdyWindow;
    if (w.__plerdyCode) {
      return;
    }

    w.__plerdyCode = 1;
    w._protocol = window.location.protocol === "https:" ? "https://" : "http://";
    w._site_hash_code = cleanHash;
    w._suid = parsedSuid;

    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.dataset.plerdy_code = "1";
    script.src = buildPlerdyScriptUrl(scriptHost);
    document.head.appendChild(script);
  }, [pathname, siteHashCode, suid, scriptHost, siteUrl]);

  return null;
}
