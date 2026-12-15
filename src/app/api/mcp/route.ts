import { NextResponse } from "next/server";
import {
  VERIFY_MCP_SERVER_INFO,
  VERIFY_MCP_TOOLS,
  executeMcpTool,
} from "@/lib/server/mcp-handler";

export const dynamic = "force-dynamic";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    {
      headers: {
        "x-verify-upstream": "MCP JSON-RPC 2.0 (local read-only)",
      },
    }
  );
}

function rpcErr(
  id: string | number | null | undefined,
  code: number,
  message: string,
  status = 200
) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    },
    { status }
  );
}

/**
 * Health & server discovery manifest for the local Verify Studio MCP Server.
 */
export async function GET() {
  return NextResponse.json({
    status: "ok",
    transport: "streamable-http",
    endpoint: "/api/mcp",
    serverInfo: VERIFY_MCP_SERVER_INFO,
    readOnly: true,
    secretsExposed: false,
    toolCount: VERIFY_MCP_TOOLS.length,
    tools: VERIFY_MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      readOnlyHint: t.readOnlyHint,
    })),
  });
}

/**
 * MCP Streamable HTTP JSON-RPC 2.0 endpoint.
 * Strictly read-only — zero tenant mutation methods are registered.
 */
export async function POST(req: Request) {
  let body: JsonRpcRequest;
  try {
    body = (await req.json()) as JsonRpcRequest;
  } catch {
    return rpcErr(null, -32700, "Parse error: invalid JSON body", 400);
  }

  const { id, method, params } = body;

  if (!method || typeof method !== "string") {
    return rpcErr(id, -32600, "Invalid Request: missing JSON-RPC method", 400);
  }

  if (method === "notifications/initialized") {
    return new NextResponse(null, { status: 202 });
  }

  if (method === "ping") {
    return rpcOk(id, {});
  }

  if (method === "initialize") {
    return rpcOk(id, {
      protocolVersion: VERIFY_MCP_SERVER_INFO.protocolVersion,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: {
        name: VERIFY_MCP_SERVER_INFO.name,
        version: VERIFY_MCP_SERVER_INFO.version,
      },
    });
  }

  if (method === "tools/list") {
    return rpcOk(id, {
      tools: VERIFY_MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
        },
      })),
    });
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const toolArgs =
      params?.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};

    if (!toolName) {
      return rpcErr(id, -32602, "Invalid params: tools/call requires 'name'");
    }

    try {
      const { result, isError } = await executeMcpTool(toolName, toolArgs);
      return rpcOk(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
        isError: Boolean(isError),
      });
    } catch (err) {
      const msg =
        err && typeof err === "object" && "messageDescription" in err
          ? String((err as { messageDescription: unknown }).messageDescription)
          : err instanceof Error
            ? err.message
            : "Tool execution error";
      return rpcOk(id, {
        content: [{ type: "text", text: JSON.stringify({ error: msg }, null, 2) }],
        isError: true,
      });
    }
  }

  return rpcErr(id, -32601, `Method not found: ${method}`);
}
