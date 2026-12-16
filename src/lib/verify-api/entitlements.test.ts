import { beforeEach, describe, expect, it } from "vitest";
import {
  clientCanCall,
  describeEntitlement,
  leastPrivilegeFor,
  narrowestEntitlement,
  permissionGaps,
  unusedEntitlements,
} from "./entitlements";
import { VERIFY_API } from "./manifest";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";

describe("entitlements", () => {
  it("documented endpoints carry the ids from the IBM docs", () => {
    expect(VERIFY_API.apiClientCreate.entitlements).toEqual(["manageAPIClients"]);
    expect(VERIFY_API.applicationCreate.entitlements).toEqual(["manageAppAccessAdmin"]);
    expect(VERIFY_API.scimUsers.entitlements).toContain("readUsers");
  });

  it("any one listed entitlement is enough (docs say 'or')", () => {
    expect(clientCanCall(VERIFY_API.scimUsers, ["manageUserGroups"])).toBe(true);
    expect(clientCanCall(VERIFY_API.scimUserPatch, ["readUsers"])).toBe(false);
  });

  it("prefers read over write and low-risk over high-risk", () => {
    expect(narrowestEntitlement(VERIFY_API.scimUsers)).toBe("readUserGroups");
    expect(narrowestEntitlement(VERIFY_API.scimUserPatch)).toBe("manageUserStandardGroups");
    expect(describeEntitlement("manageUsers").highRisk).toBe(true);
    expect(describeEntitlement("totallyMadeUp").label).toMatch(/not in/i);
  });

  it("builds a minimal set and reuses a write that also covers a read", () => {
    const r = leastPrivilegeFor(["scimUsers", "scimUserPatch"]);
    expect(r.entitlements).toEqual(["manageUserStandardGroups"]);
    expect(r.reasons.map((x) => x.endpoint).sort()).toEqual(["scimUserPatch", "scimUsers"]);
  });

  it("reports endpoints whose entitlement isn't documented yet", () => {
    const r = leastPrivilegeFor(["factorsList", "apiClientsList"]);
    expect(r.unknown).toEqual(["factorsList"]);
    expect(r.entitlements).toEqual(["readAPIClients"]);
  });

  it("finds gaps and unused rights", () => {
    const gaps = permissionGaps(["scimUsers", "scimUserPatch"], ["readUsers"]);
    expect(gaps.find((g) => g.endpoint === "scimUsers")!.ok).toBe(true);
    expect(gaps.find((g) => g.endpoint === "scimUserPatch")!.anyOf).toContain("updateAnyUser");
    expect(unusedEntitlements(["scimUsers"], ["readUsers", "manageAPIClients"])).toEqual(["manageAPIClients"]);
  });
});

describe("practice tenant /v1.0/apiclients", () => {
  beforeEach(() => loadSandboxScenario("healthy"));
  const post = (b: unknown) => handleSandboxRequest("POST", "/v1.0/apiclients", JSON.stringify(b));

  it("enforces the documented required fields", () => {
    expect(post({ enabled: true, entitlements: [] }).status).toBe(400);
    expect(post({ clientName: "x", entitlements: [] }).status).toBe(400);
    expect(post({ clientName: "x", enabled: true }).status).toBe(400);
    expect(post({ clientName: "x", enabled: true, entitlements: ["god mode"] }).status).toBe(400);
    expect(post({ clientName: "x", enabled: true, entitlements: [], ipFilterOp: "maybe" }).status).toBe(400);
  });

  it("creates a client, returns the secret once, then lists it without the secret", () => {
    const r = post({ clientName: "Bot", enabled: true, entitlements: ["readUsers"], ipFilterOp: "allow", ipFilters: ["10.0.0.0/8"] });
    expect(r.status).toBe(201);
    const created = r.data as { id: string; clientSecret: string };
    expect(created.clientSecret).toBeTruthy();
    const list = handleSandboxRequest("GET", "/v1.0/apiclients").data as { apiClients: Record<string, unknown>[] };
    const found = list.apiClients.find((c) => c.id === created.id)!;
    expect(found.clientSecret).toBeUndefined();
    expect(found.ipFilterOp).toBe("allow");
    expect(post({ clientName: "bot", enabled: true, entitlements: [] }).status).toBe(409);
  });

  it("PUT replaces entitlements (204), unknown id is 404", () => {
    loadSandboxScenario("missing-entitlement");
    const put = handleSandboxRequest(
      "PUT",
      "/v1.0/apiclients/demo-apic-helpdesk",
      JSON.stringify({ clientName: "Helpdesk Unlock Bot", enabled: true, entitlements: ["readUsers", "updateAnyUser"], ipFilterOp: "allow", ipFilters: ["198.51.100.20/32"] })
    );
    expect(put.status).toBe(204);
    const got = handleSandboxRequest("GET", "/v1.0/apiclients/demo-apic-helpdesk").data as { entitlements: string[] };
    expect(got.entitlements).toEqual(["readUsers", "updateAnyUser"]);
    expect(handleSandboxRequest("PUT", "/v1.0/apiclients/nope", "{}").status).toBe(404);
  });
});
