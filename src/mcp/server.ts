import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { registerCatalogTools } from "@/mcp/tools/catalog";
import { registerPricingTools } from "@/mcp/tools/pricing";
import { registerPreorderTools } from "@/mcp/tools/preorder";
import { registerPublicTools } from "@/mcp/tools/public";

export type McpServerMode = "admin" | "public";

const ADMIN_MAX_BODY_BYTES = 16 * 1024 * 1024; // 16 MiB (accommodates 10MB base64 image uploads)
const PUBLIC_MAX_BODY_BYTES = 1 * 1024 * 1024; // 1 MiB

export function createAdminMcpServer(): McpServer {
  const server = new McpServer({
    name: "casesini-admin-mcp",
    version: "1.0.0",
  });
  registerCatalogTools(server);
  registerPricingTools(server);
  registerPreorderTools(server);
  return server;
}

export function createPublicMcpServer(): McpServer {
  const server = new McpServer({
    name: "casesini-public-mcp",
    version: "1.0.0",
  });
  registerPublicTools(server);
  return server;
}

export function methodNotAllowedMcpResponse(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use POST for stateless MCP requests.",
      },
      id: null,
    }),
    {
      status: 405,
      headers: {
        Allow: "POST",
        "Content-Type": "application/json",
      },
    }
  );
}

/**
 * Ensures simple JSON HTTP callers (e.g. curl with Accept: application/json or wildcard)
 * work smoothly alongside spec-compliant MCP Streamable HTTP clients when JSON response mode is enabled.
 */
async function normalizeRequestForJsonTransport(
  req: Request,
  maxBytes: number
): Promise<Request> {
  const accept = req.headers.get("accept");
  if (
    accept &&
    accept.includes("application/json") &&
    accept.includes("text/event-stream")
  ) {
    return req;
  }

  const shouldNormalize =
    !accept ||
    accept.includes("*/*") ||
    accept.includes("application/json");

  if (!shouldNormalize) {
    return req;
  }

  const contentLength = Number.parseInt(
    req.headers.get("content-length") ?? "0",
    10
  );
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return req;
  }

  const headers = new Headers(req.headers);
  headers.set("accept", "application/json, text/event-stream");
  const body = await req.arrayBuffer();
  return new Request(req.url, {
    method: req.method,
    headers,
    body,
  });
}

/**
 * Handles a single stateless Streamable HTTP MCP request with a fresh McpServer and
 * WebStandardStreamableHTTPServerTransport per request to avoid any cross-request state leaks.
 */
export async function handleMcpHttpRequest(
  req: Request,
  mode: McpServerMode
): Promise<Response> {
  const maxRequestBodySize =
    mode === "admin" ? ADMIN_MAX_BODY_BYTES : PUBLIC_MAX_BODY_BYTES;

  const server =
    mode === "admin" ? createAdminMcpServer() : createPublicMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize,
  });

  try {
    await server.connect(transport);
    const normalizedReq = await normalizeRequestForJsonTransport(
      req,
      maxRequestBodySize
    );
    return await transport.handleRequest(normalizedReq);
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}
