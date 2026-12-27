import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { registerCatalogTools } from "@/mcp/tools/catalog";
import { registerContentTools } from "@/mcp/tools/content";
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
  registerContentTools(server);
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
async function readBodyWithLimit(
  req: Request,
  maxBytes: number
): Promise<{ exceeded: true } | { exceeded: false; body: Uint8Array }> {
  if (!req.body) {
    return { exceeded: false, body: new Uint8Array(0) };
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { exceeded: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { exceeded: false, body: merged };
}

async function normalizeRequestForJsonTransport(
  req: Request,
  maxBytes: number
): Promise<{ req: Request } | { tooLarge: true }> {
  const contentLength = Number.parseInt(
    req.headers.get("content-length") ?? "0",
    10
  );
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { tooLarge: true };
  }

  const accept = req.headers.get("accept");
  if (
    accept &&
    accept.includes("application/json") &&
    accept.includes("text/event-stream")
  ) {
    return { req };
  }

  const shouldNormalize =
    !accept ||
    accept.includes("*/*") ||
    accept.includes("application/json");

  if (!shouldNormalize) {
    return { req };
  }

  const read = await readBodyWithLimit(req, maxBytes);
  if (read.exceeded) {
    return { tooLarge: true };
  }

  const headers = new Headers(req.headers);
  headers.set("accept", "application/json, text/event-stream");
  return {
    req: new Request(req.url, {
      method: req.method,
      headers,
      body: read.body.buffer.slice(
        read.body.byteOffset,
        read.body.byteOffset + read.body.byteLength
      ) as ArrayBuffer,
    }),
  };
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
    const normalized = await normalizeRequestForJsonTransport(
      req,
      maxRequestBodySize
    );
    if ("tooLarge" in normalized) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: `Request body exceeds maximum allowed size (${maxRequestBodySize} bytes)`,
          },
          id: null,
        }),
        {
          status: 413,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
    return await transport.handleRequest(normalized.req);
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}
