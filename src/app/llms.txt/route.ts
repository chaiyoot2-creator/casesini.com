import { NextResponse } from "next/server";
import { getPublishedProducts } from "@/app/[locale]/_lib/catalog";
import { getSiteUrl } from "@/lib/env";
import { VISIBLE_PRODUCT_CATEGORIES } from "@/components/types";
import { CATEGORY_SEO_MAP } from "@/lib/seo/categories";
import { getPublishedArticles } from "@/lib/content/articles";

export const dynamic = "force-dynamic";

/**
 * Standard llmstxt.org summary for AI answer engines and shopping assistants.
 * Strictly exposes published storefront data only — never supplier URLs,
 * source prices, margins, or internal CN->TH logistics methods.
 */
export async function GET() {
  const siteUrl = getSiteUrl();
  const products = await getPublishedProducts();
  const guides = await getPublishedArticles();

  const lines: string[] = [
    "# CASESINI — Precision Hardware Lab & AI Pre-Order",
    "",
    "> Curated mini PCs, Edge AI developer kits, desktop 128GB Local LLM workstations, Lab Outlet QC-verified refurbished Mini PCs & Mac mini, desktop AI companion robots, programmable AI robotics (6-DOF arms, ROS2 & quadrupeds), desk tech gadgets, OCuLink eGPU docks, and 600D aramid CNC phone cases. Direct international pre-order to Thailand (7–15 days standard; 14–25 days for heavy robotics) with origin hub QC, THB/USD pricing, PaySolutions (PromptPay/Cards/up to 36-month Installments) & PayPal checkout, and 6-stage automated Email & LINE OA tracking.",
    "",
    "## Store Overview",
    `- Website (TH): ${siteUrl}/th`,
    `- Website (EN): ${siteUrl}/en`,
    `- Full Catalog: ${siteUrl}/th/products | ${siteUrl}/en/products`,
    `- Full AI-Readable Product Dump: ${siteUrl}/llms-full.txt`,
    `- XML Sitemap: ${siteUrl}/sitemap.xml`,
    `- Google Shopping / Product Feed: ${siteUrl}/feed/products.xml`,
    "- Delivery Window: 7–15 days to Thailand (with physical QC inspection prior to domestic dispatch)",
    "- Accepted Payments: PaySolutions (Thailand PromptPay QR, Credit/Debit Cards, Installments, TrueMoney) and PayPal (THB domestic / USD international)",
    "",
    "## Hardware Categories",
  ];

  for (const cat of VISIBLE_PRODUCT_CATEGORIES) {
    const info = CATEGORY_SEO_MAP[cat];
    lines.push(
      `- [${info.en.name} (${info.th.name})](${siteUrl}/th/category/${cat}): ${info.en.metaDescription} (EN: ${siteUrl}/en/category/${cat})`
    );
  }

  lines.push("", "## Buying Guides & Comparisons");
  for (const guide of guides) {
    lines.push(
      `- [${guide.en.title}](${siteUrl}/en/guides/${guide.slug}) — ${guide.en.metaDescription} (TH: ${siteUrl}/th/guides/${guide.slug})`
    );
  }

  lines.push("", "## Published Pre-Order Products");
  for (const p of products.slice(0, 50)) {
    const minThb = p.variants.length
      ? Math.min(...p.variants.map((v) => v.price_thb))
      : 0;
    const minUsd = p.variants.length
      ? Math.min(...p.variants.map((v) => v.price_usd))
      : 0;
    lines.push(
      `- [${p.en_content.title}](${siteUrl}/en/products/${p.slug}) | TH: ${siteUrl}/th/products/${p.slug} | From ฿${minThb.toLocaleString("en-US")} ($${minUsd.toLocaleString("en-US")}) | ETA ${p.eta_min_days}–${p.eta_max_days} days`
    );
  }

  lines.push(
    "",
    "## AI Agent Integration (Read-Only MCP)",
    `- Public Streamable HTTP MCP Endpoint (no auth required): ${siteUrl}/api/mcp/public`,
    "- Available read-only tools: `store_search_catalog`, `store_get_product`, `store_track_preorder`",
    ""
  );

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
