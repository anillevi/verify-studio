export type EnvironmentTag = "Dev" | "Stage" | "Prod";

export interface TenantProfilePublic {
  id: string;
  label: string;
  environment: EnvironmentTag;
  tenantUrl: string;
  clientId: string;
  hasClientSecret: boolean;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface TenantProfileStored extends TenantProfilePublic {
  clientSecret: string;
}

export interface TenantFormInput {
  id?: string;
  label: string;
  environment: EnvironmentTag;
  tenantUrl: string;
  clientId: string;
  clientSecret?: string;
}

export interface OidcDiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
  introspection_endpoint?: string;
  revocation_endpoint?: string;
  end_session_endpoint?: string;
  scopes_supported?: string[];
  response_types_supported?: string[];
  grant_types_supported?: string[];
  id_token_signing_alg_values_supported?: string[];
  code_challenge_methods_supported?: string[];
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  tokenEndpoint: string;
  discoveryEndpoint?: string;
  scopes: string[];
  tokenExpiresIn?: number;
  discovery?: OidcDiscoveryDoc;
  error?: VerifyApiErrorPayload;
}

export interface VerifyApiErrorPayload {
  status: number;
  messageId?: string;
  messageDescription: string;
  raw?: unknown;
  upstreamHeaders?: Record<string, string>;
}

export type ExperienceMode = "standard" | "guided";

export type ProtocolType = "oidc" | "saml";

export type OidcPresetId =
  | "react-spa"
  | "nextjs-fullstack"
  | "spring-boot"
  | "python-fastapi"
  | "m2m"
  | "custom-oidc";

export type SamlPresetId = "custom-saml" | "aws-enterprise-saml";

export type PresetId = OidcPresetId | SamlPresetId;

export interface AttributeMappingRow {
  id: string;
  targetName: string;
  sourceAttribute: string;
}

export interface VerifyDirectoryAttribute {
  id: string;
  name: string;
  description: string;
  schemaAttributeName: string;
  scimName?: string;
  dataType?: string;
}

export interface WizardConfigState {
  protocol: ProtocolType;
  preset: PresetId;
  // Step 2: Common
  appName: string;
  companyName: string;
  description: string;
  // Step 2: OIDC
  grantTypes: {
    authorizationCode: boolean;
    refreshToken: boolean;
    clientCredentials: boolean;
  };
  requirePkce: boolean;
  isPublicClient: boolean;
  redirectUris: string[];
  endpointVersion: "/oidc/endpoint/default" | "/v1.0/endpoint/default";
  accessTokenLifetime: number; // seconds
  idTokenLifetime: number; // seconds
  refreshTokenLifetime: number; // seconds
  accessTokenType: "jwt" | "opaque";
  scopes: string[];
  // Step 2: SAML
  providerId: string;
  acsUrl: string;
  nameIdFormat: "email" | "username" | "persistent";
  signAssertion: boolean;
  signResponse: boolean;
  // Step 3: Claims & Entitlements
  attributeMappings: AttributeMappingRow[];
  entitlementMode: "all_users_and_groups" | "assigned_only";
  assignedGroups: string[];
}

export interface VerifyApplicationSummary {
  id: string;
  name: string;
  companyName?: string;
  description?: string;
  templateId?: string;
  protocol: "oidc" | "saml" | "other";
  applicationState?: boolean;
  clientId?: string;
  redirectUris?: string[];
  grantTypes?: string[];
  requirePkce?: boolean;
  providerId?: string;
  acsUrl?: string;
  entitlementType?: string;
  createdAt?: string;
}

export interface ProvisionedAppResult {
  id: string;
  name: string;
  protocol: ProtocolType;
  clientId?: string;
  clientSecret?: string;
  discoveryUrl?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  jwksUri?: string;
  issuer?: string;
  samlSsoUrl?: string;
  samlMetadataUrl?: string;
  providerId?: string;
  acsUrl?: string;
  rawResponse?: unknown;
  isDemo?: boolean;
}

export interface ProtocolTraceStep {
  id: string;
  stepNumber: number;
  title: string;
  from: "browser" | "app" | "verify";
  to: "browser" | "app" | "verify";
  channel: "front-channel" | "back-channel" | "local";
  method?: string;
  url?: string;
  status?: number;
  durationMs?: number;
  summary: string;
  securityCheck: string;
  params?: Record<string, string>;
  responsePreview?: Record<string, unknown>;
}

export interface XRayDiagnostic {
  id: string;
  severity: "error" | "warning" | "info" | "pass";
  title: string;
  explanation: string;
  whyItMatters: string;
  fix?: string;
}

export interface DecodedClaimRow {
  name: string;
  value: unknown;
  displayValue: string;
  formattedTimestamp?: string;
  plainEnglish: string;
  verifySource: string;
  scopeRequirement?: string;
}

export interface XRayInspectionResult {
  kind: "jwt" | "opaque" | "saml";
  raw: string;
  // JWT fields
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  signatureVerification?: {
    status: "verified" | "invalid" | "unverified" | "demo-verified";
    algorithm?: string;
    kid?: string;
    jwksUri?: string;
    message: string;
  };
  // SAML fields
  samlSummary?: {
    responseId?: string;
    issuer?: string;
    destination?: string;
    statusCode?: string;
    nameId?: string;
    nameIdFormat?: string;
    audience?: string;
    notBefore?: string;
    notOnOrAfter?: string;
    authnContext?: string;
    signaturePresent: boolean;
    formattedXml: string;
  };
  claims: DecodedClaimRow[];
  diagnostics: XRayDiagnostic[];
}

export interface LiveOidcRunResult {
  startedAt: string;
  appName: string;
  clientId: string;
  scopes: string[];
  codeVerifier: string;
  codeChallenge: string;
  state: string;
  nonce: string;
  idToken?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenType?: string;
  expiresIn?: number;
  userinfo?: Record<string, unknown>;
  trace: ProtocolTraceStep[];
  isDemo?: boolean;
}

export interface ApiActivityEntry {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  localRoute: string;
  requestUrl: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  status: number;
  statusText?: string;
  responseHeaders: Record<string, string>;
  responseBody?: string;
  durationMs: number;
  ok: boolean;
  isDemo: boolean;
  tenantLabel: string;
  mutatesTenant?: boolean;
  errorSummary?: string;
}

export interface TenantHealthSnapshot {
  tenantId: string;
  ok: boolean;
  latencyMs: number;
  scopes: string[];
  checkedAt: string;
  discoveryEndpoint?: string;
}

export type ModuleHandoff =
  | {
      kind: "app-to-xray";
      appName: string;
      clientId?: string;
      clientSecret?: string;
      protocol: "oidc" | "saml";
      scopes?: string[];
      fromModule: string;
    }
  | {
      kind: "token-to-xray";
      rawToken: string;
      fromModule: string;
    }
  | {
      kind: "har-to-wizard";
      protocol: "oidc" | "saml";
      appName: string;
      redirectUris?: string[];
      scopes?: string[];
      requirePkce?: boolean;
      providerId?: string;
      acsUrl?: string;
      fromModule: string;
    }
  | {
      kind: "user-to-directory";
      identifier: string;
      fromModule: string;
    }
  | {
      kind: "user-to-mfa";
      userId: string;
      userName: string;
      displayName: string;
      fromModule: string;
    };

export interface CommandPaletteAction {
  id: string;
  label: string;
  description?: string;
  group: "Tools" | "Tenants" | "Quick Actions" | "Upcoming Tools" | "Dynamic";
  keywords?: string[];
  shortcut?: string;
  badge?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export type CommandProvider = (query: string) => CommandPaletteAction[];

export interface VerifyAuditEvent {
  id: string;
  timeMs: number;
  timestampIso: string;
  type: string;
  subtype?: string;
  result: "success" | "failure" | "info";
  username?: string;
  applicationName?: string;
  applicationId?: string;
  clientId?: string;
  correlationId?: string;
  cause?: string;
  ip?: string;
  location?: string;
  rawData: Record<string, unknown>;
}

