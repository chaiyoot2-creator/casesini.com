/**
 * Live PaySolutions Installment Plans for CASESINI (Thailand).
 * Verified against PaySolutions live checkout formula:
 *   monthly = principal / months + principal * monthlyRate
 */

export const INSTALLMENT_MIN_THB = 3000;

export interface InstallmentBankPlan {
  id: "kbank" | "cardx" | "bbl" | "krungsri" | "ktc" | "firstchoice";
  nameTh: string;
  nameEn: string;
  shortLabel: string;
  maxMonths: number;
  monthlyRatePct: number;
  accentColor: string;
}

export const INSTALLMENT_PLANS: readonly InstallmentBankPlan[] = [
  {
    id: "kbank",
    nameTh: "บัตรกสิกรไทย",
    nameEn: "KBank",
    shortLabel: "KBank",
    maxMonths: 10,
    monthlyRatePct: 0.65,
    accentColor: "#138F2D",
  },
  {
    id: "cardx",
    nameTh: "บัตรคาร์ดเอกซ์ CardX",
    nameEn: "SCB CardX",
    shortLabel: "CardX",
    maxMonths: 10,
    monthlyRatePct: 0.74,
    accentColor: "#4E2A84",
  },
  {
    id: "bbl",
    nameTh: "บัตรกรุงเทพ",
    nameEn: "Bangkok Bank",
    shortLabel: "BBL",
    maxMonths: 10,
    monthlyRatePct: 0.74,
    accentColor: "#1E4598",
  },
  {
    id: "krungsri",
    nameTh: "บัตรกรุงศรี",
    nameEn: "Krungsri",
    shortLabel: "Krungsri",
    maxMonths: 10,
    monthlyRatePct: 0.74,
    accentColor: "#D4A017",
  },
  {
    id: "ktc",
    nameTh: "บัตรกรุงไทย KTC",
    nameEn: "KTC",
    shortLabel: "KTC",
    maxMonths: 10,
    monthlyRatePct: 0.74,
    accentColor: "#D91E2A",
  },
  {
    id: "firstchoice",
    nameTh: "กรุงศรีเฟิร์สช้อยส์",
    nameEn: "Krungsri First Choice",
    shortLabel: "First Choice",
    maxMonths: 36,
    monthlyRatePct: 0.99,
    accentColor: "#0066B3",
  },
] as const;

export function calculateMonthlyInstallmentThb(
  totalThb: number,
  months: number,
  monthlyRatePct: number
): number {
  if (!Number.isFinite(totalThb) || totalThb <= 0 || months <= 0) return 0;
  return Math.ceil(totalThb / months + totalThb * (monthlyRatePct / 100));
}

export function getInstallmentHighlights(totalThb: number): {
  eligible: boolean;
  lowestMonthlyThb: number; // 36 mo First Choice @ 0.99%
  tenMonthKbankThb: number; // 10 mo KBank @ 0.65%
  tenMonthStdThb: number; // 10 mo CardX/BBL/Krungsri/KTC @ 0.74%
} {
  if (!Number.isFinite(totalThb) || totalThb < INSTALLMENT_MIN_THB) {
    return {
      eligible: false,
      lowestMonthlyThb: 0,
      tenMonthKbankThb: 0,
      tenMonthStdThb: 0,
    };
  }
  return {
    eligible: true,
    lowestMonthlyThb: calculateMonthlyInstallmentThb(totalThb, 36, 0.99),
    tenMonthKbankThb: calculateMonthlyInstallmentThb(totalThb, 10, 0.65),
    tenMonthStdThb: calculateMonthlyInstallmentThb(totalThb, 10, 0.74),
  };
}
