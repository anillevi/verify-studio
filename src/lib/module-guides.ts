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

export const MODULE_GUIDES: Record<string, ModuleGuideEntry> = {
  "/": {
    route: "/",
    title: "Workbench Hub Guide",
    subtitle: "Multi-tenant connections, Safe Mode & live app ledger",
    purpose:
      "Central control plane for managing your IBM Security Verify (SaaS) tenant profiles, testing OAuth2 API Client connectivity, arming Read-Only Safe Mode, and launching all 12 specialized workbench tools.",
    howToSteps: [
      "Click Add tenant to connect a Dev, Stage, or Prod IBM Security Verify SaaS tenant using an API Client ID & Secret (encrypted locally with AES-256-GCM).",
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
        title: "IBM Security Verify SaaS — Getting Started with API Clients",
        url: "https://docs.verify.ibm.com/verify/docs/create-api-client",
        source: "IBM Verify Docs",
        summary: "How to create least-privilege API Clients and assign entitlements in Security -> API access.",
      },
      {
        title: "IBM Security Verify REST API Reference",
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
        title: "IBM Security Verify Reports & Events API",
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
    subtitle: "Multi-tenant semantic diffing, drift detection & GitOps snapshots",
    purpose:
      "Compares Applications, Cloud Directory Attributes, Access Policies, and API Client entitlements across two Verify tenants (e.g., Dev -> Prod) or against a saved JSON snapshot to catch silent production drift.",
    howToSteps: [
      "Choose a Source (desired baseline — live tenant, Demo tenant, or uploaded JSON snapshot) and a Target environment, then click Compare.",
      "Review the 5 summary KPIs (Modified, Missing in target, Extra in target, In sync, Security drift) and filter by Security drift to prioritize risky mismatches.",
      "Expand any modified resource card to compare Source vs Target fields side-by-side (volatile IDs and secrets are automatically stripped).",
      "Export a clean Snapshot JSON for GitOps baselines, copy a Markdown Drift Report for change review, or open Dry-run promotion plan for ready-to-review REST cURL commands.",
    ],
    verifyApis: [
      "GET /v1.0/applications (+ detail hydration)",
      "GET /v1.0/attributes",
      "GET /v5.0/policy/auth (or /v2.0/policy/access)",
      "GET /v1.0/apiclients",
    ],
    requiredEntitlements: [
      "Read applications",
      "Read attributes",
      "Read access policies",
      "Read API clients",
    ],
    tips: [
      {
        title: "Works Even With One Live Tenant",
        detail:
          "Click Export snapshot JSON on your live tenant, commit it to Git, and later load that JSON as Source to detect manual Admin Console drift.",
      },
      {
        title: "Check Redirect URIs Before Promoting",
        detail:
          "Dev apps often include localhost callbacks. Always replace Dev hostnames with Production HTTPS URLs before running promotion scripts.",
      },
    ],
    links: [
      {
        title: "IBM Security Verify Application Management API",
        url: "https://docs.verify.ibm.com/verify/reference/getapplications",
        source: "IBM Verify API",
        summary: "Reading and provisioning OIDC/SAML application configurations via REST.",
      },
      {
        title: "IBM Security Verify API Client Management",
        url: "https://docs.verify.ibm.com/verify/docs/manage-api-clients",
        source: "IBM Verify Docs",
        summary: "Auditing API client entitlements and IP allowlists across environments.",
      },
    ],
    cheatSheet: {
      tabLabel: "Diff Ref",
      searchPlaceholder: "Filter sync diff semantics...",
      items: [
        {
          term: "Modified",
          badge: "Drift",
          summary: "Resource exists in both Source and Target (matched by name) with semantic field differences.",
        },
        {
          term: "Missing in target",
          badge: "Create",
          summary: "Resource exists only in Source — promotion plan generates a POST /v1.0/applications snippet.",
        },
        {
          term: "Extra in target",
          badge: "Orphan / Drift",
          summary: "Resource exists only in Target — often manual Admin Console changes made directly in Prod.",
        },
        {
          term: "Security drift",
          badge: "High Priority",
          summary: "Flagged when PKCE, grant types, redirect URIs, access policy rules, or API client entitlements diverge.",
        },
        {
          term: "Stripped volatile fields",
          badge: "Normalization",
          summary: "Tenant-specific IDs, client secrets, and creation timestamps are ignored so diffs stay noise-free.",
        },
      ],
    },
  },

  "/posture": {
    route: "/posture",
    title: "Security Posture & NHI Auditor Guide",
    subtitle: "Read-only risk scoring & Non-Human Identity governance",
    purpose:
      "Audits your IBM Security Verify SaaS tenant completely read-only across 4 security pillars: Non-Human Identity (API client) blast radius, OAuth 2.1 / SAML app hygiene, access policy coverage, and 24-hour auth failure spikes.",
    howToSteps: [
      "Select a live tenant in the top bar (or Demo Mode) — the scanner automatically grades posture 0–100 (A through F) across all 4 pillars.",
      "Use the Severity (Critical / High / Medium) and Pillar filters to triage high-impact risks first.",
      "Expand any finding to inspect Why it matters, Recommended remediation, raw Evidence JSON, and a direct Open in IBM Verify Admin Console deep link.",
      "Switch to the NHI / API client inventory tab to search all API clients by name or entitlement (e.g., manageAPIClients) and spot over-privileged machine identities.",
    ],
    verifyApis: [
      "GET /v1.0/applications (+ detail hydration)",
      "GET /v1.0/apiclients",
      "GET /v5.0/policy/auth",
      "GET /v1.0/events (24h window)",
    ],
    requiredEntitlements: [
      "Read applications",
      "Read API clients",
      "Read access policies",
      "Read reports",
    ],
    tips: [
      {
        title: "Eliminate God-Mode API Clients",
        detail:
          "Never combine manageAPIClients with manageUsers/manageApplications on a single automation token — split by workload and attach IP Filter allowlists.",
      },
      {
        title: "Retire OAuth 2.0 ROPC & Implicit Grants",
        detail:
          "OAuth 2.1 removes Resource Owner Password Credentials (password) and Implicit flows. Migrate user sign-ins to Authorization Code + PKCE (S256).",
      },
    ],
    links: [
      {
        title: "IETF OAuth 2.0 Security Best Current Practice (RFC 9700)",
        url: "https://datatracker.ietf.org/doc/html/rfc9700",
        source: "IETF RFC",
        summary: "Modern OAuth security guidance covering PKCE enforcement, exact redirect matching, and deprecating ROPC/Implicit.",
      },
      {
        title: "OWASP Non-Human Identities Top 10",
        url: "https://owasp.org/www-project-non-human-identities-top-10/",
        source: "OWASP",
        summary: "Best practices for governing API keys, OAuth clients, least-privilege scopes, and secret rotation.",
      },
    ],
    cheatSheet: {
      tabLabel: "Rules Ref",
      searchPlaceholder: "Filter audit rules (NHI-001, OIDC-001)...",
      items: [
        {
          term: "NHI-001",
          badge: "Critical",
          summary: "Over-privileged API client holding >= 25 entitlements or manageAPIClients + manageUsers/manageApplications.",
        },
        {
          term: "NHI-002",
          badge: "High",
          summary: "Enabled privileged API client (>= 4 write scopes) with zero IP Filter allowlists configured.",
        },
        {
          term: "NHI-003",
          badge: "Medium",
          summary: "Tenant has > 50 registered API clients (NHI sprawl increases secret rotation & audit risk).",
        },
        {
          term: "OIDC-001",
          badge: "Critical",
          summary: "Deprecated OAuth 2.0 grant enabled: ROPC (password) or Implicit (removed in OAuth 2.1).",
        },
        {
          term: "OIDC-002 / OIDC-003",
          badge: "High",
          summary: "Authorization Code app missing PKCE (S256) or using plaintext http:// / wildcard redirect URIs.",
        },
        {
          term: "OIDC-005",
          badge: "Medium",
          summary: "Access token lifetime exceeds 3600s (60 min) — stateless JWTs stay valid after session revocation.",
        },
        {
          term: "POL-001 / TEL-001",
          badge: "Medium / High",
          summary: "0 custom access policies configured (POL-001) or >= 30% failure rate in 24h audit events (TEL-001).",
        },
      ],
    },
  },

  "/mcp": {
    route: "/mcp",
    title: "Local MCP Server Guide",
    subtitle: "Read-only Model Context Protocol (JSON-RPC 2.0) for AI agents",
    purpose:
      "Exposes Verify Studio's 7 read-only tenant intelligence tools over standard MCP Streamable HTTP (/api/mcp) and a zero-dependency stdio bridge so AI coding agents can troubleshoot Verify issues without ever seeing raw API secrets.",
    howToSteps: [
      "Confirm the top-right status badge shows MCP server online · 7 read-only tools.",
      "Copy either the Streamable HTTP config (http://localhost:10100/api/mcp) or the Stdio bridge config (npm run mcp:stdio) into Antigravity, Cursor, Claude Desktop, or VS Code.",
      "Use the Interactive MCP Tool Playground below to select any tool, customize JSON arguments, and execute a real JSON-RPC 2.0 tools/call request.",
      "Expand View raw JSON-RPC request envelope to inspect the exact protocol framing sent over the wire.",
    ],
    verifyApis: [
      "POST /api/mcp (JSON-RPC 2.0: initialize, tools/list, tools/call)",
      "GET /api/mcp (health & tool manifest)",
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
          summary: "Handshake returning protocolVersion (2024-11-05), serverInfo, and read-only tools capability.",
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
      "Provides keyboard-first SCIM 2.0 search across IBM Security Verify Cloud Directory users and groups, plus a unified User 360° Inspector combining full SCIM profile attributes, group memberships, 7-day authentication activity, enrolled MFA factors, and active OAuth grants.",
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
      "GET /v2.0/factors & GET/DELETE /v1.0/endpoint/default/grants",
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
          "IBM Security Verify SCIM /v2.0/Users and /v2.0/Groups require Accept: application/scim+json (sending application/json returns HTTP 406 CSIAI0211E).",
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
        title: "IBM Security Verify SCIM 2.0 Users API",
        url: "https://docs.verify.ibm.com/verify/reference/getusers",
        source: "IBM Verify API",
        summary: "Filtering, pagination, and IBM/Enterprise SCIM user extensions on /v2.0/Users.",
      },
      {
        title: "IBM Security Verify SCIM 2.0 Groups API",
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
        title: "IBM Security Verify Multi-Factor Authentication APIs",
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
    subtitle: "No-code branding, WCAG contrast checks & Verify ZIP export",
    purpose:
      "Eliminates the slow download-edit-rezip-upload loop for IBM Security Verify login branding by providing live sandboxed previews of Login, MFA Challenge, and OIDC Consent screens with real-time WCAG AA contrast validation and one-click ZIP export.",
    howToSteps: [
      "Select a live theme target loaded from GET /v1.0/branding/themes (e.g., default) or start from one of the 4 curated WCAG-verified presets.",
      "Adjust brand headline, subtitle, footer copy, colors, corner radius, and optional custom CSS while watching the live sandboxed preview update immediately.",
      "Toggle between Login page, MFA challenge, and OIDC consent screens — and Desktop vs Mobile viewports — while checking the WCAG AA contrast badges.",
      "Click Download Verify ZIP to export a structured templates/common/styles.css archive, or unlock Safe Mode to push styles.css directly via PUT /v1.0/branding/themes/{id}.",
    ],
    verifyApis: [
      "GET /v1.0/branding/themes",
      "PUT /v1.0/branding/themes/{themeId}/templates/common/styles.css (Safe Mode gated)",
    ],
    requiredEntitlements: ["Read themes / Manage themes"],
    tips: [
      {
        title: "Keep Contrast >= 4.5:1 (WCAG AA)",
        detail:
          "Verify Studio calculates live relative luminance ratios for both button text and card body text so you never ship an inaccessible sign-in screen.",
      },
      {
        title: "Sandboxed Zero-Script Preview",
        detail:
          "The live preview iframe runs with sandbox=\"\" so custom CSS is safely isolated from the Verify Studio workbench.",
      },
    ],
    links: [
      {
        title: "IBM Security Verify Branding & Theme Customization",
        url: "https://docs.verify.ibm.com/verify/docs/manage-themes",
        source: "IBM Verify Docs",
        summary: "Directory structure of Verify theme ZIP bundles, templates/common/styles.css, and theme registration.",
      },
      {
        title: "WCAG 2.1 Contrast (Minimum) Understanding",
        url: "https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html",
        source: "W3C WAI",
        summary: "Accessibility contrast ratio guidelines (4.5:1 AA normal text, 3:1 large text).",
      },
    ],
    cheatSheet: {
      tabLabel: "Theme CSS",
      searchPlaceholder: "Filter Verify CSS selectors or bundle paths...",
      items: [
        {
          term: "templates/common/styles.css",
          badge: "Bundle Path",
          summary: "Primary CSS override stylesheet inside a Verify theme ZIP archive.",
        },
        {
          term: ".cs-content / .cs-card",
          badge: "Selector",
          summary: "Targets the centered login, MFA challenge, and consent card surface.",
        },
        {
          term: ".cs-button-primary",
          badge: "Selector",
          summary: "Primary submit button across Verify login, MFA verify, and OIDC consent pages.",
        },
        {
          term: "WCAG AA (>= 4.5:1)",
          badge: "Accessibility",
          summary: "Minimum contrast ratio for normal body text and button labels; >= 7.0:1 achieves AAA.",
        },
      ],
    },
  },

  "/passkey": {
    route: "/passkey",
    title: "OAuth 2.1 & Passkey Lab Guide",
    subtitle: "DPoP (RFC 9449), PAR (RFC 9126), Token Exchange & FIDO2",
    purpose:
      "Interactive cryptographic lab for testing next-generation OAuth 2.1 and phishing-resistant FIDO2/Passkey capabilities against your live IBM Security Verify tenant.",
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
    title: "Flow Linter & Visual Diff Guide",
    subtitle: "Static security analysis & topology diff for Verify Flows",
    purpose:
      "Statically analyzes live or exported IBM Security Verify Identity Orchestration flows for hardcoded credentials, plaintext HTTP callouts, unhandled error branches, unreachable orphan nodes, and Dev vs Prod drift.",
    howToSteps: [
      "Choose a live tenant flow, select one of the built-in sample flows (Dev Draft vs Prod Hardened), or click Import Flow JSON to load an exported Verify Flow file.",
      "Inspect the interactive SVG Topology Graph — red borders flag nodes with lint errors and dashed borders flag unreachable orphan nodes.",
      "Review each static finding (FLOW-001 through FLOW-005) and its fix advice, then click Copy lint report for PR or change-control documentation.",
      "Switch to Visual Flow Diff to compare any two flow versions side-by-side by added, removed, and modified nodes and transitions.",
    ],
    verifyApis: [
      "GET /v1.0/flows (or /v1.0/workflows)",
      "Local Verify Flow JSON parser & graph analyzer",
    ],
    requiredEntitlements: ["Read flows (optional — JSON import works offline)"],
    tips: [
      {
        title: "Never Hardcode Connector Tokens (FLOW-001)",
        detail:
          "Always reference secrets via Verify's secret placeholder syntax (e.g., ${secrets.CRM_API_TOKEN}) instead of embedding literal API keys in flow definitions.",
      },
      {
        title: "Always Wire Error Branches on HTTP Nodes (FLOW-002)",
        detail:
          "External webhook outages will stall user registration or login flows unless every HTTP callout has an explicit error/timeout fallback edge.",
      },
    ],
    links: [
      {
        title: "IBM Security Verify Flow Designer Overview",
        url: "https://docs.verify.ibm.com/verify/docs/flow-designer",
        source: "IBM Verify Docs",
        summary: "Building, versioning, and publishing Identity Orchestration journeys in Verify SaaS.",
      },
      {
        title: "IBM Security Verify Flow Designer HTTP & Webhook Tasks",
        url: "https://docs.verify.ibm.com/verify/docs/flow-designer-tasks",
        source: "IBM Verify Docs",
        summary: "Configuring external callouts, error handling branches, and secret references.",
      },
    ],
    cheatSheet: {
      tabLabel: "Lint Rules",
      searchPlaceholder: "Filter FLOW-001..005 lint rules...",
      items: [
        {
          term: "FLOW-001",
          badge: "Critical",
          summary: "Hardcoded API key, bearer token, password, or client_secret literal inside node configuration.",
          code: `Use \${secrets.MY_API_TOKEN} instead of literal tokens`,
        },
        {
          term: "FLOW-002",
          badge: "High",
          summary: "External HTTP / webhook connector node missing an error or timeout fallback edge.",
        },
        {
          term: "FLOW-003",
          badge: "High",
          summary: "Plaintext http:// external connector URL (non-localhost) exposes PII and tokens in transit.",
        },
        {
          term: "FLOW-004",
          badge: "Medium",
          summary: "Unreachable / orphan node with no transition path from the Start node (detected via BFS).",
        },
        {
          term: "FLOW-005",
          badge: "Medium",
          summary: "Transition cycle detected via DFS — confirm bounded retry counters prevent infinite loops.",
        },
      ],
    },
  },

  "/celx": {
    route: "/celx",
    title: "CELx Playground Guide",
    subtitle: "Real-time expression evaluator & multi-persona unit tester",
    purpose:
      "Lets Verify admins write, debug, and unit-test CELx expressions (for OIDC custom claims, SAML assertions, attribute functions, and access policies) against live Cloud Directory attributes and real user personas with zero eval().",
    howToSteps: [
      "Pick a starter recipe (e.g., Extract APP_* groups, Extract corporate email domain, or Conditional MFA step-up) or type your own CELx expression.",
      "Click any live attribute chip from your tenant's Cloud Directory Attributes panel to append it directly into your expression.",
      "Watch the Multi-Persona Test Matrix evaluate your expression instantaneously across 5 live users from your tenant — click any persona row to inspect or edit its JSON context.",
      "Use Copy to paste the verified expression straight into your Verify OIDC/SAML attribute mapping or attribute function.",
    ],
    verifyApis: [
      "GET /v1.0/attributes (live Cloud Directory schema)",
      "GET /v2.0/Users?count=5 (sanitized live user personas)",
      "GET /v1.0/functions (attribute functions count)",
    ],
    requiredEntitlements: [
      "Read attributes",
      "Read users (optional, for live user test personas)",
    ],
    tips: [
      {
        title: "Guard Optional Attributes with has()",
        detail:
          "Use has(user.givenName) or check .contains('@') before splitting strings so users with incomplete profiles never cause runtime claim errors.",
      },
      {
        title: "Safe Zero-Eval AST Engine",
        detail:
          "Expressions run inside a custom recursive-descent CELx AST evaluator supporting idsuser.get(), has(), .filter(), .map(), .exists(), ternaries, and string helpers.",
      },
    ],
    links: [
      {
        title: "IBM Security Verify Attribute Functions & CEL Expressions",
        url: "https://docs.verify.ibm.com/verify/docs/manage-attribute-functions",
        source: "IBM Verify Docs",
        summary: "Using CELx attribute functions to transform Cloud Directory values for SSO claims and policies.",
      },
      {
        title: "Common Expression Language (CEL) Language Definition",
        url: "https://github.com/google/cel-spec/blob/master/doc/langdef.md",
        source: "CEL Spec",
        summary: "Syntax reference for CEL macros (has, all, exists, filter, map), operators, and types.",
      },
    ],
    cheatSheet: {
      tabLabel: "CELx Syntax",
      searchPlaceholder: "Filter CELx helpers, macros, or methods...",
      items: [
        {
          term: "idsuser.get(\"attr\")",
          badge: "Verify Helper",
          summary: "Safely reads a Cloud Directory attribute from the current user profile (returns empty string if missing).",
          code: `idsuser.get("email").split("@")[1]`,
        },
        {
          term: "has(expr)",
          badge: "Guard Macro",
          summary: "Returns true when a field exists and is non-empty without throwing on missing properties.",
          code: `has(user.givenName) ? user.givenName : user.userName`,
        },
        {
          term: ".filter(x, cond) / .map(x, expr)",
          badge: "List Macros",
          summary: "Filters and transforms Cloud Directory group arrays into clean OIDC/SAML role claims.",
          code: `groupIds.filter(g, g.startsWith("APP_")).map(g, g.lowerAscii())`,
        },
        {
          term: ".exists(x, cond) / .all(x, cond)",
          badge: "Boolean Macros",
          summary: "Checks whether any or all list elements satisfy a condition (ideal for MFA step-up rules).",
          code: `groupIds.exists(g, g.contains("admin"))`,
        },
        {
          term: "String Methods",
          badge: "Built-ins",
          summary: ".contains(), .startsWith(), .endsWith(), .matches(), .lowerAscii(), .upperAscii(), .trim(), .split(), .replace(), .size().",
        },
      ],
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
