import { NextResponse } from "next/server";
import { listPublicTenants } from "@/lib/server/tenant-store";
import { getMcpPolicy, recentMcpAudit, saveMcpPolicy } from "@/lib/server/mcp/policy";
import { mcpPolicyWriteRefusal } from "@/lib/server/mcp/policy-guard";
import { MCP_TOOLS } from "@/lib/mcp/tools";

/**
 * MCP permissions for the MCP page. GET returns the policy, the tenants it applies to,
 * and the recent audit. PUT replaces the policy and only accepts the browser UI.
 */
export const dynamic = "force-dynamic";

async function view() {
  const tenants = await listPublicTenants();
  return {
    policy: getMcpPolicy(),
    tenants: tenants.map((t) => ({ id: t.id, label: t.label, environment: t.environment })),
    tools: MCP_TOOLS.map((t) => ({ name: t.name, title: t.title, personalData: t.personalData, tenantScoped: t.tenantScoped, entitlements: t.entitlements })),
    audit: recentMcpAudit(50),
  };
}

export async function GET() {
  return NextResponse.json(await view());
}

export async function PUT(req: Request) {
  const refusal = mcpPolicyWriteRefusal(req.headers);
  if (refusal) return NextResponse.json(refusal, { status: 403 });
  const body = (await req.json().catch(() => null)) as { policy?: unknown } | null;
  if (!body?.policy) {
    return NextResponse.json({ status: 400, messageId: "VS_MCP_POLICY_BAD_REQUEST", messageDescription: "Send { policy }." }, { status: 400 });
  }
  saveMcpPolicy(body.policy);
  return NextResponse.json(await view());
}
