import type {
  ProtocolTraceStep,
  VerifyApplicationSummary,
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

const STATIC_EXT_RE =
  /\.(js|mjs|cjs|css|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|otf|mp4|webm|pdf)(\?|$)/i;

const VERIFY_HOST_RE =
  /(verify\.ibm\.com|verify\.ibmcloudsecurity\.com|ice\.ibmcloud\.com)/i;

const AUTH_PATH_RE =
  /(\/authorize|\/token|\/userinfo|\/introspect|\/revoke|\/logout|openid-configuration|\/jwks|\/saml\/|\/acs\b|\/authsvc|\/mtfim\/|\/v2\.0\/factors|\/v1\.0\/authnmethods|\/v1\.0\/authenticators|\/v1\.0\/usc|\/v2\.0\/Users|\/v2\.0\/Groups|\/v2\.0\/Me|\/v1\.0\/attributes|\/v1\.0\/applications|\/v2\.0\/applications|\/appaccess\/|\/v1\.0\/apiclients|\/v1\.0\/policy|\/v1\.0\/flows|\/v1\.0\/adaptive|\/v1\.0\/branding|\/v1\.0\/privacy|\/callback|\/accessdenied|\/ui\/error)/i;

const SENSITIVE_HEADER_RE =
  /^(cookie|set-cookie|authorization|x-csrf-token|x-xsrf-token|proxy-authorization)$/i;

const SENSITIVE_PARAM_RE =
  /(password|passwd|client_secret|code_verifier|id_token|access_token|refresh_token|samlresponse|assertion|otp|totp|pin|passcode|clientdatajson|authenticatordata)/i;

const CORRELATION_HEADERS = [
  "corrid",
  "x-correlation-id",
  "x-request-id",
  "x-global-transaction-id",
  "transactionid",
  "x-vcap-request-id",
];

function getHeaderMap(headers?: HarNameValue[]): Record<string, string> {
  const map: Record<string, string> = {};
  if (!headers) return map;
  for (const h of headers) {
    if (!h?.name) continue;
    const key = h.name.toLowerCase();
    map[key] = map[key] ? `${map[key]}; ${h.value}` : h.value;
  }
  return map;
}

function parseEntryParams(entry: HarEntry): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const parsed = new URL(entry.request.url);
    parsed.searchParams.forEach((v, k) => {
      out[k] = v;
    });
  } catch {}

  for (const q of entry.request.queryString ?? []) {
    if (q?.name && !(q.name in out)) out[q.name] = q.value ?? "";
  }

  const pd = entry.request.postData;
  if (pd?.params && pd.params.length > 0) {
    for (const p of pd.params) {
      if (p?.name) out[p.name] = p.value ?? "";
    }
  } else if (pd?.text) {
    const mime = (pd.mimeType ?? "").toLowerCase();
    if (mime.includes("x-www-form-urlencoded") || (!mime && pd.text.includes("=") && !pd.text.trim().startsWith("{"))) {
      try {
        const sp = new URLSearchParams(pd.text);
        sp.forEach((v, k) => {
          out[k] = v;
        });
      } catch {}
    } else if (mime.includes("json") || pd.text.trim().startsWith("{")) {
      try {
        const obj = JSON.parse(pd.text) as Record<string, unknown>;
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
            out[k] = String(v);
          }
        }
      } catch {}
    }
  }

  return out;
}

function isVerifyHost(host: string, activeTenantHost?: string): boolean {
  if (VERIFY_HOST_RE.test(host)) return true;
  if (activeTenantHost && host.toLowerCase() === activeTenantHost.toLowerCase()) return true;
  return false;
}

function isVerifyRelevantEntry(entry: HarEntry, activeTenantHost?: string): boolean {
  const urlStr = entry.request?.url ?? "";
  if (!urlStr) return false;

  let host = "";
  let pathname = "";
  try {
    const u = new URL(urlStr);
    host = u.host;
    pathname = u.pathname;
  } catch {
    return false;
  }

  const status = entry.response?.status ?? 0;
  const method = (entry.request.method ?? "GET").toUpperCase();
  const respHeaders = getHeaderMap(entry.response?.headers);
  const location = entry.response?.redirectURL || respHeaders["location"] || "";

  if (STATIC_EXT_RE.test(pathname) && status < 400) {
    return false;
  }

  if (method === "OPTIONS" && (status === 0 || status >= 400)) {
    return true;
  }

  if (isVerifyHost(host, activeTenantHost)) {
    if (/\/ui\/(assets|static|locales|images|fonts)\//i.test(pathname)) return false;
    return true;
  }

  if (AUTH_PATH_RE.test(pathname) || AUTH_PATH_RE.test(location)) {
    return true;
  }

  const params = parseEntryParams(entry);
  if (
    "SAMLRequest" in params ||
    "SAMLResponse" in params ||
    "code_challenge" in params ||
    "client_id" in params ||
    ("code" in params && "state" in params) ||
    ("error" in params && "error_description" in params)
  ) {
    return true;
  }

  if (location && VERIFY_HOST_RE.test(location)) {
    return true;
  }

  return false;
}

function inferDomainAndCategory(
  entry: HarEntry,
  host: string,
  path: string,
  params: Record<string, string>,
  respHeaders: Record<string, string>,
  responseText: string,
  activeTenantHost?: string
): {
  domain: VerifyApiDomain;
  category: HarAuthHop["category"];
  from: HarAuthHop["from"];
  to: HarAuthHop["to"];
  channel: HarAuthHop["channel"];
  label: string;
  isError: boolean;
} {
  const status = entry.response?.status ?? 0;
  const method = (entry.request.method ?? "GET").toUpperCase();
  const onVerify = isVerifyHost(host, activeTenantHost);
  const loc = entry.response?.redirectURL || respHeaders["location"] || "";

  if (method === "OPTIONS" && (status === 0 || status >= 400)) {
    return {
      domain: "sso",
      category: "cors-failure",
      from: "browser",
      to: onVerify ? "verify" : "app",
      channel: "front-channel",
      label: `CORS preflight blocked (${path})`,
      isError: true,
    };
  }

  // --- SSO / OIDC / SAML ---
  if (/\/authorize\b/i.test(path)) {
    const hasErr =
      status >= 400 ||
      /[?&]error=/i.test(loc) ||
      /accessdenied|error/i.test(loc) ||
      /only entitled users/i.test(responseText);
    return {
      domain: "sso",
      category: "oidc-authorize",
      from: "browser",
      to: "verify",
      channel: "front-channel",
      label: "OIDC /authorize request",
      isError: hasErr,
    };
  }

  if (/\/token\b/i.test(path) && method === "POST") {
    return {
      domain: "sso",
      category: "oidc-token",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: "OAuth2 /token exchange",
      isError: status >= 400 || status === 0,
    };
  }

  if (/\/userinfo\b/i.test(path)) {
    return {
      domain: "sso",
      category: "oidc-userinfo",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: "OIDC /userinfo fetch",
      isError: status >= 400 || status === 0,
    };
  }

  if ("SAMLResponse" in params || /\/acs\b/i.test(path)) {
    return {
      domain: "sso",
      category: "saml-acs",
      from: "browser",
      to: "app",
      channel: "front-channel",
      label: "SAML 2.0 Assertion POST to ACS",
      isError: status >= 400 || status === 0,
    };
  }

  if ("SAMLRequest" in params || /\/saml\/.*\/login/i.test(path)) {
    return {
      domain: "sso",
      category: "saml-request",
      from: "browser",
      to: "verify",
      channel: "front-channel",
      label: "SAML 2.0 AuthnRequest",
      isError: status >= 400 || /only entitled users/i.test(responseText),
    };
  }

  // --- MFA, FIDO2 / Passkey, QR Login, Self-Care ---
  if (/\/(v2\.0\/factors|v1\.0\/authnmethods|v1\.0\/authenticators|v1\.0\/usc)/i.test(path)) {
    const sub = /fido2/i.test(path)
      ? "FIDO2 / Passkey ceremony"
      : /qrlogin/i.test(path)
        ? "QR login verification"
        : /push|verifications/i.test(path)
          ? "MFA push / factor verification"
          : /totp|smsotp|emailotp/i.test(path)
            ? "OTP factor call"
            : /usc/i.test(path)
              ? "Self-care user flow"
              : "MFA factor API";
    return {
      domain: "mfa",
      category: "verify-mfa",
      from: "browser",
      to: "verify",
      channel: "back-channel",
      label: `${sub} (${method})`,
      isError: status >= 400 || status === 0 || /"state"\s*:\s*"(FAILED|TIMEOUT|REJECTED)"/i.test(responseText),
    };
  }

  // --- Cloud Directory & SCIM ---
  if (/\/(v2\.0\/Users|v2\.0\/Groups|v2\.0\/Me|v1\.0\/attributes|v1\.0\/identitysources|v1\.0\/passwordpolicies)/i.test(path)) {
    const resName = /Users/i.test(path)
      ? "SCIM Users"
      : /Groups/i.test(path)
        ? "SCIM Groups"
        : /attributes/i.test(path)
          ? "Directory Attributes"
          : /identitysources/i.test(path)
            ? "Identity Sources"
            : "Cloud Directory API";
    return {
      domain: "directory",
      category: "verify-directory",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: `${resName} (${method})`,
      isError: status >= 400 || status === 0,
    };
  }

  // --- Applications, Entitlements, API Clients & Grants ---
  if (/\/(v[12]\.0\/applications|appaccess\/|v1\.0\/apiclients|v1\.0\/grants|v1\.0\/consents)/i.test(path)) {
    const resName = /entitlements/i.test(path)
      ? "App Entitlements"
      : /applications/i.test(path)
        ? "Applications API"
        : /apiclients/i.test(path)
          ? "API Clients"
          : /grants|consents/i.test(path)
            ? "OAuth Grants / Consents"
            : "App Access API";
    return {
      domain: "apps",
      category: "verify-apps",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: `${resName} (${method})`,
      isError: status >= 400 || status === 0,
    };
  }

  // --- Access Policies, Adaptive Risk & Flow Designer ---
  if (/\/(v1\.0\/policy|v1\.0\/flows|v1\.0\/adaptive|v1\.0\/risk|v1\.0\/webhooks)/i.test(path)) {
    const resName = /flows/i.test(path)
      ? "Flow Designer API"
      : /adaptive|risk/i.test(path)
        ? "Adaptive Risk evaluation"
        : /webhooks/i.test(path)
          ? "Webhooks API"
          : "Access Policy API";
    return {
      domain: "policies-flows",
      category: "verify-flows",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: `${resName} (${method})`,
      isError: status >= 400 || status === 0,
    };
  }

  // --- Branding Themes, Templates & Privacy/DPCM ---
  if (/\/(v1\.0\/branding|v1\.0\/templates|v1\.0\/privacy|v1\.0\/dpcm)/i.test(path)) {
    const resName = /branding|templates/i.test(path)
      ? "Branding & Themes API"
      : "Privacy / DPCM Consent API";
    return {
      domain: "branding-privacy",
      category: "verify-branding",
      from: "app",
      to: "verify",
      channel: "back-channel",
      label: `${resName} (${method})`,
      isError: status >= 400 || status === 0,
    };
  }

  if (
    /\/(ui\/error|accessdenied)/i.test(path) ||
    /only entitled users can single sign-on/i.test(responseText) ||
    /CSIA[A-Z][0-9]{4}[A-Z]/i.test(responseText)
  ) {
    return {
      domain: "sso",
      category: "verify-error",
      from: "verify",
      to: "browser",
      channel: "front-channel",
      label: /only entitled users/i.test(responseText)
        ? "Verify entitlement access denied"
        : `Verify error response (${status})`,
      isError: true,
    };
  }

  if (/\/(authsvc|mtfim)/i.test(path) && onVerify) {
    return {
      domain: "sso",
      category: "verify-authn",
      from: "browser",
      to: "verify",
      channel: "front-channel",
      label: `Verify authentication (${path.split("/").pop() || "authsvc"})`,
      isError: status >= 400 || status === 0,
    };
  }

  if (/callback/i.test(path) || "code" in params || ("error" in params && !onVerify)) {
    return {
      domain: "sso",
      category: "oidc-callback",
      from: "verify",
      to: "browser",
      channel: "front-channel",
      label: "error" in params ? `App callback error: ${params.error}` : "App OIDC callback",
      isError: "error" in params || status >= 400 || status === 0,
    };
  }

  return {
    domain: "other",
    category: "other-auth",
    from: onVerify ? "browser" : "app",
    to: onVerify ? "verify" : "browser",
    channel: onVerify ? "back-channel" : "front-channel",
    label: `${method} ${path}`,
    isError: status >= 400 || status === 0,
  };
}

function inferMissingEntitlementHint(path: string, method: string): string {
  const isRead = method === "GET" || method === "HEAD";
  if (/\/v2\.0\/Users/i.test(path)) return isRead ? "readUsers" : "manageUsers";
  if (/\/v2\.0\/Groups/i.test(path)) return isRead ? "readGroups" : "manageGroups";
  if (/\/v[12]\.0\/applications|\/appaccess/i.test(path))
    return isRead ? "readAppConfig" : "manageAppAccessAdmin";
  if (/\/v2\.0\/factors|\/v1\.0\/authenticators/i.test(path))
    return isRead ? "readAuthenticators" : "manageAuthenticators";
  if (/\/v1\.0\/attributes/i.test(path)) return isRead ? "readAttributes" : "manageAttributes";
  if (/\/v1\.0\/flows/i.test(path)) return isRead ? "readFlows" : "manageFlows";
  if (/\/v1\.0\/policy/i.test(path)) return isRead ? "readAccessPolicies" : "manageAccessPolicies";
  if (/\/v1\.0\/branding/i.test(path)) return isRead ? "readTemplates" : "manageTemplates";
  return "API Client entitlement for this endpoint";
}

function extractCorrelationId(
  reqHeaders: Record<string, string>,
  respHeaders: Record<string, string>,
  responseText: string
): string | undefined {
  for (const key of CORRELATION_HEADERS) {
    if (respHeaders[key]) return respHeaders[key];
    if (reqHeaders[key]) return reqHeaders[key];
  }
  if (responseText) {
    try {
      const parsed = JSON.parse(responseText) as Record<string, unknown>;
      for (const k of ["transactionId", "correlationId", "requestId"]) {
        if (typeof parsed[k] === "string" && parsed[k]) return parsed[k] as string;
      }
    } catch {}
  }
  return undefined;
}

function extractVerifyErrorFields(responseText: string): {
  messageId?: string;
  messageDescription?: string;
} {
  if (!responseText) return {};
  try {
    const obj = JSON.parse(responseText) as Record<string, unknown>;
    const messageId =
      typeof obj.messageId === "string"
        ? obj.messageId
        : typeof obj.error === "string"
          ? obj.error
          : undefined;
    const messageDescription =
      typeof obj.messageDescription === "string"
        ? obj.messageDescription
        : typeof obj.error_description === "string"
          ? obj.error_description
          : typeof obj.detail === "string"
            ? obj.detail
            : typeof obj.message === "string"
              ? obj.message
              : undefined;
    if (messageId || messageDescription) return { messageId, messageDescription };
  } catch {}

  const csiaMatch = responseText.match(/CSIA[A-Z][0-9]{4}[A-Z]/);
  if (csiaMatch) {
    return { messageId: csiaMatch[0] };
  }
  return {};
}

function isPollingPendingHop(hop: HarAuthHop): boolean {
  if (hop.method !== "GET" || hop.isError) return false;
  if (!/verifications|qrlogin|poll|status/i.test(hop.path)) return false;
  if (!hop.responsePreview) return true;
  return /PENDING|INITIATED|IN_PROGRESS/i.test(hop.responsePreview);
}

export function analyzeHarDocument(
  har: HarDocument,
  filename: string,
  activeTenantUrl?: string
): HarAutopsyReport {
  const entries = Array.isArray(har?.log?.entries) ? har.log.entries : [];
  let activeTenantHost: string | undefined;
  if (activeTenantUrl) {
    try {
      activeTenantHost = new URL(activeTenantUrl).host;
    } catch {}
  }

  const relevantEntries = entries.filter((e) => isVerifyRelevantEntry(e, activeTenantHost));
  const filteredNoiseCount = Math.max(0, entries.length - relevantEntries.length);

  const scenario: HarExtractedScenario = {
    protocol: "unknown",
    domainsObserved: [],
    scopes: [],
    hasPkce: false,
    entitlementDenied: false,
    correlationIds: [],
    collapsedPollsCount: 0,
  };

  let corsFailureFound = false;
  let sameSiteWarningHost: string | undefined;
  let startHost: string | undefined;
  let callbackHost: string | undefined;
  let tokenReturnedOpaque = false;

  const rawHops: HarAuthHop[] = relevantEntries.map((entry, idx) => {
    const parsedUrl = new URL(entry.request.url);
    const host = parsedUrl.host;
    const path = parsedUrl.pathname;
    const reqHeaders = getHeaderMap(entry.request.headers);
    const respHeaders = getHeaderMap(entry.response?.headers);
    const params = parseEntryParams(entry);
    const responseText = entry.response?.content?.text ?? "";
    const redirectLocation = entry.response?.redirectURL || respHeaders["location"] || undefined;
    const durationMs = Math.round(entry.time ?? 0);

    const info = inferDomainAndCategory(
      entry,
      host,
      path,
      params,
      respHeaders,
      responseText,
      activeTenantHost
    );

    if (!scenario.domainsObserved.includes(info.domain)) {
      scenario.domainsObserved.push(info.domain);
    }

    if (isVerifyHost(host, activeTenantHost) && !scenario.verifyHost) {
      scenario.verifyHost = host;
    } else if (!isVerifyHost(host, activeTenantHost) && !scenario.appHost) {
      scenario.appHost = host;
    }

    if (info.category === "cors-failure") corsFailureFound = true;

    const setCookie = respHeaders["set-cookie"] ?? "";
    if (
      setCookie &&
      !/samesite=none/i.test(setCookie) &&
      (info.category === "oidc-authorize" || info.category === "oidc-callback")
    ) {
      sameSiteWarningHost = host;
    }

    if (info.category === "oidc-authorize" && reqHeaders["referer"]) {
      try {
        startHost = new URL(reqHeaders["referer"]).host;
      } catch {}
    }
    if (info.category === "oidc-callback") {
      callbackHost = host;
    }

    let capturedToken: HarAuthHop["capturedToken"];

    if (info.category === "oidc-authorize") {
      scenario.protocol = "oidc";
      if (params.client_id) scenario.clientId = params.client_id;
      if (params.redirect_uri) scenario.redirectUri = params.redirect_uri;
      if (params.response_type) scenario.responseType = params.response_type;
      if (params.scope) {
        scenario.scopes = params.scope.trim().split(/\s+/).filter(Boolean);
      }
      if (params.code_challenge) {
        scenario.hasPkce = true;
        scenario.codeChallengeMethod = params.code_challenge_method || "plain";
      }
      if (params.state) scenario.stateSent = params.state;
      if (params.nonce) scenario.nonce = params.nonce;

      if (redirectLocation) {
        try {
          const redir = new URL(redirectLocation);
          const err = redir.searchParams.get("error");
          const desc = redir.searchParams.get("error_description");
          if (err) {
            scenario.errorCode = err;
            scenario.errorDescription = desc || err;
          }
        } catch {}
      }
    }

    if (info.category === "oidc-callback") {
      if (scenario.protocol === "unknown") scenario.protocol = "oidc";
      if (params.state) scenario.stateReturned = params.state;
      if (params.error) {
        scenario.errorCode = params.error;
        scenario.errorDescription = params.error_description || params.error;
      }
    }

    if (info.category === "oidc-token" && responseText) {
      scenario.protocol = "oidc";
      try {
        const tokenJson = JSON.parse(responseText) as Record<string, unknown>;
        if (typeof tokenJson.error === "string") {
          scenario.errorCode = tokenJson.error;
          scenario.errorDescription =
            typeof tokenJson.error_description === "string"
              ? tokenJson.error_description
              : tokenJson.error;
        }
        if (typeof tokenJson.id_token === "string") {
          scenario.capturedIdToken = tokenJson.id_token;
          capturedToken = { kind: "id_token", raw: tokenJson.id_token };
        }
        if (typeof tokenJson.access_token === "string") {
          scenario.capturedAccessToken = tokenJson.access_token;
          if (!capturedToken) {
            capturedToken = { kind: "access_token", raw: tokenJson.access_token };
          }
          if (tokenJson.access_token.split(".").length !== 3) {
            tokenReturnedOpaque = true;
          }
        }
      } catch {}
    }

    if (info.category === "saml-request") {
      scenario.protocol = "saml";
      if (params.SAMLRequest) {
        scenario.capturedSamlRequest = params.SAMLRequest;
        capturedToken = { kind: "saml_request", raw: params.SAMLRequest };
      }
      if (params.RelayState) scenario.samlRelayState = params.RelayState;
    }

    if (info.category === "saml-acs") {
      scenario.protocol = "saml";
      scenario.samlAcsUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
      if (params.SAMLResponse) {
        scenario.capturedSamlResponse = params.SAMLResponse;
        capturedToken = { kind: "saml_response", raw: params.SAMLResponse };
      }
      if (params.RelayState) scenario.samlRelayState = params.RelayState;
    }

    const extractedErr = extractVerifyErrorFields(responseText);
    if (/only entitled users can single sign-on/i.test(responseText)) {
      scenario.entitlementDenied = true;
      scenario.errorCode = "CSIAQ0185E / ENTITLEMENT_DENIED";
      scenario.errorDescription =
        "Only entitled users can single sign-on to the application.";
    } else if (!scenario.errorCode && (extractedErr.messageId || extractedErr.messageDescription)) {
      scenario.errorCode = extractedErr.messageId;
      scenario.errorDescription = extractedErr.messageDescription;
    }

    const correlationId = extractCorrelationId(reqHeaders, respHeaders, responseText);
    const retryAfter = respHeaders["retry-after"];

    const safeReqHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(reqHeaders)) {
      safeReqHeaders[k] = SENSITIVE_HEADER_RE.test(k) ? `[present · ${v.length} chars]` : v;
    }
    const safeRespHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(respHeaders)) {
      safeRespHeaders[k] = SENSITIVE_HEADER_RE.test(k) ? `[present · ${v.length} chars]` : v;
    }

    const rawBody = entry.request.postData?.text;
    const redactedBody = rawBody
      ? rawBody
          .replace(/"(password|client_secret|clientSecret|otp|totp|pin)"\s*:\s*"[^"]+"/gi, '"$1": "[REDACTED]"')
          .replace(/(password|client_secret|code_verifier|otp)=([^&\s]+)/gi, "$1=[REDACTED]")
          .slice(0, 1200)
      : undefined;

    return {
      id: `har-hop-${idx + 1}`,
      index: idx + 1,
      startedDateTime: entry.startedDateTime ?? new Date().toISOString(),
      durationMs,
      method: (entry.request.method ?? "GET").toUpperCase(),
      url: entry.request.url,
      host,
      path,
      status: entry.response?.status ?? 0,
      statusText: entry.response?.statusText ?? "",
      domain: info.domain,
      category: info.category,
      from: info.from,
      to: info.to,
      channel: info.channel,
      label: info.label,
      isError: info.isError,
      isSlow: durationMs >= 2000,
      correlationId,
      verifyMessageId: extractedErr.messageId,
      verifyMessageDescription: extractedErr.messageDescription,
      retryAfter,
      redirectLocation,
      params,
      requestHeaders: safeReqHeaders,
      responseHeaders: safeRespHeaders,
      requestBodyPreview: redactedBody,
      responsePreview: responseText ? responseText.slice(0, 1200) : undefined,
      capturedToken,
    };
  });

  // Collapse repetitive MFA/QR PENDING polling loops into single summary hops
  const hops: HarAuthHop[] = [];
  for (const hop of rawHops) {
    const prev = hops[hops.length - 1];
    if (
      prev &&
      isPollingPendingHop(prev) &&
      isPollingPendingHop(hop) &&
      prev.host === hop.host &&
      prev.path === hop.path
    ) {
      prev.pollCount = (prev.pollCount ?? 1) + 1;
      prev.durationMs += hop.durationMs;
      prev.label = `${prev.label.replace(/\s*\(\d+× polled\)$/, "")} (${prev.pollCount}× polled)`;
      scenario.collapsedPollsCount += 1;
    } else {
      hops.push(hop);
    }
  }

  // Re-index after collapsing and collect correlation IDs
  hops.forEach((h, i) => {
    h.index = i + 1;
    h.id = `har-hop-${i + 1}`;
    if (h.correlationId) {
      scenario.correlationIds.push({
        hopIndex: h.index,
        id: h.correlationId,
        endpoint: `${h.method} ${h.path}`,
        status: h.status,
      });
    }
  });

  if (scenario.protocol === "unknown" && hops.length > 0) {
    scenario.protocol = "rest-api";
  }

  // Sequence Diagram steps
  const traceSteps: ProtocolTraceStep[] = hops.map((hop, idx) => ({
    id: hop.id,
    stepNumber: idx + 1,
    title: hop.label,
    from: hop.from,
    to: hop.to,
    channel: hop.channel,
    method: hop.method,
    url: hop.url,
    status: hop.status,
    durationMs: hop.durationMs,
    summary: hop.isError
      ? `Failed at HTTP ${hop.status} ${hop.verifyMessageId ? `(${hop.verifyMessageId}) ` : ""}on ${hop.host}${hop.path}.`
      : hop.pollCount
        ? `Collapsed ${hop.pollCount} consecutive pending polls to ${hop.path} (${hop.durationMs} ms cumulative).`
        : `HTTP ${hop.status} on ${hop.host}${hop.path}${hop.redirectLocation ? ` → ${hop.redirectLocation.slice(0, 75)}` : ""}.`,
    securityCheck: hop.isError
      ? hop.verifyMessageDescription || "Failure captured at this hop. Inspect findings and correlation ID below."
      : hop.correlationId
        ? `Correlation ID: ${hop.correlationId}`
        : `Verify ${VERIFY_DOMAIN_LABELS[hop.domain]} API call.`,
    params: Object.fromEntries(
      Object.entries(hop.params).map(([k, v]) => [
        k,
        SENSITIVE_PARAM_RE.test(k) ? `${v.slice(0, 20)}… (${v.length} chars)` : v,
      ])
    ),
  }));

  // Universal + Domain-Specific Verify SaaS Diagnostics Engine
  const diagnostics: XRayDiagnostic[] = [];

  if (hops.length === 0) {
    diagnostics.push({
      id: "har-no-verify-hops",
      severity: "warning",
      title: "No IBM Security Verify requests detected",
      explanation: `Parsed ${entries.length} browser requests, but none matched IBM Verify hosts or auth/API paths.`,
      whyItMatters:
        "If 'Preserve log' was unchecked in DevTools, redirects across Verify are wiped before exporting.",
      fix: "Ask the customer to enable 'Preserve log' in DevTools Network tab, reproduce the issue, then export the HAR.",
    });
  }

  // --- Universal Verify Platform Checks (429 Rate Limit, 403 Permissions, 401 Auth, 409 SCIM, Slow API, MFA Failures) ---
  const rateLimitedHops = hops.filter((h) => h.status === 429);
  if (rateLimitedHops.length > 0) {
    const first = rateLimitedHops[0];
    diagnostics.push({
      id: "har-rate-limit-429",
      severity: "error",
      title: `IBM Verify rate limit hit (HTTP 429 on ${rateLimitedHops.length} request${rateLimitedHops.length > 1 ? "s" : ""})`,
      explanation: `${first.method} ${first.path} returned 429 Too Many Requests${first.retryAfter ? ` (Retry-After: ${first.retryAfter}s)` : ""}.`,
      whyItMatters:
        "Verify enforces tenant API rate limits to protect service stability; burst loops or uncached tokens quickly exhaust quotas.",
      fix: "Respect the Retry-After header with exponential backoff and cache client_credentials tokens until 60s before expiry.",
    });
  }

  const forbiddenHops = hops.filter(
    (h) => h.status === 403 && h.category !== "verify-error" && !scenario.entitlementDenied
  );
  for (const fh of forbiddenHops.slice(0, 3)) {
    const missingEnt = inferMissingEntitlementHint(fh.path, fh.method);
    diagnostics.push({
      id: `har-403-${fh.index}`,
      severity: "error",
      title: `Forbidden (HTTP 403) on ${fh.method} ${fh.path}`,
      explanation:
        fh.verifyMessageDescription ||
        `${fh.verifyMessageId ? `[${fh.verifyMessageId}] ` : ""}Caller lacks required Verify permission for this endpoint.`,
      whyItMatters:
        "IBM Security Verify enforces granular API Client and admin entitlements per REST resource.",
      fix: `Grant the "${missingEnt}" entitlement to the calling API Client or admin role in Security -> API Access.`,
    });
  }

  const unauthorizedHops = hops.filter((h) => h.status === 401);
  if (unauthorizedHops.length > 0) {
    const u = unauthorizedHops[0];
    diagnostics.push({
      id: "har-401-unauth",
      severity: "error",
      title: `Unauthorized (HTTP 401) on ${u.method} ${u.path}`,
      explanation:
        u.verifyMessageDescription || "Bearer access token or Verify session was expired, revoked, or missing.",
      whyItMatters:
        "Expired OAuth tokens or dropped session cookies cause Verify REST APIs to immediately reject requests with 401.",
      fix: "Verify the client refreshes access tokens before expiry and sends Authorization: Bearer <token>.",
    });
  }

  const conflictHops = hops.filter((h) => h.status === 409);
  for (const ch of conflictHops.slice(0, 2)) {
    diagnostics.push({
      id: `har-409-${ch.index}`,
      severity: "warning",
      title: `Resource conflict (HTTP 409) on ${ch.method} ${ch.path}`,
      explanation:
        ch.verifyMessageDescription || "Target Cloud Directory user, group, or resource already exists.",
      whyItMatters:
        "SCIM POST requests fail with 409 when userName or unique schema attributes collide with an existing record.",
      fix: "Query with a SCIM filter first (GET /v2.0/Users?filter=...) and issue PUT/PATCH instead of POST if the record exists.",
    });
  }

  const mfaFailedHops = hops.filter((h) => h.domain === "mfa" && h.isError);
  for (const mh of mfaFailedHops.slice(0, 2)) {
    diagnostics.push({
      id: `har-mfa-fail-${mh.index}`,
      severity: "error",
      title: `MFA / Factor failure on ${mh.path}${mh.verifyMessageId ? ` (${mh.verifyMessageId})` : ""}`,
      explanation:
        mh.verifyMessageDescription ||
        `Factor verification returned HTTP ${mh.status} or terminal failure state.`,
      whyItMatters:
        "MFA timeouts, wrong OTPs, or unapproved push/FIDO2 challenges abort the Verify authentication policy.",
      fix: "Check the user's enrolled authenticators, device clock sync (TOTP), push notification delivery, or correlation ID in Verify Reports.",
    });
  }

  if (scenario.collapsedPollsCount > 0) {
    diagnostics.push({
      id: "har-polls-collapsed",
      severity: "info",
      title: `Collapsed ${scenario.collapsedPollsCount} repetitive MFA / QR polling requests`,
      explanation:
        "Consecutive PENDING verification polls were merged into a single timeline row so you can focus on state transitions.",
      whyItMatters:
        "MFA push and QR login flows poll Verify every 1–3 seconds; long poll runs usually mean the user didn't see or approve the notification on their phone.",
    });
  }

  const slowHops = hops.filter((h) => h.isSlow && !h.pollCount);
  if (slowHops.length > 0) {
    const slowest = [...slowHops].sort((a, b) => b.durationMs - a.durationMs)[0];
    diagnostics.push({
      id: "har-slow-verify-api",
      severity: "warning",
      title: `Slow Verify API response detected (${slowest.durationMs} ms)`,
      explanation: `${slowest.method} ${slowest.path} took ${slowest.durationMs} ms${slowest.correlationId ? ` (Correlation ID: ${slowest.correlationId})` : ""}.`,
      whyItMatters:
        "Latency spikes over 2 seconds on Verify endpoints can trigger upstream gateway timeouts or user retries.",
      fix: "Include the Correlation ID from the incident brief if escalating latency to IBM Support.",
    });
  }

  // --- OIDC / SAML Specific Checks ---
  if (scenario.entitlementDenied) {
    diagnostics.push({
      id: "har-entitlement-denied",
      severity: "error",
      title: "User not entitled to this IBM Verify application",
      explanation:
        "Verify authenticated the user, then blocked SSO with 'Only entitled users can single sign-on to the application.'",
      whyItMatters:
        "New Verify SaaS apps restrict access until users or groups are explicitly entitled.",
      fix: "In Verify Admin Console (Application -> Entitlements), grant 'Automatic access for all users and groups' or assign the customer's user/group.",
    });
  }

  if (
    scenario.errorCode &&
    /redirect_uri/i.test(`${scenario.errorCode} ${scenario.errorDescription ?? ""}`)
  ) {
    diagnostics.push({
      id: "har-redirect-mismatch",
      severity: "error",
      title: "Redirect URI mismatch (invalid_redirect_uri)",
      explanation: `Verify rejected redirect_uri="${scenario.redirectUri ?? "unknown"}" (${scenario.errorDescription || scenario.errorCode}).`,
      whyItMatters:
        "OIDC mandates byte-for-byte Redirect URI matching. A trailing slash, http vs https difference, or localhost vs 127.0.0.1 causes immediate rejection.",
      fix: "Add the exact redirect_uri string above to the app's Redirect URIs in IBM Verify, or fix the app's callback URL.",
    });
  } else if (
    scenario.errorCode &&
    !scenario.entitlementDenied &&
    !diagnostics.some((d) => d.severity === "error")
  ) {
    diagnostics.push({
      id: "har-verify-error",
      severity: "error",
      title: `Verify returned error: ${scenario.errorCode}`,
      explanation: scenario.errorDescription || "An error response was captured in the HAR trace.",
      whyItMatters:
        "This is the exact error identifier returned by IBM Security Verify SaaS during the customer's session.",
      fix: "Inspect the highlighted red hop and attach its Correlation ID if escalating.",
    });
  }

  if (scenario.protocol === "oidc" && !scenario.hasPkce) {
    diagnostics.push({
      id: "har-missing-pkce",
      severity: "warning",
      title: "PKCE code_challenge missing from /authorize",
      explanation:
        "The captured /authorize request did not include a code_challenge parameter.",
      whyItMatters:
        "If the Verify application has 'Require PKCE' enabled (required for public SPAs), Verify rejects the authorization request or token exchange.",
      fix: "Enable PKCE (S256) in the customer's OIDC client library, or verify the app's requirePkceVerification setting.",
    });
  } else if (scenario.hasPkce && scenario.codeChallengeMethod?.toLowerCase() === "plain") {
    diagnostics.push({
      id: "har-pkce-plain",
      severity: "warning",
      title: "Weak PKCE method 'plain' used instead of S256",
      explanation: "The /authorize request used code_challenge_method=plain.",
      whyItMatters:
        "Plain PKCE exposes the raw verifier in browser URLs; IBM Verify recommends SHA-256 (S256).",
      fix: "Switch the client's PKCE configuration to code_challenge_method=S256.",
    });
  }

  if (
    scenario.protocol === "oidc" &&
    scenario.scopes.length > 0 &&
    !scenario.scopes.includes("openid")
  ) {
    diagnostics.push({
      id: "har-missing-openid",
      severity: "warning",
      title: "Missing 'openid' scope on /authorize",
      explanation: `Requested scopes were [${scenario.scopes.join(", ")}] without 'openid'.`,
      whyItMatters:
        "Without 'openid', Verify treats the flow as pure OAuth 2.0 and will not issue an id_token.",
      fix: "Include 'openid' in the client's scope parameter (e.g., 'openid profile email').",
    });
  }

  if (
    scenario.stateSent &&
    scenario.stateReturned &&
    scenario.stateSent !== scenario.stateReturned
  ) {
    diagnostics.push({
      id: "har-state-mismatch",
      severity: "error",
      title: "OIDC state mismatch between /authorize and callback",
      explanation: `Sent state="${scenario.stateSent.slice(0, 16)}…" but callback received "${scenario.stateReturned.slice(0, 16)}…".`,
      whyItMatters:
        "State mismatch triggers CSRF protection failures in OIDC SDKs, commonly caused by multiple login tabs or cookie loss.",
      fix: "Check whether the user started login on a different host/subdomain than the callback URL.",
    });
  }

  if (startHost && callbackHost && startHost !== callbackHost) {
    diagnostics.push({
      id: "har-host-drift",
      severity: "warning",
      title: "Hostname drift between login start and callback",
      explanation: `Login began on "${startHost}" but Verify redirected back to "${callbackHost}".`,
      whyItMatters:
        "Session storage and cookies set on localhost are invisible on 127.0.0.1, causing state/PKCE lookup failures.",
      fix: "Standardize both browser origin and registered redirect_uri on the exact same hostname.",
    });
  }

  if (corsFailureFound) {
    diagnostics.push({
      id: "har-cors-failure",
      severity: "error",
      title: "CORS preflight failure captured",
      explanation: "An HTTP OPTIONS preflight request failed during the trace.",
      whyItMatters:
        "Browser SPAs cannot call back-channel-only Verify APIs directly without CORS headers.",
      fix: "Proxy confidential/admin Verify calls through a backend route rather than calling them directly from browser JS.",
    });
  }

  if (tokenReturnedOpaque) {
    diagnostics.push({
      id: "har-opaque-token",
      severity: "info",
      title: "Verify returned an opaque access token (not a JWT)",
      explanation: "The captured /token response contains a non-JWT opaque access_token.",
      whyItMatters:
        "Verify issues opaque access tokens by default; downstream APIs expecting a JWT will fail to decode it.",
      fix: "Set Access Token Type to JWT in Verify or validate opaque tokens via /introspect.",
    });
  }

  if (sameSiteWarningHost && diagnostics.some((d) => d.severity === "error")) {
    diagnostics.push({
      id: "har-samesite-cookie",
      severity: "info",
      title: "Cross-site cookie SameSite check",
      explanation: `Set-Cookie header on ${sameSiteWarningHost} did not explicitly include SameSite=None; Secure.`,
      whyItMatters:
        "Modern browsers drop non-SameSite=None cookies on cross-site POST callbacks.",
      fix: "Set SameSite=Lax (GET redirects) or SameSite=None; Secure (POST callbacks).",
    });
  }

  if (hops.length > 0 && !diagnostics.some((d) => d.severity === "error")) {
    diagnostics.push({
      id: "har-spine-clean",
      severity: "pass",
      title: `Captured ${hops.length} Verify API hops with no HTTP errors`,
      explanation:
        scenario.capturedIdToken || scenario.capturedSamlResponse
          ? "Extracted live auth artifacts ready for cryptographic inspection in Token X-Ray."
          : "No HTTP 4xx/5xx error was detected in the filtered Verify timeline.",
      whyItMatters:
        "If the customer still hit an app-side issue, inspect individual hop responses or diff against live app config.",
    });
  }

  return {
    filename,
    totalEntries: entries.length,
    filteredNoiseCount,
    hops,
    traceSteps,
    scenario,
    diagnostics,
  };
}

export function compareHarAgainstLiveApp(
  scenario: HarExtractedScenario,
  liveApp: VerifyApplicationSummary
): HarLiveConfigDiffItem[] {
  const items: HarLiveConfigDiffItem[] = [];

  if (scenario.protocol === "oidc") {
    if (scenario.clientId) {
      const match = liveApp.clientId === scenario.clientId;
      items.push({
        id: "diff-client-id",
        field: "Client ID",
        severity: match ? "match" : "mismatch",
        harValue: scenario.clientId,
        liveValue: liveApp.clientId || "(none)",
        note: match
          ? "Exact match with selected Verify application."
          : "HAR used a different client_id than this Verify application.",
      });
    }

    if (scenario.redirectUri) {
      const registered = liveApp.redirectUris ?? [];
      const exactMatch = registered.includes(scenario.redirectUri);
      const trailingSlashVariant = registered.find(
        (u) => u.replace(/\/+$/, "") === scenario.redirectUri?.replace(/\/+$/, "")
      );
      items.push({
        id: "diff-redirect-uri",
        field: "Redirect URI",
        severity: exactMatch ? "match" : "mismatch",
        harValue: scenario.redirectUri,
        liveValue: registered.length > 0 ? registered.join(", ") : "(none registered)",
        note: exactMatch
          ? "Exact byte-for-byte match in registered Redirect URIs."
          : trailingSlashVariant
            ? `Trailing slash mismatch! Verify has "${trailingSlashVariant}" while HAR sent "${scenario.redirectUri}".`
            : "HAR redirect_uri is NOT registered on this Verify application.",
      });
    }

    const pkceMismatch = Boolean(liveApp.requirePkce) && !scenario.hasPkce;
    items.push({
      id: "diff-pkce",
      field: "PKCE enforcement",
      severity: pkceMismatch ? "mismatch" : "match",
      harValue: scenario.hasPkce
        ? `Sent (${scenario.codeChallengeMethod ?? "S256"})`
        : "Not sent",
      liveValue: liveApp.requirePkce ? "Required (true)" : "Optional (false)",
      note: pkceMismatch
        ? "Verify requires PKCE on this app, but the HAR /authorize request omitted code_challenge."
        : "PKCE configuration aligns between HAR and Verify app.",
    });

    items.push({
      id: "diff-entitlements",
      field: "Entitlement policy",
      severity:
        scenario.entitlementDenied || liveApp.entitlementType !== "default_entitlement_all"
          ? "warning"
          : "match",
      harValue: scenario.entitlementDenied ? "Access denied in HAR" : "No denial captured",
      liveValue:
        liveApp.entitlementType === "default_entitlement_all"
          ? "All users & groups"
          : "Assigned users/groups only",
      note:
        liveApp.entitlementType !== "default_entitlement_all"
          ? "App restricts access to explicitly assigned users/groups. Confirm the failing user is entitled."
          : "All Cloud Directory users are entitled.",
    });
  } else if (scenario.protocol === "saml") {
    if (scenario.samlAcsUrl) {
      const match = liveApp.acsUrl === scenario.samlAcsUrl;
      items.push({
        id: "diff-acs",
        field: "SAML ACS URL",
        severity: match ? "match" : "mismatch",
        harValue: scenario.samlAcsUrl,
        liveValue: liveApp.acsUrl || "(none)",
        note: match
          ? "ACS URL matches registered Verify SAML app."
          : "HAR posted SAMLResponse to a different ACS URL than configured on this app.",
      });
    }
  }

  return items;
}

/**
 * Generates a sanitized, runnable cURL command for any captured Verify API hop.
 */
export function buildHopSanitizedCurl(hop: HarAuthHop): string {
  const lines: string[] = [`curl -i -X ${hop.method} "${hop.url}"`];
  lines.push(`  -H "Accept: application/json"`);
  if ("authorization" in hop.requestHeaders) {
    lines.push(`  -H "Authorization: Bearer $VERIFY_TOKEN"`);
  }
  const ct = hop.requestHeaders["content-type"];
  if (ct) {
    lines.push(`  -H "Content-Type: ${ct}"`);
  }
  if (hop.requestBodyPreview && hop.method !== "GET" && hop.method !== "HEAD") {
    const escaped = hop.requestBodyPreview.replace(/'/g, `'\\''`);
    lines.push(`  -d '${escaped}'`);
  }
  return lines.join(" \\\n");
}

/**
 * Generates a copy-pasteable Markdown triage brief for Jira, Slack, or IBM Support escalation.
 */
export function buildIncidentBriefMarkdown(
  report: HarAutopsyReport,
  correlatedServerEvents?: Array<{
    confidence: string;
    reasons: string[];
    event: {
      id: string;
      timestampIso: string;
      type: string;
      subtype?: string;
      result: string;
      username?: string;
      cause?: string;
      correlationId?: string;
      ip?: string;
      location?: string;
    };
  }>
): string {
  const failingHops = report.hops.filter((h) => h.isError);
  const domains = report.scenario.domainsObserved
    .map((d) => VERIFY_DOMAIN_LABELS[d])
    .join(", ");

  const lines: string[] = [
    `## IBM Security Verify HAR Autopsy Brief`,
    `- **HAR File:** \`${report.filename}\``,
    `- **Verify Host:** \`${report.scenario.verifyHost ?? "unknown"}\``,
    `- **Domains Observed:** ${domains || "None"}`,
    `- **Requests Analyzed:** ${report.totalEntries} total → ${report.hops.length} Verify hops (${report.filteredNoiseCount} static assets filtered${report.scenario.collapsedPollsCount ? `, ${report.scenario.collapsedPollsCount} polls collapsed` : ""})`,
  ];

  if (report.scenario.clientId) {
    lines.push(`- **Client ID:** \`${report.scenario.clientId}\``);
  }
  if (report.scenario.redirectUri) {
    lines.push(`- **Redirect URI:** \`${report.scenario.redirectUri}\``);
  }

  lines.push("", "### Key Findings");
  for (const d of report.diagnostics) {
    lines.push(
      `- **[${d.severity.toUpperCase()}] ${d.title}:** ${d.explanation}${d.fix ? ` *Fix:* ${d.fix}` : ""}`
    );
  }

  if (failingHops.length > 0) {
    lines.push("", "### Failing Hops");
    for (const h of failingHops) {
      lines.push(
        `- **Hop #${h.index}** \`${h.method} ${h.path}\` → HTTP **${h.status}** (${h.durationMs} ms)${h.verifyMessageId ? ` · \`${h.verifyMessageId}\`` : ""}${h.correlationId ? ` · Correlation ID: \`${h.correlationId}\`` : ""}`
      );
    }
  }

  if (correlatedServerEvents && correlatedServerEvents.length > 0) {
    const matched = correlatedServerEvents.filter((c) => c.confidence !== "context").slice(0, 6);
    if (matched.length > 0) {
      lines.push("", "### Correlated IBM Verify Server Audit Events (`/v1.0/events`)");
      for (const c of matched) {
        const e = c.event;
        lines.push(
          `- **[${c.confidence.toUpperCase()}]** \`${e.type}${e.subtype ? `/${e.subtype}` : ""}\` (${e.result}) at \`${e.timestampIso}\` · Event ID: \`${e.id}\`${e.username ? ` · User: \`${e.username}\`` : ""}${e.location ? ` · ${e.location}` : ""}${e.cause ? ` — ${e.cause}` : ""}`
        );
      }
    }
  }

  if (report.scenario.correlationIds.length > 0) {
    lines.push("", "### Correlation IDs (for IBM Support Escalation)");
    for (const c of report.scenario.correlationIds) {
      lines.push(`- Hop #${c.hopIndex} (\`${c.endpoint}\`, HTTP ${c.status}): \`${c.id}\``);
    }
  }

  return lines.join("\n");
}

/**
 * Strips all sensitive cookies, authorization headers, secrets, passwords, OTPs,
 * FIDO2 payloads, and tokens from a HAR JSON object so engineers can share it safely.
 */
export function sanitizeHarDocument(har: HarDocument): HarDocument {
  const clone = JSON.parse(JSON.stringify(har)) as HarDocument;

  for (const entry of clone.log?.entries ?? []) {
    if (entry.request?.headers) {
      entry.request.headers = entry.request.headers.map((h) =>
        SENSITIVE_HEADER_RE.test(h.name)
          ? { ...h, value: "[REDACTED_BY_VERIFY_STUDIO]" }
          : h
      );
    }
    if (entry.response?.headers) {
      entry.response.headers = entry.response.headers.map((h) =>
        SENSITIVE_HEADER_RE.test(h.name)
          ? { ...h, value: "[REDACTED_BY_VERIFY_STUDIO]" }
          : h
      );
    }
    if (entry.request?.postData?.params) {
      entry.request.postData.params = entry.request.postData.params.map((p) =>
        SENSITIVE_PARAM_RE.test(p.name)
          ? { ...p, value: "[REDACTED_BY_VERIFY_STUDIO]" }
          : p
      );
    }
    if (entry.request?.postData?.text) {
      entry.request.postData.text = entry.request.postData.text
        .replace(
          /(password|client_secret|code_verifier|SAMLResponse|otp|totp|passcode)=([^&\s"]+)/gi,
          "$1=[REDACTED_BY_VERIFY_STUDIO]"
        )
        .replace(
          /"(password|client_secret|clientSecret|otp|totp|pin|clientDataJSON|authenticatorData|signature)"\s*:\s*"[^"]+"/gi,
          '"$1": "[REDACTED_BY_VERIFY_STUDIO]"'
        );
    }
    if (entry.response?.content?.text) {
      entry.response.content.text = entry.response.content.text.replace(
        /"(id_token|access_token|refresh_token|client_secret|clientSecret|secret)"\s*:\s*"[^"]+"/gi,
        '"$1": "[REDACTED_BY_VERIFY_STUDIO]"'
      );
    }
  }

  return clone;
}
