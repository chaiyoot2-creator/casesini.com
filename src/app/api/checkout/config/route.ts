import { NextResponse } from "next/server";
import { getPayPalPublicStatus } from "@/lib/payments/paypal";
import { isPaymentMockMode } from "@/lib/payments/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const paypal = getPayPalPublicStatus();
  const paysolutionsEnabled =
    isPaymentMockMode() || Boolean(process.env.PAYSOLUTIONS_MERCHANT_ID?.trim());

  return NextResponse.json({
    paypal,
    paysolutions: {
      enabled: paysolutionsEnabled,
      mock_mode: isPaymentMockMode(),
    },
  });
}
