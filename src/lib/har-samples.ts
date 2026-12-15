import type { HarDocument, HarEntry } from "@/lib/har-analyzer";

function makeNoiseEntries(count: number, origin: string): HarEntry[] {
  const assets = [
    "/assets/index-4f8a2b.js",
    "/assets/vendor-react-91c2.js",
    "/assets/app-7a21.css",
    "/favicon.ico",
    "/images/brand-logo.svg",
    "/fonts/plex-sans-400.woff2",
  ];
  return Array.from({ length: count }, (_, i) => ({
    startedDateTime: new Date(Date.now() - 5000 + i * 25).toISOString(),
    time: 12 + (i % 19),
    request: {
      method: "GET",
      url: `${origin}${assets[i % assets.length]}?v=${i}`,
      headers: [{ name: "Accept", value: "*/*" }],
    },
    response: {
      status: 200,
      statusText: "OK",
      headers: [{ name: "Content-Type", value: "application/octet-stream" }],
    },
  }));
}

export type SampleHarId =
  | "redirect-pkce-fail"
  | "entitlement-denied"
  | "saml-captured"
  | "mfa-polling-timeout"
  | "scim-admin-errors";

export function buildSampleHar(sampleId: SampleHarId): {
  filename: string;
  har: HarDocument;
} {
  const t0 = Date.now() - 4000;
  const ts = (offsetMs: number) => new Date(t0 + offsetMs).toISOString();

  if (sampleId === "redirect-pkce-fail") {
    return {
      filename: "customer-spa-redirect-pkce-failure.har",
      har: {
        log: {
          version: "1.2",
          creator: { name: "Chrome DevTools (Sample)", version: "131.0" },
          entries: [
            ...makeNoiseEntries(18, "http://localhost:5173"),
            {
              startedDateTime: ts(300),
              time: 142,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/oidc/endpoint/default/authorize?client_id=7a4e91c2-3b8f-49d1-a210-reactspa001&response_type=code&redirect_uri=http%3A%2F%2Flocalhost%3A5173%2Fauth%2Fcallback%2F&scope=openid+profile+email&state=st_cust_8812af",
                headers: [
                  { name: "Referer", value: "http://localhost:5173/login" },
                  { name: "Cookie", value: "PD-S-SESSION-ID=secret-session-cookie-value" },
                ],
              },
              response: {
                status: 302,
                statusText: "Found",
                redirectURL:
                  "http://localhost:5173/auth/callback/?error=invalid_redirect_uri&error_description=CSIAQ0155E+The+redirect+URI+is+not+registered+for+this+client.&state=st_cust_8812af",
                headers: [
                  {
                    name: "Location",
                    value:
                      "http://localhost:5173/auth/callback/?error=invalid_redirect_uri&error_description=CSIAQ0155E+The+redirect+URI+is+not+registered+for+this+client.&state=st_cust_8812af",
                  },
                ],
              },
            },
            {
              startedDateTime: ts(460),
              time: 24,
              request: {
                method: "GET",
                url: "http://localhost:5173/auth/callback/?error=invalid_redirect_uri&error_description=CSIAQ0155E+The+redirect+URI+is+not+registered+for+this+client.&state=st_cust_8812af",
                headers: [{ name: "Accept", value: "text/html" }],
              },
              response: {
                status: 400,
                statusText: "Bad Request",
                headers: [{ name: "Content-Type", value: "text/html" }],
                content: {
                  mimeType: "text/html",
                  text: "<html><body>Sign-in failed: invalid_redirect_uri</body></html>",
                },
              },
            },
            ...makeNoiseEntries(8, "http://localhost:5173"),
          ],
        },
      },
    };
  }

  if (sampleId === "entitlement-denied") {
    return {
      filename: "customer-verify-entitlement-denied.har",
      har: {
        log: {
          version: "1.2",
          creator: { name: "Edge DevTools (Sample)", version: "131.0" },
          entries: [
            ...makeNoiseEntries(12, "http://localhost:3000"),
            {
              startedDateTime: ts(200),
              time: 95,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/oidc/endpoint/default/authorize?client_id=b31f80d4-9e2a-4c11-8832-nextjsapp02&response_type=code&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Fibm-verify&scope=openid+profile+email&state=st_ent_4019&nonce=nn_4019&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256",
                headers: [{ name: "Referer", value: "http://localhost:3000/" }],
              },
              response: {
                status: 302,
                statusText: "Found",
                redirectURL: "https://demo.verify.ibm.com/idaas/mtfim/sps/authsvc?PolicyId=urn:ibm:security:authentication:asf:basicldapuser",
                headers: [
                  {
                    name: "Location",
                    value:
                      "https://demo.verify.ibm.com/idaas/mtfim/sps/authsvc?PolicyId=urn:ibm:security:authentication:asf:basicldapuser",
                  },
                ],
              },
            },
            {
              startedDateTime: ts(380),
              time: 412,
              request: {
                method: "POST",
                url: "https://demo.verify.ibm.com/idaas/mtfim/sps/authsvc",
                postData: {
                  mimeType: "application/x-www-form-urlencoded",
                  text: "username=alex.rivera%40acmecloud.io&password=CustomerPassword123!",
                },
              },
              response: {
                status: 302,
                statusText: "Found",
                redirectURL: "https://demo.verify.ibm.com/ui/accessdenied",
                headers: [
                  { name: "Location", value: "https://demo.verify.ibm.com/ui/accessdenied" },
                  { name: "Set-Cookie", value: "PD-S-SESSION-ID=auth-ok-cookie; Path=/; HttpOnly" },
                ],
              },
            },
            {
              startedDateTime: ts(840),
              time: 61,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/ui/accessdenied",
                headers: [{ name: "Cookie", value: "PD-S-SESSION-ID=auth-ok-cookie" }],
              },
              response: {
                status: 403,
                statusText: "Forbidden",
                headers: [{ name: "Content-Type", value: "text/html" }],
                content: {
                  mimeType: "text/html",
                  text: "<html><body><h1>Access Denied</h1><p>CSIAQ0185E: Only entitled users can single sign-on to the application.</p></body></html>",
                },
              },
            },
          ],
        },
      },
    };
  }

  if (sampleId === "mfa-polling-timeout") {
    const pollEntries: HarEntry[] = Array.from({ length: 12 }, (_, i) => ({
      startedDateTime: ts(2700 + i * 1500),
      time: 74 + (i % 25),
      request: {
        method: "GET",
        url: "https://demo.verify.ibm.com/v2.0/factors/push/auth-77c2/verifications/tx-99104",
        headers: [
          { name: "Authorization", value: "Bearer eyJdemoMfaSessionToken" },
          { name: "Accept", value: "application/json" },
        ],
      },
      response: {
        status: 200,
        statusText: "OK",
        headers: [
          { name: "Content-Type", value: "application/json" },
          { name: "X-Correlation-ID", value: `corr-mfa-poll-${String(i + 1).padStart(2, "0")}` },
        ],
        content: {
          mimeType: "application/json",
          text: JSON.stringify({
            id: "tx-99104",
            state: "PENDING",
            expiry: new Date(t0 + 25_000).toISOString(),
          }),
        },
      },
    }));

    return {
      filename: "customer-mfa-push-polling-timeout.har",
      har: {
        log: {
          version: "1.2",
          creator: { name: "Chrome DevTools (Sample)", version: "132.0" },
          entries: [
            ...makeNoiseEntries(14, "https://demo.verify.ibm.com"),
            {
              startedDateTime: ts(100),
              time: 2480,
              request: {
                method: "POST",
                url: "https://demo.verify.ibm.com/v2.0/factors/push/auth-77c2/verifications",
                headers: [
                  { name: "Authorization", value: "Bearer eyJdemoMfaSessionToken" },
                  { name: "Content-Type", value: "application/json" },
                ],
                postData: {
                  mimeType: "application/json",
                  text: JSON.stringify({
                    transactionMessage: "Approve sign-in to Finance Portal",
                    expiresIn: 60,
                  }),
                },
              },
              response: {
                status: 201,
                statusText: "Created",
                headers: [
                  { name: "Content-Type", value: "application/json" },
                  { name: "X-Correlation-ID", value: "corr-mfa-init-88219a" },
                ],
                content: {
                  mimeType: "application/json",
                  text: JSON.stringify({ id: "tx-99104", state: "PENDING" }),
                },
              },
            },
            ...pollEntries,
            {
              startedDateTime: ts(22_000),
              time: 92,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/v2.0/factors/push/auth-77c2/verifications/tx-99104",
                headers: [{ name: "Authorization", value: "Bearer eyJdemoMfaSessionToken" }],
              },
              response: {
                status: 400,
                statusText: "Bad Request",
                headers: [
                  { name: "Content-Type", value: "application/json" },
                  { name: "X-Correlation-ID", value: "corr-mfa-timeout-99104f" },
                ],
                content: {
                  mimeType: "application/json",
                  text: JSON.stringify({
                    messageId: "CSIAE0211E",
                    messageDescription:
                      "The push notification verification transaction timed out before user approval.",
                    state: "TIMEOUT",
                  }),
                },
              },
            },
          ],
        },
      },
    };
  }

  if (sampleId === "scim-admin-errors") {
    return {
      filename: "customer-multi-domain-verify-api-errors.har",
      har: {
        log: {
          version: "1.2",
          creator: { name: "Chrome DevTools (Sample)", version: "132.0" },
          entries: [
            ...makeNoiseEntries(16, "https://demo.verify.ibm.com"),
            {
              startedDateTime: ts(100),
              time: 184,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/v1.0/branding/themes",
                headers: [{ name: "Authorization", value: "Bearer eyJdemoAdminBearer" }],
              },
              response: {
                status: 200,
                statusText: "OK",
                headers: [
                  { name: "Content-Type", value: "application/json" },
                  { name: "X-Correlation-ID", value: "corr-theme-0011" },
                ],
                content: {
                  mimeType: "application/json",
                  text: JSON.stringify({ themeRegistrations: [{ id: "default", name: "Master Theme" }] }),
                },
              },
            },
            {
              startedDateTime: ts(320),
              time: 235,
              request: {
                method: "POST",
                url: "https://demo.verify.ibm.com/v2.0/Users",
                headers: [
                  { name: "Authorization", value: "Bearer eyJdemoAdminBearer" },
                  { name: "Content-Type", value: "application/scim+json" },
                ],
                postData: {
                  mimeType: "application/scim+json",
                  text: JSON.stringify({
                    userName: "maya.patel@acmecloud.io",
                    password: "TempScimPassword99!",
                    active: true,
                  }),
                },
              },
              response: {
                status: 409,
                statusText: "Conflict",
                headers: [
                  { name: "Content-Type", value: "application/scim+json" },
                  { name: "X-Correlation-ID", value: "corr-scim-dup-4092" },
                ],
                content: {
                  mimeType: "application/scim+json",
                  text: JSON.stringify({
                    schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"],
                    status: "409",
                    scimType: "uniqueness",
                    detail: "CSIAI0124E A user with userName 'maya.patel@acmecloud.io' already exists in Cloud Directory.",
                  }),
                },
              },
            },
            {
              startedDateTime: ts(640),
              time: 168,
              request: {
                method: "POST",
                url: "https://demo.verify.ibm.com/v1.0/applications",
                headers: [
                  { name: "Authorization", value: "Bearer eyJdemoAdminBearer" },
                  { name: "Content-Type", value: "application/json" },
                ],
                postData: {
                  mimeType: "application/json",
                  text: JSON.stringify({ name: "Staging Portal", templateId: "1" }),
                },
              },
              response: {
                status: 403,
                statusText: "Forbidden",
                headers: [
                  { name: "Content-Type", value: "application/json" },
                  { name: "X-Correlation-ID", value: "corr-app-4031b" },
                ],
                content: {
                  mimeType: "application/json",
                  text: JSON.stringify({
                    messageId: "CSIAH0006E",
                    messageDescription:
                      "The API client does not have the required 'manageAppAccessAdmin' entitlement.",
                  }),
                },
              },
            },
            {
              startedDateTime: ts(910),
              time: 112,
              request: {
                method: "GET",
                url: "https://demo.verify.ibm.com/v1.0/flows",
                headers: [{ name: "Authorization", value: "Bearer eyJdemoAdminBearer" }],
              },
              response: {
                status: 429,
                statusText: "Too Many Requests",
                headers: [
                  { name: "Content-Type", value: "application/json" },
                  { name: "Retry-After", value: "30" },
                  { name: "X-Correlation-ID", value: "corr-flow-4299z" },
                ],
                content: {
                  mimeType: "application/json",
                  text: JSON.stringify({
                    messageId: "CSIAQ0429E",
                    messageDescription: "Rate limit exceeded for tenant API quota.",
                  }),
                },
              },
            },
          ],
        },
      },
    };
  }

  // Sample 3: SAML 2.0 SP-Initiated Login + Captured Base64 SAMLResponse
  const nowIso = new Date().toISOString();
  const futureIso = new Date(Date.now() + 300_000).toISOString();
  const samlXml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp_har_7741" Version="2.0" IssueInstant="${nowIso}" Destination="https://us-east-1.signin.aws.amazon.com/platform/saml/acs/4e2a81c0-demo"><saml:Issuer>https://demo.verify.ibm.com/saml/sps/saml20ip/saml20</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status><saml:Assertion ID="_asrt_har_7741" Version="2.0" IssueInstant="${nowIso}"><saml:Issuer>https://demo.verify.ibm.com/saml/sps/saml20ip/saml20</saml:Issuer><ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:SignatureValue>HARCapturedDemoSignature==</ds:SignatureValue></ds:Signature><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">maya.patel@acmecloud.io</saml:NameID></saml:Subject><saml:Conditions NotBefore="${nowIso}" NotOnOrAfter="${futureIso}"><saml:AudienceRestriction><saml:Audience>https://us-east-1.signin.aws.amazon.com/platform/saml/d-9067abcdef</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AttributeStatement><saml:Attribute Name="email"><saml:AttributeValue>maya.patel@acmecloud.io</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groupIds"><saml:AttributeValue>AWS-Platform-Admins</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion></samlp:Response>`;
  const samlBase64 = typeof btoa === "function" ? btoa(samlXml) : Buffer.from(samlXml, "utf8").toString("base64");

  return {
    filename: "customer-aws-saml-login.har",
    har: {
      log: {
        version: "1.2",
        creator: { name: "Firefox DevTools (Sample)", version: "132.0" },
        entries: [
          ...makeNoiseEntries(10, "https://us-east-1.signin.aws.amazon.com"),
          {
            startedDateTime: ts(150),
            time: 188,
            request: {
              method: "GET",
              url: "https://demo.verify.ibm.com/saml/sps/saml20ip/saml20/login?SAMLRequest=fZJLb9swEIT%2FisBdokQ%2BYskGIiRwgDZGU6M55NKV1lJbLUm7lBP735cW0uTQ6m4G%2B2Y%2BDuZ%2BZk%3D&RelayState=https%3A%2F%2Fconsole.aws.amazon.com%2F",
            },
            response: {
              status: 200,
              statusText: "OK",
              headers: [{ name: "Content-Type", value: "text/html" }],
              content: {
                mimeType: "text/html",
                text: "<form method='POST' action='https://us-east-1.signin.aws.amazon.com/platform/saml/acs/4e2a81c0-demo'><input name='SAMLResponse' value='...'/></form>",
              },
            },
          },
          {
            startedDateTime: ts(410),
            time: 215,
            request: {
              method: "POST",
              url: "https://us-east-1.signin.aws.amazon.com/platform/saml/acs/4e2a81c0-demo",
              postData: {
                mimeType: "application/x-www-form-urlencoded",
                params: [
                  { name: "SAMLResponse", value: samlBase64 },
                  { name: "RelayState", value: "https://console.aws.amazon.com/" },
                ],
              },
            },
            response: {
              status: 302,
              statusText: "Found",
              redirectURL: "https://console.aws.amazon.com/",
              headers: [{ name: "Location", value: "https://console.aws.amazon.com/" }],
            },
          },
        ],
      },
    },
  };
}
