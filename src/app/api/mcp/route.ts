import { NextResponse } from "next/server";
import { MCP_PROTOCOL_VERSIONS, VERIFY_MCP_INSTRUCTIONS, VERIFY_MCP_SERVER_INFO, executeMcpTool } from "@/lib/server/mcp-handler";
import { MCP_TOOLS, findMcpTool } from "@/lib/mcp/tools";
import { validateJson } from "@/lib/mcp/validate";
import { auditMcpCall, decideMcpCall } from "@/lib/server/mcp/policy";

/**
 * MCP Streamable HTTP endpoint (spec revision 2025-11-25, JSON responses only).
 * The /api proxy (src/proxy.ts) already refuses non-loopback Hosts, foreign Origins (403) and
 * token-less non-browser writes. Authorization is the local token: the spec makes OAuth
 * optional, and local stdio servers take credentials from the environment.
 */
export const dynamic = "force-dynamic";

type Id = string | number | null;
interface JsonRpcRequest {
  jsonrpc?: string;
  id?: Id;
  method?: string;
  params?: Record<string, unknown>;
}

const SUPPORTED = new Set<string>(MCP_PROTOCOL_VERSIONS);
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "MCP-Protocol-Version": VERIFY_MCP_SERVER_INFO.protocolVersion } });
const ok = (id: Id | undefined, result: unknown) => json({ jsonrpc: "2.0", id: id ?? null, result });
const err = (id: Id | undefined, code: number, message: string, status = 200) => json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);

/**
 * GET: a client asking for an SSE stream gets 405 (this server doesn't push messages);
 * anything else gets a small health document for the MCP page.
 */
export async function GET(req: Request) {
  if ((req.headers.get("accept") ?? "").includes("text/event-stream")) {
    return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
  }
  return NextResponse.json({
    status: "ok",
    transport: "streamable-http",
    endpoint: "/api/mcp",
    serverInfo: VERIFY_MCP_SERVER_INFO,
    supportedProtocolVersions: MCP_PROTOCOL_VERSIONS,
    readOnly: true,
    toolCount: MCP_TOOLS.length,
  });
}

export async function DELETE() {
  // No sessions are issued, so there's nothing to end.
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(req: Request) {
  let body: JsonRpcRequest;
  try {
    body = (await req.json()) as JsonRpcRequest;
  } catch {
    return err(null, -32700, "Parse error: invalid JSON body", 400);
  }
  if (Array.isArray(body) || !body || typeof body !== "object") {
    return err(null, -32600, "Invalid Request: send one JSON-RPC message per POST (2025-11-25 has no batches).", 400);
  }
  const { id, method, params } = body;
  if (body.jsonrpc !== "2.0" || !method || typeof method !== "string") {
    return err(id, -32600, "Invalid Request: expected a JSON-RPC 2.0 request.", 400);
  }

  // After initialize, clients send MCP-Protocol-Version; an unsupported one is a 400.
  const headerVersion = req.headers.get("mcp-protocol-version");
  if (method !== "initialize" && headerVersion && !SUPPORTED.has(headerVersion)) {
    return err(id, -32600, `Unsupported MCP-Protocol-Version '${headerVersion}'. Supported: ${MCP_PROTOCOL_VERSIONS.join(", ")}.`, 400);
  }

  // Notifications and responses from the client: accept, no body.
  if (id === undefined || method.startsWith("notifications/")) return new NextResponse(null, { status: 202 });

  if (method === "ping") return ok(id, {});

  if (method === "initialize") {
    const asked = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
    return ok(id, {
      protocolVersion: SUPPORTED.has(asked) ? asked : VERIFY_MCP_SERVER_INFO.protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: VERIFY_MCP_SERVER_INFO.name,
        title: VERIFY_MCP_SERVER_INFO.title,
        version: VERIFY_MCP_SERVER_INFO.version,
        description: VERIFY_MCP_SERVER_INFO.description,
      },
      instructions: VERIFY_MCP_INSTRUCTIONS,
    });
  }

  if (method === "tools/list") {
    return ok(id, {
      tools: MCP_TOOLS.map((t) => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        outputSchema: t.outputSchema,
        annotations: { title: t.title, ...t.annotations },
      })),
    });
  }

  if (method === "tools/call") {
    const name = typeof params?.name === "string" ? params.name : "";
    const tool = findMcpTool(name);
    if (!tool) return err(id, -32602, `Unknown tool: ${name || "(none)"}. Call tools/list to see the tools.`);
    const rawArgs = params?.arguments ?? {};
    const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : null;
    const started = Date.now();
    const tenantId = typeof args?.tenantId === "string" ? args.tenantId.trim() : undefined;
    const client = req.headers.get("user-agent")?.slice(0, 80) ?? undefined;
    const audit = (outcome: "ok" | "refused" | "error", code?: string) =>
      auditMcpCall({ tool: name, tenantId, outcome, code, args: Object.keys(args ?? {}), ms: Date.now() - started, client });
    const toolError = (message: string, code: string, outcome: "refused" | "error") => {
      audit(outcome, code);
      const payload = { error: message, code };
      return ok(id, { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }], structuredContent: payload, isError: true });
    };

    const problems = args ? validateJson(args, tool.inputSchema) : ["arguments must be an object."];
    if (problems.length) return toolError(`Invalid arguments: ${problems.join(" ")}`, "VS_MCP_INVALID_ARGUMENTS", "refused");

    const decision = decideMcpCall(name, tenantId);
    if (!decision.ok) return toolError(decision.message, decision.code, "refused");

    try {
      const { result, isError } = await executeMcpTool(name, args ?? {});
      const structured = result && typeof result === "object" && !Array.isArray(result) ? (result as Record<string, unknown>) : { result };
      audit(isError ? "error" : "ok");
      return ok(id, { content: [{ type: "text", text: JSON.stringify(structured, null, 2) }], structuredContent: structured, isError: Boolean(isError) });
    } catch (e) {
      const status = e && typeof e === "object" && "status" in e ? Number((e as { status: unknown }).status) : 0;
      const desc =
        e && typeof e === "object" && "messageDescription" in e
          ? String((e as { messageDescription: unknown }).messageDescription)
          : e instanceof Error
            ? e.message
            : "Tool execution error";
      const need = tool.entitlements.filter((n) => !n.optional).map((n) => `${n.api} needs ${n.anyOf.join(" or ")}`);
      const hint = status === 403 && need.length ? ` The tenant's API client is missing an entitlement: ${need.join("; ")}.` : "";
      return toolError(desc + hint, status === 403 ? "VS_MCP_UPSTREAM_FORBIDDEN" : "VS_MCP_TOOL_FAILED", "error");
    }
  }

  return err(id, -32601, `Method not found: ${method}`);
}
