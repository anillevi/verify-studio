import { describe, expect, it } from "vitest";
import { REDACTED, findResidualSecrets, redactHar } from "@/lib/har/redact";
import type { HarDocument } from "@/lib/har/types";
import { buildSampleHar, type SampleHarId } from "@/lib/har-samples";
import { analyzeHarDocument } from "@/lib/har/analyze";

const JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJDQU5BUllfSldUIn0.c2lnX0NBTkFSWQ";
const SAML_B64 = "PHNhbWxwOlJlc3BvbnNlPkNBTkFSWV9TQU1MPC9zYW1scDpSZXNwb25zZT4=";
const b64 = (s: string) => Buffer.from(s).toString("base64");

/**
 * One entry per real-world leak point. Every secret value contains CANARY so
 * the test can prove nothing survives, wherever it was.
 */
const CORPUS: { name: string; entry: Record<string, unknown> }[] = [
  {
    name: "authorization code + state in a callback URL and its queryString",
    entry: {
      request: {
        method: "GET",
        url: "https://app.example/cb?code=CANARY_CODE_1&state=CANARY_STATE",
        queryString: [{ name: "code", value: "CANARY_CODE_2" }],
      },
      response: { status: 200 },
    },
  },
  {
    name: "implicit-flow tokens in a URL fragment",
    entry: {
      request: { method: "GET", url: `https://app.example/cb#access_token=CANARY_FRAG&id_token=${JWT}` },
      response: { status: 200 },
    },
  },
  {
    name: "Cookie, Authorization and Set-Cookie headers",
    entry: {
      request: {
        method: "GET",
        url: "https://t.verify.ibm.com/v1.0/applications",
        headers: [
          { name: "Cookie", value: "PD-S-SESSION-ID=CANARY_COOKIE" },
          { name: "Authorization", value: "Bearer CANARY_BEARER" },
        ],
      },
      response: { status: 200, headers: [{ name: "Set-Cookie", value: "AMWEBJCT=CANARY_SETCOOKIE; Secure" }] },
    },
  },
  {
    name: "the HAR cookies[] arrays",
    entry: {
      request: { method: "GET", url: "https://t.verify.ibm.com/", cookies: [{ name: "PD-ID", value: "CANARY_COOKIE_ARR" }] },
      response: { status: 200, cookies: [{ name: "PD-S", value: "CANARY_COOKIE_ARR2" }] },
    },
  },
  {
    name: "a code in the Location redirect and redirectURL",
    entry: {
      request: { method: "GET", url: "https://t.verify.ibm.com/oidc/endpoint/default/authorize?client_id=c" },
      response: {
        status: 302,
        headers: [{ name: "Location", value: "https://app.example/cb?code=CANARY_LOC&state=x1" }],
        redirectURL: "https://app.example/cb?code=CANARY_REDIR",
      },
    },
  },
  {
    name: "a code in the Referer of the next request",
    entry: {
      request: {
        method: "GET",
        url: "https://app.example/home",
        headers: [{ name: "Referer", value: "https://app.example/cb?code=CANARY_REFERER" }],
      },
      response: { status: 200 },
    },
  },
  {
    name: "token request form body (code + PKCE verifier + client secret)",
    entry: {
      request: {
        method: "POST",
        url: "https://t.verify.ibm.com/oidc/endpoint/default/token",
        postData: {
          mimeType: "application/x-www-form-urlencoded",
          text: "grant_type=authorization_code&code=CANARY_BODY&code_verifier=CANARY_VERIFIER&client_secret=CANARY_SECRET",
          params: [{ name: "client_secret", value: "CANARY_SECRET_P" }],
        },
      },
      response: { status: 200 },
    },
  },
  {
    name: "token response JSON",
    entry: {
      request: { method: "POST", url: "https://t.verify.ibm.com/oidc/endpoint/default/token" },
      response: {
        status: 200,
        content: {
          mimeType: "application/json",
          text: JSON.stringify({ access_token: "CANARY_AT", refresh_token: "CANARY_RT", id_token: JWT, token_type: "Bearer" }),
        },
      },
    },
  },
  {
    name: "token response stored base64 (Chrome does this for some bodies)",
    entry: {
      request: { method: "POST", url: "https://t.verify.ibm.com/oidc/endpoint/default/token" },
      response: {
        status: 200,
        content: { mimeType: "application/json", encoding: "base64", text: b64(JSON.stringify({ access_token: "CANARY_B64" })) },
      },
    },
  },
  {
    name: "SAMLResponse posted to the ACS",
    entry: {
      request: {
        method: "POST",
        url: "https://sp.example/acs",
        postData: {
          mimeType: "application/x-www-form-urlencoded",
          params: [{ name: "SAMLResponse", value: SAML_B64 }],
          text: `SAMLResponse=${encodeURIComponent(SAML_B64)}&RelayState=%2F`,
        },
      },
      response: { status: 302 },
    },
  },
  {
    name: "SAMLResponse in the IdP's HTML auto-post form",
    entry: {
      request: { method: "GET", url: "https://t.verify.ibm.com/saml/sps/saml20ip/saml20/login" },
      response: {
        status: 200,
        content: {
          mimeType: "text/html",
          text: `<form method="post"><input type="hidden" name="SAMLResponse" value="${SAML_B64}"/><input type="hidden" value="${SAML_B64}" name="SAMLRequest"/></form>`,
        },
      },
    },
  },
  {
    name: "password and OTP in a JSON login body",
    entry: {
      request: {
        method: "POST",
        url: "https://t.verify.ibm.com/v1.0/authnmethods/password",
        postData: { mimeType: "application/json", text: JSON.stringify({ username: "u", password: "CANARY_PW", otp: "CANARY_OTP" }) },
      },
      response: { status: 200 },
    },
  },
  {
    name: "WebAuthn assertion fields",
    entry: {
      request: {
        method: "POST",
        url: "https://t.verify.ibm.com/v2.0/factors/fido2/assertion",
        postData: {
          mimeType: "application/json",
          text: JSON.stringify({ clientDataJSON: "CANARY_CDJ", authenticatorData: "CANARY_AD", signature: "CANARY_SIG" }),
        },
      },
      response: { status: 200 },
    },
  },
  {
    name: "a bare JWT inside an error page",
    entry: {
      request: { method: "GET", url: "https://app.example/error" },
      response: { status: 500, content: { mimeType: "text/html", text: `<pre>Failed to validate ${JWT}</pre>` } },
    },
  },
];

const PII_ENTRY = {
  request: { method: "GET", url: "https://t.verify.ibm.com/v2.0/Users?filter=userName%20eq%20%22x%22" },
  response: { status: 409, content: { mimeType: "application/json", text: '{"detail":"user jane.doe@acme-corp.com already exists"}' } },
};

const harOf = (entries: unknown[]): HarDocument => ({ log: { entries } }) as unknown as HarDocument;

describe("HAR redaction corpus", () => {
  for (const c of CORPUS) {
    it(`redacts: ${c.name}`, () => {
      const { har, findings } = redactHar(harOf([c.entry]));
      const out = JSON.stringify(har);
      expect(out).not.toMatch(/CANARY/);
      expect(out).not.toContain(JWT.split(".")[1]);
      expect(out).not.toContain("PHNhbWxw");
      expect(findings.length).toBeGreaterThan(0);
      expect(findResidualSecrets(har)).toEqual([]);
    });
  }

  it("the whole corpus in one HAR leaves nothing behind", () => {
    const original = harOf(CORPUS.map((c) => c.entry));
    const before = JSON.stringify(original);
    const { har, counts } = redactHar(original);
    expect(JSON.stringify(har)).not.toMatch(/CANARY/);
    expect(JSON.stringify(original)).toBe(before); // input untouched
    expect(Object.keys(counts).sort()).toEqual(["cookie", "header", "json-field", "jwt", "param", "saml"].sort());
  });

  it("replaces email addresses (PII) unless told not to", () => {
    expect(JSON.stringify(redactHar(harOf([PII_ENTRY])).har)).not.toContain("jane.doe");
    expect(JSON.stringify(redactHar(harOf([PII_ENTRY]), { emails: false }).har)).toContain("jane.doe");
  });

  it("keeps JSON statuses like state: PENDING (push-poll detection needs them)", () => {
    const entry = {
      request: { method: "GET", url: "https://t.verify.ibm.com/v2.0/factors/x/verifications/1" },
      response: { status: 200, content: { mimeType: "application/json", text: '{"state":"PENDING","code":"CSIAE0211E"}' } },
    };
    expect(JSON.stringify(redactHar(harOf([entry])).har)).toContain('\\"state\\":\\"PENDING\\"');
  });

  it("keeps what you need to diagnose: errors, client_id, redirect_uri, PKCE method", () => {
    const entry = {
      request: {
        method: "GET",
        url: "https://t.verify.ibm.com/oidc/endpoint/default/authorize?client_id=abc&redirect_uri=https%3A%2F%2Fapp%2Fcb&code_challenge_method=S256&response_type=code",
      },
      response: { status: 302, headers: [{ name: "Location", value: "https://app/cb?error=invalid_redirect_uri&error_description=CSIAQ0155E" }] },
    };
    const out = JSON.stringify(redactHar(harOf([entry])).har);
    for (const keep of ["client_id=abc", "redirect_uri=", "code_challenge_method=S256", "error=invalid_redirect_uri", "CSIAQ0155E"])
      expect(out).toContain(keep);
  });

  it("drops binary base64 bodies and blanks undecodable 'text' ones", () => {
    const { har } = redactHar(
      harOf([
        { request: { method: "GET", url: "https://x/logo.png" }, response: { status: 200, content: { mimeType: "image/png", encoding: "base64", text: "iVBORw0KGgo=" } } },
        { request: { method: "GET", url: "https://x/a" }, response: { status: 200, content: { mimeType: "application/json", encoding: "base64", text: "//79" } } },
      ])
    );
    expect(har.log.entries[0].response.content?.text).toBe("");
    expect(har.log.entries[1].response.content?.text).toBe(REDACTED);
  });

  it("flags residual secrets in an unredacted HAR", () => {
    expect(findResidualSecrets(harOf(CORPUS.map((c) => c.entry))).length).toBeGreaterThan(0);
  });
});

describe("bundled samples", () => {
  const ids: SampleHarId[] = ["redirect-pkce-fail", "entitlement-denied", "saml-captured", "mfa-polling-timeout", "scim-admin-errors"];
  it("redact cleanly and still diagnose the same way afterwards", () => {
    for (const id of ids) {
      const { har, filename } = buildSampleHar(id);
      const red = redactHar(har).har;
      expect(findResidualSecrets(red), id).toEqual([]);
      const ids1 = analyzeHarDocument(har, filename).diagnostics.map((d) => d.id);
      const ids2 = analyzeHarDocument(red, filename).diagnostics.map((d) => d.id);
      expect(ids2, id).toEqual(ids1);
    }
  });
});
