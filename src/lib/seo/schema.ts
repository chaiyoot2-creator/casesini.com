import type { PublicProduct } from "@/components/types";
import { resolveProductBenchmarks } from "@/lib/benchmarks";
import type { SupportedLocale } from "./metadata";

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function toAbsoluteUrl(siteUrl: string, pathOrUrl: string): string {
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  return `${siteUrl}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function buildOrganizationSchema(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "CASESINI",
    alternateName: "CASESINI Precision Hardware Lab",
    url: siteUrl,
    description:
      "Curated mini PCs, Edge AI developer kits, local LLM workstations, desk telemetry gadgets, and CNC aramid phone cases delivered to Thailand in 7–15 days.",
    areaServed: {
      "@type": "Country",
      name: "Thailand",
    },
  };
}

export function buildWebSiteSchema(siteUrl: string, locale: SupportedLocale) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: "CASESINI",
    url: `${siteUrl}/${locale}`,
    inLanguage: locale === "th" ? "th-TH" : "en-US",
    publisher: {
      "@id": `${siteUrl}/#organization`,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/${locale}/products?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildCollectionSchema(options: {
  siteUrl: string;
  locale: SupportedLocale;
  name: string;
  description: string;
  url: string;
  products: PublicProduct[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: options.name,
    description: options.description,
    url: options.url,
    inLanguage: options.locale === "th" ? "th-TH" : "en-US",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: options.products.length,
      itemListElement: options.products.map((product, index) => {
        const content =
          options.locale === "th" ? product.th_content : product.en_content;
        return {
          "@type": "ListItem",
          position: index + 1,
          url: `${options.siteUrl}/${options.locale}/products/${product.slug}`,
          name: content.title,
        };
      }),
    },
  };
}

export function buildFaqSchema(faqs: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/**
 * Valid Schema.org Product + PreOrder Offer + OfferShippingDetails + optional VideoObject.
 * Strictly zero sourcing URLs, costs, margins, or internal CN->TH transport methods.
 */
export function buildProductSchema(
  siteUrl: string,
  locale: SupportedLocale,
  product: PublicProduct
) {
  const content = locale === "th" ? product.th_content : product.en_content;
  const canonicalUrl = `${siteUrl}/${locale}/products/${product.slug}`;
  const firstVariant = product.variants[0];

  const pricesThb = product.variants
    .map((v) => v.price_thb)
    .filter((p) => p > 0);
  const lowPrice = pricesThb.length ? Math.min(...pricesThb) : 0;
  const highPrice = pricesThb.length ? Math.max(...pricesThb) : lowPrice;

  const shippingDetails = {
    "@type": "OfferShippingDetails",
    shippingDestination: {
      "@type": "DefinedRegion",
      addressCountry: "TH",
    },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: {
        "@type": "QuantitativeValue",
        minValue: 1,
        maxValue: 3,
        unitCode: "DAY",
      },
      transitTime: {
        "@type": "QuantitativeValue",
        minValue: product.eta_min_days,
        maxValue: product.eta_max_days,
        unitCode: "DAY",
      },
    },
  };

  const images = product.images.map((img) => toAbsoluteUrl(siteUrl, img));
  const itemConditionUrl =
    product.category === "lab-outlet"
      ? "https://schema.org/RefurbishedCondition"
      : "https://schema.org/NewCondition";

  const { benchmarks, aiProfile } = resolveProductBenchmarks(
    content,
    product.category,
    locale
  );
  const additionalProperty: Array<{
    "@type": "PropertyValue";
    name: string;
    value: string;
  }> = [];
  const seenPropNames = new Set<string>();
  const pushProp = (name: string, value: string | undefined) => {
    const cleanName = name.trim();
    const cleanVal = value?.trim();
    if (!cleanName || !cleanVal) return;
    const key = cleanName.toLowerCase();
    if (seenPropNames.has(key)) return;
    seenPropNames.add(key);
    additionalProperty.push({
      "@type": "PropertyValue",
      name: cleanName,
      value: cleanVal,
    });
  };

  if (aiProfile) {
    pushProp("AI Compute TOPS", aiProfile.total_tops ?? aiProfile.npu_tops);
    pushProp("Memory Bandwidth", aiProfile.memory_bandwidth_gbs);
    if (aiProfile.max_ram_gb) {
      pushProp("Max RAM", `${aiProfile.max_ram_gb} GB`);
    }
    pushProp("TDP Profile", aiProfile.tdp_profile);
    pushProp("Operating Temperature", aiProfile.operating_temp);
    pushProp("Acoustic Noise", aiProfile.noise_db);
    if (aiProfile.model_fit && aiProfile.model_fit.length > 0) {
      pushProp(
        "LLM Model Fit",
        aiProfile.model_fit
          .map((m) => `${m.model_tier}: ${m.rating}${m.est_speed ? ` (${m.est_speed})` : ""}`)
          .join(" | ")
      );
    }
  }
  for (const b of benchmarks.slice(0, 6)) {
    pushProp(
      `${b.metric} (${b.source_type})`,
      b.value
    );
  }
  for (const [k, v] of Object.entries(content.specs ?? {}).slice(0, 6)) {
    pushProp(k, v);
  }

  const productNode: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${canonicalUrl}#product`,
    name: content.title,
    description: content.meta_description || content.intro,
    sku: firstVariant?.sku,
    category: product.category,
    url: canonicalUrl,
    ...(images.length > 0 ? { image: images } : {}),
    ...(additionalProperty.length > 0 ? { additionalProperty } : {}),
    brand: {
      "@type": "Brand",
      name: "CASESINI",
    },
    offers:
      product.variants.length > 1
        ? {
            "@type": "AggregateOffer",
            url: canonicalUrl,
            priceCurrency: "THB",
            lowPrice,
            highPrice,
            offerCount: product.variants.length,
            availability: "https://schema.org/PreOrder",
            offers: product.variants.map((v) => ({
              "@type": "Offer",
              sku: v.sku,
              name: locale === "th" ? v.name_th : v.name_en,
              url: canonicalUrl,
              priceCurrency: "THB",
              price: v.price_thb,
              availability:
                v.stock_status === "out_of_stock"
                  ? "https://schema.org/OutOfStock"
                  : "https://schema.org/PreOrder",
              itemCondition: itemConditionUrl,
              shippingDetails,
            })),
          }
        : {
            "@type": "Offer",
            url: canonicalUrl,
            priceCurrency: "THB",
            price: lowPrice,
            availability:
              firstVariant?.stock_status === "out_of_stock"
                ? "https://schema.org/OutOfStock"
                : "https://schema.org/PreOrder",
            itemCondition: itemConditionUrl,
            shippingDetails,
          },
  };

  if (product.video_url) {
    productNode.subjectOf = {
      "@type": "VideoObject",
      name: content.title,
      description: content.meta_description || content.intro,
      contentUrl: toAbsoluteUrl(siteUrl, product.video_url),
      ...(images[0] ? { thumbnailUrl: images[0] } : {}),
      uploadDate: product.created_at,
    };
  }

  return productNode;
}

export function buildArticleSchema(options: {
  siteUrl: string;
  locale: SupportedLocale;
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  imageUrl?: string | null;
  articleSection?: string;
}) {
  const url = `${options.siteUrl}/${options.locale}/guides/${options.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    headline: options.title,
    description: options.description,
    url,
    inLanguage: options.locale === "th" ? "th-TH" : "en-US",
    ...(options.imageUrl
      ? { image: [toAbsoluteUrl(options.siteUrl, options.imageUrl)] }
      : {}),
    ...(options.articleSection ? { articleSection: options.articleSection } : {}),
    datePublished: options.publishedAt,
    dateModified: options.updatedAt,
    author: {
      "@type": "Organization",
      name: "CASESINI Hardware Lab",
      url: options.siteUrl,
    },
    publisher: {
      "@id": `${options.siteUrl}/#organization`,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
  };
}
