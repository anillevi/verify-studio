/** Entry classification: which requests matter, which Verify domain, and error fields. */
import type { HarAuthHop, HarEntry, HarNameValue, VerifyApiDomain } from "@/lib/har/types";

export const STATIC_EXT_RE =
  /\.(js|mjs|cjs|css|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|otf|mp4|webm|pdf)(\?|$)/i;

export const VERIFY_HOST_RE =
  /(verify\.ibm\.com|verify\.ibmcloudsecurity\.com|ice\.ibmcloud\.com)/i;

export const AUTH_PATH_RE =
  /(\/authorize|\/token|\/userinfo|\/introspect|\/revoke|\/logout|openid-configuration|\/jwks|\/saml\/|\/acs\b|\/authsvc|\/mtfim\/|\/v2\.0\/factors|\/v1\.0\/authnmethods|\/v1\.0\/authenticators|\/v1\.0\/usc|\/v2\.0\/Users|\/v2\.0\/Groups|\/v2\.0\/Me|\/v1\.0\/attributes|\/v1\.0\/applications|\/v2\.0\/applications|\/appaccess\/|\/v1\.0\/apiclients|\/v1\.0\/policy|\/v1\.0\/flows|\/v1\.0\/adaptive|\/v1\.0\/branding|\/v1\.0\/privacy|\/callback|\/accessdenied|\/ui\/error)/i;

export const SENSITIVE_HEADER_RE =
  /^(cookie|set-cookie|authorization|x-csrf-token|x-xsrf-token|proxy-authorization)$/i;

export const SENSITIVE_PARAM_RE =
  /(password|passwd|client_secret|code_verifier|id_token|access_token|refresh_token|samlresponse|assertion|otp|totp|pin|passcode|clientdatajson|authenticatordata)/i;

export const CORRELATION_HEADERS = [
  "corrid",
  "x-correlation-id",
  "x-request-id",
  "x-global-transaction-id",
  "transactionid",
  "x-vcap-request-id",
];

export function getHeaderMap(headers?: HarNameValue[]): Record<string, string> {
  const map: Record<string, string> = {};
  if (!headers) return map;
  for (const h of headers) {
    if (!h?.name) continue;
    const key = h.name.toLowerCase();
    map[key] = map[key] ? `${map[key]}; ${h.value}` : h.value;
  }
  return map;
}

export function parseEntryParams(entry: HarEntry): Record<string, string> {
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

export function isVerifyHost(host: string, activeTenantHost?: string): boolean {
  if (VERIFY_HOST_RE.test(host)) return true;
  if (activeTenantHost && host.toLowerCase() === activeTenantHost.toLowerCase()) return true;
  return false;
}

export function isVerifyRelevantEntry(entry: HarEntry, activeTenantHost?: string): boolean {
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

export function inferDomainAndCategory(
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

export function inferMissingEntitlementHint(path: string, method: string): string {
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

export function extractCorrelationId(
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

export function extractVerifyErrorFields(responseText: string): {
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

export function isPollingPendingHop(hop: HarAuthHop): boolean {
  if (hop.method !== "GET" || hop.isError) return false;
  if (!/verifications|qrlogin|poll|status/i.test(hop.path)) return false;
  if (!hop.responsePreview) return true;
  return /PENDING|INITIATED|IN_PROGRESS/i.test(hop.responsePreview);
}
