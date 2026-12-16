/**
 * IBM Verify API manifest — single source of truth for the Verify REST
 * endpoints Verify Studio calls, the entitlement each needs, where the same
 * setting lives in the Admin Console, and the official doc page.
 *
 * `status`:
 *   - "verified"   → path + method checked against docs.verify.ibm.com on `verifiedAt`.
 *   - "unverified" → used by the code but not yet confirmed against the docs.
 *                    Shown with a warning in Guided mode; must be confirmed
 *                    before teaching content relies on it.
 *
 * Tests (src/lib/verify-api/manifest.test.ts) enforce structural rules.
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface VerifyApiEndpoint {
  id: string;
  method: HttpMethod;
  path: string;
  summary: string;
  /** Entitlement identifiers as named in the Verify docs (e.g. readAccessPolicies). */
  entitlements: string[];
  docUrl: string;
  status: "verified" | "unverified";
  verifiedAt?: string;
  /** Deprecation or usage notes worth teaching. */
  notes?: string;
}

const DOCS = "https://docs.verify.ibm.com/verify/reference";

export const VERIFY_API = {
  accessPoliciesList: {
    id: "accessPoliciesList",
    method: "GET",
    path: "/v5.0/policyvault/accesspolicy",
    summary: "List predefined and tenant-specific access policies (search, sort, pagination).",
    entitlements: ["readAccessPolicies", "manageAccessPolicies"],
    docUrl: `${DOCS}/listaccesspolicies`,
    status: "verified",
    verifiedAt: "2026-05-21",
    notes: "Use pagination=count%3D…%26page%3D…%26limit%3D… (HTML-encoded, max 1000).",
  },
  attributeFunctionsList: {
    id: "attributeFunctionsList",
    method: "GET",
    path: "/v1.0/attributefunctions",
    summary: "List attribute functions configured for the tenant.",
    entitlements: [],
    docUrl: `${DOCS}/getallattributefunctions`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  appGrantsList: {
    id: "appGrantsList",
    method: "GET",
    path: "/v1.0/appgrants",
    summary: "List OIDC grants.",
    entitlements: [],
    docUrl: `${DOCS}/readgrants`,
    status: "verified",
    verifiedAt: "2026-05-21",
    notes: "Marked 'Deprecated' in the Verify docs — plan to migrate to the token management APIs.",
  },
  appGrantDelete: {
    id: "appGrantDelete",
    method: "DELETE",
    path: "/v1.0/appgrants/{gid}",
    summary: "Revoke (delete) a single OIDC grant.",
    entitlements: [],
    docUrl: `${DOCS}/deletegrant`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  apiClientsList: {
    id: "apiClientsList",
    method: "GET",
    path: "/v1.0/apiclients",
    summary: "List API clients (pagination= prefix, max limit 1000).",
    entitlements: [],
    docUrl: `${DOCS}/getapiclients`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  applicationDelete: {
    id: "applicationDelete",
    method: "DELETE",
    path: "/v1.0/applications/{applicationId}",
    summary: "Delete an application.",
    entitlements: [],
    docUrl: `${DOCS}/deleteapplication`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  themeTemplateUpdate: {
    id: "themeTemplateUpdate",
    method: "PUT",
    path: "/v1.0/branding/themes/{themeId}/{templatePath}",
    summary: "Update a single file in a branding theme.",
    entitlements: ["manageTemplates"],
    docUrl: `${DOCS}/updatethemetemplate`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  factorsList: {
    id: "factorsList",
    method: "GET",
    path: "/v2.0/factors",
    summary: "Retrieve authentication factor enrollments (pagination=, max 1000, default 200).",
    entitlements: [],
    docUrl: `${DOCS}/authentication-factors-20`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  eventsSearch: {
    id: "eventsSearch",
    method: "GET",
    path: "/v1.0/events",
    summary: "Stream of platform events (user access, app access, admin activity…).",
    entitlements: [],
    docUrl: `${DOCS}/events`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  applicationsList: {
    id: "applicationsList",
    method: "GET",
    path: "/v1.0/applications",
    summary: "List applications.",
    entitlements: [],
    docUrl: `${DOCS}/application-access`,
    status: "unverified",
  },
  applicationCreate: {
    id: "applicationCreate",
    method: "POST",
    path: "/v1.0/applications",
    summary: "Create an OIDC or SAML application.",
    entitlements: [],
    docUrl: `${DOCS}/application-access`,
    status: "unverified",
  },
  attributesList: {
    id: "attributesList",
    method: "GET",
    path: "/v1.0/attributes",
    summary: "List Cloud Directory attributes.",
    entitlements: [],
    docUrl: `${DOCS}/attributes`,
    status: "unverified",
  },
  scimUsers: {
    id: "scimUsers",
    method: "GET",
    path: "/v2.0/Users",
    summary: "SCIM 2.0 user search.",
    entitlements: [],
    docUrl: `${DOCS}/user-self-care-api`,
    status: "unverified",
  },
  scimGroups: {
    id: "scimGroups",
    method: "GET",
    path: "/v2.0/Groups",
    summary: "SCIM 2.0 group search.",
    entitlements: [],
    docUrl: `${DOCS}/user-self-care-api`,
    status: "unverified",
  },
  themesList: {
    id: "themesList",
    method: "GET",
    path: "/v1.0/branding/themes",
    summary: "List branding theme registrations.",
    entitlements: ["manageTemplates"],
    docUrl: `${DOCS}/customization-themes`,
    status: "unverified",
  },
  flowsList: {
    id: "flowsList",
    method: "GET",
    path: "/v1.0/flows",
    summary: "List Flow Designer flows (path not yet confirmed; /v1.0/workflows is tried as a fallback).",
    entitlements: [],
    docUrl: `${DOCS}/createworkflow`,
    status: "unverified",
  },
  fido2RelyingParties: {
    id: "fido2RelyingParties",
    method: "GET",
    path: "/v2.0/factors/fido2/relyingparties",
    summary: "List FIDO2 relying-party configurations.",
    entitlements: [],
    docUrl: `${DOCS}/authentication-factors-20`,
    status: "unverified",
  },
} as const satisfies Record<string, VerifyApiEndpoint>;

export type VerifyApiId = keyof typeof VERIFY_API;

export function getEndpoint(id: VerifyApiId): VerifyApiEndpoint {
  return VERIFY_API[id];
}

/** "GET /v1.0/attributefunctions" — handy for labels and the Cmd+J inspector. */
export function endpointLabel(id: VerifyApiId): string {
  const e = VERIFY_API[id];
  return `${e.method} ${e.path}`;
}

/** Fill {param} placeholders with URL-encoded values. */
export function buildPath(id: VerifyApiId, params: Record<string, string> = {}): string {
  return VERIFY_API[id].path.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = params[k];
    if (v === undefined) throw new Error(`Missing path parameter '${k}' for ${id}`);
    return encodeURIComponent(v);
  });
}

export function listEndpoints(): VerifyApiEndpoint[] {
  return Object.values(VERIFY_API);
}

function pathPattern(path: string): RegExp {
  const escaped = path.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{\w+\\?\}|\{\w+\}/g, "[^/]+");
  return new RegExp(`^${escaped}/?$`);
}

/**
 * Explain a recorded upstream call ("GET /v2.0/Users/abc?x=1", or method + path)
 * by matching it to a manifest entry. Used by the API Activity drawer's
 * "explain this call" panel. Returns undefined when the call isn't in the
 * manifest yet.
 */
export function explainCall(methodOrLabel: string, maybePath?: string): VerifyApiEndpoint | undefined {
  let method = methodOrLabel.trim().toUpperCase();
  let path = maybePath;
  if (!path) {
    const m = methodOrLabel.trim().match(/^([A-Z]+)\s+(\S+)/i);
    if (!m) return undefined;
    method = m[1].toUpperCase();
    path = m[2];
  }
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    return undefined;
  }
  const clean = path.split("?")[0];
  const candidates = listEndpoints().filter((e) => e.method === method && pathPattern(e.path).test(clean));
  // Prefer the most specific (longest literal) path.
  return candidates.sort((a, b) => b.path.length - a.path.length)[0];
}
