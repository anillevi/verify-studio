/**
 * Posture rules as versioned data. Each rule says what it checks, why it
 * matters (with sources), how to fix it, and where in the console. Bump
 * `version` whenever a rule's logic or severity changes, so history shows
 * when a score moved because of the rule rather than the tenant.
 *
 * Facts used here (checked 2026-12-17):
 * - API client ipFilterOp: "allow" | "deny" | null; null = IP filter disabled (createapiclient).
 * - Entitlement ids: IBM's list in createapiclient (entitlement-catalog.ts).
 * - Access policies: GET /v5.0/policyvault/accesspolicy returns predefined and tenant
 *   policies; meta.predefined marks IBM's (listaccesspolicies).
 * - OIDC: requirePkceVerification, grantTypes.ropc/implicit, doNotGenerateClientSecret,
 *   accessTokenExpiry (seconds) (createapplication).
 * - SAML: signAuthnResponse = "IdP will sign the SAML authentication response" (createapplication).
 * - RFC 9700: ROPC MUST NOT be used (§2.4); implicit SHOULD NOT (§2.1.2); public
 *   clients MUST use PKCE (§2.1.1); exact redirect URI matching (§2.1).
 */
import { profileEntitlements, TAKEOVER_ENTITLEMENTS } from "@/lib/posture/entitlement-risk";
import type { PostureInput, RuleHit } from "@/lib/posture/types";
import type { FeedId } from "@/lib/posture/feeds";
import { GOVERNANCE_RULES } from "@/lib/posture/rules-governance";

const REF = "https://docs.verify.ibm.com/verify/reference";
const RFC9700 = "https://www.rfc-editor.org/rfc/rfc9700";
const IBM_API_CLIENTS = "https://www.ibm.com/docs/en/security-verify?topic=access-managing-api-clients";
export const RULES_VERIFIED_AT = "2026-12-17";

export type PostureSeverity = "critical" | "high" | "medium" | "low";
export type PosturePillar = "nhi" | "apps" | "policies" | "telemetry" | "governance";

export interface PostureRule {
  id: string;
  version: number;
  severity: PostureSeverity;
  pillar: PosturePillar;
  title: string;
  /** Why this matters, for someone new to Verify. */
  rationale: string;
  fix: string;
  /** Where to fix it in the Verify admin console (menu path, not a URL). */
  consolePath: string;
  /** Admin console URL path, appended to the tenant URL. */
  adminPath: string;
  sources: { label: string; url: string }[];
  /** What the rule could not check, when relevant. */
  limits?: string;
  /** Governance rules: which Phase 7 feed they read (rules-governance.ts). */
  feed?: FeedId;
  /** Verify Studio page that explains and fixes it. */
  studioHref?: string;
  evaluate: (input: PostureInput) => RuleHit[];
}

const enabledClients = (i: PostureInput) => i.apiClients.filter((c) => c.enabled);
const oidcApps = (i: PostureInput) => i.apps.filter((a) => a.protocol === "oidc");

const CORE_RULES: PostureRule[] = [
  {
    id: "NHI-001",
    version: 2,
    severity: "critical",
    pillar: "nhi",
    title: "API client can take over the tenant",
    rationale:
      "Some entitlements let a client widen its own access: manageAPIClients can create new API clients and pass entitlements on to them, manageAdminGroup can make anyone an administrator. If that client's secret leaks, the attacker gets a foothold that survives rotating the secret.",
    fix: "Move the takeover entitlement to a separate client used only by people (or remove it), and keep automation clients to the entitlements their task needs.",
    consolePath: "Security → API access → (client) → Edit → Entitlements",
    adminPath: "/ui/admin/security/api-access",
    sources: [
      { label: "IBM Verify: Managing API clients (manageAPIClients passes entitlements on)", url: IBM_API_CLIENTS },
      { label: "Verify API: entitlement list (createapiclient)", url: `${REF}/createapiclient` },
    ],
    evaluate: (i) =>
      enabledClients(i).flatMap((c) => {
        const p = profileEntitlements(c.entitlements);
        return p.takeover.length
          ? [{
              resourceId: c.id,
              resourceName: c.clientName,
              resourceType: "API Client" as const,
              detail: `Holds ${p.takeover.join(", ")}. ${p.takeover.map((e) => TAKEOVER_ENTITLEMENTS[e]).join(" ")}`,
              evidence: { takeover: p.takeover, total: c.entitlements.length },
            }]
          : [];
      }),
  },
  {
    id: "NHI-002",
    version: 2,
    severity: "high",
    pillar: "nhi",
    title: "API client that can change things has no IP filter",
    rationale:
      "A client secret is a password for a machine. Without an IP filter, anyone who copies it can use it from anywhere. Verify can limit token issuance and use to an allow list of addresses.",
    fix: "Turn on IP filtering with an allow list of the addresses the automation runs from (for example the CI runners' NAT range).",
    consolePath: "Security → API access → (client) → Edit → IP filter",
    adminPath: "/ui/admin/security/api-access",
    sources: [
      { label: "Verify API: ipFilterOp (null = disabled)", url: `${REF}/createapiclient` },
      { label: "IBM Verify: Managing API clients (IP filter)", url: IBM_API_CLIENTS },
    ],
    evaluate: (i) =>
      enabledClients(i)
        .filter((c) => c.ipFilterOp !== "allow")
        .flatMap((c) => {
          const p = profileEntitlements(c.entitlements);
          const writes = [...p.takeover, ...p.write, ...p.secretRead];
          if (!writes.length) return [];
          const why = c.ipFilterOp === "deny" ? "Its IP filter is a deny list, which still lets every other address in." : "Its IP filter is off.";
          return [{
            resourceId: c.id,
            resourceName: c.clientName,
            resourceType: "API Client" as const,
            detail: `${why} It can ${writes.length} write or secret-reading action(s), e.g. ${writes.slice(0, 3).join(", ")}.`,
            evidence: { ipFilterOp: c.ipFilterOp, writes },
          }];
        }),
  },
  {
    id: "NHI-003",
    version: 1,
    severity: "high",
    pillar: "nhi",
    title: "API client can read other clients' secrets",
    rationale:
      "Entitlements ending in …AndClientSecret (for example readAPIClientsAndClientSecret, readAppConfigAndClientSecret) return the secrets of other clients or apps. One leaked client then exposes many.",
    fix: "Use the read entitlement without the secret (readAPIClients, readAppConfig) unless the task really needs secrets.",
    consolePath: "Security → API access → (client) → Edit → Entitlements",
    adminPath: "/ui/admin/security/api-access",
    sources: [{ label: "Verify API: entitlement list (createapiclient)", url: `${REF}/createapiclient` }],
    evaluate: (i) =>
      enabledClients(i).flatMap((c) => {
        const p = profileEntitlements(c.entitlements);
        return p.secretRead.length
          ? [{ resourceId: c.id, resourceName: c.clientName, resourceType: "API Client" as const, detail: `Holds ${p.secretRead.join(", ")}.`, evidence: { secretRead: p.secretRead } }]
          : [];
      }),
  },
  {
    id: "NHI-004",
    version: 2,
    severity: "low",
    pillar: "nhi",
    title: "Entitlements IBM's table doesn't describe",
    rationale:
      "IBM's published entitlement table doesn't cover every id a tenant can hold (newer features appear first in the product). Without a description, a reviewer can't tell what these allow, so they get skipped in reviews.",
    fix: "Look the ids up in the admin console's API client editor (it shows a name for each) and remove any the client's job doesn't need.",
    consolePath: "Security → API access → (client) → Edit → Entitlements",
    adminPath: "/ui/admin/security/api-access",
    sources: [{ label: "Verify API: entitlement table (createapiclient)", url: `${REF}/createapiclient` }],
    limits: "Undocumented ids are still treated as 'changes things' (manage…) or 'reads' (read…) by their prefix in the other rules.",
    evaluate: (i) => {
      const byId = new Map<string, string[]>();
      for (const c of i.apiClients)
        for (const e of profileEntitlements(c.entitlements).unknown) byId.set(e, [...(byId.get(e) ?? []), c.clientName]);
      if (!byId.size) return [];
      const ids = [...byId.keys()].sort();
      const clients = new Set([...byId.values()].flat());
      return [{
        resourceId: "tenant",
        resourceName: i.tenantLabel,
        resourceType: "API Client" as const,
        detail: `${ids.length} id(s) on ${clients.size} client(s): ${ids.slice(0, 12).join(", ")}${ids.length > 12 ? "…" : ""}.`,
        evidence: { ids, clients: clients.size },
      }];
    },
  },
  {
    id: "OIDC-001",
    version: 2,
    severity: "critical",
    pillar: "apps",
    title: "App uses the password (ROPC) grant",
    rationale:
      "With ROPC the app collects the user's password itself and sends it to Verify. Passkeys, push and adaptive access can't run, and users learn to type passwords into apps. RFC 9700 says it MUST NOT be used.",
    fix: "Switch the app to Authorization Code with PKCE (people) or Client Credentials (machines), then untick Resource owner password credentials.",
    consolePath: "Applications → (app) → Sign-on → Grant types",
    adminPath: "/ui/admin/applications",
    sources: [
      { label: "RFC 9700 §2.4: ROPC MUST NOT be used", url: `${RFC9700}#section-2.4` },
      { label: "Verify API: grantTypes.ropc (createapplication)", url: `${REF}/createapplication` },
    ],
    evaluate: (i) =>
      oidcApps(i)
        .filter((a) => a.grantTypes.includes("password"))
        .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "OIDC App" as const, detail: `Grant types: ${a.grantTypes.join(", ")}.`, evidence: { grantTypes: a.grantTypes } })),
  },
  {
    id: "OIDC-006",
    version: 1,
    severity: "high",
    pillar: "apps",
    title: "App uses the implicit grant",
    rationale:
      "The implicit grant returns tokens in the browser's URL, where they leak through history, logs and Referer headers. RFC 9700 says clients SHOULD NOT use it.",
    fix: "Use Authorization Code with PKCE instead and untick Implicit.",
    consolePath: "Applications → (app) → Sign-on → Grant types",
    adminPath: "/ui/admin/applications",
    sources: [
      { label: "RFC 9700 §2.1.2: implicit grant", url: `${RFC9700}#section-2.1.2` },
      { label: "Verify API: grantTypes.implicit (createapplication)", url: `${REF}/createapplication` },
    ],
    evaluate: (i) =>
      oidcApps(i)
        .filter((a) => a.grantTypes.includes("implicit"))
        .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "OIDC App" as const, detail: "Implicit is enabled.", evidence: { grantTypes: a.grantTypes } })),
  },
  {
    id: "OIDC-002",
    version: 2,
    severity: "high",
    pillar: "apps",
    title: "Sign-in app doesn't require PKCE",
    rationale:
      "PKCE ties the authorization code to the app that asked for it, so a stolen code is useless. RFC 9700 requires it for public clients (apps with no secret) and recommends it for all.",
    fix: "Tick 'Require proof key for code exchange (PKCE) verification' on the app.",
    consolePath: "Applications → (app) → Sign-on → PKCE verification",
    adminPath: "/ui/admin/applications",
    sources: [
      { label: "RFC 9700 §2.1.1: PKCE", url: `${RFC9700}#section-2.1.1` },
      { label: "Verify API: requirePkceVerification (createapplication)", url: `${REF}/createapplication` },
    ],
    evaluate: (i) =>
      oidcApps(i)
        .filter((a) => a.grantTypes.includes("authorization_code") && !a.requirePkce)
        .map((a) => ({
          resourceId: a.id,
          resourceName: a.name,
          resourceType: "OIDC App" as const,
          detail: a.isPublicClient ? "Public client (no secret) without PKCE: RFC 9700 says MUST." : "Confidential client without PKCE: RFC 9700 recommends it.",
          evidence: { isPublicClient: Boolean(a.isPublicClient) },
        })),
  },
  {
    id: "OIDC-003",
    version: 2,
    severity: "high",
    pillar: "apps",
    title: "Redirect URI uses a wildcard or plain HTTP",
    rationale:
      "The redirect URI is where Verify sends the authorization code. A wildcard or an http:// address (other than this computer) lets the code go somewhere you don't control. Authorization servers must compare redirect URIs exactly.",
    fix: "Register each exact https:// redirect URI the app uses and remove wildcards.",
    consolePath: "Applications → (app) → Sign-on → Redirect URIs",
    adminPath: "/ui/admin/applications",
    sources: [{ label: "RFC 9700 §2.1: exact redirect URI matching", url: `${RFC9700}#section-2.1` }],
    evaluate: (i) =>
      oidcApps(i).flatMap((a) => {
        const risky = a.redirectUris.filter((u) => {
          const l = u.toLowerCase().trim();
          return l.includes("*") || (l.startsWith("http://") && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/.test(l));
        });
        return risky.length ? [{ resourceId: a.id, resourceName: a.name, resourceType: "OIDC App" as const, detail: risky.join(", "), evidence: { risky } }] : [];
      }),
  },
  {
    id: "OIDC-004",
    version: 2,
    severity: "medium",
    pillar: "apps",
    title: "Production app redirects to localhost",
    rationale:
      "A localhost redirect is for development. On a production tenant, any program listening on that port of the user's computer can receive real codes.",
    fix: "Remove localhost redirect URIs from production apps; keep a separate development app on a development tenant.",
    consolePath: "Applications → (app) → Sign-on → Redirect URIs",
    adminPath: "/ui/admin/applications",
    sources: [{ label: "RFC 9700 §2.1: redirect URIs", url: `${RFC9700}#section-2.1` }],
    limits: "Only runs when the tenant is labelled Prod in Verify Studio.",
    evaluate: (i) =>
      i.environment !== "Prod"
        ? []
        : oidcApps(i)
            .filter((a) => a.redirectUris.some((u) => /\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(u)))
            .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "OIDC App" as const, detail: "Has a localhost redirect URI.", evidence: {} })),
  },
  {
    id: "OIDC-005",
    version: 2,
    severity: "low",
    pillar: "apps",
    title: "Access tokens live longer than an hour",
    rationale:
      "An access token keeps working until it expires, even after the user signs out or is disabled. The longer it lives, the longer a stolen one is useful.",
    fix: "Lower the access token lifetime (for example to 15–60 minutes) and use refresh tokens for longer sessions.",
    consolePath: "Applications → (app) → Sign-on → Token settings → Access token expiry",
    adminPath: "/ui/admin/applications",
    sources: [{ label: "Verify API: accessTokenExpiry, in seconds (createapplication)", url: `${REF}/createapplication` }],
    limits: "One hour is Verify Studio's threshold, not an IBM default.",
    evaluate: (i) =>
      oidcApps(i)
        .filter((a) => (a.accessTokenExpiry ?? 0) > 3600)
        .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "OIDC App" as const, detail: `${Math.round(a.accessTokenExpiry! / 60)} minutes.`, evidence: { accessTokenExpiry: a.accessTokenExpiry } })),
  },
  {
    id: "SAML-001",
    version: 2,
    severity: "high",
    pillar: "apps",
    title: "SAML assertions are sent to a plain-HTTP address",
    rationale: "The SAML response is the user's proof of sign-in. Over http:// anyone on the network can read it and replay it.",
    fix: "Change the Assertion Consumer Service URL to https://.",
    consolePath: "Applications → (app) → Sign-on → Assertion Consumer Service URL",
    adminPath: "/ui/admin/applications",
    sources: [{ label: "Verify API: assertionConsumerServiceUrl (createapplication)", url: `${REF}/createapplication` }],
    evaluate: (i) =>
      i.apps
        .filter((a) => a.protocol === "saml" && a.acsUrl?.toLowerCase().startsWith("http://"))
        .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "SAML App" as const, detail: a.acsUrl!, evidence: { acsUrl: a.acsUrl } })),
  },
  {
    id: "SAML-002",
    version: 2,
    severity: "low",
    pillar: "apps",
    title: "SAML response isn't signed",
    rationale:
      "Verify can sign the whole SAML response as well as the assertion. Signing the response protects everything the service provider reads, not just the assertion.",
    fix: "Tick 'Sign authentication response' if the service provider supports it.",
    consolePath: "Applications → (app) → Sign-on → Sign authentication response",
    adminPath: "/ui/admin/applications",
    sources: [{ label: "Verify API: signAuthnResponse (createapplication)", url: `${REF}/createapplication` }],
    limits: "Whether the assertion itself is signed isn't in the documented application fields, so it isn't checked.",
    evaluate: (i) =>
      i.apps
        .filter((a) => a.protocol === "saml" && a.signAuthnResponse === false)
        .map((a) => ({ resourceId: a.id, resourceName: a.name, resourceType: "SAML App" as const, detail: "signAuthnResponse is off.", evidence: {} })),
  },
  {
    id: "POL-001",
    version: 2,
    severity: "medium",
    pillar: "policies",
    title: "No custom access policies",
    rationale:
      "Access policies decide when to ask for MFA, block a risky sign-in or allow a trusted one. With only IBM's predefined policies, nothing is tuned to your apps.",
    fix: "Create a policy that requires MFA for sensitive apps (for example the admin console) and assign it to them.",
    consolePath: "Security → Access policies → Add policy",
    adminPath: "/ui/admin/security/access-policies",
    sources: [{ label: "Verify API: list access policies (meta.predefined)", url: `${REF}/listaccesspolicies` }],
    evaluate: (i) =>
      i.policies.accessible && i.policies.custom === 0
        ? [{ resourceId: "tenant", resourceName: i.tenantLabel, resourceType: "Access Policy", detail: `${i.policies.total} policies, all predefined.`, evidence: { total: i.policies.total } }]
        : [],
  },
  {
    id: "TEL-001",
    version: 1,
    severity: "medium",
    pillar: "telemetry",
    title: "Many recent events are failures",
    rationale:
      "A burst of failed sign-ins or API calls can mean password spraying, a broken redirect URI or an expired client secret. It's worth a look either way.",
    fix: "Open the failed events (HAR Autopsy's event correlator or Reports) and group them by app, client and source IP.",
    consolePath: "Reports → Authentication activity",
    adminPath: "/ui/admin/reports",
    sources: [{ label: "Verify API: get all events", url: `${REF}/getallevents` }],
    limits: "Looks at the latest 100 events from the last 24 hours; 30% is Verify Studio's threshold.",
    evaluate: (i) => {
      const e = i.events;
      if (!e.accessible || e.total < 10 || e.failures / e.total < 0.3) return [];
      return [{ resourceId: "tenant", resourceName: i.tenantLabel, resourceType: "Tenant Telemetry", detail: `${e.failures} of ${e.total} recent events failed.`, evidence: { ...e } }];
    },
  },
];

export const POSTURE_RULES: PostureRule[] = [...CORE_RULES, ...GOVERNANCE_RULES];

export const RULES_BY_ID = new Map(POSTURE_RULES.map((r) => [r.id, r]));
