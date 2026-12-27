import {
  handleMcpHttpRequest,
  methodNotAllowedMcpResponse,
} from "@/mcp/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleMcpHttpRequest(request, "public");
}

export async function GET(): Promise<Response> {
  return methodNotAllowedMcpResponse();
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowedMcpResponse();
}
