/**
 * Verify Studio's MCP tool catalogue (Phase 6.2, MCP 2025-11-25). Pure data, shared by
 * the server and the MCP page. Every tool is read-only. Annotations are hints that
 * clients must treat as untrusted (spec: server/tools); the real limits are enforced
 * on the server by src/lib/server/mcp/policy.ts.
 *
 * `entitlements` are what the tenant's API client needs for the tool to work, quoted
 * from IBM's API reference ("Entitlements required: ..."). Any one entitlement in a
 * group is enough.
 */

export type JsonSchema = {
  type: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
};

export interface EntitlementNeed {
  api: string;
  anyOf: string[];
  doc: string;
  /** Without it the tool still answers, with that part skipped. */
  optional?: boolean;
}

export interface McpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema & { type: "object" };
  outputSchema: JsonSchema & { type: "object" };
  annotations: { readOnlyHint: true; destructiveHint: false; idempotentHint: true; openWorldHint: false };
  /** Calls a tenant, so it's subject to the tenant's MCP permissions. */
  tenantScoped: "always" | "optional" | "never";
  /** The result can include personal data (usernames, token claims). */
  personalData: boolean;
  entitlements: EntitlementNeed[];
}

const REF = "https://docs.verify.ibm.com/verify/reference";
const ANN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const TENANT: JsonSchema = {
  type: "string",
  minLength: 1,
  description: "Tenant ID from verify_list_tenants, or '__demo__' for the practice tenant.",
};
const obj = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema & { type: "object" } => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
});
const out = (properties: Record<string, JsonSchema>, required: string[]): JsonSchema & { type: "object" } => ({
  type: "object",
  properties,
  required,
});
const list: JsonSchema = { type: "array" };

export const MCP_TOOLS: McpTool[] = [
  {
    name: "verify_list_tenants",
    title: "List tenants the agent may use",
    description:
      "List the IBM Verify tenants this MCP client is allowed to use (label, environment, URL), plus the practice tenant '__demo__'. Tenants the admin hasn't enabled for MCP are counted but not shown. Never returns secrets.",
    inputSchema: obj({}),
    outputSchema: out({ tenants: list, hiddenCount: { type: "integer" }, demoTenantId: { type: "string" } }, ["tenants", "hiddenCount", "demoTenantId"]),
    annotations: ANN,
    tenantScoped: "never",
    personalData: false,
    entitlements: [],
  },
  {
    name: "verify_list_applications",
    title: "List applications",
    description:
      "List OIDC and SAML applications on a tenant with client IDs, redirect URIs, grant types and PKCE. Read-only, but IBM requires the manageAppAccessAdmin entitlement to read an application.",
    inputSchema: obj({ tenantId: TENANT, limit: { type: "integer", minimum: 1, maximum: 30, default: 20, description: "Applications to return (1-30, default 20)." } }, ["tenantId"]),
    outputSchema: out({ isDemo: { type: "boolean" }, applications: list }, ["isDemo", "applications"]),
    annotations: ANN,
    tenantScoped: "always",
    personalData: false,
    entitlements: [{ api: "GET /v1.0/applications/{applicationId}", anyOf: ["manageAppAccessAdmin"], doc: `${REF}/getapplication` }],
  },
  {
    name: "verify_list_attributes",
    title: "List directory attributes",
    description: "List the tenant's attributes (GET /v1.0/attributes) for claim mapping and SCIM troubleshooting.",
    inputSchema: obj({ tenantId: TENANT }, ["tenantId"]),
    outputSchema: out({ isDemo: { type: "boolean" }, count: { type: "integer" }, attributes: list }, ["isDemo", "count", "attributes"]),
    annotations: ANN,
    tenantScoped: "always",
    personalData: false,
    entitlements: [{ api: "GET /v1.0/attributes", anyOf: ["readAttributes", "manageAttributes"], doc: `${REF}/getattributes` }],
  },
  {
    name: "verify_query_audit_events",
    title: "Query audit events",
    description:
      "Query recent audit events (GET /v1.0/events) to diagnose sign-in, MFA, SSO or API failures. Results include usernames.",
    inputSchema: obj(
      {
        tenantId: TENANT,
        hoursBack: { type: "integer", minimum: 1, maximum: 168, default: 24, description: "Lookback window in hours (1-168, default 24)." },
        size: { type: "integer", minimum: 1, maximum: 100, default: 25, description: "Events to return (1-100, default 25)." },
        eventType: { type: "string", maxLength: 64, description: "Optional event_type filter, e.g. authentication, sso, management." },
      },
      ["tenantId"]
    ),
    outputSchema: out({ isDemo: { type: "boolean" }, count: { type: "integer" }, events: list }, ["isDemo", "count", "events"]),
    annotations: ANN,
    tenantScoped: "always",
    personalData: true,
    entitlements: [{ api: "GET /v1.0/events", anyOf: ["readReports", "manageReports"], doc: `${REF}/getallevents` }],
  },
  {
    name: "verify_run_posture_audit",
    title: "Run the posture audit",
    description:
      "Run Verify Studio's read-only posture and non-human identity audit: over-privileged API clients, legacy OAuth grants, missing PKCE, sign-in failure spikes. Parts it can't read are listed under notChecked.",
    inputSchema: obj({ tenantId: TENANT }, ["tenantId"]),
    outputSchema: out({ score: { type: "number" }, grade: { type: "string" }, topFindings: list, notChecked: list }, ["score", "grade", "topFindings", "notChecked"]),
    annotations: ANN,
    tenantScoped: "always",
    personalData: false,
    entitlements: [
      { api: "GET /v1.0/apiclients", anyOf: ["readAPIClients", "manageAPIClients"], doc: `${REF}/getapiclients`, optional: true },
      { api: "GET /v1.0/applications/{applicationId}", anyOf: ["manageAppAccessAdmin"], doc: `${REF}/getapplication`, optional: true },
      { api: "GET /v5.0/policyvault/accesspolicy", anyOf: ["readAccessPolicies", "manageAccessPolicies"], doc: `${REF}/listaccesspolicies`, optional: true },
      { api: "GET /v1.0/events", anyOf: ["readReports", "manageReports"], doc: `${REF}/getallevents`, optional: true },
    ],
  },
  {
    name: "verify_get_oidc_discovery",
    title: "Get OIDC discovery",
    description: "Fetch the tenant's public OpenID Connect discovery document (/oauth2/.well-known/openid-configuration, or the legacy endpoint).",
    inputSchema: obj({ tenantId: TENANT }, ["tenantId"]),
    outputSchema: out({ discoveryEndpoint: { type: "string" }, discovery: { type: "object" } }, ["discovery"]),
    annotations: ANN,
    tenantScoped: "always",
    personalData: false,
    entitlements: [],
  },
  {
    name: "verify_inspect_token",
    title: "Inspect a token or SAML assertion",
    description:
      "Decode and diagnose a JWT, opaque token or SAML 2.0 assertion. With a tenantId, the signature is checked against the tenant's public keys. The token isn't stored or logged.",
    inputSchema: obj(
      {
        token: { type: "string", minLength: 1, maxLength: 200_000, description: "JWT, opaque token, or base64/XML SAML assertion." },
        tenantId: { ...TENANT, description: "Optional tenant ID (or '__demo__') to check the signature." },
      },
      ["token"]
    ),
    outputSchema: out({}, []),
    annotations: ANN,
    tenantScoped: "optional",
    personalData: true,
    entitlements: [],
  },
];

export const MCP_TOOL_NAMES = MCP_TOOLS.map((t) => t.name);

export function findMcpTool(name: string): McpTool | undefined {
  return MCP_TOOLS.find((t) => t.name === name);
}

/** MCP 2025-11-25 tool-name guidance: 1-128 chars of A-Z a-z 0-9 _ - . */
export function isGoodToolName(name: string): boolean {
  return /^[A-Za-z0-9_.-]{1,128}$/.test(name);
}
