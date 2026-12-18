import { beforeEach, describe, expect, it } from "vitest";
import { appAuthConfig, checklistScore, endpointCaps, fapiChecklist, tenantFeatures } from "./readiness";
import { sandboxDiscovery } from "@/lib/server/sandbox/oauth-lab";
import { applyEdit, recordToRequest } from "@/lib/server/app-edit";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";

/** Feature fields of a live tenant's legacy document (2026-12-18), no URLs. */
const LIVE_LEGACY = {
  issuer: "https://t.example/oidc/endpoint/default",
  pushed_authorization_request_endpoint: "https://t.example/oidc/endpoint/default/par",
  code_challenge_methods_supported: ["plain", "S256"],
  grant_types_supported: ["authorization_code", "implicit", "password", "refresh_token", "client_credentials", "urn:ietf:params:oauth:grant-type:jwt-bearer", "policyauth", "urn:ietf:params:oauth:grant-type:device_code"],
  dpop_signing_alg_values_supported: ["none"],
  token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "private_key_jwt", "client_secret_jwt"],
  tls_client_certificate_bound_access_tokens: true,
  request_object_signing_alg_values_supported: ["none"],
};

const app = (over: Record<string, unknown> = {}, ac: Record<string, unknown> = {}, grants: Record<string, string> = {}) => ({
  id: "a1",
  name: "App",
  providers: {
    oidc: {
      requirePkceVerification: "false",
      properties: { accessTokenExpiry: 7200, grantTypes: { authorizationCode: "true", implicit: "false", ropc: "false", ...grants }, additionalConfig: ac },
      ...over,
    },
  },
});

describe("discovery", () => {
  it("treats 'none' as not supported", () => {
    const c = endpointCaps(LIVE_LEGACY);
    expect(c.dpopAlgs).toEqual([]);
    expect(c.requestObjectAlgs).toEqual([]);
    expect(c.par && c.pkceS256 && c.pkcePlain && c.mtlsBound).toBe(true);
    expect(c.tokenExchange || c.ciba || c.issParam).toBe(false);
  });
  it("compares the two endpoints", () => {
    const d = sandboxDiscovery();
    const f = Object.fromEntries(tenantFeatures(endpointCaps(d.oauth2), endpointCaps(d.legacy)).map((x) => [x.id, [x.oauth2, x.legacy]]));
    expect(f.dpop).toEqual([true, false]);
    expect(f.iss).toEqual([true, false]);
    expect(f.exchange).toEqual([true, false]);
    expect(f.ciba).toEqual([true, false]);
    expect(f.par).toEqual([true, true]);
    expect(f.rar).toEqual([false, false]);
  });
  it("marks a missing document as unreadable", () => {
    const f = tenantFeatures(undefined, endpointCaps(LIVE_LEGACY));
    expect(f.every((x) => x.oauth2 === null)).toBe(true);
  });
});

describe("FAPI 2.0 checklist", () => {
  it("reads documented fields and fails a legacy-style app", () => {
    const cfg = appAuthConfig(app({}, { oidcv3: false, clientAuthMethod: "default" }, { implicit: "true", ropc: "true" }))!;
    const fails = fapiChecklist(cfg).filter((c) => c.status === "fail").map((c) => c.id);
    expect(fails).toEqual(["endpoint", "no-implicit", "no-ropc", "pkce", "par", "bound", "client-auth", "lifetime"]);
  });
  it("passes a hardened app", () => {
    const cfg = appAuthConfig(app({ requirePkceVerification: "true", properties: { accessTokenExpiry: 600, grantTypes: { authorizationCode: "true" }, additionalConfig: { oidcv3: true, requirePushAuthorize: true, dpopBoundAccessTokens: true, clientAuthMethod: "private_key_jwt" } } }))!;
    const s = checklistScore(fapiChecklist(cfg));
    expect(s.passed).toBe(s.total);
  });
  it("skips sign-in items for machine clients and client auth for public ones", () => {
    const m = fapiChecklist(appAuthConfig(app({}, {}, { authorizationCode: "false", clientCredentials: "true" }))!);
    expect(m.find((c) => c.id === "pkce")!.status).toBe("na");
    expect(m.find((c) => c.id === "par")!.status).toBe("na");
    const p = fapiChecklist(appAuthConfig(app({ properties: { doNotGenerateClientSecret: "true", grantTypes: { authorizationCode: "true" } } }))!);
    expect(p.find((c) => c.id === "client-auth")!.status).toBe("na");
    expect(p.find((c) => c.id === "confidential")!.status).toBe("fail");
  });
  it("SAML apps have no checklist", () => {
    expect(appAuthConfig({ id: "s", providers: { saml: {} } })).toBeNull();
  });
});

describe("hardening edit", () => {
  const body = () => ({ providers: { oidc: { properties: { grantTypes: { implicit: "true", ropc: "true", authorizationCode: "true" }, additionalConfig: { logoutOption: "none" } } } } });
  it("sets only documented fields and keeps others", () => {
    const r = applyEdit(body(), { kind: "hardening", changes: { disableImplicit: true, disableRopc: true, requirePkce: true, oidcv3: true, dpopBoundAccessTokens: true, clientAuthMethod: "private_key_jwt", accessTokenExpiry: 900 } });
    const oidc = (r.body!.providers as Record<string, Record<string, Record<string, unknown>>>).oidc;
    expect(oidc.requirePkceVerification).toBe("true");
    expect(oidc.properties.grantTypes).toEqual({ implicit: "false", ropc: "false", authorizationCode: "true" });
    expect(oidc.properties.additionalConfig).toEqual({ logoutOption: "none", oidcv3: true, dpopBoundAccessTokens: true, clientAuthMethod: "private_key_jwt" });
    expect(oidc.properties.accessTokenExpiry).toBe(900);
  });
  it("refuses bad values", () => {
    expect(applyEdit(body(), { kind: "hardening", changes: { clientAuthMethod: "none" as "private_key_jwt" } }).error).toBeTruthy();
    expect(applyEdit(body(), { kind: "hardening", changes: { accessTokenExpiry: 10 } }).error).toBeTruthy();
    expect(applyEdit({ providers: { saml: {} } }, { kind: "hardening", changes: {} }).error).toBeTruthy();
  });
});

describe("FAPI lab", () => {
  beforeEach(() => loadSandboxScenario("fapi-payments"));
  const put = (mut: (oidc: Record<string, Record<string, unknown>>) => void) => {
    const cur = handleSandboxRequest("GET", "/v1.0/applications/demo-app-payments").data as Record<string, unknown>;
    const rec = JSON.parse(JSON.stringify(cur));
    mut(rec.providers.oidc);
    const r = handleSandboxRequest("PUT", "/v1.0/applications/demo-app-payments", JSON.stringify(recordToRequest(rec)));
    expect(r.status, JSON.stringify(r.data)).toBeLessThan(300);
    return r;
  };
  const failed = () => runChecks("lab-fapi-payments")!.results.filter((r) => !r.passed).map((r) => r.id);

  it("starts failing and passes once hardened", () => {
    expect(new Set(failed())).toEqual(new Set(["fapi-grants", "fapi-pkce-par", "fapi-sender-constrained", "fapi-endpoint"]));
    put((o) => {
      o.requirePkceVerification = "true" as unknown as Record<string, unknown>;
      Object.assign(o.properties.grantTypes as object, { implicit: "false", ropc: "false" });
      o.properties.accessTokenExpiry = 3600;
      Object.assign(o.properties.additionalConfig as object, { oidcv3: true, requirePushAuthorize: true, dpopBoundAccessTokens: true, clientAuthMethod: "private_key_jwt" });
    });
    expect(failed()).toEqual([]);
  });
  it("fails the over-fix that turns sign-in off", () => {
    put((o) => {
      Object.assign(o.properties.grantTypes as object, { implicit: "false", ropc: "false", authorizationCode: "false", clientCredentials: "true" });
    });
    expect(failed()).toContain("fapi-code-flow");
  });
});
