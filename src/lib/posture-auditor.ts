export type PostureSeverity = "critical" | "high" | "medium" | "low" | "pass";
export type PosturePillar = "nhi" | "apps" | "policies" | "telemetry";

export interface PostureFinding {
  id: string;
  ruleId: string;
  severity: PostureSeverity;
  pillar: PosturePillar;
  title: string;
  resourceName: string;
  resourceType: "API Client" | "OIDC App" | "SAML App" | "Access Policy" | "Tenant Telemetry";
  summary: string;
  whyItMatters: string;
  remediation: string;
  verifyAdminPath: string;
  evidence?: Record<string, unknown>;
}

export interface AuditedApiClient {
  id: string;
  clientName: string;
  description?: string;
  enabled: boolean;
  entitlements: string[];
  highPrivEntitlements: string[];
  hasIpFilter: boolean;
  riskLevel: "critical" | "high" | "medium" | "low";
  created?: string;
}

export interface AuditedAppRecord {
  id: string;
  name: string;
  protocol: "oidc" | "saml" | "other";
  enabled: boolean;
  clientId?: string;
  isPublicClient?: boolean;
  requirePkce?: boolean;
  grantTypes: string[];
  redirectUris: string[];
  accessTokenExpiry?: number;
  refreshTokenExpiry?: number;
  entitlementType?: string;
  acsUrl?: string;
  signAssertion?: boolean;
  signResponse?: boolean;
}

export interface PostureScanInput {
  tenantLabel: string;
  tenantUrl: string;
  environment?: string;
  isDemo: boolean;
  apps: AuditedAppRecord[];
  apiClients: {
    id: string;
    clientName: string;
    description?: string;
    enabled: boolean;
    entitlements: string[];
    ipFilterCount: number;
    created?: string;
  }[];
  accessPoliciesCount: number;
  accessPoliciesAccessible: boolean;
  recentEventsTotal: number;
  recentEventsFailures: number;
  eventsAccessible: boolean;
  apiClientsAccessible: boolean;
}

export interface PostureScanReport {
  scannedAt: string;
  tenantLabel: string;
  tenantUrl: string;
  environment?: string;
  isDemo: boolean;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  pillarScores: Record<PosturePillar, number>;
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    pass: number;
  };
  inventory: {
    appsCount: number;
    apiClientsCount: number;
    highPrivApiClientsCount: number;
    accessPoliciesCount: number;
    recentEventsTotal: number;
    recentEventsFailures: number;
  };
  nhiInventory: AuditedApiClient[];
  findings: PostureFinding[];
}

const HIGH_PRIV_ENTITLEMENTS = new Set([
  "manageAPIClients",
  "manageUsers",
  "manageGroups",
  "manageApplications",
  "manageIdentitySources",
  "manageSecurity",
  "manageEnrollments",
  "manageAuth",
  "manageAllUserGroups",
  "manageTenantConfig",
  "manageSignOn",
  "managePrivacy",
  "manageUserGroups",
  "manageFederations",
]);

function isHighPrivilegeEntitlement(ent: string): boolean {
  if (HIGH_PRIV_ENTITLEMENTS.has(ent)) return true;
  return /^manage/i.test(ent) || /admin/i.test(ent) || /delete/i.test(ent);
}

const SEVERITY_ORDER: Record<PostureSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  pass: 4,
};

const SEVERITY_PENALTY: Record<PostureSeverity, number> = {
  critical: 16,
  high: 9,
  medium: 4,
  low: 1.5,
  pass: 0,
};

export function runPostureAudit(input: PostureScanInput): PostureScanReport {
  const findings: PostureFinding[] = [];
  const nhiInventory: AuditedApiClient[] = [];

  // --- PILLAR 1: NON-HUMAN IDENTITIES (API CLIENTS) ---
  let godModeCount = 0;
  let unpinnedHighPrivCount = 0;

  for (const client of input.apiClients) {
    const highPriv = client.entitlements.filter(isHighPrivilegeEntitlement);
    const hasIpFilter = client.ipFilterCount > 0;
    const isGodMode =
      client.entitlements.length >= 25 ||
      (client.entitlements.includes("manageAPIClients") &&
        (client.entitlements.includes("manageUsers") ||
          client.entitlements.includes("manageApplications")));

    let riskLevel: AuditedApiClient["riskLevel"] = "low";
    if (isGodMode && client.enabled) {
      riskLevel = "critical";
    } else if (highPriv.length >= 5 || (highPriv.length > 0 && !hasIpFilter && client.enabled)) {
      riskLevel = "high";
    } else if (highPriv.length > 0) {
      riskLevel = "medium";
    }

    nhiInventory.push({
      id: client.id,
      clientName: client.clientName,
      description: client.description,
      enabled: client.enabled,
      entitlements: client.entitlements,
      highPrivEntitlements: highPriv,
      hasIpFilter,
      riskLevel,
      created: client.created,
    });

    if (isGodMode && client.enabled) {
      godModeCount++;
      if (godModeCount <= 8) {
        findings.push({
          id: `nhi-god-${client.id}`,
          ruleId: "NHI-001",
          severity: "critical",
          pillar: "nhi",
          title: "Over-privileged API client (broad admin blast radius)",
          resourceName: client.clientName,
          resourceType: "API Client",
          summary: `Holds ${client.entitlements.length} entitlements (${highPriv.length} write/admin scopes${client.entitlements.includes("manageAPIClients") ? ", including manageAPIClients" : ""}).`,
          whyItMatters:
            "A leaked client_secret with manageAPIClients + manageUsers/manageApplications can create persistent shadow API clients and take over the entire Verify tenant.",
          remediation:
            "Split into purpose-built least-privilege API clients, remove manageAPIClients from automation tokens, and restrict caller egress CIDRs via IP filters.",
          verifyAdminPath: "/ui/admin/security/api-access",
          evidence: {
            entitlementCount: client.entitlements.length,
            highPrivSample: highPriv.slice(0, 8),
            hasIpFilter,
          },
        });
      }
    } else if (client.enabled && highPriv.length >= 4 && !hasIpFilter) {
      unpinnedHighPrivCount++;
      if (unpinnedHighPrivCount <= 6) {
        findings.push({
          id: `nhi-noip-${client.id}`,
          ruleId: "NHI-002",
          severity: "high",
          pillar: "nhi",
          title: "Privileged API client without IP allowlist",
          resourceName: client.clientName,
          resourceType: "API Client",
          summary: `Enabled client has ${highPriv.length} mutating entitlements with zero IP filters configured.`,
          whyItMatters:
            "Without IP filtering, stolen credentials can be replayed from any internet host to call Verify admin APIs.",
          remediation:
            "Configure IP Filter allowlists on this API client under Security → API access to restrict calls to known CI/CD or NAT egress IPs.",
          verifyAdminPath: "/ui/admin/security/api-access",
          evidence: {
            highPrivSample: highPriv.slice(0, 6),
          },
        });
      }
    }
  }

  if (godModeCount > 8) {
    findings.push({
      id: "nhi-god-overflow",
      ruleId: "NHI-001-AGG",
      severity: "critical",
      pillar: "nhi",
      title: `${godModeCount - 8} additional over-privileged API clients detected`,
      resourceName: `${godModeCount} total high-blast-radius clients`,
      resourceType: "API Client",
      summary: `Out of ${input.apiClients.length} API clients, ${godModeCount} hold broad admin entitlements (see full NHI Inventory table below).`,
      whyItMatters:
        "API client sprawl dramatically expands credential-leak exposure and complicates secret rotation.",
      remediation:
        "Audit the NHI Inventory table, disable unused test/dev clients, and enforce quarterly API secret rotation.",
      verifyAdminPath: "/ui/admin/security/api-access",
    });
  }

  if (input.apiClients.length > 50) {
    findings.push({
      id: "nhi-sprawl",
      ruleId: "NHI-003",
      severity: "medium",
      pillar: "nhi",
      title: "High Non-Human Identity (API client) sprawl",
      resourceName: `${input.apiClients.length} API clients`,
      resourceType: "API Client",
      summary: `Tenant currently contains ${input.apiClients.length} registered API clients (${nhiInventory.filter((c) => !c.enabled).length} disabled).`,
      whyItMatters:
        "Large numbers of uninventoried API clients increase audit complexity and risk orphaned secrets remaining active.",
      remediation:
        "Decommission unused test clients and tag active automation clients with owner metadata in their description.",
      verifyAdminPath: "/ui/admin/security/api-access",
    });
  } else if (input.apiClientsAccessible && godModeCount === 0 && unpinnedHighPrivCount === 0) {
    findings.push({
      id: "nhi-pass",
      ruleId: "NHI-PASS",
      severity: "pass",
      pillar: "nhi",
      title: "API client entitlements follow least-privilege boundaries",
      resourceName: `${input.apiClients.length} API clients audited`,
      resourceType: "API Client",
      summary: "No overly broad admin API clients were found.",
      whyItMatters: "Minimizing API client scope limits blast radius if a secret leaks.",
      remediation: "Continue periodic secret rotation and IP allowlist reviews.",
      verifyAdminPath: "/ui/admin/security/api-access",
    });
  }

  // --- PILLAR 2: OIDC & SAML APPLICATIONS ---
  let appIssueCount = 0;

  for (const app of input.apps) {
    if (app.protocol === "oidc") {
      // Legacy ROPC or Implicit grant
      const hasRopc = app.grantTypes.includes("password");
      const hasImplicit = app.grantTypes.includes("implicit");
      if (hasRopc || hasImplicit) {
        appIssueCount++;
        findings.push({
          id: `app-legacy-grant-${app.id}`,
          ruleId: "OIDC-001",
          severity: "critical",
          pillar: "apps",
          title: `Deprecated OAuth 2.0 grant enabled (${[hasRopc ? "ROPC / password" : "", hasImplicit ? "Implicit" : ""].filter(Boolean).join(" & ")})`,
          resourceName: app.name,
          resourceType: "OIDC App",
          summary: `Application enables ${app.grantTypes.join(", ")}. Both ROPC and Implicit are removed in OAuth 2.1.`,
          whyItMatters:
            "ROPC exposes raw user passwords directly to client apps and bypasses adaptive MFA/passkeys. Implicit exposes tokens in browser URL fragments and history.",
          remediation:
            "Migrate to Authorization Code + PKCE (S256) for user sign-in or Client Credentials for machine-to-machine flows, then disable ROPC and Implicit.",
          verifyAdminPath: "/ui/admin/applications",
          evidence: { grantTypes: app.grantTypes, clientId: app.clientId },
        });
      }

      // Missing PKCE on Authorization Code flow
      if (app.grantTypes.includes("authorization_code") && !app.requirePkce) {
        appIssueCount++;
        findings.push({
          id: `app-no-pkce-${app.id}`,
          ruleId: "OIDC-002",
          severity: "high",
          pillar: "apps",
          title: "Authorization Code app does not require PKCE",
          resourceName: app.name,
          resourceType: "OIDC App",
          summary: "requirePkceVerification is disabled for an Authorization Code client.",
          whyItMatters:
            "Without PKCE (S256), intercepted authorization codes can be exchanged by an attacker — especially risky for SPAs, mobile apps, or shared redirect hosts.",
          remediation:
            "Enable 'Require Proof Key for Code Exchange (PKCE) verification' in the application's Sign-on tab.",
          verifyAdminPath: "/ui/admin/applications",
          evidence: { clientId: app.clientId, requirePkce: false },
        });
      }

      // Insecure redirect URIs (non-localhost HTTP or wildcards)
      const riskyUris = app.redirectUris.filter((uri) => {
        const lower = uri.toLowerCase().trim();
        if (lower.includes("*")) return true;
        if (
          lower.startsWith("http://") &&
          !lower.startsWith("http://localhost") &&
          !lower.startsWith("http://127.0.0.1")
        ) {
          return true;
        }
        return false;
      });
      if (riskyUris.length > 0) {
        appIssueCount++;
        findings.push({
          id: `app-uri-${app.id}`,
          ruleId: "OIDC-003",
          severity: "high",
          pillar: "apps",
          title: "Insecure or wildcard OIDC redirect URI",
          resourceName: app.name,
          resourceType: "OIDC App",
          summary: `Found ${riskyUris.length} non-TLS or wildcard redirect URI(s): ${riskyUris.join(", ")}.`,
          whyItMatters:
            "Plaintext HTTP leaks authorization codes in transit; wildcard redirect URIs enable open-redirect token theft.",
          remediation:
            "Use exact HTTPS callback URIs for all non-local environments and remove any wildcard patterns.",
          verifyAdminPath: "/ui/admin/applications",
          evidence: { riskyUris },
        });
      }

      // Localhost redirect URI in Prod tenant
      const hasLocalhost = app.redirectUris.some(
        (u) => u.includes("localhost") || u.includes("127.0.0.1")
      );
      if (hasLocalhost && input.environment === "Prod") {
        appIssueCount++;
        findings.push({
          id: `app-prod-localhost-${app.id}`,
          ruleId: "OIDC-004",
          severity: "medium",
          pillar: "apps",
          title: "Localhost redirect URI present on Production tenant",
          resourceName: app.name,
          resourceType: "OIDC App",
          summary: "Application allows redirecting production authorization codes to localhost.",
          whyItMatters:
            "Production apps should isolate developer callback URLs into a Dev tenant to reduce accidental credential or session leakage.",
          remediation: "Remove localhost/127.0.0.1 redirect URIs from the Production application.",
          verifyAdminPath: "/ui/admin/applications",
        });
      }

      // Long access token lifetime (> 1 hour)
      if (app.accessTokenExpiry && app.accessTokenExpiry > 3600) {
        appIssueCount++;
        findings.push({
          id: `app-long-ttl-${app.id}`,
          ruleId: "OIDC-005",
          severity: "medium",
          pillar: "apps",
          title: `Long access token lifetime (${Math.round(app.accessTokenExpiry / 60)} min)`,
          resourceName: app.name,
          resourceType: "OIDC App",
          summary: `Access token expiry is ${app.accessTokenExpiry}s (recommended <= 3600s).`,
          whyItMatters:
            "JWT access tokens are stateless and remain accepted by resource servers until expiry even after a user session is revoked.",
          remediation:
            "Shorten access token lifetime to 15–60 minutes and rely on rotating refresh tokens when longer sessions are needed.",
          verifyAdminPath: "/ui/admin/applications",
          evidence: { accessTokenExpiry: app.accessTokenExpiry },
        });
      }
    } else if (app.protocol === "saml") {
      if (app.acsUrl && app.acsUrl.toLowerCase().startsWith("http://")) {
        appIssueCount++;
        findings.push({
          id: `saml-http-acs-${app.id}`,
          ruleId: "SAML-001",
          severity: "high",
          pillar: "apps",
          title: "SAML Assertion Consumer Service (ACS) URL uses plaintext HTTP",
          resourceName: app.name,
          resourceType: "SAML App",
          summary: `ACS URL ${app.acsUrl} does not enforce HTTPS.`,
          whyItMatters:
            "SAML assertions posted over HTTP can be intercepted and replayed on untrusted networks.",
          remediation: "Update the SAML ACS URL to an HTTPS endpoint.",
          verifyAdminPath: "/ui/admin/applications",
        });
      }
      if (app.signAssertion === false && app.signResponse === false) {
        appIssueCount++;
        findings.push({
          id: `saml-unsigned-${app.id}`,
          ruleId: "SAML-002",
          severity: "critical",
          pillar: "apps",
          title: "Neither SAML assertion nor response is digitally signed",
          resourceName: app.name,
          resourceType: "SAML App",
          summary: "Both signAssertion and signResponse are disabled.",
          whyItMatters:
            "Unsigned SAML assertions can be forged by an attacker to impersonate any user.",
          remediation: "Enable Sign SAML Assertion (and/or Sign SAML Response) with SHA-256.",
          verifyAdminPath: "/ui/admin/applications",
        });
      }
    }
  }

  if (appIssueCount === 0 && input.apps.length > 0) {
    findings.push({
      id: "apps-pass",
      ruleId: "APP-PASS",
      severity: "pass",
      pillar: "apps",
      title: "All inspected OIDC & SAML applications pass baseline checks",
      resourceName: `${input.apps.length} applications audited`,
      resourceType: "OIDC App",
      summary: "No deprecated grant types, missing PKCE flags, or insecure callback URLs detected.",
      whyItMatters: "Clean OAuth 2.1 / SAML defaults eliminate common token interception paths.",
      remediation: "Keep enforcing PKCE and exact HTTPS redirect URIs on new onboarding.",
      verifyAdminPath: "/ui/admin/applications",
    });
  }

  // --- PILLAR 3: ACCESS POLICIES ---
  if (input.accessPoliciesAccessible && input.accessPoliciesCount === 0) {
    findings.push({
      id: "pol-none",
      ruleId: "POL-001",
      severity: "medium",
      pillar: "policies",
      title: "No custom access / adaptive authentication policies configured",
      resourceName: input.tenantLabel,
      resourceType: "Access Policy",
      summary: "0 custom authentication policies returned by the Verify policy API.",
      whyItMatters:
        "Without risk-based or MFA step-up access policies, applications rely solely on single-factor defaults unless individually hardened.",
      remediation:
        "Create at least one MFA step-up policy (e.g. FIDO2 / IBM Verify Push) under Security → Access policies and bind it to sensitive applications.",
      verifyAdminPath: "/ui/admin/security/access-policies",
    });
  } else if (input.accessPoliciesAccessible) {
    findings.push({
      id: "pol-pass",
      ruleId: "POL-PASS",
      severity: "pass",
      pillar: "policies",
      title: `${input.accessPoliciesCount} access policy rule(s) active`,
      resourceName: input.tenantLabel,
      resourceType: "Access Policy",
      summary: "Custom access policies are present on the tenant.",
      whyItMatters: "Adaptive MFA policies enforce phishing-resistant step-up across apps.",
      remediation: "Review policy assignments periodically via Verify Sync.",
      verifyAdminPath: "/ui/admin/security/access-policies",
    });
  }

  // --- PILLAR 4: LIVE TELEMETRY ---
  if (input.eventsAccessible && input.recentEventsTotal >= 10) {
    const failRate = input.recentEventsFailures / input.recentEventsTotal;
    if (failRate >= 0.3) {
      findings.push({
        id: "tel-fail-spike",
        ruleId: "TEL-001",
        severity: "high",
        pillar: "telemetry",
        title: `Elevated authentication / API failure rate (${Math.round(failRate * 100)}%)`,
        resourceName: `${input.recentEventsFailures}/${input.recentEventsTotal} recent events`,
        resourceType: "Tenant Telemetry",
        summary: `${input.recentEventsFailures} of the last ${input.recentEventsTotal} Verify audit events ended in failure.`,
        whyItMatters:
          "Sustained failure spikes can indicate credential stuffing, misconfigured redirect URIs, or broken API client credentials.",
        remediation:
          "Inspect failed events in HAR Autopsy's Server Audit Event Correlator or Verify Reports to isolate offending client IDs or source IPs.",
        verifyAdminPath: "/ui/admin/reports",
      });
    } else {
      findings.push({
        id: "tel-pass",
        ruleId: "TEL-PASS",
        severity: "pass",
        pillar: "telemetry",
        title: "Recent 24h audit event failure rate within normal bounds",
        resourceName: `${input.recentEventsTotal} recent events`,
        resourceType: "Tenant Telemetry",
        summary: `${input.recentEventsFailures} failure(s) out of ${input.recentEventsTotal} recent audit events (${Math.round(failRate * 100)}%).`,
        whyItMatters: "Baseline telemetry monitoring flags credential stuffing and misconfigurations early.",
        remediation: "Forward Verify events continuously to your SIEM using a dedicated readReports-only API client.",
        verifyAdminPath: "/ui/admin/reports",
      });
    }
  } else if (input.eventsAccessible) {
    findings.push({
      id: "tel-low-vol",
      ruleId: "TEL-PASS",
      severity: "pass",
      pillar: "telemetry",
      title: "Audit event stream reachable (low recent volume)",
      resourceName: `${input.recentEventsTotal} events in last 24h`,
      resourceType: "Tenant Telemetry",
      summary: "Verify Events API is accessible with no anomalous failure spikes.",
      whyItMatters: "Confirms audit visibility is operational for incident response.",
      remediation: "No immediate action required.",
      verifyAdminPath: "/ui/admin/reports",
    });
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  nhiInventory.sort((a, b) => {
    const rank = { critical: 0, high: 1, medium: 2, low: 3 };
    if (rank[a.riskLevel] !== rank[b.riskLevel]) {
      return rank[a.riskLevel] - rank[b.riskLevel];
    }
    return b.entitlements.length - a.entitlements.length;
  });

  // Compute pillar scores (capped cleanly 0..100)
  const calcPillarScore = (pillar: PosturePillar): number => {
    const penalty = findings
      .filter((f) => f.pillar === pillar)
      .reduce((acc, f) => acc + SEVERITY_PENALTY[f.severity], 0);
    return Math.max(10, Math.round(100 - Math.min(90, penalty)));
  };

  const pillarScores: Record<PosturePillar, number> = {
    nhi: calcPillarScore("nhi"),
    apps: calcPillarScore("apps"),
    policies: calcPillarScore("policies"),
    telemetry: calcPillarScore("telemetry"),
  };

  const score = Math.round(
    pillarScores.nhi * 0.35 +
      pillarScores.apps * 0.35 +
      pillarScores.policies * 0.15 +
      pillarScores.telemetry * 0.15
  );

  const grade: PostureScanReport["grade"] =
    score >= 90 ? "A" : score >= 80 ? "B" : score >= 68 ? "C" : score >= 52 ? "D" : "F";

  return {
    scannedAt: new Date().toISOString(),
    tenantLabel: input.tenantLabel,
    tenantUrl: input.tenantUrl,
    environment: input.environment,
    isDemo: input.isDemo,
    score,
    grade,
    pillarScores,
    counts: {
      critical: findings.filter((f) => f.severity === "critical").length,
      high: findings.filter((f) => f.severity === "high").length,
      medium: findings.filter((f) => f.severity === "medium").length,
      low: findings.filter((f) => f.severity === "low").length,
      pass: findings.filter((f) => f.severity === "pass").length,
    },
    inventory: {
      appsCount: input.apps.length,
      apiClientsCount: input.apiClients.length,
      highPrivApiClientsCount: nhiInventory.filter(
        (c) => c.riskLevel === "critical" || c.riskLevel === "high"
      ).length,
      accessPoliciesCount: input.accessPoliciesCount,
      recentEventsTotal: input.recentEventsTotal,
      recentEventsFailures: input.recentEventsFailures,
    },
    nhiInventory,
    findings,
  };
}

export function generatePostureMarkdownReport(report: PostureScanReport): string {
  const lines = [
    `# IBM Security Verify Posture & NHI Audit Report`,
    ``,
    `- **Tenant:** ${report.tenantLabel} (\`${report.tenantUrl}\`)`,
    `- **Scanned At:** ${report.scannedAt}`,
    `- **Overall Score:** **${report.score}/100 (Grade ${report.grade})**`,
    ``,
    `## Findings Summary`,
    `- Critical: ${report.counts.critical} | High: ${report.counts.high} | Medium: ${report.counts.medium} | Low: ${report.counts.low} | Passed: ${report.counts.pass}`,
    `- Audited: ${report.inventory.appsCount} apps, ${report.inventory.apiClientsCount} API clients (${report.inventory.highPrivApiClientsCount} high/critical risk), ${report.inventory.accessPoliciesCount} access policies, ${report.inventory.recentEventsTotal} recent events`,
    ``,
    `## Detailed Findings`,
    ``,
  ];

  for (const f of report.findings.filter((x) => x.severity !== "pass")) {
    lines.push(
      `### [${f.severity.toUpperCase()}] ${f.ruleId} — ${f.title}`,
      `- **Resource:** \`${f.resourceName}\` (${f.resourceType})`,
      `- **Summary:** ${f.summary}`,
      `- **Why it matters:** ${f.whyItMatters}`,
      `- **Remediation:** ${f.remediation}`,
      ``
    );
  }

  return lines.join("\n");
}
