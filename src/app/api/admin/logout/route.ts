import { NextResponse } from "next/server";
import { buildClearAdminCookieHeader } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const response = NextResponse.json({ authenticated: false });
  response.headers.set("Set-Cookie", buildClearAdminCookieHeader());
  return response;
}
