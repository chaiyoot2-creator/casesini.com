import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = getAdminSession(request);
  return NextResponse.json({
    authenticated: session.authenticated,
    via: session.via ?? null,
    admin: session.admin ?? null,
  });
}
