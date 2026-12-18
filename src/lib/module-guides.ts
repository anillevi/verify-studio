import { POSTURE_RULES } from "@/lib/posture/rules";
import { POLICIES_GUIDE } from "@/lib/module-guide-policies";
import { IDSOURCES_GUIDE } from "@/lib/module-guide-idsources";
import { LIFECYCLE_GUIDE } from "@/lib/module-guide-lifecycle";
import { PRIVACY_GUIDE } from "@/lib/module-guide-privacy";
import { EVENTS_GUIDE } from "@/lib/module-guide-events";
import { FLOW_RULES } from "@/lib/flows/rules";
import { FUNCTIONS } from "@/lib/attrfn/catalog";
export interface EducationalLink {
  title: string;
  url: string;
  source: string;
  summary: string;
}

export interface ModuleTip {
  title: string;
  detail: string;
}

export interface CheatSheetItem {
  term: string;
  badge?: string;
  summary: string;
  code?: string;
}

export interface ModuleGuideEntry {
  route: string;
  title: string;
  subtitle: string;
  purpose: string;
  howToSteps: string[];
  verifyApis: string[];
  requiredEntitlements: string[];
  tips: ModuleTip[];
  links: EducationalLink[];
  useOidcSamlProtocolRef?: boolean;
  cheatSheet?: {
    tabLabel: string;
    searchPlaceholder: string;
    items: CheatSheetItem[];
  };
}

/** From IBM's function list; one row per function (namespaced ones as ns.name). */
const ATTRFN_CHEATSHEET: CheatSheetItem[] = FUNCTIONS.filter((f, i, all) => all.findIndex((g) => g.name === f.name && g.ns === f.ns) === i).map((f) => ({
  term: f.ns ? `${f.ns}.${f.name}` : f.name,
  badge: f.group,
  summary: `${f.summary}${f.observed ? ` Observed: ${f.observed}` : ""}`,
  ...(f.example ? { code: f.example } : {}),
}));

export const MODULE_GUIDES: Record<string, ModuleGuideEntry> = {
  "/policies": POLICIES_GUIDE,
  "/identity-sources": IDSOURCES_GUIDE,
  "/lifecycle": LIFECYCLE_GUIDE,
  "/privacy": PRIVACY_GUIDE,
  "/events": EVENTS_GUIDE,
  "/": {
    route: "/",
    title: "Workbench Hub Guide",
    subtitle: "Multi-tenant connections, Safe Mode & live app ledger",
    purpose:
      "Central control plane for managing your IBM Verify (SaaS) tenant profiles, testing OAuth2 API Client connectivity, arming Read-Only Safe Mode, and launching all 12 specialized workbench tools.",
    howToSteps: [
      "Click Add tenant to connect a Dev, Stage, or Prod IBM Verify SaaS tenant using an API Client ID & Secret (encrypted locally with AES-256-GCM).",
      "Click Test on any tenant row to verify OAuth2 client_credentials token issuance, latency, scopes, and OIDC discovery.",
      "Keep Read-only Safe Mode armed in the top bar when inspecting live tenants to block all mutating POST/PUT/DELETE requests server-side.",
      "Use the Applications ledger to jump straight into Token X-Ray for any OIDC app, or press Cmd+K to switch modules or search loaded users.",
    ],
    verifyApis: [
      "POST /v1.0/endpoint/default/token (client_credentials)",
      "GET /oidc/endpoint/default/.well-known/openid-configuration",
      "GET /v1.0/applications (+ detail hydration)",
      "DELETE /v1.0/applications/{id} (Safe Mode gated)",
    ],
    requiredEntitlements: [
      "Read applications (minimum for hub ledger)",
      "Manage applications (optional, for provisioning/deletion)",
    ],
    tips: [
      {
        title: "Zero-Secret Browser Boundary",
        detail:
          "Your API Client Secret never leaves the local Next.js server process. Tokens are cached in memory and refreshed 60 seconds before expiry.",
      },
      {
        title: "Upstream Correlation IDs (Cmd+J)",
        detail:
          "Open the Verify API Activity Log anytime to inspect real upstream IBM Verify headers including x-correlation-id and x-global-transaction-id.",
      },
    ],
    links: [
      {
        title: "IBM Verify SaaS — Getting Started with API Clients",
        url: "https://docs.verify.ibm.com/verify/docs/create-api-client",
        source: "IBM Verify Docs",
        summary: "How to create least-privilege API Clients and assign entitlements in Security -> API access.",
      },
      {
        title: "IBM Verify REST API Reference",
        url: "https://docs.verify.ibm.com/verify/reference",
        source: "IBM Verify API",
        summary: "Complete SaaS API reference covering Applications, SCIM 2.0, MFA Factors, Events, and Branding.",
      },
    ],
    useOidcSamlProtocolRef: true,
  },

  "/wizard": {
    route: "/wizard",
    title: "App Onboarding Wizard Guide",
    subtitle: "4-step OIDC 1.0 & SAML 2.0 provisioning",
    purpose:
      "Replaces multi-tab Admin Console forms with opinionated security presets (React SPA, Next.js, Spring Boot, FastAPI, M2M, SAML 2.0), live Cloud Directory attribute mapping, and instant framework starter code.",
    howToSteps: [
      "Step 1 (Preset): Pick OIDC or SAML 2.0 and choose the stack preset closest to your app. Toggle Guided mode in the top bar for inline security explanations.",
      "Step 2 (Sign-on): Review grant types, PKCE (S256), Public vs Confidential client mode, exact Redirect URIs, and token lifetimes.",
      "Step 3 (Claims & Entitlements): Map Cloud Directory attributes fetched live from GET /v1.0/attributes and choose birthright vs assigned-only entitlements.",
      "Step 4 (Review & Provision): Inspect the exact POST /v1.0/applications JSON, cURL command, and Starter Kit tabs — then unlock Safe Mode if you want to provision live.",
    ],
    verifyApis: [
      "GET /v1.0/attributes",
      "POST /v1.0/applications (templateId: '1')",
      "POST /v1.0/applications/{id}/entitlements",
    ],
    requiredEntitlements: ["Read attributes", "Manage applications"],
    tips: [
      {
        title: "Always Enable PKCE (S256) for Authorization Code",
        detail:
          "Browser SPAs and mobile apps cannot protect a client_secret. PKCE binds the authorization code to a per-login cryptographic code_verifier.",
      },
      {
        title: "Birthright Entitlement Gotcha",
        detail:
          "If a newly created app fails login with 'Only entitled users can single sign-on', enable 'Allow access to all users and groups' for dev testing.",
      },
    ],
    links: [
      {
        title: "Configuring OpenID Connect Applications in IBM Verify",
        url: "https://docs.verify.ibm.com/verify/docs/add-an-openid-connect-application",
        source: "IBM Verify Docs",
        summary: "Official walkthrough of OIDC grant types, PKCE, token lifetimes, and attribute mappings.",
      },
      {
        title: "RFC 7636 — Proof Key for Code Exchange (PKCE)",
        url: "https://datatracker.ietf.org/doc/html/rfc7636",
        source: "IETF RFC",
        summary: "Standard specification for S256 code challenges preventing authorization code interception.",
      },
      {
        title: "Configuring SAML 2.0 Applications in IBM Verify",
        url: "https://docs.verify.ibm.com/verify/docs/add-a-saml-application",
        source: "IBM Verify Docs",
        summary: "Entity ID, ACS URL, NameID formats, and XML signing configuration for SAML SPs.",
      },
    ],
    useOidcSamlProtocolRef: true,
  },

  "/xray": {
    route: "/xray",
    title: "Token X-Ray Debugger Guide",
    subtitle: "Live OIDC PKCE runner, JWKS verification & SAML decoder",
    purpose:
      "Lets developers run real OIDC PKCE login flows against IBM Verify or paste any JWT, opaque token, or SAML 2.0 assertion to verify signatures against live JWKS and diagnose claim, scope, or issuer mismatches.",
    howToSteps: [
      "Select a live OIDC application from your active Verify tenant (or use Manual Paste mode for any token captured from another app).",
      "For a live PKCE run, ensure http://localhost:10100/api/xray/callback is registered as a Redirect URI on the app, then click Run Live OIDC PKCE Flow.",
      "Expand the 3-party Protocol Sequence Diagram to trace Local Crypto -> Front-Channel /authorize -> Back-Channel /token -> /userinfo.",
      "In Manual Paste mode, paste a JWT or base64/XML SAMLResponse and click Inspect to verify RS256/ES256 JWKS signatures and view Verify-specific diagnostics.",
    ],
    verifyApis: [
      "GET /oidc/endpoint/default/.well-known/openid-configuration",
      "GET /oidc/endpoint/default/jwks",
      "GET /oidc/endpoint/default/authorize & POST /token",
    ],
    requiredEntitlements: ["Read applications (for live app dropdown)"],
    tips: [
      {
        title: "Opaque vs JWT Access Tokens",
        detail:
          "IBM Verify issues opaque access tokens by default unless the application's token type is explicitly set to JWT. Opaque tokens must be validated via /introspect.",
      },
      {
        title: "Missing email or profile Claims?",
        detail:
          "The openid scope only guarantees sub. Request 'openid profile email' to receive name, preferred_username, and email claims.",
      },
    ],
    links: [
      {
        title: "OpenID Connect Core 1.0 Specification",
        url: "https://openid.net/specs/openid-connect-core-1_0.html",
        source: "OpenID Foundation",
        summary: "Authoritative reference for ID Token claims (iss, sub, aud, exp, nonce, amr) and UserInfo.",
      },
      {
        title: "RFC 7519 — JSON Web Token (JWT)",
        url: "https://datatracker.ietf.org/doc/html/rfc7519",
        source: "IETF RFC",
        summary: "Structure of signed JWS/JWT headers, claims, and validation requirements.",
      },
      {
        title: "IBM Verify OIDC Endpoints & JWKS",
        url: "https://docs.verify.ibm.com/verify/docs/openid-connect-endpoints",
        source: "IBM Verify Docs",
        summary: "Endpoint paths for /authorize, /token, /userinfo, /introspect, and /jwks.",
      },
    ],
    useOidcSamlProtocolRef: true,
  },

  "/har": {
    route: "/har",
    title: "HAR Autopsy & Event Correlator Guide",
    subtitle: "Local customer HAR forensics + live server audit correlation",
    purpose:
      "Turns noisy customer browser HAR captures into a clean, domain-filtered IBM Verify SaaS timeline — collapsing MFA/QR polling loops, extracting CSIA* errors and correlation IDs, redacting secrets, and stitching client HTTP calls with live server audit events.",
    howToSteps: [
      "Drop a customer .har file (parsed 100% locally in your browser — never uploaded) or load one of the 5 built-in sample HAR scenarios.",
      "Filter by Verify SaaS API domain (SSO, MFA & FIDO2, Directory, Apps, Policies/Flows, Branding) and review automated Autopsy findings.",
      "Click Fetch & Correlate Tenant Audit Events to pull live GET /v1.0/events from your connected Verify tenant and stitch server-side failure causes next to client requests.",
      "Use Export sanitized HAR, Copy sanitized cURL, or Copy Markdown Triage Brief to share redacted findings safely in support tickets.",
    ],
    verifyApis: [
      "GET /v1.0/events (Server Audit Event Correlator)",
      "GET /v1.0/applications (Live app config comparison)",
      "Local browser HAR parser + SAML XML decoder",
    ],
    requiredEntitlements: [
      "Read reports (readReports — for live audit event correlation)",
      "Read applications (optional, for live config diff)",
    ],
    tips: [
      {
        title: "Automatic Secret Redaction",
        detail:
          "Sanitized HAR exports and cURL snippets automatically scrub Authorization headers, cookies, passwords, and client_secret form parameters.",
      },
      {
        title: "Correlating via x-correlation-id / corrid",
        detail:
          "Matching client response correlation headers against Verify's GET /v1.0/events reveals backend policy denials that never appear in browser DevTools.",
      },
    ],
    links: [
      {
        title: "IBM Verify Reports & Events API",
        url: "https://docs.verify.ibm.com/verify/reference/getevents",
        source: "IBM Verify API",
        summary: "Querying authentication, SSO, MFA, and management audit events via GET /v1.0/events.",
      },
      {
        title: "HAR 1.2 Specification",
        url: "http://www.softwareishard.com/blog/har-12-spec/",
        source: "Spec",
        summary: "Format of HTTP Archive entries, timings, headers, and query/post payloads.",
      },
    ],
    useOidcSamlProtocolRef: true,
  },

  "/sync": {
    route: "/sync",
    title: "Verify Sync Guide",
    subtitle: "Snapshot files, semantic diff, dry-run plan, then a gated apply",
    purpose:
      "Promotes applications and API clients from one environment's snapshot file to a target tenant. Access policies and attributes are compared and reported, not written. Every write is planned first, checked against the target again, and audited.",
    howToSteps: [
      "Export the source tenant's snapshot (Dev). Commit it to git and review the change in a pull request.",
      "Select the target tenant (Prod) in the top bar and load the snapshot file.",
      "Map values that differ per environment, such as the host in redirect URIs.",
      "Build the plan. It's a dry run: each step shows the documented call and every field change, and flags changes that weaken security.",
      "Pick the steps, accept any weaker ones by name, type the tenant's name, and apply. A plan is single use and expires after 5 minutes.",
    ],
    verifyApis: [
      "GET /v1.0/applications and /v1.0/applications/{id}",
      "GET /v1.0/apiclients (paginated to 1000)",
      "GET /v5.0/policyvault/accesspolicy",
      "GET /v1.0/attributes",
      "POST/PUT /v1.0/applications (apply)",
      "POST/PUT /v1.0/apiclients (apply)",
    ],
    requiredEntitlements: [
      "manageAppAccessAdmin (read and write applications)",
      "readAPIClients to compare; manageAPIClients to apply",
      "readAccessPolicies (compare only)",
      "Read access to attributes (compare only)",
    ],
    tips: [
      {
        title: "Updates replace the whole application",
        detail: "PUT /v1.0/applications/{id} replaces the app. A value that exists only in Prod (a hotfix) is removed unless you bring it back to Dev first.",
      },
      {
        title: "Secrets never travel",
        detail: "The snapshot has no client IDs or secrets. A promoted API client gets a new secret, shown once; store it in your secret manager.",
      },
    ],
    links: [
      {
        title: "Verify API: Update an application",
        url: "https://docs.verify.ibm.com/verify/reference/updateapplication",
        source: "IBM",
        summary: "PUT replaces the application; needs manageAppAccessAdmin.",
      },
      {
        title: "Verify API: Update an API client",
        url: "https://docs.verify.ibm.com/verify/reference/updateapiclient",
        source: "IBM",
        summary: "APIClientConfig body: clientName and entitlements are required.",
      },
    ],
    cheatSheet: {
      tabLabel: "Terms",
      searchPlaceholder: "Filter terms…",
      items: [
        { term: "Snapshot", badge: "File", summary: "One JSON file per environment: sorted, by name, no ids or secrets. Safe to commit." },
        { term: "Mapping", badge: "Plan", summary: "A value that should differ per environment (a host). Applied to the source before comparing." },
        { term: "Weakens security", badge: "Gate", summary: "A step that turns on ROPC/implicit, drops PKCE, adds entitlements or removes an IP allow list. Must be accepted by name." },
        { term: "Stale plan", badge: "Gate", summary: "The target changed after the plan was built. Apply is refused; build and review a new plan." },
        { term: "Not promoted", badge: "Skip", summary: "Only-in-target resources (never deleted) and kinds Verify Studio compares but doesn't write." },
      ],
    },
  },
  "/posture": {
    route: "/posture",
    title: "Security Posture & NHI Auditor Guide",
    subtitle: "Read-only checks, each with why it matters and where to fix it",
    purpose:
      "Checks your tenant read-only against a versioned rule catalogue: API clients (machine credentials) and their entitlements, OIDC/SAML sign-in settings, access policies, and recent failures. Every rule cites IBM's documentation or RFC 9700.",
    howToSteps: [
      "Pick a tenant (or the sandbox). The scan runs automatically and only reads.",
      "Start with critical findings. Expand one to see what was found, why it matters, the fix, and the console path.",
      "Open the API clients tab: each entitlement is coloured by what it allows, using IBM's published list.",
      "Fix something, then Rescan: the trend shows the score change and which findings were fixed.",
      "The Rules tab lists every rule, its version, and any rule that couldn't run because an entitlement is missing.",
    ],
    verifyApis: [
      "GET /v1.0/applications (+ GET /v1.0/applications/{id} for up to 30 apps)",
      "GET /v1.0/apiclients",
      "GET /v5.0/policyvault/accesspolicy",
      "GET /v1.0/events (last 24 h, latest 100)",
    ],
    requiredEntitlements: [
      "readAPIClients or manageAPIClients (API clients)",
      "readAccessPolicies or manageAccessPolicies (access policies)",
      "readReports or manageReports (events)",
      "Read access to applications",
    ],
    tips: [
      {
        title: "Keep takeover entitlements away from automation",
        detail:
          "manageAPIClients can create new API clients and pass entitlements on to them, so one leaked secret becomes many. Give automation only what its task needs, and an IP allow list.",
      },
      {
        title: "Retire ROPC and implicit",
        detail: "RFC 9700 says ROPC MUST NOT be used and implicit SHOULD NOT. Use Authorization Code with PKCE for people, Client Credentials for machines.",
      },
    ],
    links: [
      {
        title: "Verify API: Create an API client (entitlement list, ipFilterOp)",
        url: "https://docs.verify.ibm.com/verify/reference/createapiclient",
        source: "IBM",
        summary: "IBM's list of API client entitlements and the IP filter fields.",
      },
      {
        title: "IBM Verify: Managing API clients",
        url: "https://www.ibm.com/docs/en/security-verify?topic=access-managing-api-clients",
        source: "IBM",
        summary: "Entitlements, IP filters and how manageAPIClients passes entitlements on.",
      },
      {
        title: "RFC 9700: OAuth 2.0 Security Best Current Practice",
        url: "https://www.rfc-editor.org/rfc/rfc9700",
        source: "IETF RFC",
        summary: "PKCE, exact redirect URI matching, and why ROPC and implicit are retired.",
      },
    ],
    cheatSheet: {
      tabLabel: "Rules Ref",
      searchPlaceholder: "Filter rules (NHI-001, OIDC-002)...",
      items: POSTURE_RULES.map((r) => ({
        term: r.id,
        badge: r.severity[0].toUpperCase() + r.severity.slice(1),
        summary: `${r.title}. ${r.fix}`,
      })),
    },
  },
  "/mcp": {
    route: "/mcp",
    title: "Local MCP Server Guide",
    subtitle: "Read-only MCP (2025-11-25) for AI agents, with permissions and an audit",
    purpose:
      "Exposes Verify Studio's 7 read-only tools over MCP Streamable HTTP (/api/mcp) and a stdio bridge. Live tenants are off for agents until you enable each one; tools that return personal data need a second switch; every call is audited.",
    howToSteps: [
      "Decide what agents may reach under 'What agents may reach'. The practice tenant is always on; live tenants are off by default.",
      "Give the tenant's API client read entitlements only. Each tool lists what it needs, quoted from IBM's API reference.",
      "Copy the Streamable HTTP or stdio bridge config into your AI client.",
      "Try a tool in the playground and find the call in the MCP audit.",
    ],
    verifyApis: [
      "POST /api/mcp (JSON-RPC 2.0: initialize, tools/list, tools/call)",
      "GET /api/mcp (health; SSE requests get 405)",
      "GET/PUT /api/mcp/policy (permissions and audit; PUT from this page only)",
      "scripts/verify-mcp-stdio.mjs (stdio-to-HTTP bridge)",
    ],
    requiredEntitlements: [
      "Strictly read-only — no write/delete MCP tools are registered",
    ],
    tips: [
      {
        title: "Safe AI Troubleshooting",
        detail:
          "Because OAuth2 client_credentials exchange happens locally on the Verify Studio server, AI models only receive sanitized read-only JSON responses — never client_secret or bearer tokens.",
      },
      {
        title: "Start with verify_list_tenants",
        detail:
          "AI agents typically call verify_list_tenants first to discover your tenantId, then chain verify_list_applications, verify_query_audit_events, or verify_run_posture_audit.",
      },
    ],
    links: [
      {
        title: "Model Context Protocol (MCP) Specification",
        url: "https://modelcontextprotocol.io/specification",
        source: "MCP Spec",
        summary: "Official JSON-RPC 2.0 architecture for tools/list, tools/call, and Streamable HTTP / stdio transports.",
      },
      {
        title: "MCP Tool Annotations (readOnlyHint)",
        url: "https://modelcontextprotocol.io/docs/concepts/tools",
        source: "MCP Docs",
        summary: "How readOnlyHint and destructiveHint communicate tool safety boundaries to AI clients.",
      },
    ],
    cheatSheet: {
      tabLabel: "MCP Spec",
      searchPlaceholder: "Filter MCP methods or tools...",
      items: [
        {
          term: "initialize",
          badge: "JSON-RPC",
          summary: "Handshake: negotiates protocolVersion (2025-11-25, also 2025-06-18 and 2025-03-26), returns serverInfo, instructions and the tools capability.",
          code: `{"jsonrpc":"2.0","id":1,"method":"initialize"}`,
        },
        {
          term: "tools/list",
          badge: "JSON-RPC",
          summary: "Returns all 7 read-only Verify SaaS tools with JSON Schemas and readOnlyHint: true.",
          code: `{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
        },
        {
          term: "tools/call",
          badge: "JSON-RPC",
          summary: "Executes a Verify tool locally on the server and returns sanitized JSON inside content[0].text.",
          code: `{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"verify_list_tenants","arguments":{}}}`,
        },
        {
          term: "Stdio Bridge",
          badge: "CLI",
          summary: "Zero-dependency Node.js bridge forwarding line-delimited JSON-RPC from stdin to /api/mcp.",
          code: `npm run mcp:stdio`,
        },
      ],
    },
  },

  "/directory": {
    route: "/directory",
    title: "Directory Console Guide",
    subtitle: "SCIM 2.0 Cloud Directory & User 360° Inspector",
    purpose:
      "Provides keyboard-first SCIM 2.0 search across IBM Verify Cloud Directory users and groups, plus a unified User 360° Inspector combining full SCIM profile attributes, group memberships, 7-day authentication activity, enrolled MFA factors, and active OAuth grants.",
    howToSteps: [
      "Press / anywhere on the page to jump straight into the SCIM search box; search by username, email, given name, or family name.",
      "Select any user to open the User 360° Inspector on the right and switch between Full profile, Groups, Auth activity (7d), MFA & sessions, and Raw SCIM tabs.",
      "Switch to the Groups tab to view all Cloud Directory groups with hydrated direct members — click any member pill to jump straight to that user's profile.",
      "Click MFA Rescue from any user's header to hand off directly into the Tier-1 Helpdesk MFA Rescue Kiosk.",
    ],
    verifyApis: [
      "GET /v2.0/Users & GET /v2.0/Users/{id} (Accept: application/scim+json)",
      "GET /v2.0/Groups & GET /v2.0/Groups/{id}?memberAttributes=...",
      "GET /v1.0/events (7-day user auth activity)",
      "GET /v2.0/factors & GET/DELETE /v1.0/appgrants",
    ],
    requiredEntitlements: [
      "Read users & Read groups (required for directory search)",
      "Read reports (for 7-day Auth activity tab)",
      "Read authenticators (for MFA summary)",
    ],
    tips: [
      {
        title: "SCIM 2.0 Media Type Requirement",
        detail:
          "IBM Verify SCIM /v2.0/Users and /v2.0/Groups require Accept: application/scim+json (sending application/json returns HTTP 406 CSIAI0211E).",
      },
      {
        title: "Hydrating Group Members",
        detail:
          "The /v2.0/Groups list endpoint omits members for performance. Verify Studio automatically hydrates each group via GET /v2.0/Groups/{id}?memberAttributes=...&memberCount=200.",
      },
      {
        title: "Instant Cmd+K User Jumps",
        detail:
          "Loaded Cloud Directory users are automatically registered into Cmd+K so you can jump back to a user from anywhere in Verify Studio.",
      },
    ],
    links: [
      {
        title: "IBM Verify SCIM 2.0 Users API",
        url: "https://docs.verify.ibm.com/verify/reference/getusers",
        source: "IBM Verify API",
        summary: "Filtering, pagination, and IBM/Enterprise SCIM user extensions on /v2.0/Users.",
      },
      {
        title: "IBM Verify SCIM 2.0 Groups API",
        url: "https://docs.verify.ibm.com/verify/reference/getgroups",
        source: "IBM Verify API",
        summary: "Listing groups and retrieving hydrated member attributes on /v2.0/Groups/{id}.",
      },
      {
        title: "RFC 7644 — SCIM 2.0 Protocol Specification",
        url: "https://datatracker.ietf.org/doc/html/rfc7644",
        source: "IETF RFC",
        summary: "Standard SCIM filter syntax (co, sw, eq, and/or) and PatchOp semantics.",
      },
    ],
    cheatSheet: {
      tabLabel: "SCIM Ref",
      searchPlaceholder: "Filter SCIM headers, filters, or extensions...",
      items: [
        {
          term: "Accept: application/scim+json",
          badge: "Required Header",
          summary: "Mandatory on all Verify /v2.0/Users and /v2.0/Groups requests. Sending application/json fails with HTTP 406.",
        },
        {
          term: "SCIM User Filter Operators",
          badge: "Query",
          summary: "Verify supports co (contains), sw (starts with), eq (equals), and boolean or/and across userName, emails.value, name.givenName, name.familyName.",
          code: `name.givenName co "Anil" or emails.value co "ibm.com"`,
        },
        {
          term: "IBM User Extension URN",
          badge: "Schema",
          summary: "Holds realm, userCategory, twoFactorAuthentication, pwdChangedTime, pwdAccountLockedTime, and customAttributes[].",
          code: `urn:ietf:params:scim:schemas:extension:ibm:2.0:User`,
        },
        {
          term: "Group Member Hydration",
          badge: "Groups API",
          summary: "List /v2.0/Groups omits members. Hydrate /v2.0/Groups/{id}?memberAttributes=...&memberCount=200 (omit membershipType=firstLevelGroups to include users).",
        },
      ],
    },
  },

  "/mfa-rescue": {
    route: "/mfa-rescue",
    title: "MFA Rescue Kiosk Guide",
    subtitle: "Tier-1 helpdesk lockout recovery & factor resets",
    purpose:
      "Gives Tier-1 support engineers a focused, guardrail-protected console to verify caller identity, inspect enrolled MFA authenticators (FIDO2, TOTP, SMS, Email, Verify Push), unlock locked accounts, and remove lost devices safely.",
    howToSteps: [
      "Step 1 (Locate caller): Search Cloud Directory by name or email (or arrive via 1-click handoff from Directory Console).",
      "Step 2 (Verify caller identity): Complete all 3 verification checkboxes — destructive Unlock and Reset Factor controls stay disabled until verified.",
      "Step 3 (Recover access): Inspect enrolled authenticators from GET /v2.0/factors. Unlock Safe Mode in the top bar only when authorized to execute a live unlock or factor deletion.",
      "Click Copy helpdesk note to paste a clean Markdown recovery summary into ServiceNow / Jira.",
    ],
    verifyApis: [
      "GET /v2.0/Users & PATCH /v2.0/Users/{id} (SCIM Unlock)",
      "GET /v2.0/factors?search=userId=\"...\"",
      "DELETE /v2.0/factors/{type}/{id} (Safe Mode gated)",
    ],
    requiredEntitlements: [
      "Read users & Manage users (for account unlock)",
      "Read authenticators & Manage authenticators (for factor reset)",
    ],
    tips: [
      {
        title: "Defense Against Helpdesk Social Engineering",
        detail:
          "Always verify caller identity via out-of-band callback or manager confirmation before resetting a user's MFA factors.",
      },
      {
        title: "Practice Safely in Demo Mode",
        detail:
          "Toggle Demo Mode in the top bar to rehearse unlocking Marcus Chen and resetting his lost iPhone TOTP factor without touching a live tenant.",
      },
    ],
    links: [
      {
        title: "IBM Verify Multi-Factor Authentication APIs",
        url: "https://docs.verify.ibm.com/verify/reference/getfactors",
        source: "IBM Verify API",
        summary: "Listing, validating, and removing enrolled TOTP, SMS, Email, FIDO2, and Verify Push factors.",
      },
      {
        title: "NIST SP 800-63B — Digital Identity Guidelines (AAL2/AAL3)",
        url: "https://pages.nist.gov/800-63-3/sp800-63b.html",
        source: "NIST",
        summary: "Authenticator lifecycle, phishing-resistant MFA, and secure recovery practices.",
      },
    ],
    cheatSheet: {
      tabLabel: "Factors Ref",
      searchPlaceholder: "Filter MFA factor types or actions...",
      items: [
        {
          term: "fido2 (Passkey / Security Key)",
          badge: "AAL3 · Phishing-Resistant",
          summary: "Origin-bound WebAuthn public-key credential (Touch ID, Windows Hello, YubiKey).",
        },
        {
          term: "signature (IBM Verify Push)",
          badge: "AAL2",
          summary: "Cryptographic push notification with biometric approval and optional number-matching.",
        },
        {
          term: "totp (Authenticator App)",
          badge: "AAL2",
          summary: "RFC 6238 6-digit rotating 30s time-based OTP stored in IBM Verify or standard TOTP apps.",
        },
        {
          term: "smsotp / emailotp",
          badge: "Fallback",
          summary: "Out-of-band one-time passcode over SMS or email; useful for recovery, weaker than FIDO2.",
        },
        {
          term: "SCIM Account Unlock",
          badge: "PATCH /v2.0/Users/{id}",
          summary: "Restores active: true and removes pwdAccountLockedTime using SCIM PatchOp (application/scim+json).",
        },
      ],
    },
  },

  "/themes": {
    route: "/themes",
    title: "Theme Studio Guide",
    subtitle: "Change one theme file safely, lint packages against IBM's master, WCAG checks",
    purpose:
      "Branding in Verify is a zip of templates changed through the API; there's no theme editor in the console. Theme Studio edits one file the way IBM documents, compares it with IBM's master copy, and checks security and accessibility before it goes live.",
    howToSteps: [
      "Pick a theme (from GET /v1.0/branding/themes) and a file. For colours, IBM's guide edits common/page_components/default/page_style.css.",
      "Edit it, or use the brand helper. Findings and the contrast table update as you type; the preview is offline and runs under a strict CSP.",
      "Compare with master to see what you changed from IBM's page. Keep @PLACEHOLDERS@ and IBM's scripts.",
      "Save: PUT /v1.0/branding/themes/{themeId}/{templatePath}. Live tenants need a Safe Mode unlock, files with critical or high findings are refused, and the previous version is backed up.",
      "Test with /idaas/mtfim/sps/idaas/login?runtime=true&themeId={id} before assigning the theme to an app.",
    ],
    verifyApis: [
      "GET /v1.0/branding/themes",
      "GET /v1.0/branding/themes/{themeId}?customized_only=true|false (zip)",
      "GET /v1.0/branding/themes/{themeId}/{templatePath}",
      "PUT /v1.0/branding/themes/{themeId}/{templatePath} (multipart 'file'; gated)",
    ],
    requiredEntitlements: ["readTemplates (read)", "manageTemplates (change)"],
    tips: [
      {
        title: "master is IBM's original",
        detail: "Download themeId master to get unmodified files back. DELETE on one customised file restores IBM's version of just that file.",
      },
      {
        title: "Nothing runs in the preview",
        detail: "The iframe is sandbox=\"\" and carries default-src 'none'; scripts, links, frames and outside images are stripped first.",
      },
    ],
    links: [
      {
        title: "IBM: Managing themes",
        url: "https://docs.verify.ibm.com/verify/docs/branding-and-customization-managing-themes",
        source: "IBM Verify Docs",
        summary: "Download, register, test by themeId, assign to apps, update, delete and reset themes.",
      },
      {
        title: "IBM: Stylesheet override",
        url: "https://docs.verify.ibm.com/verify/docs/branding-and-customization-stylesheet-override",
        source: "IBM Verify Docs",
        summary: "Change page_style.css in the default theme and reset it.",
      },
      {
        title: "WCAG 2.2 Contrast (Minimum)",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html",
        source: "W3C WAI",
        summary: "4.5:1 for normal text, 3:1 for large text.",
      },
    ],
    cheatSheet: {
      tabLabel: "Theme paths",
      searchPlaceholder: "Filter theme paths, placeholders or selectors...",
      items: [
        { term: "common/page_components/default/page_style.css", badge: "File", summary: "CSS overrides for stateless.css. IBM's guide edits this one." },
        { term: "common/page_components/default/page_header.html", badge: "File", summary: "Header with the logo (template/v1.0/static/logo.svg?themeId=@THEME_ID@)." },
        { term: "common/labels/{locale}/template_labels.properties", badge: "File", summary: "$KEY$=value text shown on pages, per locale." },
        { term: "authentication/login/cloud_directory/user_login/{locale}/cloud_directory_login.html", badge: "File", summary: "Cloud Directory username and password page." },
        { term: "@ACTION@ · @ERROR_MESSAGE@ · @THEME_ID@", badge: "Placeholder", summary: "Filled in by the tenant. Removing one breaks the page." },
        { term: ".login-main button", badge: "Selector", summary: "The login button (IBM's stylesheet guide)." },
        { term: "button.cs-button, a.bx--btn--primary", badge: "Selector", summary: "Buttons in the end-user UI (IBM's stylesheet guide)." },
        { term: "?runtime=true&themeId={id}", badge: "Test", summary: "Add to /idaas/mtfim/sps/idaas/login to render a theme no app uses yet." },
        { term: "4.5:1", badge: "WCAG AA", summary: "Minimum contrast for normal text and button labels." },
      ],
    },
  },

  "/passkey": {
    route: "/passkey",
    title: "OAuth 2.1 & Passkey Lab Guide",
    subtitle: "DPoP (RFC 9449), PAR (RFC 9126), Token Exchange & FIDO2",
    purpose:
      "Interactive cryptographic lab for testing next-generation OAuth 2.1 and phishing-resistant FIDO2/Passkey capabilities against your live IBM Verify tenant.",
    howToSteps: [
      "Review the Live Tenant Protocol Readiness matrix at the top to see which OAuth 2.1 features (PKCE S256, PAR, DPoP, Token Exchange, FIDO2) your active tenant advertises.",
      "DPoP tab: Pick ES256 or RS256 and click Mint & verify DPoP proof JWT to generate an ephemeral keypair, RFC 7638 jkt thumbprint, verified dpop+jwt proof, and ready-to-run cURL.",
      "PAR & Token Exchange tabs: Generate fresh PKCE S256 challenges for back-channel PAR requests or build RFC 8693 delegation (act claim) vs impersonation payloads.",
      "Passkey / FIDO2 tab: Inspect tenant FIDO2 relying parties, probe browser WebAuthn capabilities, and decode raw authenticatorData bytes into UP/UV/BE/BS flags and signCount.",
    ],
    verifyApis: [
      "GET /.well-known/openid-configuration (PAR / DPoP / RFC 8693)",
      "GET /v2.0/factors/fido2/relyingparties",
      "POST /oidc/endpoint/default/par & /token",
    ],
    requiredEntitlements: [
      "OIDC Discovery (public, zero entitlements needed)",
      "Read authenticators (optional, for FIDO2 relying parties)",
    ],
    tips: [
      {
        title: "Why DPoP Beats Bearer Tokens",
        detail:
          "DPoP binds an access token to a client's asymmetric public key thumbprint (cnf.jkt). Even if a token is stolen, it cannot be replayed without the client's private key.",
      },
      {
        title: "Reading Synced Passkey Flags (BE & BS)",
        detail:
          "In WebAuthn authenticatorData, BE=1 & BS=1 indicates a multi-device synced passkey (e.g., iCloud Keychain / Google Password Manager), whereas BE=0 indicates a hardware-bound key.",
      },
    ],
    links: [
      {
        title: "RFC 9449 — OAuth 2.0 Demonstrating Proof of Possession (DPoP)",
        url: "https://datatracker.ietf.org/doc/html/rfc9449",
        source: "IETF RFC",
        summary: "Specification for dpop+jwt headers, htm/htu/ath claims, and JWK thumbprint binding.",
      },
      {
        title: "RFC 9126 — OAuth 2.0 Pushed Authorization Requests (PAR)",
        url: "https://datatracker.ietf.org/doc/html/rfc9126",
        source: "IETF RFC",
        summary: "Moving authorization parameters to an authenticated back-channel POST returning request_uri.",
      },
      {
        title: "RFC 8693 — OAuth 2.0 Token Exchange",
        url: "https://datatracker.ietf.org/doc/html/rfc8693",
        source: "IETF RFC",
        summary: "Service-to-service delegation (act claim) and impersonation token exchanges.",
      },
      {
        title: "W3C WebAuthn Level 2 — Authenticator Data",
        url: "https://www.w3.org/TR/webauthn-2/#authenticator-data",
        source: "W3C",
        summary: "Binary layout of rpIdHash, flags byte (UP, UV, BE, BS, AT, ED), and signCount.",
      },
    ],
    cheatSheet: {
      tabLabel: "OAuth 2.1 Ref",
      searchPlaceholder: "Filter DPoP, PAR, RFC 8693, or WebAuthn flags...",
      items: [
        {
          term: "DPoP Proof (typ: dpop+jwt)",
          badge: "RFC 9449",
          summary: "Short-lived JWT signed by the client's private key with embedded public JWK, htm, htu, jti, iat, and optional ath.",
        },
        {
          term: "jkt (JWK Thumbprint)",
          badge: "RFC 7638",
          summary: "Base64url SHA-256 thumbprint of the client's public JWK bound into the access token's cnf.jkt claim.",
        },
        {
          term: "request_uri (PAR)",
          badge: "RFC 9126",
          summary: "Short-lived opaque handle returned by back-channel POST /par so sensitive auth params stay off browser URLs.",
        },
        {
          term: "act Claim (Delegation)",
          badge: "RFC 8693",
          summary: "Identifies the acting microservice while preserving the original end-user in sub.",
        },
        {
          term: "WebAuthn Flags (UP / UV / BE / BS)",
          badge: "FIDO2",
          summary: "UP (0x01) User Present, UV (0x04) User Verified (biometric/PIN), BE (0x08) Backup Eligible, BS (0x10) Backed Up / Synced Passkey.",
        },
      ],
    },
  },

  "/flows": {
    route: "/flows",
    title: "Flow Linter Guide",
    subtitle: "Read, check and compare Flow designer models before you publish",
    purpose:
      "Loads a Flow designer model from the tenant (or an exported JSON file), draws it as a graph of tasks, and checks it against a rule catalogue with sources: what blocks publishing, what is unsafe, what breaks when a call fails, and what must change per environment. Read-only on live tenants.",
    howToSteps: [
      "Pick a flow from the tenant list, or open an exported .json file (the file the Flow designer imports). Nothing leaves your machine for a file.",
      "Follow the graph from Start. Click a task to see its inputs, the CELx statements of a Function, and its findings.",
      "Fix blockers first (they stop Publish), then security findings. Each finding has a why, a fix and a source.",
      "Use Compare to diff two versions by task id. It shows changed fields, connections, and which findings appeared or were fixed.",
      "On the practice tenant you can edit the model and publish it to finish a lab. On live tenants, edit in the Flow designer.",
    ],
    verifyApis: [
      "GET /v1.0/config/models (list)",
      "GET /v1.0/config/models/{reference}?includeModelData=true&showErrors=true",
      "PUT /v1.0/config/models/{reference} and POST …/publish (practice tenant only)",
    ],
    requiredEntitlements: [
      "readFlows or manageFlows to list and read models",
      "manageFlows to export, update or publish",
      "The Flow designer feature on the tenant (otherwise 403 'not subscribed to this feature')",
    ],
    tips: [
      {
        title: "Drafts can be broken; publish can't",
        detail: "IBM allows disconnected tasks in a draft, but publish fails on them. showErrors=true lists the tenant's own validation errors; Flow Linter shows them next to its findings.",
      },
      {
        title: "Debug with the trace view, not an outside site",
        detail: "A trace URL (up to 8 hours) runs the flow with debug statements on. Posting the context to webhook.site copies user data to a third party.",
      },
    ],
    links: [
      {
        title: "Verify API: Get details of a model",
        url: "https://docs.verify.ibm.com/verify/reference/get_v1-0-config-models-reference",
        source: "IBM",
        summary: "includeModelData, showErrors and the task schema (next, branches, input, output).",
      },
      {
        title: "IBM: Orchestration guides",
        url: "https://docs.verify.ibm.com/verify/docs/flow-designer",
        source: "IBM",
        summary: "Sample flows to import, and how the Flow designer is enabled on a tenant.",
      },
      {
        title: "IBM-Security/verify-saas-resources: flows",
        url: "https://github.com/IBM-Security/verify-saas-resources/tree/main/flows",
        source: "IBM (MIT)",
        summary: "Exported sample models in the JSON format Flow Linter reads.",
      },
      {
        title: "IBM: Trace flows in Flow designer",
        url: "https://docs.verify.ibm.com/verify/docs/flow-designer-trace-flows-in-flow-designer",
        source: "IBM",
        summary: "Trace URL, trace view and debug statements in Function tasks.",
      },
    ],
    cheatSheet: {
      tabLabel: "Rules",
      searchPlaceholder: "Filter rules (FLOW-P01, FLOW-S04)...",
      items: FLOW_RULES.map((r) => ({
        term: r.id,
        badge: r.blocksPublish ? "Blocks publish" : r.severity[0].toUpperCase() + r.severity.slice(1),
        summary: `${r.title}. ${r.fix}`,
      })),
    },
  },

  "/attribute-functions": {
    route: "/attribute-functions",
    title: "Attribute Function Playground Guide",
    subtitle: "Write Verify attribute functions and check them on the tenant",
    purpose:
      "Custom attributes and SSO claims are computed by one-line CEL expressions with IBM's extensions. The playground runs them offline as you type (matching 201 of 203 recorded live-tenant results) and on the tenant's own preview, which stores nothing.",
    howToSteps: [
      "Pick a test user. On the practice tenant you can also open one of its attributes and save a fix to it.",
      "Write the expression and choose the datatype the app expects. The offline result shows how the tenant will store it (a number in a string attribute becomes \"2.0\").",
      "Run it on the tenant. On a live tenant only expressions with pure functions are sent, without unlocking Safe Mode; anything that calls out, writes, reads secrets or other users is refused, and every attempt is audited.",
      "Try the claim-mapping recipes, then the graded exercises: each is checked against a full user and a sparse one.",
    ],
    verifyApis: [
      "GET /v1.0/attributes (attributes and their functions)",
      "GET /v2.0/Users?count=10 (test users; live data stays on the tenant)",
      "POST /v1.0/attributequery/preview (compute for a user; stores nothing; IBM marks it deprecated)",
    ],
    requiredEntitlements: ["readAttributes", "manageAttributes (preview)", "readUsers (optional)"],
    tips: [
      {
        title: "Test with the user who has the least data",
        detail: "A SCIM field that isn't set is missing, and reading it fails ('no such key'). Guard optional fields with has().",
      },
      {
        title: "It's CEL, not JavaScript",
        detail: "There is no replace(), join() or lowerAscii(). Use matchAndReplaceAll, joinStrings and toLower. Types are strict: 1 == 1.0 is an error.",
      },
    ],
    links: [
      {
        title: "IBM: Attribute functions",
        url: "https://www.ibm.com/docs/en/security-verify?topic=identities-attribute-rule-functions",
        source: "IBM Docs",
        summary: "Every function, macro and variable (user, idsuser, requestContext, ctx), with examples.",
      },
      {
        title: "Verify API: Preview an attribute",
        url: "https://docs.verify.ibm.com/verify/reference/preview",
        source: "IBM Verify API",
        summary: "POST /v1.0/attributequery/preview: the PreviewInputBean and QueryResultBean.",
      },
      {
        title: "Common Expression Language (CEL) Language Definition",
        url: "https://github.com/google/cel-spec/blob/master/doc/langdef.md",
        source: "CEL Spec",
        summary: "Operators, types and macros (has, all, exists, exists_one, filter, map).",
      },
    ],
    cheatSheet: {
      tabLabel: "Functions",
      searchPlaceholder: "Filter functions...",
      items: ATTRFN_CHEATSHEET,
    },
  },
};

export function getModuleGuideForPath(pathname: string): ModuleGuideEntry {
  if (!pathname || pathname === "/") return MODULE_GUIDES["/"];
  const match = Object.keys(MODULE_GUIDES).find(
    (route) => route !== "/" && (pathname === route || pathname.startsWith(`${route}/`))
  );
  return match ? MODULE_GUIDES[match] : MODULE_GUIDES["/"];
}
