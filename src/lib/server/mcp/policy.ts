/**
 * MCP permissions and audit (Phase 6.2).
 *
 * Decision (user, 2026-12-18): live tenants are OFF for MCP until the admin enables each
 * one on the MCP page. The practice tenant '__demo__' is always allowed. Tools can be
 * switched off one by one, and tools that return personal data (events, token claims)
 * are a separate per-tenant switch. Annotations tell a client a tool is read-only; this
 * file is what actually stops an agent.
 *
 * Stored in .verify-workbench/mcp-policy.json (0600). Every tools/call is audited in
 * .verify-workbench/mcp-audit.jsonl with the tool, tenant, outcome and argument NAMES
 * (never values: a token or filter can hold personal data).
 */
import fs from "node:fs";
import path from "node:path";
import { MCP_TOOLS, findMcpTool, type McpTool } from "@/lib/mcp/tools";

export const DEMO_TENANT_ID = "__demo__";

export interface McpTenantGrant {
  enabled: boolean;
  /** Allow tools marked personalData (audit events, token inspection with this tenant). */
  personalData: boolean;
  enabledAt?: string;
}

export interface McpPolicy {
  version: 1;
  tenants: Record<string, McpTenantGrant>;
  /** Tools switched off for every tenant. */
  disabledTools: string[];
}

export type McpDecision =
  | { ok: true }
  | { ok: false; code: "VS_MCP_TOOL_DISABLED" | "VS_MCP_TENANT_NOT_ENABLED" | "VS_MCP_PERSONAL_DATA_OFF" | "VS_MCP_UNKNOWN_TOOL"; message: string };

export interface McpAuditEntry {
  at: string;
  tool: string;
  tenantId?: string;
  outcome: "ok" | "refused" | "error";
  code?: string;
  /** Argument names only. */
  args: string[];
  ms: number;
  client?: string;
}

const DIR = path.join(process.cwd(), ".verify-workbench");
const POLICY_FILE = path.join(DIR, "mcp-policy.json");
const AUDIT_FILE = path.join(DIR, "mcp-audit.jsonl");
const quiet = () => process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);

const g = globalThis as unknown as { __vsMcpPolicy?: McpPolicy; __vsMcpAudit?: McpAuditEntry[] };

export function defaultMcpPolicy(): McpPolicy {
  return { version: 1, tenants: {}, disabledTools: [] };
}

function sanitize(raw: unknown): McpPolicy {
  const p = defaultMcpPolicy();
  if (!raw || typeof raw !== "object") return p;
  const r = raw as Partial<McpPolicy>;
  const known = new Set(MCP_TOOLS.map((t) => t.name));
  p.disabledTools = Array.isArray(r.disabledTools) ? r.disabledTools.filter((n) => typeof n === "string" && known.has(n)) : [];
  if (r.tenants && typeof r.tenants === "object") {
    for (const [id, grant] of Object.entries(r.tenants)) {
      if (!grant || typeof grant !== "object" || id === DEMO_TENANT_ID) continue;
      p.tenants[id] = {
        enabled: grant.enabled === true,
        personalData: grant.personalData === true,
        ...(typeof grant.enabledAt === "string" ? { enabledAt: grant.enabledAt } : {}),
      };
    }
  }
  return p;
}

export function getMcpPolicy(): McpPolicy {
  if (g.__vsMcpPolicy) return g.__vsMcpPolicy;
  let p = defaultMcpPolicy();
  if (!quiet()) {
    try {
      p = sanitize(JSON.parse(fs.readFileSync(POLICY_FILE, "utf8")));
    } catch {
      /* no file yet: everything live is off */
    }
  }
  g.__vsMcpPolicy = p;
  return p;
}

export function saveMcpPolicy(next: unknown): McpPolicy {
  const p = sanitize(next);
  const prev = getMcpPolicy();
  for (const [id, grant] of Object.entries(p.tenants)) {
    if (grant.enabled && !grant.enabledAt) grant.enabledAt = prev.tenants[id]?.enabledAt ?? new Date().toISOString();
    if (!grant.enabled) {
      grant.personalData = false;
      delete grant.enabledAt;
    }
  }
  g.__vsMcpPolicy = p;
  if (!quiet()) {
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(POLICY_FILE, JSON.stringify(p, null, 2) + "\n", { mode: 0o600 });
  }
  return p;
}

export function tenantAllowed(tenantId: string, p = getMcpPolicy()): boolean {
  return tenantId === DEMO_TENANT_ID || p.tenants[tenantId]?.enabled === true;
}

/** Decide one tools/call. Pure given the policy, so it is unit-tested directly. */
export function decideMcpCall(toolName: string, tenantId: string | undefined, p = getMcpPolicy()): McpDecision {
  const tool: McpTool | undefined = findMcpTool(toolName);
  if (!tool) return { ok: false, code: "VS_MCP_UNKNOWN_TOOL", message: `Unknown tool '${toolName}'.` };
  if (p.disabledTools.includes(tool.name)) {
    return { ok: false, code: "VS_MCP_TOOL_DISABLED", message: `The admin switched '${tool.name}' off on Verify Studio's MCP page.` };
  }
  if (tool.tenantScoped === "never" || !tenantId) return { ok: true };
  if (tenantId === DEMO_TENANT_ID) return { ok: true };
  if (!tenantAllowed(tenantId, p)) {
    return {
      ok: false,
      code: "VS_MCP_TENANT_NOT_ENABLED",
      message: "This tenant isn't enabled for AI agents. An admin can enable it on Verify Studio's MCP page. Use verify_list_tenants to see allowed tenants, or '__demo__' to practise.",
    };
  }
  if (tool.personalData && !p.tenants[tenantId]?.personalData) {
    return {
      ok: false,
      code: "VS_MCP_PERSONAL_DATA_OFF",
      message: `'${tool.name}' can return personal data (usernames or token claims). It's off for this tenant until an admin allows personal data on the MCP page.`,
    };
  }
  return { ok: true };
}

export function auditMcpCall(e: Omit<McpAuditEntry, "at">): McpAuditEntry {
  const entry: McpAuditEntry = { at: new Date().toISOString(), ...e };
  const list = (g.__vsMcpAudit ??= []);
  list.push(entry);
  if (list.length > 300) list.splice(0, list.length - 300);
  if (!quiet()) {
    try {
      fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
      fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", { mode: 0o600 });
    } catch {
      /* kept in memory */
    }
  }
  return entry;
}

export function recentMcpAudit(limit = 100): McpAuditEntry[] {
  return (g.__vsMcpAudit ?? []).slice(-limit).reverse();
}

export function __resetMcpForTests(p: McpPolicy = defaultMcpPolicy()) {
  g.__vsMcpPolicy = sanitize(p);
  g.__vsMcpAudit = [];
}
