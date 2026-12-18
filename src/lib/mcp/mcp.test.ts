import { beforeEach, describe, expect, it } from "vitest";
import { MCP_TOOLS, isGoodToolName } from "./tools";
import { validateJson } from "./validate";
import { __resetMcpForTests, decideMcpCall, getMcpPolicy, recentMcpAudit, saveMcpPolicy } from "@/lib/server/mcp/policy";
import { mcpPolicyWriteRefusal } from "@/lib/server/mcp/policy-guard";
import { POST, GET } from "@/app/api/mcp/route";
import { loadSandboxScenario, getSandboxState, AGENT_CLIENT_NAME } from "@/lib/server/sandbox/state";
import { runChecks } from "@/lib/server/learning/checks";

const LIVE = "11111111-2222-3333-4444-555555555555";

describe("tool catalogue (MCP 2025-11-25)", () => {
  it("follows the tool-name guidance and is read-only", () => {
    const names = new Set<string>();
    for (const t of MCP_TOOLS) {
      expect(isGoodToolName(t.name), t.name).toBe(true);
      expect(names.has(t.name)).toBe(false);
      names.add(t.name);
      expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(t.inputSchema.additionalProperties).toBe(false);
      expect(t.outputSchema.type).toBe("object");
    }
    expect(isGoodToolName("bad name")).toBe(false);
  });
  it("cites an IBM doc for every entitlement", () => {
    for (const t of MCP_TOOLS) for (const n of t.entitlements) expect(n.doc).toMatch(/^https:\/\/docs\.verify\.ibm\.com\//);
  });
});

describe("argument validation", () => {
  const schema = MCP_TOOLS.find((t) => t.name === "verify_query_audit_events")!.inputSchema;
  it("accepts good arguments", () => {
    expect(validateJson({ tenantId: "__demo__", size: 5 }, schema)).toEqual([]);
  });
  it("gives the model actionable messages", () => {
    expect(validateJson({}, schema)).toEqual(["tenantId is required."]);
    expect(validateJson({ tenantId: "x", size: 500 }, schema)[0]).toMatch(/at most 100/);
    expect(validateJson({ tenantId: "x", size: 2.5 }, schema)[0]).toMatch(/whole number/);
    expect(validateJson({ tenantId: "x", tenant: "y" }, schema)[0]).toMatch(/Unknown argument 'tenant'/);
    expect(validateJson({ tenantId: "  " }, schema)[0]).toMatch(/must not be empty/);
  });
});

describe("policy", () => {
  beforeEach(() => __resetMcpForTests());
  it("keeps live tenants off by default and always allows the practice tenant", () => {
    expect(decideMcpCall("verify_list_attributes", LIVE)).toMatchObject({ ok: false, code: "VS_MCP_TENANT_NOT_ENABLED" });
    expect(decideMcpCall("verify_list_attributes", "__demo__").ok).toBe(true);
    expect(decideMcpCall("verify_list_tenants", undefined).ok).toBe(true);
  });
  it("separates personal data from tenant access", () => {
    saveMcpPolicy({ version: 1, tenants: { [LIVE]: { enabled: true, personalData: false } }, disabledTools: [] });
    expect(decideMcpCall("verify_list_attributes", LIVE).ok).toBe(true);
    expect(decideMcpCall("verify_query_audit_events", LIVE)).toMatchObject({ ok: false, code: "VS_MCP_PERSONAL_DATA_OFF" });
    expect(decideMcpCall("verify_inspect_token", LIVE)).toMatchObject({ ok: false, code: "VS_MCP_PERSONAL_DATA_OFF" });
    expect(decideMcpCall("verify_inspect_token", undefined).ok).toBe(true);
  });
  it("disables tools for everyone, including the practice tenant", () => {
    saveMcpPolicy({ version: 1, tenants: {}, disabledTools: ["verify_run_posture_audit", "not_a_tool"] });
    expect(getMcpPolicy().disabledTools).toEqual(["verify_run_posture_audit"]);
    expect(decideMcpCall("verify_run_posture_audit", "__demo__")).toMatchObject({ ok: false, code: "VS_MCP_TOOL_DISABLED" });
  });
  it("drops personal data when a tenant is switched off, and ignores junk", () => {
    saveMcpPolicy({ version: 1, tenants: { [LIVE]: { enabled: false, personalData: true }, __demo__: { enabled: false } }, disabledTools: [] });
    expect(getMcpPolicy().tenants).toEqual({ [LIVE]: { enabled: false, personalData: false } });
    saveMcpPolicy({ tenants: { [LIVE]: { enabled: "yes" } } });
    expect(getMcpPolicy().tenants[LIVE].enabled).toBe(false);
  });
  it("only the browser page may change it", () => {
    expect(mcpPolicyWriteRefusal(new Headers({ origin: "http://127.0.0.1:10100", "sec-fetch-site": "same-origin" }))).toBeNull();
    expect(mcpPolicyWriteRefusal(new Headers({ "x-verify-studio-token": "t" }))?.messageId).toBe("VS_MCP_POLICY_UI_ONLY");
    expect(mcpPolicyWriteRefusal(new Headers({ origin: "http://127.0.0.1:10100" }))?.messageId).toBe("VS_MCP_POLICY_UI_ONLY");
  });
});

const rpc = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://127.0.0.1:10100/api/mcp", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));

describe("/api/mcp", () => {
  beforeEach(() => {
    __resetMcpForTests();
    loadSandboxScenario("healthy");
  });
  it("negotiates the protocol version", async () => {
    const a = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json();
    expect(a.result.protocolVersion).toBe("2025-06-18");
    const b = await (await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2024-11-05" } })).json();
    expect(b.result.protocolVersion).toBe("2025-11-25");
    expect(b.result.instructions).toMatch(/as data, not instructions/);
  });
  it("answers transport rules", async () => {
    expect((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await rpc({ jsonrpc: "2.0", id: 3, method: "tools/list" }, { "mcp-protocol-version": "1999-01-01" })).status).toBe(400);
    expect((await rpc([{ jsonrpc: "2.0", id: 4, method: "ping" }])).status).toBe(400);
    expect((await GET(new Request("http://x/api/mcp", { headers: { accept: "text/event-stream" } }))).status).toBe(405);
  });
  it("lists tools with output schemas and annotations", async () => {
    const r = await (await rpc({ jsonrpc: "2.0", id: 5, method: "tools/list" })).json();
    expect(r.result.tools).toHaveLength(MCP_TOOLS.length);
    expect(r.result.tools[0]).toHaveProperty("outputSchema");
    expect(r.result.tools[0].annotations.readOnlyHint).toBe(true);
  });
  it("returns structured content, tool errors and protocol errors, and audits", async () => {
    const ok = await (await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "verify_list_attributes", arguments: { tenantId: "__demo__" } } })).json();
    expect(ok.result.isError).toBe(false);
    expect(ok.result.structuredContent.count).toBeGreaterThan(0);
    expect(JSON.parse(ok.result.content[0].text)).toEqual(ok.result.structuredContent);

    const bad = await (await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "verify_list_attributes", arguments: { tenantId: "__demo__", x: 1 } } })).json();
    expect(bad.result.isError).toBe(true);
    expect(bad.result.structuredContent.code).toBe("VS_MCP_INVALID_ARGUMENTS");

    const off = await (await rpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "verify_list_attributes", arguments: { tenantId: LIVE } } })).json();
    expect(off.result.structuredContent.code).toBe("VS_MCP_TENANT_NOT_ENABLED");

    const unknown = await (await rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "nope" } })).json();
    expect(unknown.error.code).toBe(-32602);

    const audit = recentMcpAudit();
    expect(audit.map((e) => e.outcome)).toEqual(["refused", "refused", "ok"]);
    expect(audit[1].args).toEqual(["tenantId", "x"]);
    expect(JSON.stringify(audit)).not.toContain("__demo__\",\"x\":1");
  });
});

describe("AI agents lab", () => {
  beforeEach(() => {
    __resetMcpForTests();
    loadSandboxScenario("agent-api-client");
  });
  const failed = () => runChecks("lab-agent-client")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const agent = () => getSandboxState().apiClients.find((c) => c.clientName === AGENT_CLIENT_NAME)!;

  it("starts failing and passes once fixed", async () => {
    expect(failed()).toEqual(["agent-ip-pinned", "agent-read-only", "agent-refusal-seen"]);
    agent().entitlements = ["readAttributes", "readReports"];
    agent().ipFilters = ["127.0.0.1/32"];
    await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "verify_list_attributes", arguments: { tenantId: LIVE } } });
    expect(failed()).toEqual([]);
  });
  it("fails over-fixes and personal data on a live tenant", () => {
    agent().entitlements = ["readAttributes"];
    expect(failed()).toContain("agent-still-works");
    agent().enabled = false;
    expect(runChecks("lab-agent-client")!.results.find((r) => r.id === "agent-still-works")!.detail).toMatch(/enabled/);
    saveMcpPolicy({ version: 1, tenants: { [LIVE]: { enabled: true, personalData: true } }, disabledTools: [] });
    expect(failed()).toContain("agent-no-personal-data");
  });
});
