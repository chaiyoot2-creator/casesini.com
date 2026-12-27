import { NextResponse } from "next/server";
import { verifyAdminBearer } from "@/lib/auth";
import {
  handleMcpHttpRequest,
  methodNotAllowedMcpResponse,
} from "@/mcp/server";

export const dynamic = "force-dynamic";

function unauthorizedResponse(): Response {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: "Unauthorized: missing or invalid admin Bearer token",
      },
      id: null,
    },
    { status: 401 }
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!verifyAdminBearer(request)) {
    return unauthorizedResponse();
  }
  return handleMcpHttpRequest(request, "admin");
}

export async function GET(request: Request): Promise<Response> {
  if (!verifyAdminBearer(request)) {
    return unauthorizedResponse();
  }
  return methodNotAllowedMcpResponse();
}

export async function DELETE(request: Request): Promise<Response> {
  if (!verifyAdminBearer(request)) {
    return unauthorizedResponse();
  }
  return methodNotAllowedMcpResponse();
}
