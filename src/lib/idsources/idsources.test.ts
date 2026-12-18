import { describe, expect, it } from "vitest";
import { redactSourceJson, toSourceView } from "./model";
import { reviewSources, signInView } from "./review";
import { SOURCE_TYPES, defaultSources, githubSource, GITHUB_SOURCE_ID } from "@/lib/server/sandbox/idsources";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { runChecks } from "@/lib/server/learning/checks";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";

type J = Record<string, unknown>;
const types = new Map(SOURCE_TYPES.map((t) => [Number(t.id), t]));
const view = (s: unknown) => toSourceView(s as J, types);

describe("identity source view", () => {
  it("joins types, applies IBM's show_* defaults and keeps no secret values", () => {
    const v = view({ id: "x", instanceName: "FB", enabled: true, sourceTypeId: 1, status: "configured", properties: [{ key: "client_secret", value: "abc", sensitive: false }] });
    expect(v).toMatchObject({ providerType: "facebook", category: "social", realm: "www.facebook.com", showEndUser: true, showAdminUser: true });
    expect(v.secrets).toEqual([{ key: "client_secret", masked: false, sensitive: false, empty: false }]);
    expect(JSON.stringify(v)).not.toContain("abc");
  });
  it("redacts raw dumps", () => {
    const r = redactSourceJson({ properties: [{ key: "client_secret", value: "abc" }, { key: "realm", value: "r" }] });
    expect(JSON.stringify(r)).not.toContain("abc");
    expect(JSON.stringify(r)).toContain('"r"');
  });
});

describe("sign-in page", () => {
  const all = [...defaultSources(), githubSource(false)].map(view);
  it("shows enabled sources per audience; social never for admins", () => {
    expect(signInView(all, "user").options.map((o) => o.name)).toEqual(["Cloud Directory", "Acme Entra ID", "GitHub"]);
    expect(signInView(all, "admin").options.map((o) => o.name)).toEqual(["Cloud Directory", "Acme Entra ID"]);
    expect(signInView(all, "user").fido).toBe(true);
  });
  it("the only enabled source becomes the default; one shown of many doesn't", () => {
    const one = signInView([view(defaultSources()[0])], "user");
    expect(one.defaultOption?.name).toBe("Cloud Directory");
    const many = signInView([view(defaultSources()[0]), view({ ...defaultSources()[1], properties: [{ key: "show_end_user", value: "false" }] })], "user");
    expect(many.options).toHaveLength(1);
    expect(many.defaultOption).toBeUndefined();
  });
});

describe("review", () => {
  it("flags readable secrets, public JIT and no admin path", () => {
    loadSandboxScenario("idp-public-signup");
    const ids = reviewSources(getSandboxState().identitySources.map(view)).map((f) => f.id);
    expect(ids).toContain("IDS-SECRET-READABLE");
    expect(ids).toContain("IDS-SOCIAL-JIT");
    const healthy = reviewSources(defaultSources().map(view)).map((f) => f.id);
    expect(healthy).toEqual([]);
    expect(reviewSources(defaultSources().map((s) => view({ ...s, enabled: false }))).map((f) => f.id)).toContain("IDS-NONE");
  });
});

describe("identity sources lab", () => {
  const failed = () => runChecks("lab-idp-public-signup")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const put = (id: string, body: object) => handleSandboxRequest("PUT", `/v2.0/identitysources/${id}`, JSON.stringify(body));

  it("starts failing and passes when fixed", () => {
    loadSandboxScenario("idp-public-signup");
    expect(failed()).toEqual(["ids-admin-fallback", "ids-github-hidden"]);
    expect(put(GITHUB_SOURCE_ID, { properties: [{ key: "show_end_user", value: "false" }, { key: "client_secret", value: "x" }] }).status).toBe(204);
    expect(put("ids-cloud-directory", { properties: [{ key: "show_admin_user", value: "true" }] }).status).toBe(204);
    expect(failed()).toEqual([]);
    const gh = getSandboxState().identitySources.find((s) => s.id === GITHUB_SOURCE_ID)!;
    expect(gh.properties.find((p) => p.key === "client_secret")!.value).toBe("practice-not-a-real-secret");
  });
  it("fails over-fixes and keeps one source enabled", () => {
    loadSandboxScenario("idp-public-signup");
    put(GITHUB_SOURCE_ID, { enabled: false });
    put("ids-entra", { properties: [{ key: "show_end_user", value: "false" }] });
    expect(failed()).toEqual(expect.arrayContaining(["ids-github-kept", "ids-users-keep-sso"]));
    loadSandboxScenario("healthy");
    for (const s of ["ids-entra", "ids-ibmid"]) put(s, { enabled: false });
    expect(put("ids-cloud-directory", { enabled: false }).status).toBe(400);
  });
});
