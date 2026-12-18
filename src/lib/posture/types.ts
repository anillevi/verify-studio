/** Posture engine input/output types. */
import type { PosturePillar, PostureSeverity } from "@/lib/posture/rules";
import type { PostureFeeds } from "@/lib/posture/feeds";

export type { PosturePillar, PostureSeverity };

export interface PostureApiClient {
  id: string;
  clientName: string;
  description?: string;
  enabled: boolean;
  entitlements: string[];
  /** Documented: "allow" | "deny" | null (null = IP filter disabled). */
  ipFilterOp: "allow" | "deny" | null;
  ipFilters: string[];
  created?: string;
}

export interface PostureApp {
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
  acsUrl?: string;
  /** SAML: documented signAuthnResponse. undefined = not reported. */
  signAuthnResponse?: boolean;
}

export interface PostureInput {
  tenantLabel: string;
  tenantUrl: string;
  environment?: string;
  isDemo: boolean;
  apps: PostureApp[];
  appsAccessible: boolean;
  apiClients: PostureApiClient[];
  apiClientsAccessible: boolean;
  apiClientsTotal?: number;
  policies: { accessible: boolean; total: number; custom: number };
  events: { accessible: boolean; total: number; failures: number };
  /** Phase 7 module reviews (identity sources, lifecycle, privacy). Missing = not collected. */
  feeds?: PostureFeeds;
}

export type ResourceType = "API Client" | "OIDC App" | "SAML App" | "Access Policy" | "Tenant Telemetry" | "Identity Source" | "App Lifecycle" | "Certification Campaign" | "Privacy Policy";

export interface RuleHit {
  resourceId: string;
  resourceName: string;
  resourceType: ResourceType;
  detail: string;
  evidence?: Record<string, unknown>;
}

export interface PostureFinding extends RuleHit {
  /** Stable across scans: ruleId + resourceId. Used for history. */
  key: string;
  ruleId: string;
  ruleVersion: number;
  severity: PostureSeverity;
  pillar: PosturePillar;
  title: string;
  rationale: string;
  fix: string;
  consolePath: string;
  adminPath: string;
  sources: { label: string; url: string }[];
  limits?: string;
  studioHref?: string;
}

export interface RuleStatus {
  ruleId: string;
  version: number;
  title: string;
  pillar: PosturePillar;
  severity: PostureSeverity;
  /** passed = ran and found nothing; skipped = data not readable. */
  status: "failed" | "passed" | "skipped";
  hits: number;
  skippedReason?: string;
}

export interface PostureReport {
  scannedAt: string;
  rulesVerifiedAt: string;
  tenantLabel: string;
  tenantUrl: string;
  environment?: string;
  isDemo: boolean;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  pillarScores: Record<PosturePillar, number | null>;
  counts: Record<PostureSeverity, number> & { passedRules: number; skippedRules: number };
  inventory: {
    apps: number;
    apiClients: number;
    /** What the tenant reported in `total`; more than apiClients means only part was scanned. */
    apiClientsTotal: number;
    riskyApiClients: number;
    policies: number;
    customPolicies: number;
    events: number;
    failedEvents: number;
  };
  findings: PostureFinding[];
  rules: RuleStatus[];
  apiClients: (PostureApiClient & { risk: "critical" | "high" | "medium" | "low"; findings: string[] })[];
}
