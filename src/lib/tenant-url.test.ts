import { describe, expect, it } from "vitest";
import { hostMatchesPattern, isEndpointOnTenantHost, validateTenantUrl } from "@/lib/tenant-url";

describe("validateTenantUrl", () => {
  it.each([
    ["acme.verify.ibm.com", "https://acme.verify.ibm.com"],
    ["https://acme.verify.ibm.com/", "https://acme.verify.ibm.com"],
    ["HTTPS://ACME.Verify.IBM.com", "https://acme.verify.ibm.com"],
    ["https://acme.ice.ibmcloud.com", "https://acme.ice.ibmcloud.com"],
    ["https://acme.dev.verify.ibmcloudsecurity.com", "https://acme.dev.verify.ibmcloudsecurity.com"],
    ["https://acme.verify.ibm.com:443", "https://acme.verify.ibm.com"],
  ])("accepts %s", (input, expected) => {
    const r = validateTenantUrl(input, "");
    expect(r).toMatchObject({ ok: true, url: expected });
  });

  it.each([
    ["", "required"],
    ["http://acme.verify.ibm.com", "https"],
    ["https://evil.example.com", "not an allowed"],
    ["https://verify.ibm.com.evil.com", "not an allowed"],
    ["https://evilverify.ibm.com", "not an allowed"],
    ["https://ibmcloudsecurity.com.evil.io", "not an allowed"],
    ["https://verify.ibm.com", "not an allowed"],
    ["https://169.254.169.254", "not an allowed"],
    ["https://localhost", "not an allowed"],
    ["https://user:pw@acme.verify.ibm.com", "credentials"],
    ["https://acme.verify.ibm.com:8443", "port"],
    ["https://acme.verify.ibm.com/v1.0/x", "without a path"],
    ["https://acme.verify.ibm.com?x=1", "without a path"],
    ["file:///etc/passwd", "https"],
    ["javascript:alert(1)", "not a valid"],
  ])("rejects %s", (input, reasonPart) => {
    const r = validateTenantUrl(input, "");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.toLowerCase()).toContain(reasonPart.toLowerCase());
  });

  it("allows extra hosts from configuration", () => {
    expect(validateTenantUrl("https://login.acme.com", "login.acme.com").ok).toBe(true);
    expect(validateTenantUrl("https://sso.corp.acme.com", "*.acme.com").ok).toBe(true);
    expect(validateTenantUrl("https://acme.com", "*.acme.com").ok).toBe(false);
  });
});

describe("hostMatchesPattern", () => {
  it("requires a real subdomain for wildcards", () => {
    expect(hostMatchesPattern("a.verify.ibm.com", "*.verify.ibm.com")).toBe(true);
    expect(hostMatchesPattern("verify.ibm.com", "*.verify.ibm.com")).toBe(false);
    expect(hostMatchesPattern("averify.ibm.com", "*.verify.ibm.com")).toBe(false);
  });
});

describe("isEndpointOnTenantHost", () => {
  const base = "https://acme.verify.ibm.com";
  it("accepts same-host https endpoints", () => {
    expect(isEndpointOnTenantHost("https://acme.verify.ibm.com/oidc/endpoint/default/token", base)).toBe(true);
  });
  it("rejects other hosts and plain http", () => {
    expect(isEndpointOnTenantHost("https://attacker.example/token", base)).toBe(false);
    expect(isEndpointOnTenantHost("http://acme.verify.ibm.com/token", base)).toBe(false);
  });
});
