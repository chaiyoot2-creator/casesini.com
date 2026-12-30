import { assertNoInternalLeak } from "./crypto";

export const SIMPLIFIED_QUICK_LINKS = {
  socialPlanner: "https://app.simplified.com/publishing",
  socialAccounts: "https://app.simplified.com/settings/social-accounts",
  brandBook:
    "https://app.simplified.com/brand/brandbooks/786f2306-765d-4dea-b818-5a74f3f1cc02",
} as const;

export interface SimplifiedCsvRowInput {
  scheduledAt?: Date | string | null;
  message: string;
  linkUrl?: string | null;
  mediaUrl?: string | null;
  postType?: "post" | "reel" | "story";
}

function toBangkokDateParts(value: Date | string | null | undefined): {
  date: string;
  time: string;
} {
  if (!value) return { date: "", time: "" };
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };

  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const pick = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const hourRaw = pick("hour");
  const hour = hourRaw === "24" ? "00" : hourRaw;
  return {
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    time: `${hour}:${pick("minute")}`,
  };
}

/**
 * RFC-4180 CSV cell escaping + Excel formula-injection neutralization.
 */
export function escapeCsvCell(raw: string | null | undefined): string {
  let value = String(raw ?? "");
  // Prevent CSV formula injection when opened in Excel/Google Sheets
  if (/^[=+\-@\t\r]/.test(value)) {
    value = `'${value}`;
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function resolvePublicMediaUrl(
  siteUrl: string,
  relOrAbs: string | null | undefined
): string {
  if (!relOrAbs || !relOrAbs.trim()) return "";
  const trimmed = relOrAbs.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const base = siteUrl.replace(/\/+$/, "");
  return `${base}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

/**
 * Builds a UTF-8 BOM CSV compatible with Simplified Social Media Planner -> Bulk Import Posts.
 * Strictly validates every row with `assertNoInternalLeak` so supplier URLs, costs, margins,
 * and internal transport terms can never be exported.
 */
export function buildSimplifiedBulkCsv(rows: SimplifiedCsvRowInput[]): string {
  const headers = ["Date", "Time", "Message", "Link", "Media URL", "Post Type"];
  const lines: string[] = [headers.join(",")];

  for (const row of rows) {
    assertNoInternalLeak({
      message: row.message,
      linkUrl: row.linkUrl,
      mediaUrl: row.mediaUrl,
    });

    const { date, time } = toBangkokDateParts(row.scheduledAt);
    const cells = [
      escapeCsvCell(date),
      escapeCsvCell(time),
      escapeCsvCell(row.message.trim()),
      escapeCsvCell(row.linkUrl ?? ""),
      escapeCsvCell(row.mediaUrl ?? ""),
      escapeCsvCell(row.postType ?? "post"),
    ];
    lines.push(cells.join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildArticleSocialCaption(input: {
  locale: "th" | "en";
  title: string;
  directAnswer: string;
  articleUrl: string;
  hashtags?: string | null;
}): string {
  const tags =
    input.hashtags?.trim() || "#CASESINI #MiniPC #LocalAI #EdgeAI #TechNews";
  if (input.locale === "en") {
    return `${input.title}\n\n${input.directAnswer}\n\nRead the full guide: ${input.articleUrl}\n\n${tags}`;
  }
  return `${input.title}\n\n${input.directAnswer}\n\nอ่านบทความฉบับเต็มได้ที่: ${input.articleUrl}\n\n${tags}`;
}

export function buildProductSocialCaption(input: {
  locale: "th" | "en";
  title: string;
  bullets: string[];
  minPriceThb: number;
  minPriceUsd: number;
  etaMinDays: number;
  etaMaxDays: number;
  productUrl: string;
  category: string;
}): string {
  const topBullets = input.bullets.slice(0, 3);
  const bulletBlock =
    topBullets.length > 0
      ? `\n\n${topBullets.map((b) => `- ${b}`).join("\n")}`
      : "";

  const categoryTag = `#${input.category.replace(/[^a-z0-9]/gi, "")}`;

  if (input.locale === "en") {
    const priceLine =
      input.minPriceUsd > 0
        ? `From $${input.minPriceUsd.toLocaleString("en-US")} (THB ${input.minPriceThb.toLocaleString("en-US")})`
        : `From THB ${input.minPriceThb.toLocaleString("en-US")}`;
    return `${input.title}${bulletBlock}\n\n${priceLine} · Pre-order ${input.etaMinDays}-${input.etaMaxDays} days\nView full specs: ${input.productUrl}\n\n#CASESINI ${categoryTag} #TechHardware`;
  }

  const priceLine = `เริ่มต้น ฿${input.minPriceThb.toLocaleString("en-US")} (รองรับผ่อนชำระสูงสุด 36 เดือน) · พรีออเดอร์ ${input.etaMinDays}–${input.etaMaxDays} วัน`;
  return `${input.title}${bulletBlock}\n\n${priceLine}\nดูสเปกและสั่งจองได้ที่: ${input.productUrl}\n\n#CASESINI ${categoryTag} #DeskSetup #TechTH`;
}
