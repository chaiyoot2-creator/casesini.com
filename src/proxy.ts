import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const handleI18nRouting = createMiddleware(routing);

/**
 * Next.js 16 Proxy convention (replaces deprecated middleware.ts).
 * Routes locale prefixes (/th, /en) while explicitly excluding /api/*
 * (so /api/webhooks/* and /api/mcp* are never redirected), /_next/*,
 * /_vercel/*, and static files with extensions.
 */
export function proxy(request: NextRequest) {
  return handleI18nRouting(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
