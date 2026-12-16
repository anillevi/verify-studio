import { beforeEach, describe, expect, it } from "vitest";
import { handleSandboxRequest } from "./fake-verify-api";
import { buildScenario, getSandboxState, loadSandboxScenario, SANDBOX_SCENARIOS } from "./state";
import { resolveTenantId, SANDBOX_TENANT_ID } from "./tenant";

const createOidc = (name: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    templateId: "1",
    provisioning: {},
    name,
    providers: {
      sso: { userOptions: "oidc" },
      oidc: {
        requirePkceVerification: "true",
        properties: {
          grantTypes: { authorizationCode: "true" },
          redirectUris: ["http://localhost:3000/cb"],
          ...extra,
        },
      },
    },
  });

beforeEach(() => {
  loadSandboxScenario("demo-classic");
});

describe("sandbox tenant resolution", () => {
  it("routes demo mode and missing tenants to the practice tenant", () => {
    expect(resolveTenantId({ demoMode: "true", tenantId: "live-1" })).toBe(SANDBOX_TENANT_ID);
    expect(resolveTenantId({ tenantId: null })).toBe(SANDBOX_TENANT_ID);
    expect(resolveTenantId({ tenantId: "live-1" })).toBe("live-1");
  });
});

describe("scenarios", () => {
  it("are deterministic for a given seed", () => {
    const a = buildScenario("healthy", 42);
    const b = buildScenario("healthy", 42);
    expect({ ...a, loadedAt: "" }).toEqual({ ...b, loadedAt: "" });
  });

  it("generate the same app IDs for the same seed", () => {
    loadSandboxScenario("healthy", 7);
    const first = handleSandboxRequest("POST", "/v1.0/applications", createOidc("X")).data as { _id: string };
    loadSandboxScenario("healthy", 7);
    const second = handleSandboxRequest("POST", "/v1.0/applications", createOidc("X")).data as { _id: string };
    expect(first._id).toBe(second._id);
  });

  it("each inject exactly the problem they describe", () => {
    const marcus = (id: (typeof SANDBOX_SCENARIOS)[number]["id"]) =>
      buildScenario(id).directory.users.find((u) => u.id === "demo-u-marcus")!;
    expect(marcus("locked-out-user").locked).toBe(true);
    expect(marcus("healthy").locked).toBe(false);
    expect(buildScenario("lost-mfa-device").directory.factorsByUser["demo-u-marcus"].some((f) => f.id === "fac-marcus-totp")).toBe(true);
    expect(buildScenario("healthy").directory.factorsByUser["demo-u-marcus"].some((f) => f.id === "fac-marcus-totp")).toBe(false);
    expect(buildScenario("ropc-enabled-app").apps.some((a) => a.grantTypes?.includes("password"))).toBe(true);
    expect(buildScenario("healthy").apps.some((a) => a.grantTypes?.includes("password"))).toBe(false);
    expect(buildScenario("overprivileged-api-client").apiClients[0].entitlements.length).toBeGreaterThan(3);
    expect(buildScenario("healthy").apiClients[0].ipFilters.length).toBeGreaterThan(0);
  });

  it("do not leak state between loads", () => {
    handleSandboxRequest("DELETE", "/v1.0/applications/app-demo-react-01");
    expect(getSandboxState().apps.some((a) => a.id === "app-demo-react-01")).toBe(false);
    loadSandboxScenario("demo-classic");
    expect(getSandboxState().apps.some((a) => a.id === "app-demo-react-01")).toBe(true);
    expect(getSandboxState().actions).toEqual([]);
  });
});

describe("fake Verify API", () => {
  it("lists applications in Verify's HAL shape", () => {
    const r = handleSandboxRequest("GET", "/v1.0/applications?limit=100");
    const apps = (r.data as { _embedded: { applications: Record<string, unknown>[] } })._embedded.applications;
    expect(r.status).toBe(200);
    expect(apps.length).toBe(getSandboxState().apps.length);
    expect(apps[0]).toHaveProperty("_links.self.href");
  });

  it("creates an OIDC app, generates a secret only for confidential clients, and records the write", () => {
    const conf = handleSandboxRequest("POST", "/v1.0/applications", createOidc("Confidential"));
    expect(conf.status).toBe(201);
    expect(conf.headers.get("location")).toMatch(/^\/v1\.0\/applications\/app-sbx-/);
    const props = (conf.data as { providers: { oidc: { properties: Record<string, unknown> } } }).providers.oidc.properties;
    expect(props.clientSecret).toBeTypeOf("string");

    const pub = handleSandboxRequest("POST", "/v1.0/applications", createOidc("Public", { doNotGenerateClientSecret: "true" }));
    const pubProps = (pub.data as { providers: { oidc: { properties: Record<string, unknown> } } }).providers.oidc.properties;
    expect(pubProps.clientSecret).toBeUndefined();

    // The secret is returned once but never stored.
    expect(JSON.stringify(getSandboxState().apps)).not.toContain(String(props.clientSecret));
    expect(getSandboxState().actions.map((a) => a.method)).toEqual(["POST", "POST"]);
  });

  it("validates like Verify does", () => {
    expect(handleSandboxRequest("POST", "/v1.0/applications", JSON.stringify({ name: "" })).status).toBe(400);
    handleSandboxRequest("POST", "/v1.0/applications", createOidc("Dup"));
    expect(handleSandboxRequest("POST", "/v1.0/applications", createOidc("dup")).status).toBe(409);
    const noRedirect = JSON.stringify({
      templateId: "1",
      provisioning: {},
      name: "NoRedirect",
      providers: { sso: { userOptions: "oidc" }, oidc: { properties: { grantTypes: { authorizationCode: "true" } } } },
    });
    expect(handleSandboxRequest("POST", "/v1.0/applications", noRedirect).status).toBe(400);
    expect(handleSandboxRequest("DELETE", "/v1.0/applications/missing").status).toBe(404);
    expect(handleSandboxRequest("GET", "/v9.9/unknown").status).toBe(404);
  });

  it("unlocks a user via SCIM PATCH", () => {
    loadSandboxScenario("locked-out-user");
    const patch = JSON.stringify({
      schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
      Operations: [
        { op: "replace", path: "active", value: true },
        { op: "remove", path: "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:pwdAccountLockedTime" },
      ],
    });
    expect(handleSandboxRequest("PATCH", "/v2.0/Users/demo-u-marcus", patch).status).toBe(200);
    expect(getSandboxState().directory.users.find((u) => u.id === "demo-u-marcus")!.locked).toBe(false);
  });

  it("filters SCIM users and factors", () => {
    const users = handleSandboxRequest("GET", `/v2.0/Users?filter=${encodeURIComponent('userName co "marcus"')}`).data as { totalResults: number };
    expect(users.totalResults).toBe(1);
    const factors = handleSandboxRequest("GET", `/v2.0/factors?search=${encodeURIComponent('userId="demo-u-marcus"')}`).data as { factors: unknown[] };
    expect(factors.factors.length).toBe(getSandboxState().directory.factorsByUser["demo-u-marcus"].length);
    expect(handleSandboxRequest("DELETE", "/v2.0/factors/totp/fac-marcus-totp").status).toBe(204);
    expect(handleSandboxRequest("DELETE", "/v2.0/factors/totp/fac-marcus-totp").status).toBe(404);
  });

  it("returns events inside the requested window only", () => {
    const to = Date.now();
    const r = handleSandboxRequest("GET", `/v1.0/events?from=${to - 3_600_000}&to=${to}`).data as {
      response: { events: { events: { time: number }[] } };
    };
    const list = r.response.events.events;
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((e) => e.time >= to - 3_600_000 && e.time <= to)).toBe(true);
  });
});
