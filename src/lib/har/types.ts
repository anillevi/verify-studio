/** HAR 1.2 shapes and the Autopsy report types. */
import type {
  ProtocolTraceStep,
  XRayDiagnostic,
} from "@/lib/types";

export interface HarNameValue {
  name: string;
  value: string;
}

export interface HarEntry {
  startedDateTime?: string;
  time?: number;
  request: {
    method: string;
    url: string;
    headers?: HarNameValue[];
    queryString?: HarNameValue[];
    postData?: {
      mimeType?: string;
      text?: string;
      params?: HarNameValue[];
    };
  };
  response: {
    status: number;
    statusText?: string;
    headers?: HarNameValue[];
    redirectURL?: string;
    content?: {
      mimeType?: string;
      text?: string;
      encoding?: string;
    };
  };
}

export interface HarDocument {
  log: {
    version?: string;
    creator?: { name?: string; version?: string };
    entries: HarEntry[];
  };
}

export type VerifyApiDomain =
  | "sso"
  | "mfa"
  | "directory"
  | "apps"
  | "policies-flows"
  | "branding-privacy"
  | "other";

export const VERIFY_DOMAIN_LABELS: Record<VerifyApiDomain, string> = {
  sso: "SSO",
  mfa: "MFA & FIDO2",
  directory: "Directory",
  apps: "Apps & Access",
  "policies-flows": "Policies & Flows",
  "branding-privacy": "Branding & Privacy",
  other: "Other",
};

export interface HarAuthHop {
  id: string;
  index: number;
  startedDateTime: string;
  durationMs: number;
  method: string;
  url: string;
  host: string;
  path: string;
  status: number;
  statusText: string;
  domain: VerifyApiDomain;
  category:
    | "oidc-authorize"
    | "oidc-callback"
    | "oidc-token"
    | "oidc-userinfo"
    | "saml-request"
    | "saml-acs"
    | "verify-authn"
    | "verify-mfa"
    | "verify-directory"
    | "verify-apps"
    | "verify-flows"
    | "verify-branding"
    | "verify-error"
    | "cors-failure"
    | "other-auth";
  from: "browser" | "app" | "verify";
  to: "browser" | "app" | "verify";
  channel: "front-channel" | "back-channel" | "local";
  label: string;
  isError: boolean;
  isSlow?: boolean;
  pollCount?: number;
  correlationId?: string;
  verifyMessageId?: string;
  verifyMessageDescription?: string;
  retryAfter?: string;
  redirectLocation?: string;
  params: Record<string, string>;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBodyPreview?: string;
  responsePreview?: string;
  capturedToken?: {
    kind: "id_token" | "access_token" | "saml_response" | "saml_request";
    raw: string;
  };
}

export interface HarExtractedScenario {
  protocol: "oidc" | "saml" | "rest-api" | "unknown";
  domainsObserved: VerifyApiDomain[];
  verifyHost?: string;
  appHost?: string;
  clientId?: string;
  redirectUri?: string;
  responseType?: string;
  scopes: string[];
  hasPkce: boolean;
  codeChallengeMethod?: string;
  stateSent?: string;
  stateReturned?: string;
  nonce?: string;
  errorCode?: string;
  errorDescription?: string;
  entitlementDenied: boolean;
  samlAcsUrl?: string;
  samlRelayState?: string;
  capturedIdToken?: string;
  capturedAccessToken?: string;
  capturedSamlResponse?: string;
  capturedSamlRequest?: string;
  correlationIds: Array<{ hopIndex: number; id: string; endpoint: string; status: number }>;
  collapsedPollsCount: number;
}

export interface HarLiveConfigDiffItem {
  id: string;
  field: string;
  severity: "match" | "mismatch" | "warning";
  harValue: string;
  liveValue: string;
  note: string;
}

export interface HarAutopsyReport {
  filename: string;
  totalEntries: number;
  filteredNoiseCount: number;
  hops: HarAuthHop[];
  traceSteps: ProtocolTraceStep[];
  scenario: HarExtractedScenario;
  diagnostics: XRayDiagnostic[];
}
