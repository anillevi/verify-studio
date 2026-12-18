import { describe, expect, it } from "vitest";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { sandboxDiscovery } from "@/lib/server/sandbox/oauth-lab";
import { DEMO_DISCOVERY_DOC } from "@/lib/server/demo-crypto";

describe("practice tenant: FIDO2 and discovery", () => {
  it("serves relying parties at the documented /config/v2.0 path only", () => {
    const res = handleSandboxRequest("GET", "/config/v2.0/factors/fido2/relyingparties");
    expect(res.status).toBe(200);
    const data = res.data as { relyingparties: { rpId: string; allowedAttestationTypes: string[] }[]; total: number };
    expect(data.total).toBe(2);
    expect(data.relyingparties[0].allowedAttestationTypes.length).toBeGreaterThan(0);
    expect(handleSandboxRequest("GET", "/v2.0/factors/fido2/relyingparties").status).toBeGreaterThanOrEqual(400);
  });

  it("follows a live tenant's discovery layout, and demo tokens use the legacy issuer", () => {
    const { oauth2, legacy } = sandboxDiscovery();
    expect(String(oauth2.token_endpoint)).toMatch(/\/oauth2\/token$/);
    expect(String(legacy.issuer)).toMatch(/\/oidc\/endpoint\/default$/);
    expect(String(legacy.token_endpoint)).toMatch(/\/v1\.0\/endpoint\/default\/token$/);
    expect(DEMO_DISCOVERY_DOC.issuer).toBe(legacy.issuer);
  });
});
