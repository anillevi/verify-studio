import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import type {
  OidcDiscoveryDoc,
  VerifyApplicationSummary,
  VerifyAuditEvent,
  VerifyDirectoryAttribute,
} from "@/lib/types";

export const DEMO_TENANT_URL = "https://demo.verify.ibm.com";
export const DEMO_ISSUER = `${DEMO_TENANT_URL}/oidc/endpoint/default`;
export const DEMO_KID = "verify-demo-rs256-key-2026";

type GeneratedKeyPair = Awaited<ReturnType<typeof generateKeyPair>>;

interface DemoKeyBundle {
  privateKey: GeneratedKeyPair["privateKey"];
  publicKey: GeneratedKeyPair["publicKey"];
  publicJwk: JWK;
}

// Preserve keypair across Next.js hot reloads in dev mode
const globalForDemo = globalThis as unknown as {
  __verifyStudioDemoKeys?: Promise<DemoKeyBundle>;
  __verifyStudioDemoApps?: VerifyApplicationSummary[];
};

export async function getDemoKeyBundle(): Promise<DemoKeyBundle> {
  if (!globalForDemo.__verifyStudioDemoKeys) {
    globalForDemo.__verifyStudioDemoKeys = (async () => {
      const { privateKey, publicKey } = await generateKeyPair("RS256", {
        modulusLength: 2048,
      });
      const publicJwk = await exportJWK(publicKey);
      publicJwk.kid = DEMO_KID;
      publicJwk.alg = "RS256";
      publicJwk.use = "sig";
      return { privateKey, publicKey, publicJwk };
    })();
  }
  return globalForDemo.__verifyStudioDemoKeys;
}

export const DEMO_DISCOVERY_DOC: OidcDiscoveryDoc = {
  issuer: DEMO_ISSUER,
  authorization_endpoint: `${DEMO_ISSUER}/authorize`,
  token_endpoint: `${DEMO_ISSUER}/token`,
  userinfo_endpoint: `${DEMO_ISSUER}/userinfo`,
  jwks_uri: `${DEMO_ISSUER}/jwks`,
  introspection_endpoint: `${DEMO_ISSUER}/introspect`,
  revocation_endpoint: `${DEMO_ISSUER}/revoke`,
  end_session_endpoint: `${DEMO_ISSUER}/logout`,
  scopes_supported: ["openid", "profile", "email", "phone", "address", "offline_access"],
  response_types_supported: ["code", "id_token", "code id_token"],
  grant_types_supported: [
    "authorization_code",
    "refresh_token",
    "client_credentials",
    "urn:ietf:params:oauth:grant-type:device_code",
  ],
  id_token_signing_alg_values_supported: ["RS256", "ES256"],
  code_challenge_methods_supported: ["S256", "plain"],
};

export const DEMO_DIRECTORY_ATTRIBUTES: VerifyDirectoryAttribute[] = [
  {
    id: "attr-email",
    name: "email",
    description: "Primary work email address in Cloud Directory",
    schemaAttributeName: "emails.work",
    scimName: "emails[type eq \"work\"].value",
    dataType: "string",
  },
  {
    id: "attr-pref-username",
    name: "preferred_username",
    description: "User sign-in username in Cloud Directory",
    schemaAttributeName: "userName",
    scimName: "userName",
    dataType: "string",
  },
  {
    id: "attr-given-name",
    name: "given_name",
    description: "User first / given name",
    schemaAttributeName: "name.givenName",
    scimName: "name.givenName",
    dataType: "string",
  },
  {
    id: "attr-family-name",
    name: "family_name",
    description: "User last / family name",
    schemaAttributeName: "name.familyName",
    scimName: "name.familyName",
    dataType: "string",
  },
  {
    id: "attr-display-name",
    name: "name",
    description: "Formatted display name",
    schemaAttributeName: "displayName",
    scimName: "displayName",
    dataType: "string",
  },
  {
    id: "attr-groups",
    name: "groupIds",
    description: "Cloud Directory group memberships (display names or IDs)",
    schemaAttributeName: "groupIds",
    scimName: "groups",
    dataType: "string[]",
  },
  {
    id: "attr-department",
    name: "department",
    description: "Enterprise user department",
    schemaAttributeName: "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department",
    dataType: "string",
  },
  {
    id: "attr-employee-number",
    name: "employeeNumber",
    description: "HR employee identifier",
    schemaAttributeName: "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:employeeNumber",
    dataType: "string",
  },
  {
    id: "attr-title",
    name: "title",
    description: "Job title",
    schemaAttributeName: "title",
    dataType: "string",
  },
  {
    id: "attr-realm",
    name: "realmName",
    description: "IBM Verify identity source realm (e.g., cloudIdentityRealm)",
    schemaAttributeName: "realmName",
    dataType: "string",
  },
  {
    id: "attr-uid",
    name: "uid",
    description: "Unique Cloud Directory immutable user ID",
    schemaAttributeName: "id",
    dataType: "string",
  },
];

const INITIAL_DEMO_APPS: VerifyApplicationSummary[] = [
  {
    id: "app-demo-react-01",
    name: "Partner Portal SPA (React + Vite)",
    companyName: "Acme Cloud Corp",
    description: "Public browser SPA using Authorization Code + PKCE (S256).",
    templateId: "1001",
    protocol: "oidc",
    applicationState: true,
    clientId: "7a4e91c2-3b8f-49d1-a210-reactspa001",
    redirectUris: [
      "http://localhost:5173/auth/callback",
      "http://localhost:10100/api/xray/callback",
    ],
    grantTypes: ["authorization_code", "refresh_token"],
    requirePkce: true,
    entitlementType: "default_entitlement_all",
    createdAt: "2026-08-10T14:22:00.000Z",
  },
  {
    id: "app-demo-next-02",
    name: "Developer Dashboard (Next.js)",
    companyName: "Acme Cloud Corp",
    description: "Confidential Next.js App Router web app with Auth Code + PKCE.",
    templateId: "1001",
    protocol: "oidc",
    applicationState: true,
    clientId: "b31f80d4-9e2a-4c11-8832-nextjsapp02",
    redirectUris: [
      "http://localhost:3000/api/auth/callback/ibm-verify",
      "http://localhost:10100/api/xray/callback",
    ],
    grantTypes: ["authorization_code", "refresh_token"],
    requirePkce: true,
    entitlementType: "default_entitlement_all",
    createdAt: "2026-09-02T11:05:00.000Z",
  },
  {
    id: "app-demo-m2m-03",
    name: "Billing Sync Worker (M2M)",
    companyName: "Acme Cloud Corp",
    description: "Headless daemon using OAuth2 client_credentials grant.",
    templateId: "1001",
    protocol: "oidc",
    applicationState: true,
    clientId: "e82d44a0-1c77-4f22-9104-m2mbilling03",
    redirectUris: [],
    grantTypes: ["client_credentials"],
    requirePkce: false,
    entitlementType: "default_entitlement_all",
    createdAt: "2026-10-14T16:40:00.000Z",
  },
  {
    id: "app-demo-saml-04",
    name: "AWS IAM Identity Center (SAML 2.0)",
    companyName: "Amazon Web Services",
    description: "SP-Initiated SAML 2.0 SSO with email NameID and group attributes.",
    templateId: "1002",
    protocol: "saml",
    applicationState: true,
    providerId: "https://us-east-1.signin.aws.amazon.com/platform/saml/d-9067abcdef",
    acsUrl: "https://us-east-1.signin.aws.amazon.com/platform/saml/acs/4e2a81c0-demo",
    entitlementType: "assigned_only",
    createdAt: "2026-11-01T08:15:00.000Z",
  },
];

export function getDemoApplications(): VerifyApplicationSummary[] {
  if (!globalForDemo.__verifyStudioDemoApps) {
    globalForDemo.__verifyStudioDemoApps = [...INITIAL_DEMO_APPS];
  }
  return globalForDemo.__verifyStudioDemoApps;
}

export function addDemoApplication(app: VerifyApplicationSummary): void {
  const apps = getDemoApplications();
  apps.unshift(app);
}

export function deleteDemoApplication(id: string): boolean {
  const apps = getDemoApplications();
  const idx = apps.findIndex((a) => a.id === id);
  if (idx === -1) return false;
  apps.splice(idx, 1);
  return true;
}

/**
 * Generates realistic IBM Security Verify SaaS /v1.0/events audit records anchored
 * around the requested time window so Demo Mode demonstrates full HAR-to-Server correlation.
 */
export function buildDemoAuditEvents(anchorMs = Date.now()): VerifyAuditEvent[] {
  const mk = (
    id: string,
    offsetMs: number,
    fields: Omit<VerifyAuditEvent, "id" | "timeMs" | "timestampIso">
  ): VerifyAuditEvent => {
    const t = anchorMs + offsetMs;
    return {
      id,
      timeMs: t,
      timestampIso: new Date(t).toISOString(),
      ...fields,
    };
  };

  return [
    mk("evt-demo-sso-redirect-01", -3680, {
      type: "sso",
      subtype: "oidc_authorize",
      result: "failure",
      username: "maya.patel@acmecloud.io",
      applicationName: "Partner Portal SPA (React + Vite)",
      applicationId: "app-demo-react-01",
      clientId: "7a4e91c2-3b8f-49d1-a210-reactspa001",
      correlationId: "corr-sso-redir-7a4e",
      cause:
        "CSIAQ0155E Redirect URI 'http://localhost:5173/auth/callback/' did not match registered allowlist ['http://localhost:5173/auth/callback'].",
      ip: "198.51.100.42",
      location: "Austin, US",
      rawData: {
        applicationname: "Partner Portal SPA (React + Vite)",
        clientid: "7a4e91c2-3b8f-49d1-a210-reactspa001",
        result: "failure",
        error: "invalid_redirect_uri",
        pkce_present: false,
      },
    }),
    mk("evt-demo-auth-entitlement-02", -3600, {
      type: "authentication",
      subtype: "user_password",
      result: "success",
      username: "alex.rivera@acmecloud.io",
      applicationName: "Developer Dashboard (Next.js)",
      applicationId: "app-demo-next-02",
      clientId: "b31f80d4-9e2a-4c11-8832-nextjsapp02",
      correlationId: "corr-ent-auth-4019",
      cause: "Cloud Directory primary credential verification succeeded.",
      ip: "203.0.113.19",
      location: "Chicago, US",
      rawData: {
        username: "alex.rivera@acmecloud.io",
        realm: "cloudIdentityRealm",
        result: "success",
      },
    }),
    mk("evt-demo-sso-entitlement-03", -3140, {
      type: "sso",
      subtype: "oidc_entitlement_check",
      result: "failure",
      username: "alex.rivera@acmecloud.io",
      applicationName: "Developer Dashboard (Next.js)",
      applicationId: "app-demo-next-02",
      clientId: "b31f80d4-9e2a-4c11-8832-nextjsapp02",
      correlationId: "corr-ent-deny-4019",
      cause:
        "CSIAQ0185E User 'alex.rivera@acmecloud.io' is not entitled to application 'Developer Dashboard (Next.js)'. Access type is 'assigned_only'.",
      ip: "203.0.113.19",
      location: "Chicago, US",
      rawData: {
        applicationname: "Developer Dashboard (Next.js)",
        username: "alex.rivera@acmecloud.io",
        entitlement_policy: "assigned_only",
        result: "failure",
      },
    }),
    mk("evt-demo-saml-aws-04", -3550, {
      type: "sso",
      subtype: "saml20_assertion",
      result: "success",
      username: "maya.patel@acmecloud.io",
      applicationName: "AWS IAM Identity Center (SAML 2.0)",
      applicationId: "app-demo-saml-04",
      correlationId: "corr-saml-aws-7741",
      cause: "Issued RSA-SHA256 signed SAML 2.0 assertion for SP Entity ID.",
      ip: "198.51.100.42",
      location: "Austin, US",
      rawData: {
        applicationname: "AWS IAM Identity Center (SAML 2.0)",
        nameid: "maya.patel@acmecloud.io",
        acs_url: "https://us-east-1.signin.aws.amazon.com/platform/saml/acs/4e2a81c0-demo",
        result: "success",
      },
    }),
    mk("evt-demo-mfa-init-05", -3880, {
      type: "mfa",
      subtype: "verify_push_challenge",
      result: "info",
      username: "maya.patel@acmecloud.io",
      correlationId: "corr-mfa-init-88219a",
      cause: "Dispatched push notification transaction tx-99104 to iOS IBM Verify App (APNs latency 2.1s).",
      ip: "198.51.100.42",
      location: "Austin, US",
      rawData: {
        transactionId: "tx-99104",
        factor_type: "push",
        device_os: "iOS 18.2",
        apns_latency_ms: 2110,
      },
    }),
    mk("evt-demo-mfa-timeout-06", 18_020, {
      type: "mfa",
      subtype: "verify_push_verify",
      result: "failure",
      username: "maya.patel@acmecloud.io",
      correlationId: "corr-mfa-timeout-99104f",
      cause:
        "CSIAE0211E Push transaction tx-99104 expired after 60s without device approval (12 client status polls recorded).",
      ip: "198.51.100.42",
      location: "Austin, US",
      rawData: {
        transactionId: "tx-99104",
        state: "TIMEOUT",
        result: "failure",
        messageId: "CSIAE0211E",
      },
    }),
    mk("evt-demo-scim-dup-07", -3670, {
      type: "management",
      subtype: "scim_user_create",
      result: "failure",
      username: "maya.patel@acmecloud.io",
      correlationId: "corr-scim-dup-4092",
      cause:
        "CSIAI0124E SCIM POST /v2.0/Users rejected: userName 'maya.patel@acmecloud.io' already exists in cloudIdentityRealm.",
      ip: "192.0.2.88",
      location: "New York, US",
      rawData: {
        http_status: 409,
        scimType: "uniqueness",
        performedby: "demo-api-client-0194a2b8",
      },
    }),
    mk("evt-demo-app-403-08", -3350, {
      type: "management",
      subtype: "application_create",
      result: "failure",
      correlationId: "corr-app-4031b",
      cause:
        "CSIAH0006E API Client 'demo-api-client-0194a2b8' lacks entitlement 'manageAppAccessAdmin' for POST /v1.0/applications.",
      ip: "192.0.2.88",
      location: "New York, US",
      rawData: {
        http_status: 403,
        required_entitlement: "manageAppAccessAdmin",
        performedby: "demo-api-client-0194a2b8",
      },
    }),
    mk("evt-demo-flow-429-09", -3080, {
      type: "management",
      subtype: "api_rate_limit",
      result: "failure",
      correlationId: "corr-flow-4299z",
      cause:
        "CSIAQ0429E Tenant API rate-limit threshold exceeded on GET /v1.0/flows (Retry-After: 30s).",
      ip: "192.0.2.88",
      location: "New York, US",
      rawData: {
        http_status: 429,
        retry_after_seconds: 30,
        endpoint: "/v1.0/flows",
      },
    }),
  ];
}

export async function mintDemoOidcTokens(options?: {
  clientId?: string;
  nonce?: string;
  scopes?: string[];
  expired?: boolean;
  accessTokenFormat?: "jwt" | "opaque";
}) {
  const { privateKey } = await getDemoKeyBundle();
  const nowSec = Math.floor(Date.now() / 1000);
  const clientId = options?.clientId || "7a4e91c2-3b8f-49d1-a210-reactspa001";
  const scopes = options?.scopes ?? ["openid", "profile", "email"];
  const isExpired = Boolean(options?.expired);

  const iat = isExpired ? nowSec - 7200 : nowSec - 15;
  const exp = isExpired ? nowSec - 3600 : nowSec + 3585;

  const idTokenPayload: Record<string, unknown> = {
    sub: "64000A8F9B",
    realmName: "cloudIdentityRealm",
    uniqueSecurityName: "maya.patel@acmecloud.io",
    auth_time: iat,
    amr: ["pwd", "otp"],
    at_hash: "u3K9xLmP2nQ8vR4wT6yZ1A",
    nonce: options?.nonce || "n-0S6_WzA2Mj",
  };

  if (scopes.includes("profile")) {
    idTokenPayload.preferred_username = "maya.patel@acmecloud.io";
    idTokenPayload.name = "Maya Patel";
    idTokenPayload.given_name = "Maya";
    idTokenPayload.family_name = "Patel";
    idTokenPayload.groupIds = ["Verify-Admins", "Engineering-Platform", "App-Developers"];
  }
  if (scopes.includes("email")) {
    idTokenPayload.email = "maya.patel@acmecloud.io";
    idTokenPayload.email_verified = true;
  }

  const idToken = scopes.includes("openid")
    ? await new SignJWT(idTokenPayload)
        .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: DEMO_KID })
        .setIssuer(DEMO_ISSUER)
        .setAudience(clientId)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(privateKey)
    : undefined;

  let accessToken: string;
  if (options?.accessTokenFormat === "opaque") {
    accessToken = "8fK2vN9pQr4LmXz7Wq3YtB5hCd1Ej6SuDemoOpaque";
  } else {
    accessToken = await new SignJWT({
      sub: "64000A8F9B",
      client_id: clientId,
      scope: scopes.join(" "),
      realmName: "cloudIdentityRealm",
      preferred_username: "maya.patel@acmecloud.io",
      groupIds: ["Verify-Admins", "Engineering-Platform"],
      grant_id: "gnt-9f12c8e1-demo",
    })
      .setProtectedHeader({ alg: "RS256", typ: "at+jwt", kid: DEMO_KID })
      .setIssuer(DEMO_ISSUER)
      .setAudience(clientId)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(privateKey);
  }

  const userinfo = {
    sub: "64000A8F9B",
    preferred_username: "maya.patel@acmecloud.io",
    name: "Maya Patel",
    given_name: "Maya",
    family_name: "Patel",
    email: "maya.patel@acmecloud.io",
    email_verified: true,
    realmName: "cloudIdentityRealm",
    department: "Identity Engineering",
    groupIds: ["Verify-Admins", "Engineering-Platform", "App-Developers"],
  };

  return { idToken, accessToken, userinfo, expiresIn: 3600 };
}

export function buildDemoSamlResponseXml(options?: { expired?: boolean }): string {
  const now = Date.now();
  const notBefore = new Date(options?.expired ? now - 7200_000 : now - 60_000).toISOString();
  const notOnOrAfter = new Date(options?.expired ? now - 3600_000 : now + 300_000).toISOString();
  const issueInstant = new Date(now).toISOString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"
                xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"
                ID="_resp_verify_demo_9a72c41e"
                Version="2.0"
                IssueInstant="${issueInstant}"
                Destination="https://app.acmecloud.io/saml/acs">
  <saml:Issuer>https://demo.verify.ibm.com/saml/sps/saml20ip/saml20</saml:Issuer>
  <samlp:Status>
    <samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/>
  </samlp:Status>
  <saml:Assertion ID="_asrt_verify_demo_44b8f012" Version="2.0" IssueInstant="${issueInstant}">
    <saml:Issuer>https://demo.verify.ibm.com/saml/sps/saml20ip/saml20</saml:Issuer>
    <ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#">
      <ds:SignedInfo>
        <ds:CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"/>
        <ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
        <ds:Reference URI="#_asrt_verify_demo_44b8f012">
          <ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
          <ds:DigestValue>demoDigestValueBase64Encoded==</ds:DigestValue>
        </ds:Reference>
      </ds:SignedInfo>
      <ds:SignatureValue>MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8ADemoSignaturePayload==</ds:SignatureValue>
    </ds:Signature>
    <saml:Subject>
      <saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">maya.patel@acmecloud.io</saml:NameID>
      <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
        <saml:SubjectConfirmationData NotOnOrAfter="${notOnOrAfter}" Recipient="https://app.acmecloud.io/saml/acs"/>
      </saml:SubjectConfirmation>
    </saml:Subject>
    <saml:Conditions NotBefore="${notBefore}" NotOnOrAfter="${notOnOrAfter}">
      <saml:AudienceRestriction>
        <saml:Audience>https://app.acmecloud.io/saml/metadata</saml:Audience>
      </saml:AudienceRestriction>
    </saml:Conditions>
    <saml:AuthnStatement AuthnInstant="${issueInstant}" SessionIndex="_sess_demo_7712">
      <saml:AuthnContext>
        <saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef>
      </saml:AuthnContext>
    </saml:AuthnStatement>
    <saml:AttributeStatement>
      <saml:Attribute Name="email">
        <saml:AttributeValue>maya.patel@acmecloud.io</saml:AttributeValue>
      </saml:Attribute>
      <saml:Attribute Name="given_name">
        <saml:AttributeValue>Maya</saml:AttributeValue>
      </saml:Attribute>
      <saml:Attribute Name="family_name">
        <saml:AttributeValue>Patel</saml:AttributeValue>
      </saml:Attribute>
      <saml:Attribute Name="department">
        <saml:AttributeValue>Identity Engineering</saml:AttributeValue>
      </saml:Attribute>
      <saml:Attribute Name="groupIds">
        <saml:AttributeValue>Verify-Admins</saml:AttributeValue>
        <saml:AttributeValue>Engineering-Platform</saml:AttributeValue>
      </saml:Attribute>
    </saml:AttributeStatement>
  </saml:Assertion>
</samlp:Response>`;
}
