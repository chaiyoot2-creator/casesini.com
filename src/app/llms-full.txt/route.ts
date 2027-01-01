import { NextResponse } from "next/server";
import { getPublishedProducts } from "@/app/[locale]/_lib/catalog";
import { getSiteUrl } from "@/lib/env";
import { getPublishedArticles } from "@/lib/content/articles";
import { resolveProductBenchmarks } from "@/lib/benchmarks";

export const dynamic = "force-dynamic";

/**
 * Full machine-readable Markdown catalog and guide reference for AI engines.
 * Strictly zero internal supplier URLs, costs, margins, or transport methods.
 */
export async function GET() {
  const siteUrl = getSiteUrl();
  const products = await getPublishedProducts();
  const guides = await getPublishedArticles();

  const lines: string[] = [
    "# CASESINI — Complete Public Catalog & Buying Guides (llms-full.txt)",
    "",
    `> Canonical Storefront: ${siteUrl}/th (Thai) | ${siteUrl}/en (English)`,
    "> Pre-order model: 7–15 days to Thailand, physical QC inspection prior to dispatch, all-in THB/USD pricing, PaySolutions & PayPal, 6-stage Email & LINE OA updates.",
    "",
    "---",
    "",
    "## Published Products",
    "",
  ];

  for (const p of products) {
    lines.push(`### ${p.en_content.title}`);
    lines.push(`- Thai Title: ${p.th_content.title}`);
    lines.push(`- Category: ${p.category}`);
    if (p.category === "lab-outlet") {
      lines.push(`- Condition: Refurbished (QC Verified)`);
    }
    lines.push(`- URL (TH): ${siteUrl}/th/products/${p.slug}`);
    lines.push(`- URL (EN): ${siteUrl}/en/products/${p.slug}`);
    lines.push(`- Pre-Order ETA: ${p.eta_min_days}–${p.eta_max_days} days`);
    lines.push(`- Summary (EN): ${p.en_content.intro}`);
    lines.push(`- Summary (TH): ${p.th_content.intro}`);

    if (p.variants.length > 0) {
      lines.push("- Variants & Pricing:");
      for (const v of p.variants) {
        const comparePart =
          v.compare_at_thb && v.compare_at_thb > v.price_thb
            ? ` (regular ฿${v.compare_at_thb.toLocaleString("en-US")})`
            : "";
        lines.push(
          `  - ${v.name_en} / ${v.name_th} [SKU: ${v.sku}]: ฿${v.price_thb.toLocaleString("en-US")}${comparePart} | $${v.price_usd.toLocaleString("en-US")} (${v.stock_status})`
        );
      }
    }

    const specEntries = Object.entries(p.en_content.specs ?? {});
    if (specEntries.length > 0) {
      lines.push("- Key Specifications:");
      for (const [k, v] of specEntries) {
        lines.push(`  - ${k}: ${v}`);
      }
    }

    const { benchmarks, aiProfile } = resolveProductBenchmarks(
      p.en_content,
      p.category,
      "en"
    );
    if (benchmarks.length > 0 || aiProfile) {
      lines.push("- Benchmarks & AI Readiness:");
      if (aiProfile?.total_tops || aiProfile?.npu_tops) {
        lines.push(
          `  - AI TOPS: ${aiProfile.total_tops ?? aiProfile.npu_tops}`
        );
      }
      if (aiProfile?.memory_bandwidth_gbs) {
        lines.push(`  - Memory Bandwidth: ${aiProfile.memory_bandwidth_gbs}`);
      }
      if (aiProfile?.max_ram_gb) {
        const upg =
          aiProfile.ram_upgradeable === true
            ? "upgradeable"
            : aiProfile.ram_upgradeable === false
              ? "soldered"
              : "";
        lines.push(
          `  - Max RAM: ${aiProfile.max_ram_gb} GB${upg ? ` (${upg})` : ""}`
        );
      }
      if (aiProfile?.tdp_profile) {
        lines.push(`  - Thermal / TDP: ${aiProfile.tdp_profile}`);
      }
      if (aiProfile?.model_fit && aiProfile.model_fit.length > 0) {
        lines.push(
          `  - LLM Model Fit (Q4_K_M): ${aiProfile.model_fit
            .map(
              (m) =>
                `${m.model_tier}: ${m.rating}${m.est_speed ? ` (${m.est_speed})` : ""}`
            )
            .join(" | ")}`
        );
      }
      for (const b of benchmarks) {
        const tag =
          b.source_type === "lab_tested"
            ? "[Lab Tested]"
            : b.source_type === "manufacturer"
              ? "[Manufacturer]"
              : "[Chip Reference]";
        lines.push(`  - ${b.metric}: ${b.value} ${tag}`);
      }
      if (aiProfile?.cpu_tiers && aiProfile.cpu_tiers.length >= 2) {
        lines.push(
          `  - CPU Tiers: ${aiProfile.cpu_tiers
            .map((t) => `${t.cpu} (${t.tdp}${t.r23_multi ? `, ${t.r23_multi}` : ""}) — ${t.best_for}`)
            .join(" | ")}`
        );
      }
    }

    if (p.en_content.target_audience) {
      lines.push(`- Best For: ${p.en_content.target_audience}`);
    }
    lines.push("");
  }

  lines.push("---", "", "## Buying Guides & Comparisons", "");
  for (const g of guides) {
    lines.push(`### ${g.en.title}`);
    lines.push(`- Thai Title: ${g.th.title}`);
    lines.push(`- URL (EN): ${siteUrl}/en/guides/${g.slug}`);
    lines.push(`- URL (TH): ${siteUrl}/th/guides/${g.slug}`);
    lines.push(`- Direct Answer (EN): ${g.en.directAnswer}`);
    lines.push(`- Direct Answer (TH): ${g.th.directAnswer}`);
    lines.push("");
  }

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
