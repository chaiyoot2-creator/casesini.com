import type { Metadata } from "next";
import { getSiteUrl } from "@/lib/env";

export type SupportedLocale = "th" | "en";

export function normalizePath(path: string): string {
  if (!path || path === "/") return "";
  return path.startsWith("/") ? path : `/${path}`;
}

export function buildLocaleUrl(locale: SupportedLocale, path = ""): string {
  const siteUrl = getSiteUrl();
  const suffix = normalizePath(path);
  return `${siteUrl}/${locale}${suffix}`;
}

export function buildLocaleAlternates(
  locale: SupportedLocale,
  path = ""
): NonNullable<Metadata["alternates"]> {
  const thUrl = buildLocaleUrl("th", path);
  const enUrl = buildLocaleUrl("en", path);
  return {
    canonical: locale === "en" ? enUrl : thUrl,
    languages: {
      th: thUrl,
      en: enUrl,
      "x-default": thUrl,
    },
  };
}

export function buildSocialMetadata(options: {
  locale: SupportedLocale;
  path?: string;
  title: string;
  description: string;
  images?: string[];
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  const siteUrl = getSiteUrl();
  const url = buildLocaleUrl(options.locale, options.path ?? "");
  const resolvedImages = (options.images ?? [])
    .filter((img) => Boolean(img && img.trim()))
    .map((img) => (img.startsWith("http") ? img : `${siteUrl}${img.startsWith("/") ? img : `/${img}`}`));

  return {
    openGraph: {
      type: options.type ?? "website",
      siteName: "CASESINI",
      locale: options.locale === "th" ? "th_TH" : "en_US",
      alternateLocale: options.locale === "th" ? ["en_US"] : ["th_TH"],
      url,
      title: options.title,
      description: options.description,
      ...(resolvedImages.length > 0 ? { images: resolvedImages } : {}),
    },
    twitter: {
      card: resolvedImages.length > 0 ? "summary_large_image" : "summary",
      title: options.title,
      description: options.description,
      ...(resolvedImages.length > 0 ? { images: resolvedImages } : {}),
    },
  };
}

export function getSearchVerificationMeta(): Metadata["verification"] | undefined {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();
  if (!google && !bing) return undefined;

  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}

export const NOINDEX_ROBOTS: NonNullable<Metadata["robots"]> = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false,
  },
};
