import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Space_Grotesk, Noto_Sans_Thai, JetBrains_Mono } from "next/font/google";
import { getSiteUrl } from "@/lib/env";
import { getSearchVerificationMeta } from "@/lib/seo/metadata";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-thai",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export function generateMetadata(): Metadata {
  const siteUrl = getSiteUrl();
  const verification = getSearchVerificationMeta();
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: "CASESINI — Precision Hardware Lab & AI Pre-Order",
      template: "%s | CASESINI",
    },
    description:
      "Curated mini PCs, Edge AI developer kits, local LLM workstations, desk telemetry gadgets, and aramid phone cases. 7–15 day direct pre-order to Thailand.",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon.svg", type: "image/svg+xml" },
      ],
      apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
    },
    ...(verification ? { verification } : {}),
  };
}

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("casesini_theme_v1");document.documentElement.dataset.theme=t==="light"?"light":"dark";}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let lang = "th";
  try {
    const resolved = await getLocale();
    if (resolved === "en" || resolved === "th") {
      lang = resolved;
    }
  } catch {
    lang = "th";
  }

  return (
    <html
      lang={lang}
      data-theme="dark"
      className={`${spaceGrotesk.variable} ${notoSansThai.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
