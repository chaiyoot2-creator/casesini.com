import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/env";

const PRIVATE_PATHS = [
  "/api/",
  "/admin",
  "/th/admin",
  "/en/admin",
  "/checkout",
  "/th/checkout",
  "/en/checkout",
  "/track",
  "/th/track",
  "/en/track",
  "/account",
  "/th/account",
  "/en/account",
  "/login",
  "/th/login",
  "/en/login",
  "/register",
  "/th/register",
  "/en/register",
  "/reset-password",
  "/th/reset-password",
  "/en/reset-password",
];

/**
 * Explicitly allows major Search Engines AND AI Search / Discovery Crawlers
 * (Googlebot, Bingbot, OAI-SearchBot, GPTBot, ChatGPT-User, PerplexityBot,
 * ClaudeBot, Claude-SearchBot, anthropic-ai, Applebot) on public storefront,
 * category pages, buying guides, and /llms.txt while keeping private/transactional
 * routes out of indexes.
 */
export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  const allowedAiAndSearchBots = [
    "Googlebot",
    "Bingbot",
    "OAI-SearchBot",
    "GPTBot",
    "ChatGPT-User",
    "PerplexityBot",
    "ClaudeBot",
    "Claude-SearchBot",
    "anthropic-ai",
    "Applebot",
  ];

  const allowedPaths = ["/", "/api/media/"];

  return {
    rules: [
      {
        userAgent: "*",
        allow: allowedPaths,
        disallow: PRIVATE_PATHS,
      },
      ...allowedAiAndSearchBots.map((userAgent) => ({
        userAgent,
        allow: allowedPaths,
        disallow: PRIVATE_PATHS,
      })),
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
