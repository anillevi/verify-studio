/**
 * Dry run for the App Wizard: before anything is created, show exactly what
 * the POST /v1.0/applications call would change on the tenant, compared with
 * what is already there, and flag risky or broken choices.
 *
 * Pure function: no network. The wizard passes in the tenant's current
 * application list (already fetched for the hub).
 */
import type { VerifyApplicationSummary, WizardConfigState } from "@/lib/types";
import { validateApplicationRequest, type PayloadIssue } from "@/lib/verify-api/schemas/application";

export type DryRunSeverity = "info" | "warning" | "blocker";

export interface DryRunFinding {
  id: string;
  severity: DryRunSeverity;
  title: string;
  detail: string;
  /** Concept id from src/lib/concepts.ts, for the "learn more" link. */
  conceptId?: string;
}

export interface DryRunChange {
  /** "create" for new object, "set" for a field value on it. */
  op: "create" | "set";
  field: string;
  value: string;
}

export interface WizardDryRun {
  calls: { method: string; path: string; why: string }[];
  changes: DryRunChange[];
  findings: DryRunFinding[];
  issues: PayloadIssue[];
  /** True when nothing blocks the create. */
  canCreate: boolean;
}

const RISKY_REDIRECT_HOSTS = ["localhost", "127.0.0.1"];

function redirectFindings(uris: string[]): DryRunFinding[] {
  const out: DryRunFinding[] = [];
  for (const u of uris) {
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      out.push({
        id: `redirect-invalid:${u}`,
        severity: "blocker",
        title: "Redirect URI is not a valid URL",
        detail: `'${u}' can't be parsed. Verify compares redirect URIs exactly, so a malformed one can never match.`,
        conceptId: "redirect_uri",
      });
      continue;
    }
    if (u.includes("*")) {
      out.push({
        id: `redirect-wildcard:${u}`,
        severity: "blocker",
        title: "Wildcard in a redirect URI",
        detail: `'${u}' contains '*'. Redirect URIs are matched exactly; a wildcard won't match the real callback and invites open-redirect abuse.`,
        conceptId: "redirect_uri",
      });
    }
    const local = RISKY_REDIRECT_HOSTS.includes(url.hostname);
    if (url.protocol === "http:" && !local) {
      out.push({
        id: `redirect-http:${u}`,
        severity: "warning",
        title: "Plain http redirect URI",
        detail: `'${u}' sends the authorization code over an unencrypted connection. Use https outside localhost.`,
        conceptId: "redirect_uri",
      });
    }
    if (local) {
      out.push({
        id: `redirect-local:${u}`,
        severity: "info",
        title: "Local development redirect URI",
        detail: `'${u}' only works on a developer machine. Remove it before the app goes to production.`,
        conceptId: "redirect_uri",
      });
    }
  }
  return out;
}

export function buildWizardDryRun(
  config: WizardConfigState,
  payload: Record<string, unknown>,
  existingApps: VerifyApplicationSummary[]
): WizardDryRun {
  const issues = validateApplicationRequest(payload).issues;
  const findings: DryRunFinding[] = [];
  const name = config.appName.trim();

  const clash = existingApps.find((a) => a.name.trim().toLowerCase() === name.toLowerCase());
  if (clash) {
    findings.push({
      id: "name-clash",
      severity: "warning",
      title: "An application with this name already exists",
      detail: `'${clash.name}' (${clash.id}) is already on this tenant. Two apps with the same name confuse users on the launchpad and admins in reports.`,
    });
  }

  const changes: DryRunChange[] = [
    { op: "create", field: "application", value: name || "(no name)" },
    { op: "set", field: "protocol", value: config.protocol === "oidc" ? "OpenID Connect" : "SAML 2.0" },
  ];

  if (config.protocol === "oidc") {
    const grants = [
      config.grantTypes.authorizationCode && "authorization_code",
      config.grantTypes.clientCredentials && "client_credentials",
      config.grantTypes.refreshToken && "refresh_token",
    ].filter(Boolean) as string[];
    changes.push(
      { op: "set", field: "grant types", value: grants.join(", ") || "(none)" },
      { op: "set", field: "client type", value: config.isPublicClient ? "public (no client secret)" : "confidential (Verify generates a client secret)" },
      { op: "set", field: "PKCE required", value: config.requirePkce ? "yes" : "no" },
      { op: "set", field: "redirect URIs", value: config.redirectUris.join("  ") || "(none)" },
      { op: "set", field: "access token lifetime", value: `${config.accessTokenLifetime} s` }
    );
    if (config.grantTypes.authorizationCode) findings.push(...redirectFindings(config.redirectUris));
    if (config.grantTypes.authorizationCode && !config.requirePkce) {
      findings.push({
        id: "no-pkce",
        severity: config.isPublicClient ? "blocker" : "warning",
        title: config.isPublicClient ? "Public client without PKCE" : "PKCE is off",
        detail: config.isPublicClient
          ? "A public client has no secret, so PKCE is the only thing that stops a stolen authorization code being redeemed. Turn it on."
          : "PKCE also protects confidential clients against code interception. It costs nothing to enable.",
        conceptId: "pkce",
      });
    }
    if (config.accessTokenLifetime > 86400) {
      findings.push({
        id: "long-token",
        severity: "warning",
        title: "Access tokens live longer than a day",
        detail: `${config.accessTokenLifetime} seconds is long for a bearer token. A leaked token stays usable for that whole time.`,
      });
    }
  } else {
    changes.push(
      { op: "set", field: "SP entity ID (providerId)", value: config.providerId },
      { op: "set", field: "ACS URL", value: config.acsUrl },
      { op: "set", field: "NameID format", value: config.nameIdFormat },
      { op: "set", field: "signing", value: [config.signAssertion && "assertion", config.signResponse && "response"].filter(Boolean).join(" + ") || "nothing signed" }
    );
    findings.push({
      id: "saml-assertion-signing-undocumented",
      severity: "info",
      title: "Assertion signing is not a documented request field",
      detail:
        "IBM's documented request body has signAuthnResponse (sign the whole response) but no separate field for signing the assertion, so the 'Sign SAML Assertion' choice is not sent. Check the signing settings in the admin console after the app is created.",
      conceptId: "sign_assertion_response",
    });
    if (!config.signAssertion && !config.signResponse) {
      findings.push({
        id: "saml-unsigned",
        severity: "blocker",
        title: "Nothing is signed",
        detail: "With neither the assertion nor the response signed, the service provider can't tell a real login from a forged one.",
        conceptId: "sign_assertion_response",
      });
    }
    try {
      if (new URL(config.acsUrl).protocol !== "https:") {
        findings.push({
          id: "acs-http",
          severity: "warning",
          title: "ACS URL is not https",
          detail: "The SAML assertion is posted through the user's browser to this URL. Without TLS anyone on the network can read it.",
        });
      }
    } catch {
      /* the schema issue already covers an unparseable URL */
    }
  }

  const calls = [
    { method: "POST", path: "/v1.0/applications", why: "Create the application with the settings below." },
  ];
  if (config.entitlementMode === "all_users_and_groups") {
    changes.push({ op: "set", field: "who can sign in", value: "everyone in the directory (birthright access)" });
    calls.push({
      method: "POST",
      path: "/v1.0/owner/applications/{applicationId}/entitlements",
      why: "Grant access to all users and groups (birthRightAccess: true).",
    });
  } else if (config.assignedGroups.length > 0) {
    changes.push({ op: "set", field: "who can sign in", value: `only members of: ${config.assignedGroups.join(", ")}` });
    calls.push({
      method: "POST",
      path: "/v1.0/owner/applications/{applicationId}/entitlements",
      why: `Entitle ${config.assignedGroups.length} group(s) to the application.`,
    });
  } else {
    changes.push({ op: "set", field: "who can sign in", value: "nobody yet (no users or groups entitled)" });
    findings.push({
      id: "no-entitlements",
      severity: "warning",
      title: "Nobody will be able to sign in yet",
      detail:
        "The app is created with no entitled users or groups, so every sign-in fails with \"Only entitled users can single sign-on to the application.\" Pick at least one group, or entitle users after creation.",
      conceptId: "entitlements",
    });
  }

  if (issues.length > 0) {
    findings.unshift({
      id: "schema",
      severity: "blocker",
      title: "The request body doesn't match IBM's documented schema",
      detail: issues.map((i) => `${i.path || "(body)"}: ${i.message}`).join(" · "),
    });
  }

  return {
    calls,
    changes,
    findings,
    issues,
    canCreate: !findings.some((f) => f.severity === "blocker") && Boolean(name),
  };
}
