import { describe, expect, it } from "vitest";
import { POSTURE_RULES } from "@/lib/posture/rules";
import { runPosture } from "@/lib/posture/engine";
import { ENTITLEMENT_CATALOG, catalogEntitlement } from "@/lib/posture/entitlement-catalog";
import { classifyEntitlement, TAKEOVER_ENTITLEMENTS } from "@/lib/posture/entitlement-risk";
import { diffEntries, summarize } from "@/lib/server/posture-history";
import { toPostureApiClient, toPostureApp } from "@/lib/server/posture-collect";
import type { PostureApiClient, PostureApp, PostureInput } from "@/lib/posture/types";

const client = (over: Partial<PostureApiClient> = {}): PostureApiClient => ({
  id: "c1",
  clientName: "bot",
  enabled: true,
  entitlements: ["readUsers"],
  ipFilterOp: null,
  ipFilters: [],
  ...over,
});
const app = (over: Partial<PostureApp> = {}): PostureApp => ({
  id: "a1",
  name: "Portal",
  protocol: "oidc",
  enabled: true,
  grantTypes: ["authorization_code"],
  redirectUris: ["https://portal.example/cb"],
  requirePkce: true,
  accessTokenExpiry: 3600,
  ...over,
});
const input = (over: Partial<PostureInput> = {}): PostureInput => ({
  tenantLabel: "t",
  tenantUrl: "https://t.verify.ibm.com",
  isDemo: true,
  apps: [],
  appsAccessible: true,
  apiClients: [],
  apiClientsAccessible: true,
  policies: { accessible: true, total: 2, custom: 1 },
  events: { accessible: true, total: 0, failures: 0 },
  ...over,
});
const ids = (i: PostureInput) => runPosture(i).findings.map((f) => f.ruleId);

describe("rule catalogue", () => {
  it("every rule has rationale, fix, console path, a source and a version", () => {
    const seen = new Set<string>();
    for (const r of POSTURE_RULES) {
      expect(seen.has(r.id), r.id).toBe(false);
      seen.add(r.id);
      expect(r.version).toBeGreaterThan(0);
      expect(r.rationale.length, r.id).toBeGreaterThan(40);
      expect(r.fix.length, r.id).toBeGreaterThan(10);
      expect(r.consolePath, r.id).toMatch(/→/);
      expect(r.adminPath, r.id).toMatch(/^\/ui\/admin/);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      for (const s of r.sources) expect(s.url, r.id).toMatch(/^https:\/\//);
    }
  });

  it("takeover entitlements are all in IBM's published list", () => {
    for (const id of Object.keys(TAKEOVER_ENTITLEMENTS)) expect(catalogEntitlement(id), id).toBeDefined();
    expect(ENTITLEMENT_CATALOG.length).toBeGreaterThan(130);
  });

  it("classifies documented ids, flags made-up ones", () => {
    expect(classifyEntitlement("manageAPIClients")).toBe("takeover");
    expect(classifyEntitlement("readAPIClientsAndClientSecret")).toBe("secret-read");
    expect(classifyEntitlement("readUsers")).toBe("read");
    expect(classifyEntitlement("manageUsers")).toBe("write");
    // Names the old auditor used that IBM doesn't publish:
    for (const id of ["manageApplications", "manageSecurity", "manageTenantConfig"]) expect(classifyEntitlement(id)).toBe("unknown");
  });
});

describe("NHI rules", () => {
  it("takeover entitlement → NHI-001 critical", () => {
    const r = runPosture(input({ apiClients: [client({ entitlements: ["manageAPIClients", "readUsers"], ipFilterOp: "allow", ipFilters: ["10.0.0.0/8"] })] }));
    expect(r.findings.map((f) => f.ruleId)).toEqual(["NHI-001"]);
    expect(r.apiClients[0].risk).toBe("critical");
  });
  it("write access without an allow-list → NHI-002; a deny list doesn't count", () => {
    expect(ids(input({ apiClients: [client({ entitlements: ["manageUsers"] })] }))).toEqual(["NHI-002"]);
    expect(ids(input({ apiClients: [client({ entitlements: ["manageUsers"], ipFilterOp: "deny", ipFilters: ["1.2.3.4"] })] }))).toEqual(["NHI-002"]);
    expect(ids(input({ apiClients: [client({ entitlements: ["manageUsers"], ipFilterOp: "allow", ipFilters: ["1.2.3.4"] })] }))).toEqual([]);
  });
  it("read-only client without IP filter is fine; disabled clients are ignored", () => {
    expect(ids(input({ apiClients: [client()] }))).toEqual([]);
    expect(ids(input({ apiClients: [client({ enabled: false, entitlements: ["manageAPIClients"] })] }))).toEqual([]);
  });
  it("secret-reading and unknown entitlements", () => {
    expect(ids(input({ apiClients: [client({ entitlements: ["readAppConfigAndClientSecret"], ipFilterOp: "allow", ipFilters: ["1.1.1.1"] })] }))).toEqual(["NHI-003"]);
    expect(ids(input({ apiClients: [client({ entitlements: ["readUsers", "readWidgets"] })] }))).toEqual(["NHI-004"]);
    // Undocumented manage* ids still count as writes for the IP rule.
    expect(ids(input({ apiClients: [client({ entitlements: ["manageWidgets"] }), client({ id: "c2", entitlements: ["manageWidgets"] })] }))).toEqual(["NHI-002", "NHI-002", "NHI-004"].sort());
  });
});

describe("app and policy rules", () => {
  it("ROPC, implicit, missing PKCE, risky redirect, long tokens", () => {
    expect(ids(input({ apps: [app({ grantTypes: ["password"] })] }))).toEqual(["OIDC-001"]);
    expect(ids(input({ apps: [app({ grantTypes: ["implicit"] })] }))).toEqual(["OIDC-006"]);
    expect(ids(input({ apps: [app({ requirePkce: false })] }))).toEqual(["OIDC-002"]);
    expect(ids(input({ apps: [app({ redirectUris: ["https://*.example.com/cb"] })] }))).toEqual(["OIDC-003"]);
    expect(ids(input({ apps: [app({ redirectUris: ["http://localhost:3000/cb"] })] }))).toEqual([]);
    expect(ids(input({ apps: [app({ redirectUris: ["http://localhost.evil.com/cb"] })] }))).toEqual(["OIDC-003"]);
    expect(ids(input({ environment: "Prod", apps: [app({ redirectUris: ["http://localhost:3000/cb"] })] }))).toEqual(["OIDC-004"]);
    expect(ids(input({ apps: [app({ accessTokenExpiry: 7200 })] }))).toEqual(["OIDC-005"]);
  });
  it("public client without PKCE says MUST", () => {
    const f = runPosture(input({ apps: [app({ requirePkce: false, isPublicClient: true })] })).findings[0];
    expect(f.detail).toMatch(/MUST/);
  });
  it("SAML: http ACS; unsigned response only when reported", () => {
    const saml = { protocol: "saml" as const, grantTypes: [], redirectUris: [] };
    expect(ids(input({ apps: [app({ ...saml, acsUrl: "http://sp/acs", signAuthnResponse: true })] }))).toEqual(["SAML-001"]);
    expect(ids(input({ apps: [app({ ...saml, acsUrl: "https://sp/acs", signAuthnResponse: false })] }))).toEqual(["SAML-002"]);
    expect(ids(input({ apps: [app({ ...saml, acsUrl: "https://sp/acs" })] }))).toEqual([]);
  });
  it("only predefined policies → POL-001", () => {
    expect(ids(input({ policies: { accessible: true, total: 3, custom: 0 } }))).toEqual(["POL-001"]);
  });
});

describe("engine", () => {
  it("skips pillars it can't read, and doesn't score them", () => {
    const r = runPosture(input({ apiClientsAccessible: false, events: { accessible: false, total: 0, failures: 0 } }));
    expect(r.pillarScores.nhi).toBeNull();
    expect(r.rules.find((x) => x.ruleId === "NHI-001")?.status).toBe("skipped");
    expect(r.score).toBe(100);
    expect(r.counts.skippedRules).toBeGreaterThan(0);
  });
  it("a takeover client drops the grade", () => {
    const r = runPosture(input({ apiClients: [client({ entitlements: ["manageAPIClients", "manageUsers"] })] }));
    expect(r.score).toBeLessThan(90);
    expect(r.findings[0].severity).toBe("critical");
  });
  it("history diff: fixed, added and rule-version changes", () => {
    const a = summarize("t", runPosture(input({ apps: [app({ requirePkce: false })] })));
    const b = summarize("t", runPosture(input({ apps: [app({ grantTypes: ["authorization_code", "implicit"] })] })));
    const d = diffEntries(a, b);
    expect(d.fixed.map((x) => x.key)).toEqual(["OIDC-002:a1"]);
    expect(d.added.map((x) => x.key)).toEqual(["OIDC-006:a1"]);
    expect(diffEntries({ ...a, ruleVersions: { ...a.ruleVersions, "OIDC-002": 1 } }, a).rulesChanged).toEqual(["OIDC-002"]);
  });
});

describe("collector mapping (documented field names)", () => {
  it("maps ipFilterOp; an op with no addresses filters nothing", () => {
    expect(toPostureApiClient({ id: "x", ipFilterOp: "allow", ipFilters: ["1.1.1.1"] }, 0).ipFilterOp).toBe("allow");
    expect(toPostureApiClient({ id: "x", ipFilterOp: "allow", ipFilters: [] }, 0).ipFilterOp).toBeNull();
    expect(toPostureApiClient({ id: "x" }, 0).ipFilterOp).toBeNull();
  });
  it("maps OIDC grant flags and SAML signAuthnResponse", () => {
    const o = toPostureApp(
      { _id: "1", name: "A", providers: { oidc: { requirePkceVerification: "false", properties: { grantTypes: { ropc: "true", authorizationCode: "true" }, accessTokenExpiry: 7200 } } } },
      0
    );
    expect(o.grantTypes).toEqual(["authorization_code", "password"]);
    expect(o.requirePkce).toBe(false);
    expect(o.accessTokenExpiry).toBe(7200);
    const s = toPostureApp({ _id: "2", providers: { saml: { properties: { assertionConsumerServiceUrl: "https://sp", signAuthnResponse: "false" } } } }, 0);
    expect(s.protocol).toBe("saml");
    expect(s.signAuthnResponse).toBe(false);
  });
});

describe("sandbox end to end (collector → fake Verify API → rules)", () => {
  it("over-privileged scenario: NHI-001 on the CI client, a ROPC finding only where seeded", async () => {
    const { loadSandboxScenario } = await import("@/lib/server/sandbox/state");
    const { collectPostureInput } = await import("@/lib/server/posture-collect");
    const { SANDBOX_TENANT_ID } = await import("@/lib/server/sandbox/tenant");
    const run = async (scenario: Parameters<typeof loadSandboxScenario>[0]) => {
      loadSandboxScenario(scenario);
      const { input: i } = await collectPostureInput(SANDBOX_TENANT_ID);
      return runPosture({ ...i, tenantLabel: "Sandbox", tenantUrl: "https://demo.verify.ibm.com", isDemo: true });
    };
    const over = await run("overprivileged-api-client");
    expect(over.rules.every((r) => r.status !== "skipped")).toBe(true);
    const ci = over.findings.filter((f) => f.resourceName === "CI/CD Super Admin Automation").map((f) => f.ruleId);
    expect(ci).toEqual(expect.arrayContaining(["NHI-001", "NHI-002", "NHI-003"]));
    expect(ci).not.toContain("NHI-004"); // only documented ids in the fixture
    expect(over.inventory.customPolicies).toBe(1);

    const healthy = await run("healthy");
    expect(healthy.findings.filter((f) => f.pillar === "nhi")).toEqual([]);
    expect(healthy.score).toBeGreaterThan(over.score);

    const ropc = await run("ropc-enabled-app");
    expect(ropc.findings.some((f) => f.ruleId === "OIDC-001")).toBe(true);
  });
});

describe("NHI lab checks", () => {
  it("pass only with the right fix and a before/after rescan", async () => {
    const { loadSandboxScenario, getSandboxState } = await import("@/lib/server/sandbox/state");
    const { runChecks } = await import("@/lib/server/learning/checks");
    const { collectPostureInput } = await import("@/lib/server/posture-collect");
    const { recordScan } = await import("@/lib/server/posture-history");
    const scan = async () => {
      const { input: i } = await collectPostureInput("__demo__");
      recordScan("__demo__", true, runPosture({ ...i, tenantLabel: "S", tenantUrl: "https://x", isDemo: true }));
    };
    loadSandboxScenario("overprivileged-api-client");
    await scan();
    expect(runChecks("lab-nhi-ci-client")?.passed).toBe(false);
    const c = getSandboxState().apiClients.find((x) => x.clientName === "CI/CD Super Admin Automation")!;

    // Over-fix: strips the deploy entitlement too.
    c.entitlements = ["readUsers"];
    c.ipFilters = ["10.20.0.0/16"];
    c.ipFilterOp = "allow";
    await scan();
    const over = runChecks("lab-nhi-ci-client")!;
    expect(over.passed).toBe(false);
    expect(over.results.find((r) => r.id === "nhi-ci-still-deploys")?.passed).toBe(false);

    c.entitlements = ["manageAppAccessAdmin"];
    await scan();
    expect(runChecks("lab-nhi-ci-client")?.passed).toBe(true);
  });
});
