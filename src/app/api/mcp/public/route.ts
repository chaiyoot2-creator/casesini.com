import {
  handleMcpHttpRequest,
  methodNotAllowedMcpResponse,
} from "@/mcp/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `mcp-public:${ip}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return new Response(
      JSON.stringify({
        error: "Rate limit exceeded. Please try again shortly.",
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(rl.retryAfterSeconds),
        },
      }
    );
  }
  return handleMcpHttpRequest(request, "public");
}

export async function GET(): Promise<Response> {
  return methodNotAllowedMcpResponse();
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowedMcpResponse();
}
