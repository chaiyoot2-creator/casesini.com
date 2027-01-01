import { NextResponse } from "next/server";
import { getPublishedProducts } from "@/app/[locale]/_lib/catalog";
import { getSiteUrl } from "@/lib/env";
import { calculateShippingFee } from "@/lib/payments/shipping";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toAbsoluteUrl(siteUrl: string, pathOrUrl: string): string {
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  return `${siteUrl}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

/**
 * Google Merchant Center / Free Listings RSS 2.0 XML Product Feed (`/feed/products.xml`).
 * Emits one item per published variant with THB landed price and `preorder` availability.
 * Strictly zero internal supplier URLs, source costs, margins, or transport methods.
 */
export async function GET() {
  const siteUrl = getSiteUrl();
  const products = await getPublishedProducts();

  const itemsXml: string[] = [];

  for (const p of products) {
    const baseProductLink = `${siteUrl}/th/products/${p.slug}`;
    const defaultImage = p.images[0] ? toAbsoluteUrl(siteUrl, p.images[0]) : "";
    const availabilityDate = new Date(
      Date.now() + p.eta_max_days * 24 * 60 * 60 * 1000
    ).toISOString();

    for (const v of p.variants) {
      if (v.price_thb <= 0) continue;
      const productLink =
        p.variants.length > 1
          ? `${baseProductLink}?sku=${encodeURIComponent(v.sku)}`
          : baseProductLink;
      const shippingThb = calculateShippingFee(v.price_thb, "THB", "TH");
      const imageUrl = v.hosted_image_url
        ? toAbsoluteUrl(siteUrl, v.hosted_image_url)
        : defaultImage;
      const title =
        p.variants.length > 1
          ? `${p.th_content.title} — ${v.name_th}`
          : p.th_content.title;
      const description =
        p.th_content.meta_description || p.th_content.intro || title;
      const availability =
        v.stock_status === "out_of_stock" ? "out_of_stock" : "preorder";
      const condition =
        p.category === "lab-outlet" ? "refurbished" : "new";

      const hasSale =
        v.compare_at_thb != null && v.compare_at_thb > v.price_thb;
      const regularPrice = hasSale ? v.compare_at_thb! : v.price_thb;

      itemsXml.push(
        [
          "    <item>",
          `      <g:id>${escapeXml(v.sku)}</g:id>`,
          `      <g:item_group_id>${escapeXml(p.id)}</g:item_group_id>`,
          `      <g:title>${escapeXml(title.slice(0, 150))}</g:title>`,
          `      <g:description>${escapeXml(description.slice(0, 5000))}</g:description>`,
          `      <g:link>${escapeXml(productLink)}</g:link>`,
          ...(imageUrl
            ? [`      <g:image_link>${escapeXml(imageUrl)}</g:image_link>`]
            : []),
          `      <g:condition>${condition}</g:condition>`,
          `      <g:availability>${availability}</g:availability>`,
          ...(availability === "preorder"
            ? [
                `      <g:availability_date>${escapeXml(availabilityDate)}</g:availability_date>`,
              ]
            : []),
          `      <g:price>${regularPrice.toFixed(2)} THB</g:price>`,
          ...(hasSale
            ? [`      <g:sale_price>${v.price_thb.toFixed(2)} THB</g:sale_price>`]
            : []),
          `      <g:brand>CASESINI</g:brand>`,
          `      <g:mpn>${escapeXml(v.sku)}</g:mpn>`,
          `      <g:product_type>${escapeXml(p.category)}</g:product_type>`,
          "      <g:shipping>",
          "        <g:country>TH</g:country>",
          "        <g:service>Pre-Order Standard (7-15 Days)</g:service>",
          `        <g:price>${shippingThb.toFixed(2)} THB</g:price>`,
          "      </g:shipping>",
          "    </item>",
        ].join("\n")
      );
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    "  <channel>",
    "    <title>CASESINI Precision Hardware Lab</title>",
    `    <link>${escapeXml(siteUrl)}</link>`,
    "    <description>Curated AI Mini PCs, Edge AI developer kits, Local LLM workstations, desk gadgets, and CNC aramid phone cases — 7–15 day pre-order to Thailand.</description>",
    ...itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
