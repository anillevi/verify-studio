export type ModuleCategory =
  | "auth-protocols"
  | "directory-ops"
  | "config-governance"
  | "experience-logic";

export type ModuleStatus = "active" | "planned";

export interface StudioModuleDefinition {
  id: string;
  name: string;
  shortName: string;
  href: string;
  category: ModuleCategory;
  status: ModuleStatus;
  iconName:
    | "Wand2"
    | "Radio"
    | "FileSearch"
    | "GitCompareArrows"
    | "ShieldCheck"
    | "Cpu"
    | "Terminal"
    | "LifeBuoy"
    | "Palette"
    | "Fingerprint"
    | "Workflow"
    | "Braces"
    | "Route"
    | "DoorOpen"
    | "UserMinus"
    | "FileLock"
    | "Activity";
  tagline: string;
  complementValue: string;
  verifyApis: string[];
  requiredPermissions: string[];
  verifyAdminPath?: string;
  supportsMultiTenant?: boolean;
  mutatesTenant?: boolean;
  keywords: string[];
}

export const MODULE_CATEGORIES: Record<
  ModuleCategory,
  { label: string; description: string }
> = {
  "auth-protocols": {
    label: "Auth & Protocols",
    description: "App provisioning, OIDC/SAML debugging, and passwordless testing",
  },
  "directory-ops": {
    label: "Directory & Operations",
    description: "High-speed user lookups, session revocation, and helpdesk workflows",
  },
  "config-governance": {
    label: "Config & Governance",
    description: "Cross-tenant diffing, promotion pipelines, and flow linting",
  },
  "experience-logic": {
    label: "Experience & Logic",
    description: "Theme bundles, CELx attribute expressions, and live previews",
  },
};

/**
 * Single source of truth for all Verify Studio tools.
 * Dropping in a new module only requires adding its route under src/app/<route>
 * and flipping status: "active" here — sidebar, Cmd+K, Workbench grid,
 * permission checks, and Safe Mode guardrails automatically wire up.
 */
export const STUDIO_MODULES: StudioModuleDefinition[] = [
  // --- ACTIVE MODULES ---
  {
    id: "app-wizard",
    name: "OIDC / SAML App Onboarding Wizard",
    shortName: "App Wizard",
    href: "/wizard",
    category: "auth-protocols",
    status: "active",
    iconName: "Wand2",
    tagline: "Opinionated 4-step app provisioning with starter kits & entitlement guardrails.",
    complementValue:
      "Eliminates multi-tab Admin Console hunting by combining stack presets, Cloud Directory attribute mapping, live JSON/cURL inspection, and framework starter code generation.",
    verifyApis: ["POST /v1.0/applications", "GET /v1.0/attributes"],
    requiredPermissions: ["Manage applications", "Read attributes"],
    verifyAdminPath: "/ui/admin/applications",
    mutatesTenant: true,
    keywords: ["wizard", "oidc", "saml", "onboard", "create app", "react", "nextjs", "spring", "fastapi", "starter"],
  },
  {
    id: "token-xray",
    name: "Token X-Ray Debugger",
    shortName: "Token X-Ray",
    href: "/xray",
    category: "auth-protocols",
    status: "active",
    iconName: "Radio",
    tagline: "Live OIDC PKCE flow runner, JWKS verifier, SAML inspector & sequence diagram.",
    complementValue:
      "Lets developers test real /authorize → /token → /userinfo flows and diagnose opaque tokens, missing scopes, kid/JWKS trust, and SAML validity windows in seconds.",
    verifyApis: [
      "GET /v1.0/applications",
      "GET /oidc/endpoint/default/.well-known/openid-configuration",
      "GET /oidc/endpoint/default/jwks",
    ],
    requiredPermissions: ["Read applications"],
    verifyAdminPath: "/ui/admin/applications",
    mutatesTenant: false,
    keywords: ["xray", "jwt", "token", "pkce", "jwks", "saml", "decode", "signature", "diagnostics", "sequence"],
  },
  {
    id: "har-autopsy",
    name: "Verify HAR Autopsy & Scenario Replayer",
    shortName: "HAR Autopsy",
    href: "/har",
    category: "auth-protocols",
    status: "active",
    iconName: "FileSearch",
    tagline:
      "Inspect customer HAR files across all Verify SaaS APIs (SSO, MFA, SCIM, Apps, Flows, Branding), redact secrets, and export triage briefs.",
    complementValue:
      "Turns noisy customer HAR files into a domain-filtered Verify API timeline with collapsed MFA/QR polls, CSIA* error & correlation ID extraction, sanitized cURL, live app config diffing, and X-Ray/Wizard replay.",
    verifyApis: [
      "All IBM Verify SaaS APIs (SSO, MFA/FIDO2, SCIM, Apps, Policies/Flows, Branding)",
      "GET /v1.0/events (Server Audit Event Correlator)",
      "Local browser HAR parsing (zero upload)",
    ],
    requiredPermissions: ["Read reports (for server event correlation)", "Read applications (optional)"],
    verifyAdminPath: "/ui/admin/applications",
    mutatesTenant: false,
    keywords: [
      "har",
      "autopsy",
      "customer",
      "debug",
      "replay",
      "sanitize",
      "redact",
      "mfa",
      "scim",
      "flows",
      "correlation",
      "curl",
    ],
  },

  // --- PLANNED SWISS-ARMY KNIFE MODULES (PLATFORM READY) ---
  {
    id: "verify-sync",
    name: "Verify Sync — Multi-Tenant Diff & Promotion",
    shortName: "Verify Sync",
    href: "/sync",
    category: "config-governance",
    status: "active",
    iconName: "GitCompareArrows",
    tagline: "Semantic Dev → Stage → Prod config diffing, drift detection & safe promotion.",
    complementValue:
      "Verify Admin Console operates one tenant at a time. Verify Sync compares apps, attributes, access policies, and API clients across two tenants or GitOps snapshots with dry-run promotion plans.",
    verifyApis: [
      "GET /v1.0/applications",
      "GET /v1.0/attributes",
      "GET /v5.0/policyvault/accesspolicy",
      "GET /v1.0/apiclients",
    ],
    requiredPermissions: ["manageAppAccessAdmin", "readAPIClients (manageAPIClients to apply)", "readAccessPolicies", "Read attributes"],
    verifyAdminPath: "/ui/admin/applications",
    supportsMultiTenant: true,
    mutatesTenant: true,
    keywords: ["sync", "diff", "promote", "drift", "gitops", "snapshot", "plan", "dev", "stage", "prod", "multi-tenant", "compare"],
  },
  {
    id: "posture-auditor",
    name: "Tenant Security Posture & NHI Auditor",
    shortName: "Posture Auditor",
    href: "/posture",
    category: "config-governance",
    status: "active",
    iconName: "ShieldCheck",
    tagline: "Read-only audit of API client blast radius, OAuth 2.1 hygiene, policies & 24h failures.",
    complementValue:
      "Scans your Verify SaaS tenant for over-privileged Non-Human Identities (API clients), deprecated ROPC/Implicit grants, missing PKCE, and auth failure spikes with Admin Console deep links.",
    verifyApis: [
      "GET /v1.0/applications",
      "GET /v1.0/apiclients",
      "GET /v5.0/policyvault/accesspolicy",
      "GET /v1.0/events",
    ],
    requiredPermissions: ["Read applications", "Read API clients", "Read access policies", "Read reports"],
    verifyAdminPath: "/ui/admin/security/api-access",
    mutatesTenant: false,
    keywords: ["posture", "security", "audit", "nhi", "api clients", "pkce", "ropc", "score", "risk"],
  },
  {
    id: "mcp-server",
    name: "Local MCP Server for AI Agents",
    shortName: "MCP Server",
    href: "/mcp",
    category: "config-governance",
    status: "active",
    iconName: "Cpu",
    tagline: "Read-only MCP 2025-11-25 server with per-tenant permissions, an audit and a tool playground.",
    complementValue:
      "Connect Claude, Cursor, Antigravity, or VS Code to your IBM Verify SaaS tenant safely — AI agents can inspect apps, audit events, posture scores, and tokens without ever accessing client secrets.",
    verifyApis: [
      "POST /api/mcp (JSON-RPC 2.0 Streamable HTTP)",
      "stdio bridge (scripts/verify-mcp-stdio.mjs)",
      "7 read-only Verify SaaS MCP tools",
    ],
    requiredPermissions: ["Per tool, read entitlements only: readAttributes, readReports, readAPIClients, readAccessPolicies; manageAppAccessAdmin to read applications (IBM requires it)"],
    verifyAdminPath: "/ui/admin/security/api-access",
    mutatesTenant: false,
    keywords: ["mcp", "ai", "agent", "claude", "cursor", "json-rpc", "stdio", "tools", "server"],
  },
  {
    id: "directory-console",
    name: "Cmd+K Cloud Directory & Session Super-Console",
    shortName: "Directory Console",
    href: "/directory",
    category: "directory-ops",
    status: "active",
    iconName: "Terminal",
    tagline: "Instant keyboard-first user lookup, group membership audit & session revocation.",
    complementValue:
      "Replaces slow multi-click SCIM searching with sub-second Cmd+K user/group inspection, active OAuth grant revocation, and effective app entitlement tracing.",
    verifyApis: [
      "GET /v2.0/Users",
      "GET /v2.0/Groups",
      "GET/DELETE /v1.0/appgrants",
    ],
    requiredPermissions: ["Read users", "Read groups", "Manage user sessions"],
    verifyAdminPath: "/ui/admin/users-and-groups",
    mutatesTenant: true,
    keywords: ["directory", "users", "groups", "scim", "sessions", "revoke", "grants", "search", "cmd+k"],
  },
  {
    id: "mfa-rescue",
    name: "Tier-1 Helpdesk MFA Rescue Kiosk",
    shortName: "MFA Rescue",
    href: "/mfa-rescue",
    category: "directory-ops",
    status: "active",
    iconName: "LifeBuoy",
    tagline: "Focused, zero-clutter helpdesk view for lockout recovery & factor resets.",
    complementValue:
      "Gives Tier-1 support a safe, single-purpose console to verify caller identity, inspect enrolled factors (TOTP/FIDO2/SMS/Verify App), and issue temporary bypasses without exposing full admin controls.",
    verifyApis: [
      "GET /v2.0/factors",
      "POST /v2.0/factors/totp",
      "DELETE /v2.0/factors/{type}/{id}",
    ],
    requiredPermissions: ["Manage authenticators", "Read users"],
    verifyAdminPath: "/ui/admin/security/mfa",
    mutatesTenant: true,
    keywords: ["mfa", "helpdesk", "rescue", "lockout", "totp", "sms", "factors", "support", "kiosk"],
  },
  {
    id: "theme-studio",
    name: "Theme Studio: branding with guard rails",
    shortName: "Theme Studio",
    href: "/themes",
    category: "experience-logic",
    status: "active",
    iconName: "Palette",
    tagline: "Edit one theme file, lint it against IBM's master, check WCAG, preview under a strict CSP.",
    complementValue:
      "The console has no theme editor. Theme Studio follows IBM's documented single-file API, catches broken placeholders, outside scripts and low contrast before they go live, and teaches the branding lifecycle.",
    verifyApis: [
      "GET /v1.0/branding/themes",
      "GET /v1.0/branding/themes/{themeId}",
      "PUT /v1.0/branding/themes/{themeId}/{templatePath}",
    ],
    requiredPermissions: ["readTemplates", "manageTemplates"],
    mutatesTenant: true,
    keywords: ["branding", "theme", "css", "zip", "login page", "templates", "ui", "custom"],
  },
  {
    id: "passkey-sandbox",
    name: "OAuth 2.1 Modern Protocol & Passkey Lab",
    shortName: "OAuth 2.1 & Passkey",
    href: "/passkey",
    category: "auth-protocols",
    status: "active",
    iconName: "Fingerprint",
    tagline: "Interactive DPoP (RFC 9449), PAR (RFC 9126), Token Exchange (RFC 8693) & FIDO2/Passkey lab.",
    complementValue:
      "Probes live tenant OAuth 2.1 & FIDO2 capabilities, mints cryptographically verified ES256 DPoP proofs, constructs PAR & RFC 8693 Token Exchange requests, and decodes WebAuthn authenticatorData flags.",
    verifyApis: [
      "GET /.well-known/openid-configuration (PAR / DPoP / RFC 8693)",
      "GET /v2.0/factors/fido2/relyingparties",
      "POST /oidc/endpoint/default/par & /token",
    ],
    requiredPermissions: ["Read FIDO2 config (optional)", "OIDC Discovery (public)"],
    verifyAdminPath: "/ui/admin/security/fido2",
    mutatesTenant: false,
    keywords: ["passkey", "fido2", "webauthn", "passwordless", "dpop", "par", "token exchange", "oauth 2.1", "rfc9449", "rfc9126", "rfc8693"],
  },
  {
    id: "flow-linter",
    name: "Flow Linter (Flow designer models)",
    shortName: "Flow Linter",
    href: "/flows",
    category: "config-governance",
    status: "active",
    iconName: "Workflow",
    tagline: "Graph view, publish blockers, security rules and version diff for Flow designer models.",
    complementValue:
      "Reads Flow designer models (live or an exported JSON file), draws them as a graph, and checks them against a sourced rule catalogue before you publish: publish blockers, open redirects, secrets in the model, unchecked HTTP calls.",
    verifyApis: ["GET /v1.0/config/models", "GET /v1.0/config/models/{reference}", "PUT/POST …/{reference}(/publish) (practice tenant only)"],
    requiredPermissions: ["readFlows (or manageFlows)"],
    supportsMultiTenant: true,
    mutatesTenant: false,
    keywords: ["flow", "designer", "orchestration", "lint", "diff", "static analysis", "rules"],
  },
  {
    id: "attribute-functions",
    name: "Attribute Function Playground",
    shortName: "Attribute Functions",
    href: "/attribute-functions",
    category: "experience-logic",
    status: "active",
    iconName: "Braces",
    tagline: "Write and test Verify attribute functions, checked against the tenant's own preview.",
    complementValue:
      "Admins write the one-line CEL expressions behind custom attributes and SSO claims, see how the tenant stores the result, and practise on graded exercises and labs before saving anything.",
    verifyApis: ["GET /v1.0/attributes", "GET /v2.0/Users", "POST /v1.0/attributequery/preview"],
    requiredPermissions: ["readAttributes", "manageAttributes (for preview)", "readUsers (optional, test users)"],
    verifyAdminPath: "/ui/admin/directory/attributes",
    mutatesTenant: false,
    keywords: ["celx", "cel", "attributes", "functions", "claims", "expressions", "playground", "mapping", "test"],
  },
  {
    id: "policy-simulator",
    name: "Access Policy Simulator",
    shortName: "Policy Simulator",
    href: "/policies",
    category: "config-governance",
    status: "active",
    iconName: "Route",
    tagline: "What-if evaluation of access policy rules, with a rule-by-rule trace.",
    complementValue:
      "The console shows rules but not what they decide. Simulate admins, employees, contractors and devices against the real rules before publishing, and see which rule decides and why.",
    verifyApis: ["GET /v5.0/policyvault/accesspolicy"],
    requiredPermissions: ["readAccessPolicies (or manageAccessPolicies)"],
    verifyAdminPath: "/ui/admin/security/access-policies",
    mutatesTenant: false,
    keywords: ["access policy", "policy", "mfa", "rules", "simulate", "what-if", "adaptive", "device", "ip", "conditional access"],
  },
  {
    id: "identity-sources",
    name: "Sign-in & Identity Sources",
    shortName: "Identity Sources",
    href: "/identity-sources",
    category: "config-governance",
    status: "active",
    iconName: "DoorOpen",
    tagline: "Every identity source, the sign-in pages they produce, and what each one lets in.",
    complementValue:
      "Identity providers and sign-in options live on two console pages. See both sign-in pages side by side, and spot social sources with open sign-up, readable secrets and admins without a break-glass sign-in.",
    verifyApis: ["GET /v2.0/identitysources", "GET /v1.0/identitysourcetypes", "GET /v1.0/config/firstfactorpolicy"],
    requiredPermissions: ["readIdentitySources (or manageIdentitySources)"],
    mutatesTenant: false,
    keywords: ["identity source", "identity provider", "idp", "sign-in options", "social", "github", "google", "jit", "linking", "realm", "cloud directory", "ibmid", "saml enterprise"],
  },
  {
    id: "lifecycle",
    name: "Lifecycle & Access Reviews",
    shortName: "Lifecycle",
    href: "/lifecycle",
    category: "config-governance",
    status: "active",
    iconName: "UserMinus",
    tagline: "What happens to app accounts when people leave, who owns each account, and whether reviews pass by default.",
    complementValue:
      "Lifecycle settings, account sync and campaigns sit on separate tabs per app. Simulate a leaver across every app at once, and spot apps that never remove accounts, accounts with no owner and reviews that approve by default.",
    verifyApis: ["GET /v1.0/applications/{id}", "GET /v1.0/applications/{id}/accounts", "GET /v1.0/applications/{id}/reconciliation/status", "GET /v2.0/campaigns"],
    requiredPermissions: ["manageAppAccessAdmin", "manageAccessCertification (for campaigns)"],
    mutatesTenant: false,
    keywords: ["lifecycle", "provisioning", "deprovisioning", "leaver", "joiner", "mover", "account sync", "reconciliation", "adoption", "orphan", "certification", "campaign", "access review", "recertification", "governance"],
  },
  {
    id: "privacy",
    name: "Data Privacy & Consent",
    shortName: "Privacy",
    href: "/privacy",
    category: "config-governance",
    status: "active",
    iconName: "FileLock",
    tagline: "Purposes, the ordered privacy policy and a data usage approval simulator: see why a user was or wasn't asked.",
    complementValue:
      "The console lists rules and the policy separately. See them in check order, simulate an approval for any purpose, place and answer, and spot catch-all rules placed first, rules that ask for consent but decide Allow, and pre-ticked opt-ins.",
    verifyApis: ["GET /config/v1.0/privacy/purposes", "GET /config/v1.0/privacy/rules", "GET /config/v1.0/privacy/policies/default", "GET /config/v1.0/privacy/consents"],
    requiredPermissions: ["readPurpose", "readPrivacyPolicy", "readPrivacyConsent (for consent counts)"],
    mutatesTenant: false,
    keywords: ["privacy", "consent", "gdpr", "purpose", "data purpose", "privacy rule", "privacy policy", "opt in", "opt out", "transparency", "data usage approval", "dua", "eula", "dpcm"],
  },
  {
    id: "events",
    name: "Events & Reports",
    shortName: "Events",
    href: "/events",
    category: "config-governance",
    status: "active",
    iconName: "Activity",
    tagline: "A guided query builder over the Events API, with every event explained: who did what, and what it means.",
    complementValue:
      "Console reports show one view each. Query any event type, see the exact GET /v1.0/events call, and read management, authentication, SSO and token events in plain words, with tokens and session ids removed.",
    verifyApis: ["GET /v1.0/events"],
    requiredPermissions: ["readReports"],
    mutatesTenant: false,
    keywords: ["events", "audit", "audit trail", "reports", "admin activity", "who changed", "management event", "performedby", "sign-in log", "search_after", "siem"],
  },
];

export function getActiveModules(): StudioModuleDefinition[] {
  return STUDIO_MODULES.filter((m) => m.status === "active");
}

export function getPlannedModules(): StudioModuleDefinition[] {
  return STUDIO_MODULES.filter((m) => m.status === "planned");
}

export function getVerifyAdminUrl(tenantUrl: string, adminPath = "/ui/admin"): string {
  const base = tenantUrl.replace(/\/+$/, "");
  const suffix = adminPath.startsWith("/") ? adminPath : `/${adminPath}`;
  return `${base}${suffix}`;
}
