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
  /**
   * Entitlement identifiers as named in the Verify docs (e.g. readAccessPolicies).
   * Any ONE of them is enough ("anyOf"), matching how the docs phrase it.
   */
  entitlements: string[];
  /** True when `entitlements` was copied from the doc page (empty = not yet known). */
  entitlementsVerified?: boolean;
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
    entitlementsVerified: true,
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
    summary: "List the tenant's built-in attribute functions (13 on a live tenant: uppercase, sha256, …). Custom expressions live on each attribute.",
    entitlementsVerified: true,
    entitlements: ["readAttributes", "manageAttributes"],
    docUrl: `${DOCS}/getallattributefunctions`,
    status: "verified",
    verifiedAt: "2026-12-17",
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
    entitlementsVerified: true,
    entitlements: ["readAPIClients", "manageAPIClients"],
    docUrl: `${DOCS}/getapiclients`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  applicationGet: {
    id: "applicationGet",
    method: "GET",
    path: "/v1.0/applications/{applicationId}",
    summary: "Get one application with its provider (OIDC/SAML) settings.",
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin"],
    docUrl: `${DOCS}/getapplication`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  applicationDelete: {
    id: "applicationDelete",
    method: "DELETE",
    path: "/v1.0/applications/{applicationId}",
    summary: "Delete an application.",
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin"],
    docUrl: `${DOCS}/deleteapplication`,
    status: "verified",
    verifiedAt: "2026-05-21",
  },
  themeTemplateUpdate: {
    id: "themeTemplateUpdate",
    method: "PUT",
    path: "/v1.0/branding/themes/{themeId}/{templatePath}",
    summary: "Update a single file in a branding theme (multipart field 'file'; 204). Live immediately.",
    entitlementsVerified: true,
    entitlements: ["manageTemplates"],
    docUrl: `${DOCS}/updatethemetemplate`,
    status: "verified",
    verifiedAt: "2026-12-17",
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
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin"],
    docUrl: `${DOCS}/createapplication`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  applicationUpdate: {
    id: "applicationUpdate",
    method: "PUT",
    path: "/v1.0/applications/{applicationId}",
    summary: "Replace an application's configuration (same body as create).",
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin"],
    docUrl: `${DOCS}/updateapplication`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  applicationEntitlementsUpdate: {
    id: "applicationEntitlementsUpdate",
    method: "POST",
    path: "/v1.0/owner/applications/{applicationId}/entitlements",
    summary: "Change who may sign in to an application (birthright access, or user/group additions and deletions).",
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin", "manageAppAccessOwner"],
    docUrl: `${DOCS}/updateentitlements`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  applicationEntitlementsGet: {
    id: "applicationEntitlementsGet",
    method: "GET",
    path: "/v1.0/owner/applications/{applicationId}/entitlements",
    summary: "List who is entitled to sign in to an application.",
    entitlementsVerified: true,
    entitlements: ["manageAppAccessAdmin", "manageAppAccessOwner"],
    docUrl: `${DOCS}/getentitlements`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  attributesList: {
    id: "attributesList",
    method: "GET",
    path: "/v1.0/attributes",
    summary: "List attributes. Each one carries its function (function.custom or function.name), datatype and sourceType.",
    entitlementsVerified: true,
    entitlements: ["readAttributes", "manageAttributes"],
    docUrl: `${DOCS}/getallattributes`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  attributeDetails: {
    id: "attributeDetails",
    method: "GET",
    path: "/v1.0/attributes/{attrId}",
    summary: "One attribute.",
    entitlementsVerified: true,
    entitlements: ["readAttributes", "manageAttributes"],
    docUrl: `${DOCS}/getattribute_0`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  attributeUpdate: {
    id: "attributeUpdate",
    method: "PUT",
    path: "/v1.0/attributes/{attrId}",
    summary: "Replace an attribute (datatype, name and sourceType are required). Studio writes it on the practice tenant only.",
    entitlementsVerified: true,
    entitlements: ["manageAttributes"],
    docUrl: `${DOCS}/updateattribute`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  attributePreview: {
    id: "attributePreview",
    method: "POST",
    path: "/v1.0/attributequery/preview",
    summary: "Compute an attribute (with its function) for a user and return the value or error. Stores nothing. Marked deprecated by IBM.",
    entitlementsVerified: true,
    entitlements: ["manageAttributes"],
    docUrl: `${DOCS}/preview`,
    status: "verified",
    verifiedAt: "2026-12-17",
    notes: "Body: {uid? | user?, idsuser?, attribute: {name, sourceType, datatype, value?, function: {custom} | {name}}}.",
  },
  scimUsers: {
    id: "scimUsers",
    method: "GET",
    path: "/v2.0/Users",
    summary: "SCIM 2.0 user search.",
    entitlementsVerified: true,
    entitlements: ["readUserGroups", "manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "readUsers", "readUsersGroupMembership", "readUsersStandardGroupMembership", "manageUsers", "manageUsersInStandardGroups"],
    docUrl: `${DOCS}/getusers`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  scimGroups: {
    id: "scimGroups",
    method: "GET",
    path: "/v2.0/Groups",
    summary: "SCIM 2.0 group search.",
    entitlementsVerified: true,
    entitlements: ["readUserGroups", "manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "readGroups", "readStandardGroups", "readGroupMembers", "readStandardGroupMembers", "manageGroups", "manageStandardGroups", "manageGroupMembers", "manageStandardGroupMembers"],
    docUrl: `${DOCS}/getgroups`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  themesList: {
    id: "themesList",
    method: "GET",
    path: "/v1.0/branding/themes",
    summary: "List branding theme registrations (pagination, searchBy, sortBy).",
    entitlementsVerified: true,
    entitlements: ["readTemplates", "manageTemplates"],
    docUrl: `${DOCS}/getthemeregistrations_0`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  themeDownload: {
    id: "themeDownload",
    method: "GET",
    path: "/v1.0/branding/themes/{themeId}",
    summary: "Download a theme as a zip (customized_only=true for changed files; themeId master is IBM's original).",
    entitlementsVerified: true,
    entitlements: ["readTemplates", "manageTemplates"],
    docUrl: `${DOCS}/downloadthemetemplates`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  themeTemplateGet: {
    id: "themeTemplateGet",
    method: "GET",
    path: "/v1.0/branding/themes/{themeId}/{templatePath}",
    summary: "Read one file of a theme.",
    entitlementsVerified: true,
    entitlements: ["readTemplates", "manageTemplates"],
    docUrl: `${DOCS}/gettemplate_0`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  flowsList: {
    id: "flowsList",
    method: "GET",
    path: "/v1.0/config/models",
    summary: "List Flow designer models (filter by status=draft|published or tag).",
    entitlementsVerified: true,
    entitlements: ["readFlows", "manageFlows"],
    docUrl: `${DOCS}/get_v1-0-config-models`,
    status: "verified",
    verifiedAt: "2026-12-17",
    notes: "A tenant without the Flow designer feature answers 403 CSIBZ0098E 'not subscribed to this feature'.",
  },
  flowDetails: {
    id: "flowDetails",
    method: "GET",
    path: "/v1.0/config/models/{reference}",
    summary: "One model; includeModelData=true adds the task list, showErrors=true adds publish validation errors.",
    entitlementsVerified: true,
    entitlements: ["readFlows", "manageFlows"],
    docUrl: `${DOCS}/get_v1-0-config-models-reference`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  flowExport: {
    id: "flowExport",
    method: "GET",
    path: "/v1.0/config/models/{reference}/export",
    summary: "Download the model as the JSON file the Flow designer imports.",
    entitlementsVerified: true,
    entitlements: ["manageFlows"],
    docUrl: `${DOCS}/get_v1-0-config-models-reference-export`,
    status: "verified",
    verifiedAt: "2026-12-17",
    notes: "Needs manageFlows even though it only reads.",
  },
  flowUpdate: {
    id: "flowUpdate",
    method: "PUT",
    path: "/v1.0/config/models/{reference}",
    summary: "Replace a model (multipart/form-data; the 'model' field is the JSON file). Saves a draft.",
    entitlementsVerified: true,
    entitlements: ["manageFlows"],
    docUrl: `${DOCS}/put_v1-0-config-models-reference`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  flowPublish: {
    id: "flowPublish",
    method: "POST",
    path: "/v1.0/config/models/{reference}/publish",
    summary: "Publish a model so it can run. Fails until every validation error is fixed.",
    entitlementsVerified: true,
    entitlements: ["manageFlows"],
    docUrl: `${DOCS}/post_v1-0-config-models-reference-publish`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  flowTasks: {
    id: "flowTasks",
    method: "GET",
    path: "/v1.0/config/models/tasks",
    summary: "Task types the tenant offers, with their inputs and outputs.",
    entitlementsVerified: true,
    entitlements: ["readFlows", "manageFlows"],
    docUrl: `${DOCS}/get_v1-0-config-models-tasks`,
    status: "verified",
    verifiedAt: "2026-12-17",
  },
  fido2RelyingParties: {
    id: "fido2RelyingParties",
    method: "GET",
    path: "/config/v2.0/factors/fido2/relyingparties",
    summary: "List FIDO2 relying-party configurations.",
    entitlementsVerified: true,
    entitlements: ["readMFAMethods", "manageMFAMethods"],
    docUrl: `${DOCS}/list_4`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  apiClientCreate: {
    id: "apiClientCreate",
    method: "POST",
    path: "/v1.0/apiclients",
    summary: "Create an API client. Required body fields: clientName, enabled, entitlements. Omit clientSecret to have one generated.",
    entitlementsVerified: true,
    entitlements: ["manageAPIClients"],
    docUrl: `${DOCS}/createapiclient`,
    status: "verified",
    verifiedAt: "2026-12-15",
    notes: "ipFilterOp is 'allow' or 'deny' with an ipFilters list; null (the default) disables IP filtering.",
  },
  apiClientUpdate: {
    id: "apiClientUpdate",
    method: "PUT",
    path: "/v1.0/apiclients/{clientId}",
    summary: "Replace an API client's configuration, including its entitlements (204 on success).",
    entitlementsVerified: true,
    entitlements: ["manageAPIClients"],
    docUrl: `${DOCS}/updateapiclient`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  apiClientGet: {
    id: "apiClientGet",
    method: "GET",
    path: "/v1.0/apiclients/{clientId}",
    summary: "Read one API client, including its client secret (privileged; read once after create).",
    entitlementsVerified: true,
    entitlements: ["manageAPIClients"],
    docUrl: `${DOCS}/getapiclient`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  apiClientDelete: {
    id: "apiClientDelete",
    method: "DELETE",
    path: "/v1.0/apiclients/{clientId}",
    summary: "Delete an API client (204, also when it doesn't exist).",
    entitlementsVerified: true,
    entitlements: ["manageAPIClients"],
    docUrl: `${DOCS}/deleteapiclient`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  scimUserPatch: {
    id: "scimUserPatch",
    method: "PATCH",
    path: "/v2.0/Users/{id}",
    summary: "SCIM PATCH a user (e.g. unlock an account or change attributes).",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "updateAnyUser", "manageUsers", "manageUsersInStandardGroups"],
    docUrl: `${DOCS}/patchuser`,
    status: "verified",
    verifiedAt: "2026-12-15",
  },
  scimUserCreate: {
    id: "scimUserCreate",
    method: "POST",
    path: "/v2.0/Users",
    summary: "Create a Cloud Directory user (send the IBM notification extension with notifyType NONE to skip email).",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "manageUsers", "manageUsersInStandardGroups"],
    docUrl: `${DOCS}/createuser`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  scimUserDelete: {
    id: "scimUserDelete",
    method: "DELETE",
    path: "/v2.0/Users/{id}",
    summary: "Delete a Cloud Directory user.",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "manageUsers", "manageUsersInStandardGroups"],
    docUrl: `${DOCS}/deleteuser_0`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  scimGroupCreate: {
    id: "scimGroupCreate",
    method: "POST",
    path: "/v2.0/Groups",
    summary: "Create a group.",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "manageGroups", "manageStandardGroups", "manageGroupMembers", "manageStandardGroupMembers"],
    docUrl: `${DOCS}/creategroup`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  scimGroupPatch: {
    id: "scimGroupPatch",
    method: "PATCH",
    path: "/v2.0/Groups/{id}",
    summary: "Change a group's attributes or members.",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "manageGroups", "manageStandardGroups", "manageGroupMembers", "manageStandardGroupMembers"],
    docUrl: `${DOCS}/patchgroup`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  attributeCreate: {
    id: "attributeCreate",
    method: "POST",
    path: "/v1.0/attributes",
    summary: "Create a custom attribute.",
    entitlementsVerified: true,
    entitlements: ["manageAttributes"],
    docUrl: `${DOCS}/createattribute`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  attributeDelete: {
    id: "attributeDelete",
    method: "DELETE",
    path: "/v1.0/attributes/{attrId}",
    summary: "Delete a custom attribute.",
    entitlementsVerified: true,
    entitlements: ["manageAttributes"],
    docUrl: `${DOCS}/deleteattribute`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  themeRegister: {
    id: "themeRegister",
    method: "POST",
    path: "/v1.0/branding/themes",
    summary: "Register a theme from a .zip of templates (multipart: configuration, files).",
    entitlementsVerified: true,
    entitlements: ["manageTemplates"],
    docUrl: `${DOCS}/registerthemetemplates`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  themeDelete: {
    id: "themeDelete",
    method: "DELETE",
    path: "/v1.0/branding/themes/{themeId}",
    summary: "Delete a theme registration and its template files.",
    entitlementsVerified: true,
    entitlements: ["manageTemplates"],
    docUrl: `${DOCS}/deregistertheme`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  accessPolicyGet: {
    id: "accessPolicyGet",
    method: "GET",
    path: "/v5.0/policyvault/accesspolicy/{policyId}",
    summary: "Get one access policy.",
    entitlementsVerified: true,
    entitlements: ["readAccessPolicies", "manageAccessPolicies"],
    docUrl: `${DOCS}/getaccesspolicy`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  accessPolicyCreate: {
    id: "accessPolicyCreate",
    method: "POST",
    path: "/v5.0/policyvault/accesspolicy",
    summary: "Create an access policy.",
    entitlementsVerified: true,
    entitlements: ["manageAccessPolicies"],
    docUrl: `${DOCS}/createaccesspolicy`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  accessPolicyUpdate: {
    id: "accessPolicyUpdate",
    method: "PUT",
    path: "/v5.0/policyvault/accesspolicy/{policyId}",
    summary: "Update an access policy (may create a new revision).",
    entitlementsVerified: true,
    entitlements: ["manageAccessPolicies"],
    docUrl: `${DOCS}/updateaccesspolicy`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  accessPolicyDelete: {
    id: "accessPolicyDelete",
    method: "DELETE",
    path: "/v5.0/policyvault/accesspolicy/{policyId}",
    summary: "Delete an access policy and all its revisions.",
    entitlementsVerified: true,
    entitlements: ["manageAccessPolicies"],
    docUrl: `${DOCS}/deleteaccesspolicy`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  scimGroupDelete: {
    id: "scimGroupDelete",
    method: "DELETE",
    path: "/v2.0/Groups/{id}",
    summary: "Delete a group.",
    entitlementsVerified: true,
    entitlements: ["manageUserGroups", "manageAllUserGroups", "manageUserStandardGroups", "manageGroups", "manageStandardGroups", "manageGroupMembers", "manageStandardGroupMembers"],
    docUrl: `${DOCS}/deletegroup`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  totpEnrollAnyUser: {
    id: "totpEnrollAnyUser",
    method: "POST",
    path: "/v2.0/factors/totp",
    summary: "Create a TOTP enrollment for another user (userId in the body).",
    entitlementsVerified: true,
    entitlements: ["manageEnrollMFAMethodAnyUser"],
    docUrl: `${DOCS}/createtotpenrollment_20`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  smsOtpEnrollAnyUser: {
    id: "smsOtpEnrollAnyUser",
    method: "POST",
    path: "/v2.0/factors/smsotp",
    summary: "Create an SMS OTP enrollment for another user (userId in the body).",
    entitlementsVerified: true,
    entitlements: ["manageEnrollMFAMethodAnyUser"],
    docUrl: `${DOCS}/createsmsotpenrollment_20`,
    status: "verified",
    verifiedAt: "2026-12-18",
  },
  emailOtpEnrollAnyUser: {
    id: "emailOtpEnrollAnyUser",
    method: "POST",
    path: "/v2.0/factors/emailotp",
    summary: "Create an email OTP enrollment for another user (userId in the body).",
    entitlementsVerified: true,
    entitlements: ["manageEnrollMFAMethodAnyUser"],
    docUrl: `${DOCS}/createemailotpenrollment_20`,
    status: "verified",
    verifiedAt: "2026-12-18",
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
