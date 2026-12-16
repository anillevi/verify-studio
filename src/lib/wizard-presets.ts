import type {
  AttributeMappingRow,
  PresetId,
  ProtocolType,
  ProvisionedAppResult,
  VerifyDirectoryAttribute,
  WizardConfigState,
} from "@/lib/types";
import { normalizeTenantUrl } from "@/lib/utils";

export interface StackPresetDefinition {
  id: PresetId;
  protocol: ProtocolType;
  title: string;
  subtitle: string;
  badge: string;
  guidedRationale: string;
  defaults: Partial<WizardConfigState>;
}

export const STACK_PRESETS: StackPresetDefinition[] = [
  {
    id: "react-spa",
    protocol: "oidc",
    title: "React / Vite SPA",
    subtitle: "Authorization Code + PKCE · Public Client",
    badge: "No Client Secret",
    guidedRationale:
      "Browser JavaScript cannot safely store a client_secret, so public SPAs rely on Authorization Code + PKCE (S256) to prove token exchange ownership.",
    defaults: {
      protocol: "oidc",
      appName: "My React SPA",
      description: "Browser single-page app authenticated via IBM Verify OIDC + PKCE.",
      grantTypes: { authorizationCode: true, refreshToken: true, clientCredentials: false },
      requirePkce: true,
      isPublicClient: true,
      redirectUris: [
        "http://localhost:5173/auth/callback",
        "http://localhost:10100/api/xray/callback",
      ],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid", "profile", "email"],
    },
  },
  {
    id: "nextjs-fullstack",
    protocol: "oidc",
    title: "Next.js Full-Stack",
    subtitle: "Authorization Code + PKCE · Confidential",
    badge: "Auth.js / Server",
    guidedRationale:
      "Next.js Route Handlers run on a trusted server that can safely hold a client_secret while still adding PKCE for defense-in-depth.",
    defaults: {
      protocol: "oidc",
      appName: "Next.js Web App",
      description: "Next.js App Router application using confidential Auth Code + PKCE.",
      grantTypes: { authorizationCode: true, refreshToken: true, clientCredentials: false },
      requirePkce: true,
      isPublicClient: false,
      redirectUris: [
        "http://localhost:3000/api/auth/callback/ibm-verify",
        "http://localhost:10100/api/xray/callback",
      ],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid", "profile", "email"],
    },
  },
  {
    id: "spring-boot",
    protocol: "oidc",
    title: "Spring Boot / Java Backend",
    subtitle: "Spring Security OAuth2 Client · Confidential",
    badge: "JVM / Server",
    guidedRationale:
      "Spring Security performs the token exchange on the back-channel using client_secret and validates ID tokens automatically via Verify's JWKS endpoint.",
    defaults: {
      protocol: "oidc",
      appName: "Spring Boot Portal",
      description: "Spring Boot 3 OAuth2/OIDC confidential client integrated with IBM Verify.",
      grantTypes: { authorizationCode: true, refreshToken: true, clientCredentials: false },
      requirePkce: true,
      isPublicClient: false,
      redirectUris: [
        "http://localhost:8080/login/oauth2/code/ibm-verify",
        "http://localhost:10100/api/xray/callback",
      ],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid", "profile", "email"],
    },
  },
  {
    id: "python-fastapi",
    protocol: "oidc",
    title: "Python / FastAPI",
    subtitle: "Authlib OIDC Client · Confidential",
    badge: "Python / ASGI",
    guidedRationale:
      "FastAPI uses server-side Authlib with OIDC Discovery so redirect handling and back-channel code exchange stay isolated from browser storage.",
    defaults: {
      protocol: "oidc",
      appName: "FastAPI Service",
      description: "Python FastAPI web application authenticated via IBM Verify OIDC.",
      grantTypes: { authorizationCode: true, refreshToken: true, clientCredentials: false },
      requirePkce: true,
      isPublicClient: false,
      redirectUris: [
        "http://localhost:8000/auth/callback",
        "http://localhost:10100/api/xray/callback",
      ],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid", "profile", "email"],
    },
  },
  {
    id: "m2m",
    protocol: "oidc",
    title: "Machine-to-Machine (M2M)",
    subtitle: "OAuth2 client_credentials · Daemon / Cron",
    badge: "No User Login",
    guidedRationale:
      "Background workers have no interactive user or browser redirect, so they authenticate directly to /token with client_id and client_secret.",
    defaults: {
      protocol: "oidc",
      appName: "Backend Sync Worker",
      description: "Headless service-to-service worker using OAuth2 client_credentials.",
      grantTypes: { authorizationCode: false, refreshToken: false, clientCredentials: true },
      requirePkce: false,
      isPublicClient: false,
      redirectUris: [],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid"],
    },
  },
  {
    id: "custom-oidc",
    protocol: "oidc",
    title: "Custom OIDC Application",
    subtitle: "Full control over grants, PKCE & lifetimes",
    badge: "Flexible",
    guidedRationale:
      "Start with standard Authorization Code + PKCE defaults and customize redirect URIs, endpoint prefix, and custom claims to match any OIDC-compliant app.",
    defaults: {
      protocol: "oidc",
      appName: "Custom OIDC App",
      description: "Custom OpenID Connect 1.0 application in IBM Verify.",
      grantTypes: { authorizationCode: true, refreshToken: true, clientCredentials: false },
      requirePkce: true,
      isPublicClient: false,
      redirectUris: ["http://localhost:10100/api/xray/callback"],
      endpointVersion: "/oidc/endpoint/default",
      accessTokenType: "jwt",
      scopes: ["openid", "profile", "email"],
    },
  },
  {
    id: "custom-saml",
    protocol: "saml",
    title: "Custom SAML Web App",
    subtitle: "SAML 2.0 SP-Initiated · HTTP-POST Binding",
    badge: "SP-Initiated",
    guidedRationale:
      "SP-Initiated SAML lets your web app initiate login with an AuthnRequest and receive a signed XML assertion directly at your ACS URL.",
    defaults: {
      protocol: "saml",
      appName: "Enterprise Web App (SAML)",
      description: "Custom SP-Initiated SAML 2.0 web application.",
      providerId: "https://app.example.com/saml/metadata",
      acsUrl: "https://app.example.com/saml/acs",
      nameIdFormat: "email",
      signAssertion: true,
      signResponse: false,
    },
  },
  {
    id: "aws-enterprise-saml",
    protocol: "saml",
    title: "AWS IAM Identity Center / Enterprise",
    subtitle: "SAML 2.0 Enterprise Federation",
    badge: "Cloud / SaaS",
    guidedRationale:
      "Enterprise clouds like AWS IAM Identity Center validate exact Entity ID audiences and require email NameID plus group attributes for role assignment.",
    defaults: {
      protocol: "saml",
      appName: "AWS IAM Identity Center",
      description: "SAML 2.0 federation for AWS IAM Identity Center or enterprise SaaS.",
      providerId: "https://us-east-1.signin.aws.amazon.com/platform/saml/d-example",
      acsUrl: "https://us-east-1.signin.aws.amazon.com/platform/saml/acs/example",
      nameIdFormat: "email",
      signAssertion: true,
      signResponse: true,
    },
  },
];

export const DEFAULT_ATTRIBUTE_MAPPINGS: AttributeMappingRow[] = [
  { id: "m-1", targetName: "email", sourceAttribute: "email" },
  { id: "m-2", targetName: "preferred_username", sourceAttribute: "preferred_username" },
  { id: "m-3", targetName: "given_name", sourceAttribute: "given_name" },
  { id: "m-4", targetName: "family_name", sourceAttribute: "family_name" },
  { id: "m-5", targetName: "groupIds", sourceAttribute: "groupIds" },
];

export function createInitialWizardState(presetId: PresetId = "react-spa"): WizardConfigState {
  const preset = STACK_PRESETS.find((p) => p.id === presetId) ?? STACK_PRESETS[0];
  return {
    protocol: preset.protocol,
    preset: preset.id,
    appName: preset.defaults.appName ?? "My Verify Application",
    companyName: "Acme Corp",
    description: preset.defaults.description ?? "",
    grantTypes: preset.defaults.grantTypes ?? {
      authorizationCode: true,
      refreshToken: true,
      clientCredentials: false,
    },
    requirePkce: preset.defaults.requirePkce ?? true,
    isPublicClient: preset.defaults.isPublicClient ?? false,
    redirectUris: preset.defaults.redirectUris ?? ["http://localhost:10100/api/xray/callback"],
    endpointVersion: preset.defaults.endpointVersion ?? "/oidc/endpoint/default",
    accessTokenLifetime: 7200,
    idTokenLifetime: 7200,
    refreshTokenLifetime: 259200,
    accessTokenType: preset.defaults.accessTokenType ?? "jwt",
    scopes: preset.defaults.scopes ?? ["openid", "profile", "email"],
    providerId: preset.defaults.providerId ?? "https://app.example.com/saml/metadata",
    acsUrl: preset.defaults.acsUrl ?? "https://app.example.com/saml/acs",
    nameIdFormat: preset.defaults.nameIdFormat ?? "email",
    signAssertion: preset.defaults.signAssertion ?? true,
    signResponse: preset.defaults.signResponse ?? false,
    attributeMappings: DEFAULT_ATTRIBUTE_MAPPINGS.map((r) => ({ ...r })),
    entitlementMode: "all_users_and_groups",
    assignedGroups: [],
  };
}

function deriveApplicationUrl(redirectUris: string[]): string {
  for (const uri of redirectUris) {
    try {
      return new URL(uri).origin;
    } catch {}
  }
  return "https://app.example.com";
}

export const NAME_ID_FORMAT_URN: Record<WizardConfigState["nameIdFormat"], string> = {
  email: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
  persistent: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
  username: "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified",
};

/** Directory attribute (by name) the SAML subject NameID is taken from. */
const NAME_ID_SOURCE: Record<WizardConfigState["nameIdFormat"], string> = {
  email: "email",
  persistent: "uid",
  username: "preferred_username",
};

/** Provisioning off: the same values a tenant stores for a new custom app. */
const PROVISIONING_DISABLED = {
  provisioningState: "disabled",
  policies: { provPolicy: "disabled", deProvPolicy: "disabled", deProvAction: "disabled", passwordSync: "disabled" },
};

function attributeIdByName(attributes: VerifyDirectoryAttribute[], name: string): string | undefined {
  return attributes.find((a) => a.name === name)?.id;
}

/**
 * Builds the POST /v1.0/applications body (IBM's ApplicationRequestBean) for a
 * custom application (templateId "1").
 *
 * Only fields in IBM's documented request schema are sent
 * (see src/lib/verify-api/schemas/application.ts). Attribute mappings and the
 * SAML NameID source are sent as attribute ids, resolved from the tenant's
 * GET /v1.0/attributes list; unresolved names are left out rather than guessed.
 */
export function buildVerifyApplicationPayload(
  config: WizardConfigState,
  attributes: VerifyDirectoryAttribute[] = []
): Record<string, unknown> {
  const cleanRedirects = config.redirectUris.map((u) => u.trim()).filter(Boolean);
  const common = {
    name: config.appName.trim() || (config.protocol === "oidc" ? "Untitled OIDC App" : "Untitled SAML App"),
    description: config.description.trim(),
    templateId: "1",
    applicationState: true,
    customization: { themeId: "default" },
    provisioning: PROVISIONING_DISABLED,
  };

  if (config.protocol === "oidc") {
    const tokenMappings = config.attributeMappings
      .map((m) => ({ targetName: m.targetName.trim(), sourceId: attributeIdByName(attributes, m.sourceAttribute) }))
      .filter((m): m is { targetName: string; sourceId: string } => Boolean(m.targetName && m.sourceId));
    return {
      ...common,
      visibleOnLaunchpad: !config.grantTypes.clientCredentials || config.grantTypes.authorizationCode,
      providers: {
        sso: { idpInitiatedSSOSupport: "false", userOptions: "oidc" },
        oidc: {
          applicationUrl: deriveApplicationUrl(cleanRedirects),
          consentAction: "never_prompt",
          requirePkceVerification: config.requirePkce ? "true" : "false",
          restrictScopes: "false",
          scopes: [],
          token: {
            accessTokenType: config.accessTokenType === "jwt" ? "jwt" : "default",
            ...(tokenMappings.length > 0 ? { attributeMappings: tokenMappings } : {}),
          },
          properties: {
            grantTypes: {
              authorizationCode: config.grantTypes.authorizationCode ? "true" : "false",
              clientCredentials: config.grantTypes.clientCredentials ? "true" : "false",
              implicit: "false",
              ropc: "false",
              deviceFlow: "false",
              jwtBearer: "false",
            },
            redirectUris: cleanRedirects,
            doNotGenerateClientSecret: config.isPublicClient ? "true" : "false",
            generateRefreshToken: config.grantTypes.refreshToken ? "true" : "false",
            accessTokenExpiry: config.accessTokenLifetime,
            refreshTokenExpiry: config.refreshTokenLifetime,
            renewRefreshToken: "false",
            sendAllKnownUserAttributes: tokenMappings.length > 0 ? "false" : "true",
            idTokenSigningAlg: "RS256",
            idTokenEncryptAlg: "none",
            idTokenEncryptEnc: "none",
            consentType: "dpcm",
          },
        },
      },
    };
  }

  const subjectSourceId = attributeIdByName(attributes, NAME_ID_SOURCE[config.nameIdFormat]);
  const acsUrl = config.acsUrl.trim();
  return {
    ...common,
    visibleOnLaunchpad: true,
    providers: {
      sso: { idpInitiatedSSOSupport: "true", userOptions: "saml" },
      saml: {
        justInTimeProvisioning: "false",
        assertionConsumerService: [{ index: 0, url: acsUrl, default: true }],
        properties: {
          companyName: config.companyName.trim() || "Custom",
          providerId: config.providerId.trim(),
          assertionConsumerServiceUrl: acsUrl,
          defaultNameIdFormat: NAME_ID_FORMAT_URN[config.nameIdFormat],
          ...(subjectSourceId ? { ici_reserved_subjectNameID: subjectSourceId } : {}),
          signAuthnResponse: config.signResponse ? "true" : "false",
          signatureAlgorithm: "RSA-SHA256",
          includeAllAttributes: "true",
        },
      },
    },
  };
}

export function buildVerifyProvisionCurl(
  tenantUrl: string,
  payload: Record<string, unknown>
): string {
  const base = normalizeTenantUrl(tenantUrl || "https://demo.verify.ibm.com");
  const json = JSON.stringify(payload, null, 2).replace(/'/g, `'\\''`);
  return `# 1. Fetch an API Client token first (client_credentials)
TOKEN=$(curl -s -X POST "${base}/v1.0/endpoint/default/token" \\
  -H "Content-Type: application/x-www-form-urlencoded" \\
  -d "grant_type=client_credentials&client_id=$VERIFY_API_CLIENT_ID&client_secret=$VERIFY_API_CLIENT_SECRET" \\
  | jq -r '.access_token')

# 2. Provision the application in IBM Verify SaaS
curl -X POST "${base}/v1.0/applications" \\
  -H "Authorization: Bearer $TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '${json}'`;
}

export interface GeneratedStarterKit {
  codeFilename: string;
  codeLanguage: string;
  code: string;
  envFilename: string;
  envContent: string;
  installHint: string;
}

export function generateStarterKit(
  config: WizardConfigState,
  app: ProvisionedAppResult,
  tenantUrl: string
): GeneratedStarterKit {
  const base = normalizeTenantUrl(tenantUrl || "https://demo.verify.ibm.com");
  const issuer = app.issuer || `${base}${config.endpointVersion}`;
  const clientId = app.clientId || "<YOUR_CLIENT_ID>";
  const clientSecret = app.clientSecret || "<YOUR_CLIENT_SECRET>";
  const firstRedirect = config.redirectUris[0] || "http://localhost:3000/auth/callback";
  const scopeStr = config.scopes.join(" ") || "openid profile email";

  if (config.protocol === "saml") {
    return {
      codeFilename: "saml-sp-config.ts",
      codeLanguage: "typescript",
      installHint: "npm install @node-saml/passport-saml",
      envFilename: ".env.local",
      envContent: `# IBM Verify SaaS — SAML 2.0 Configuration
SAML_IDP_SSO_URL=${app.samlSsoUrl || `${base}/saml/sps/saml20ip/saml20/login`}
SAML_IDP_ISSUER=${app.issuer || `${base}/saml/sps/saml20ip/saml20`}
SAML_IDP_METADATA_URL=${app.samlMetadataUrl || `${base}/v1.0/saml/federations/saml20ip/metadata?appId=${app.id}`}
SAML_SP_ENTITY_ID=${config.providerId}
SAML_SP_ACS_URL=${config.acsUrl}
`,
      code: `// SAML 2.0 Service Provider configuration for IBM Verify (SaaS)
// Download the X.509 signing certificate from SAML_IDP_METADATA_URL above.
import { Strategy as SamlStrategy } from "@node-saml/passport-saml";

export const verifySamlStrategy = new SamlStrategy(
  {
    // 1. SP-Initiated Login: redirect users to IBM Verify's SAML SSO endpoint
    entryPoint: process.env.SAML_IDP_SSO_URL!,
    // 2. Entity ID (Provider ID) registered in Verify — verified against <AudienceRestriction>
    issuer: process.env.SAML_SP_ENTITY_ID!,
    // 3. Assertion Consumer Service (ACS) URL where Verify POSTs the signed SAMLResponse
    callbackUrl: process.env.SAML_SP_ACS_URL!,
    // 4. Verify's public X.509 certificate used to validate XML digital signatures
    idpCert: process.env.SAML_IDP_CERT_PEM!,
    wantAssertionsSigned: ${config.signAssertion},
    wantAuthnResponseSigned: ${config.signResponse},
  },
  (profile, done) => {
    // 5. Extract NameID (${config.nameIdFormat}) and mapped attributes from the verified Assertion
    return done(null, {
      id: profile.nameID,
      email: profile.email ?? profile.nameID,
      groups: profile.groupIds ?? [],
    });
  }
);`,
    };
  }

  switch (config.preset) {
    case "react-spa":
      return {
        codeFilename: "src/auth/verifyAuth.ts",
        codeLanguage: "typescript",
        installHint: "npm install oidc-client-ts react-oidc-context",
        envFilename: ".env.local",
        envContent: `# IBM Verify SaaS — React / Vite SPA (Public Client + PKCE)
VITE_VERIFY_AUTHORITY=${issuer}
VITE_VERIFY_CLIENT_ID=${clientId}
VITE_VERIFY_REDIRECT_URI=${firstRedirect}
VITE_VERIFY_SCOPES="${scopeStr}"
`,
        code: `// React / Vite OIDC configuration using oidc-client-ts (Authorization Code + PKCE)
// Public browser clients NEVER store a client_secret; PKCE (S256) protects the code exchange.
import { UserManager, WebStorageStateStore } from "oidc-client-ts";

export const verifyUserManager = new UserManager({
  // 1. Fetches /.well-known/openid-configuration & JWKS automatically
  authority: import.meta.env.VITE_VERIFY_AUTHORITY,
  client_id: import.meta.env.VITE_VERIFY_CLIENT_ID,
  redirect_uri: import.meta.env.VITE_VERIFY_REDIRECT_URI,
  response_type: "code", // Uses Authorization Code + automatic PKCE (S256)
  scope: import.meta.env.VITE_VERIFY_SCOPES,
  // 2. Keep PKCE code_verifier and state in sessionStorage (cleared on tab close)
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
});

// Trigger login redirect to IBM Verify /authorize
export const signInWithVerify = () => verifyUserManager.signinRedirect();

// Call on your callback route (${firstRedirect}) to exchange code + code_verifier at /token
export const handleVerifyCallback = () => verifyUserManager.signinRedirectCallback();`,
      };

    case "nextjs-fullstack":
      return {
        codeFilename: "src/auth.ts",
        codeLanguage: "typescript",
        installHint: "npm install next-auth@beta",
        envFilename: ".env.local",
        envContent: `# IBM Verify SaaS — Next.js Full-Stack (Auth.js v5)
AUTH_SECRET="replace-with-npx-auth-secret"
AUTH_VERIFY_ISSUER=${issuer}
AUTH_VERIFY_CLIENT_ID=${clientId}
AUTH_VERIFY_CLIENT_SECRET=${clientSecret}
`,
        code: `// Next.js App Router authentication with Auth.js (NextAuth v5) + IBM Verify
import NextAuth from "next-auth";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    {
      id: "ibm-verify",
      name: "IBM Verify",
      type: "oidc",
      // 1. Auto-discovers /authorize, /token, /userinfo, and /jwks from Verify
      issuer: process.env.AUTH_VERIFY_ISSUER,
      clientId: process.env.AUTH_VERIFY_CLIENT_ID,
      clientSecret: process.env.AUTH_VERIFY_CLIENT_SECRET,
      // 2. Enforce PKCE + state + nonce checks on every login
      checks: ["pkce", "state", "nonce"],
      authorization: { params: { scope: "${scopeStr}" } },
      profile(profile) {
        // 3. Map verified ID token claims into your Next.js session user
        return {
          id: profile.sub,
          name: profile.name ?? profile.preferred_username,
          email: profile.email,
        };
      },
    },
  ],
});`,
      };

    case "spring-boot":
      return {
        codeFilename: "src/main/resources/application.yml",
        codeLanguage: "yaml",
        installHint: "Add spring-boot-starter-oauth2-client to pom.xml / build.gradle",
        envFilename: ".env",
        envContent: `# IBM Verify SaaS — Spring Boot OAuth2 Client
VERIFY_ISSUER_URI=${issuer}
VERIFY_CLIENT_ID=${clientId}
VERIFY_CLIENT_SECRET=${clientSecret}
`,
        code: `# Spring Boot 3 — Spring Security OIDC configuration for IBM Verify (SaaS)
spring:
  security:
    oauth2:
      client:
        registration:
          ibm-verify:
            client-id: \${VERIFY_CLIENT_ID}
            client-secret: \${VERIFY_CLIENT_SECRET}
            authorization-grant-type: authorization_code
            redirect-uri: "{baseUrl}/login/oauth2/code/{registrationId}"
            scope:
${config.scopes.map((s) => `              - ${s}`).join("\n")}
        provider:
          ibm-verify:
            # Spring auto-loads /.well-known/openid-configuration & validates JWTs via jwks_uri
            issuer-uri: \${VERIFY_ISSUER_URI}
            user-name-attribute: preferred_username`,
      };

    case "python-fastapi":
      return {
        codeFilename: "auth.py",
        codeLanguage: "python",
        installHint: "pip install fastapi authlib httpx itsdangerous uvicorn",
        envFilename: ".env",
        envContent: `# IBM Verify SaaS — FastAPI + Authlib
VERIFY_DISCOVERY_URL=${issuer}/.well-known/openid-configuration
VERIFY_CLIENT_ID=${clientId}
VERIFY_CLIENT_SECRET=${clientSecret}
VERIFY_REDIRECT_URI=${firstRedirect}
`,
        code: `# FastAPI + Authlib OIDC integration for IBM Verify (SaaS)
import os
from fastapi import FastAPI, Request
from authlib.integrations.starlette_client import OAuth
from starlette.middleware.sessions import SessionMiddleware

app = FastAPI()
app.add_middleware(SessionMiddleware, secret_key=os.environ["SESSION_SECRET"])

oauth = OAuth()
oauth.register(
    name="ibm_verify",
    # 1. Discovery auto-configures /authorize, /token, /userinfo, and JWKS signature verification
    server_metadata_url=os.environ["VERIFY_DISCOVERY_URL"],
    client_id=os.environ["VERIFY_CLIENT_ID"],
    client_secret=os.environ["VERIFY_CLIENT_SECRET"],
    # 2. Enforce PKCE (S256) on the Authorization Code flow
    client_kwargs={"scope": "${scopeStr}", "code_challenge_method": "S256"},
)

@app.get("/login")
async def login(request: Request):
    return await oauth.ibm_verify.authorize_redirect(request, os.environ["VERIFY_REDIRECT_URI"])

@app.get("/auth/callback")
async def auth_callback(request: Request):
    # 3. Exchanges code + code_verifier on the back-channel & verifies ID token signature + nonce
    token = await oauth.ibm_verify.authorize_access_token(request)
    return {"user": token.get("userinfo"), "expires_in": token.get("expires_in")}`,
      };

    case "m2m":
      return {
        codeFilename: "verify-m2m-client.ts",
        codeLanguage: "typescript",
        installHint: "Node.js 18+ built-in fetch (zero extra dependencies)",
        envFilename: ".env",
        envContent: `# IBM Verify SaaS — Machine-to-Machine (client_credentials)
VERIFY_TOKEN_ENDPOINT=${app.tokenEndpoint || `${issuer}/token`}
VERIFY_CLIENT_ID=${clientId}
VERIFY_CLIENT_SECRET=${clientSecret}
`,
        code: `// Machine-to-Machine (client_credentials) token fetcher with 60s expiry buffer
let cachedToken: { accessToken: string; expiresAt: number } | null = null;

export async function getVerifyM2MToken(): Promise<string> {
  // 1. Reuse cached token until 60s before expiration
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.accessToken;
  }

  // 2. Back-channel POST to IBM Verify /token with client_credentials
  const res = await fetch(process.env.VERIFY_TOKEN_ENDPOINT!, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.VERIFY_CLIENT_ID!,
      client_secret: process.env.VERIFY_CLIENT_SECRET!,
    }),
  });

  if (!res.ok) throw new Error(\`Verify token request failed: \${res.status}\`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return cachedToken.accessToken;
}`,
      };

    default:
      return {
        codeFilename: "verify-oidc-config.ts",
        codeLanguage: "typescript",
        installHint: "Works with any OIDC-certified client library (openid-client, jose, oidc-client-ts)",
        envFilename: ".env.local",
        envContent: `# IBM Verify SaaS — Custom OIDC Application
VERIFY_ISSUER=${issuer}
VERIFY_DISCOVERY_URL=${issuer}/.well-known/openid-configuration
VERIFY_CLIENT_ID=${clientId}
${config.isPublicClient ? "# Public client — no client_secret generated" : `VERIFY_CLIENT_SECRET=${clientSecret}`}
VERIFY_REDIRECT_URI=${firstRedirect}
`,
        code: `// Custom OpenID Connect 1.0 settings for IBM Verify (SaaS)
export const verifyOidcConfig = {
  issuer: "${issuer}",
  discoveryUrl: "${issuer}/.well-known/openid-configuration",
  authorizationEndpoint: "${issuer}/authorize",
  tokenEndpoint: "${issuer}/token",
  jwksUri: "${issuer}/jwks",
  clientId: process.env.VERIFY_CLIENT_ID!,
  redirectUri: process.env.VERIFY_REDIRECT_URI!,
  scopes: "${scopeStr}",
  pkce: ${config.requirePkce},
};`,
      };
  }
}
