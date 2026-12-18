import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCalls, listCalls, maskBody, maskHeaders, maskUrl, recordedFetch } from "@/lib/server/call-log";

const JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl";

describe("call log masking", () => {
  it("masks credential headers but keeps the scheme", () => {
    const h = maskHeaders({ Authorization: "Bearer abc.def", Cookie: "s=1", Accept: "application/json" });
    expect(h.Authorization).toBe("Bearer «masked»");
    expect(h.Cookie).toBe("«masked»");
    expect(h.Accept).toBe("application/json");
  });

  it("masks secrets in form and JSON bodies, nested, and any JWT", () => {
    const form = maskBody("grant_type=client_credentials&client_id=abc&client_secret=s3cr3t", "application/x-www-form-urlencoded")!;
    expect(form).toContain("client_id=abc");
    expect(form).not.toContain("s3cr3t");
    const json = maskBody(JSON.stringify({ access_token: "tok", expires_in: 7200, nested: { password: "p", note: JWT }, clientSecret: "x" }))!;
    expect(json).not.toMatch(/"tok"|"p"|"x"|eyJhbGci/);
    expect(json).toContain("7200");
    expect(maskBody(`text with ${JWT} inside`)).not.toContain("eyJhbGci");
  });

  it("masks secrets in URLs", () => {
    expect(maskUrl("https://t.example.com/cb?code=abc&state=1")).toBe("https://t.example.com/cb?code=%C2%ABmasked%C2%BB&state=1");
  });
});

describe("recordedFetch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearCalls();
  });

  it("records nothing unless VERIFY_STUDIO_CALL_LOG=1", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { headers: { "content-type": "application/json" } })));
    await recordedFetch("https://t.example.com/v1.0/x");
    expect(listCalls()).toHaveLength(0);
  });

  it("records a masked exchange and leaves the body readable for the caller", async () => {
    vi.stubEnv("VERIFY_STUDIO_CALL_LOG", "1");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ access_token: "tok", n: 1 }), { status: 200, headers: { "content-type": "application/json", "x-request-id": "r1" } })));
    const res = await recordedFetch("https://t.example.com/v1.0/endpoint/default/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic Zm9vOmJhcg==" },
      body: "grant_type=client_credentials&client_secret=s3cr3t",
    });
    expect(await res.json()).toEqual({ access_token: "tok", n: 1 });
    const [c] = listCalls();
    expect(c).toMatchObject({ method: "POST", status: 200 });
    expect(c.requestHeaders.Authorization).toBe("Basic «masked»");
    expect(c.requestBody).not.toContain("s3cr3t");
    expect(c.responseBody).not.toContain('"tok"');
    expect(c.responseHeaders["x-request-id"]).toBe("r1");
  });
});
