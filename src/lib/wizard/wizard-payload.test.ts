import { describe, expect, it } from "vitest";
import { buildVerifyApplicationPayload, createInitialWizardState, STACK_PRESETS } from "@/lib/wizard-presets";
import { validateApplicationRequest } from "@/lib/verify-api/schemas/application";
import { buildWizardDryRun } from "@/lib/wizard/dry-run";
import { DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";

describe("wizard payload vs IBM's documented schema", () => {
  for (const preset of STACK_PRESETS) {
    it(`preset ${preset.id} builds a documented request body`, () => {
      const body = buildVerifyApplicationPayload(createInitialWizardState(preset.id), DEMO_DIRECTORY_ATTRIBUTES);
      expect(validateApplicationRequest(body).issues).toEqual([]);
    });
  }

  it("rejects invented fields and missing required ones", () => {
    const body = buildVerifyApplicationPayload(createInitialWizardState("react-spa"));
    const bad = { ...body, signonState: true, provisioning: undefined };
    const issues = validateApplicationRequest(bad).issues;
    expect(issues).toContainEqual(expect.objectContaining({ path: "signonState", kind: "undocumented" }));
    expect(issues).toContainEqual(expect.objectContaining({ path: "provisioning", kind: "missing" }));
  });

  it("maps claims and the SAML NameID to attribute ids, never names", () => {
    const oidc = buildVerifyApplicationPayload(createInitialWizardState("react-spa"), DEMO_DIRECTORY_ATTRIBUTES) as {
      providers: { oidc: { token: { attributeMappings: { sourceId: string }[] } } };
    };
    expect(oidc.providers.oidc.token.attributeMappings[0].sourceId).toBe("attr-email");
    const saml = buildVerifyApplicationPayload(
      { ...createInitialWizardState("custom-saml"), nameIdFormat: "persistent" },
      DEMO_DIRECTORY_ATTRIBUTES
    ) as { providers: { saml: { properties: Record<string, string>; assertionConsumerService: unknown[] } } };
    expect(saml.providers.saml.properties.ici_reserved_subjectNameID).toBe("attr-uid");
    expect(saml.providers.saml.properties.defaultNameIdFormat).toMatch(/persistent$/);
    expect(saml.providers.saml.assertionConsumerService).toHaveLength(1);
  });

  it("leaves out unresolved attributes instead of guessing ids", () => {
    const body = buildVerifyApplicationPayload(createInitialWizardState("react-spa"), []) as {
      providers: { oidc: { token: Record<string, unknown> } };
    };
    expect(body.providers.oidc.token.attributeMappings).toBeUndefined();
  });
});

describe("dry run", () => {
  const run = (patch: Partial<ReturnType<typeof createInitialWizardState>>, existing: { id: string; name: string }[] = []) => {
    const cfg = { ...createInitialWizardState("react-spa"), ...patch };
    return buildWizardDryRun(cfg, buildVerifyApplicationPayload(cfg), existing.map((a) => ({ ...a, protocol: "oidc" as const })));
  };

  it("a good SPA can be created, with one create call and one entitlement call", () => {
    const d = run({});
    expect(d.canCreate).toBe(true);
    expect(d.calls.map((c) => c.path)).toEqual(["/v1.0/applications", "/v1.0/owner/applications/{applicationId}/entitlements"]);
  });

  it("blocks a public client without PKCE and a wildcard redirect", () => {
    expect(run({ requirePkce: false }).canCreate).toBe(false);
    expect(run({ redirectUris: ["https://app.example.com/*"] }).findings.map((f) => f.id)).toContain(
      "redirect-wildcard:https://app.example.com/*"
    );
  });

  it("warns about a duplicate name and an app nobody can sign in to", () => {
    const d = run({ entitlementMode: "assigned_only", assignedGroups: [] }, [{ id: "x", name: "my react spa" }]);
    const ids = d.findings.map((f) => f.id);
    expect(ids).toContain("name-clash");
    expect(ids).toContain("no-entitlements");
    expect(d.canCreate).toBe(true);
  });
});
