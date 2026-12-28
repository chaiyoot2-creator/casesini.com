import React, { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getPublishedProductBySlug } from "../../_lib/catalog";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { Link } from "@/components/navigation";
import { getSiteUrl } from "@/lib/env";
import { buildLocaleAlternates, buildSocialMetadata } from "@/lib/seo/metadata";
import { getCategorySeo } from "@/lib/seo/categories";
import {
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildProductSchema,
  serializeJsonLd,
  type FaqItem,
} from "@/lib/seo/schema";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  const product = await getPublishedProductBySlug(slug);
  if (!product) {
    return { title: "Product Not Found" };
  }
  const content = safeLocale === "th" ? product.th_content : product.en_content;
  const title = content.meta_title || content.title;
  const description = content.meta_description || content.intro;

  return {
    title,
    description,
    keywords: content.keywords?.length ? content.keywords : undefined,
    alternates: buildLocaleAlternates(safeLocale, `/products/${product.slug}`),
    ...buildSocialMetadata({
      locale: safeLocale,
      path: `/products/${product.slug}`,
      title,
      description,
      images: product.images,
    }),
  };
}

function buildProductFaqs(
  locale: "th" | "en",
  title: string,
  etaMin: number,
  etaMax: number
): FaqItem[] {
  if (locale === "th") {
    return [
      {
        question: `พรีออเดอร์ ${title} ใช้เวลากี่วันถึงไทย?`,
        answer: `ระยะเวลาจัดส่งโดยประมาณ ${etaMin}–${etaMax} วันหลังยืนยันการชำระเงิน สินค้าผ่านการตรวจสภาพที่คลังต้นทางก่อนส่งต่อในไทย พร้อมแจ้งเตือนสถานะอัตโนมัติ 6 ขั้นตอนผ่าน Email และ LINE OA`,
      },
      {
        question: "ราคาที่แสดงบนหน้าเว็บรวมค่าขนส่งและภาษีหรือยัง?",
        answer:
          "ราคาสุทธิที่แสดงเป็น THB และ USD คำนวณรวมค่าขนส่งนำเข้า→ไทยและบัฟเฟอร์ภาษีเบื้องต้นแล้ว ชำระปลอดภัยผ่าน PaySolutions (PromptPay QR, บัตรเครดิต/ผ่อนชำระ, TrueMoney) หรือ PayPal",
      },
      {
        question: "ตรวจสอบสถานะคำสั่งพรีออเดอร์ได้อย่างไร?",
        answer:
          "นำเลขออเดอร์ (CSN-...) ไปเช็คได้ตลอด 24 ชั่วโมงที่หน้าเช็คสถานะ หรือผูกกับ LINE OA ของร้านเพื่อรับแจ้งเตือนอัตโนมัติทันทีที่มีความคืบหน้า",
      },
    ];
  }
  return [
    {
      question: `How long does pre-ordering ${title} take to reach Thailand?`,
      answer: `Estimated delivery is ${etaMin}–${etaMax} days after payment verification. Units pass physical QC inspection at our origin hub before local Thailand dispatch, with 6-stage automatic Email and LINE OA updates.`,
    },
    {
      question: "Do displayed THB/USD prices include shipping and customs buffer?",
      answer:
        "Yes. Listed prices already include international-to-Thailand logistics and customs buffer estimates, payable via PaySolutions (PromptPay QR, cards, installments) or PayPal.",
    },
    {
      question: "How can I track my pre-order progress?",
      answer:
        "Enter your CASESINI order number (CSN-...) on our Track Order page anytime, or bind your order to our LINE OA for automatic notifications at every milestone.",
    },
  ];
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const safeLocale = locale === "en" ? "en" : "th";
  setRequestLocale(safeLocale);

  const product = await getPublishedProductBySlug(slug);
  if (!product) {
    notFound();
  }

  const tCommon = await getTranslations("common");
  const tPdp = await getTranslations("pdp");
  const content = safeLocale === "th" ? product.th_content : product.en_content;
  const catSeo = getCategorySeo(product.category, safeLocale);
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/${safeLocale}/products/${product.slug}`;

  const faqs = buildProductFaqs(
    safeLocale,
    content.title,
    product.eta_min_days,
    product.eta_max_days
  );

  const jsonLd = [
    buildProductSchema(siteUrl, safeLocale, product),
    buildBreadcrumbSchema([
      { name: tCommon("home"), url: `${siteUrl}/${safeLocale}` },
      {
        name: catSeo.name,
        url: `${siteUrl}/${safeLocale}/category/${product.category}`,
      },
      { name: content.title, url: canonicalUrl },
    ]),
    buildFaqSchema(faqs),
  ];

  return (
    <div className="container-lab py-8 sm:py-10 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="skeleton-shimmer aspect-[4/3] rounded-2xl lg:col-span-7" />
            <div className="skeleton-shimmer h-[520px] rounded-2xl lg:col-span-5" />
          </div>
        }
      >
        <ProductDetailClient product={product} />
      </Suspense>

      {/* Visible Pre-Order FAQ Section (matches FAQPage JSON-LD 1:1) */}
      <section className="surface-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[var(--ink-primary)]">
            {tPdp("faqTitle")}
          </h2>
          <Link
            href={`/category/${product.category}`}
            className="text-xs font-semibold text-[var(--accent-amber-text)] hover:underline"
          >
            {tPdp("moreInCategory", { category: catSeo.name })} →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {faqs.map((faq) => (
            <div
              key={faq.question}
              className="surface-elevated rounded-xl p-4 space-y-2"
            >
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                {faq.question}
              </h3>
              <p className="thai-copy text-xs leading-relaxed text-[var(--ink-muted)]">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
