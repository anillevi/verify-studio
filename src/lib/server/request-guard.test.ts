import { describe, expect, it } from "vitest";
import { evaluateApiRequest, type GuardInput } from "@/lib/server/request-guard";

const TOKEN = "t".repeat(43);

function req(overrides: Partial<GuardInput>): GuardInput {
  return {
    method: "GET",
    pathname: "/api/tenants",
    host: "localhost:10100",
    origin: null,
    secFetchSite: null,
    contentType: null,
    contentLength: null,
    token: null,
    expectedToken: TOKEN,
    ...overrides,
  };
}

describe("evaluateApiRequest", () => {
  it("allows same-origin browser GETs", () => {
    expect(evaluateApiRequest(req({ secFetchSite: "same-origin" })).ok).toBe(true);
  });

  it("allows same-origin JSON POSTs from the Studio UI", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", origin: "http://localhost:10100", secFetchSite: "same-origin", contentType: "application/json", contentLength: "12" })
    );
    expect(r.ok).toBe(true);
  });

  it("rejects non-loopback Host headers (DNS rebinding)", () => {
    const r = evaluateApiRequest(req({ host: "attacker.example:10100" }));
    expect(r).toMatchObject({ ok: false, status: 421 });
  });

  it("rejects cross-origin POSTs even with JSON", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", origin: "https://evil.example", secFetchSite: "cross-site", contentType: "application/json" })
    );
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects a loopback origin on a different port", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", origin: "http://localhost:3000", contentType: "application/json" })
    );
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects null origins (sandboxed iframes, file://)", () => {
    const r = evaluateApiRequest(req({ method: "POST", origin: "null", contentType: "application/json" }));
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects cross-site GETs to data routes", () => {
    const r = evaluateApiRequest(req({ secFetchSite: "cross-site" }));
    expect(r).toMatchObject({ ok: false, status: 403 });
  });

  it("allows the OAuth redirect to reach the X-Ray callback cross-site", () => {
    const r = evaluateApiRequest(req({ pathname: "/api/xray/callback", secFetchSite: "cross-site" }));
    expect(r.ok).toBe(true);
  });

  it("rejects text/plain 'simple request' CSRF bodies", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", origin: "http://localhost:10100", contentType: "text/plain", contentLength: "5" })
    );
    expect(r).toMatchObject({ ok: false, status: 415 });
  });

  it("requires the local token for non-browser writes", () => {
    const r = evaluateApiRequest(req({ method: "POST", contentType: "application/json", contentLength: "2" }));
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("accepts non-browser writes with the correct token", () => {
    const r = evaluateApiRequest(req({ method: "POST", contentType: "application/json", contentLength: "2", token: TOKEN }));
    expect(r.ok).toBe(true);
  });

  it("rejects a wrong token", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", contentType: "application/json", contentLength: "2", token: "x".repeat(43) })
    );
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("allows body-less same-origin DELETE", () => {
    const r = evaluateApiRequest(
      req({ method: "DELETE", origin: "http://localhost:10100", secFetchSite: "same-origin", contentLength: "0" })
    );
    expect(r.ok).toBe(true);
  });

  it("accepts 127.0.0.1 host with matching origin", () => {
    const r = evaluateApiRequest(
      req({ method: "POST", host: "127.0.0.1:10100", origin: "http://127.0.0.1:10100", contentType: "application/json; charset=utf-8" })
    );
    expect(r.ok).toBe(true);
  });
});
