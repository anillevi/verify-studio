/**
 * Account lifecycle per application, read from GET /v1.0/applications/{id} (`provisioning`)
 * and GET /v1.0/applications/{id}/accounts?accountStats=true. Field names are IBM's
 * (ProvisioningPoliciesBean, AdoptionPolicyBean, RemediationPolicyBean, UserAccountStats).
 * IBM's schema gives no enums for provPolicy / deProvPolicy / deProvAction / passwordSync;
 * the live tenant returns "enabled" / "disabled" and "delete", and IBM's UI text says the
 * deprovision action is "either suspend or delete". Unknown values are kept as they are.
 */

export interface LifecycleView {
  appId: string;
  name: string;
  templateId?: string;
  /** IBM: Enabled "Creates an account when the entitlement is assigned to a user." */
  provisioning: boolean;
  /** IBM: Enabled "An account is deprovisioned when the entitlement is removed from a user." */
  deprovisioning: boolean;
  /** "delete", "suspend", "disabled" or what the tenant returns. */
  deprovAction: string;
  /** Days an account stays suspended before deletion (IBM default 30). */
  gracePeriod?: number;
  passwordSync: string;
  /** Adoption policy attribute pairs (Verify attribute id → target attribute). */
  matching: { sourceId: string; targetName: string }[];
  /** RemediationPolicyBean.policy: ON_CI, NONE or ON_TARGET. */
  remediation?: string;
  reverseMappings: number;
  provisioningState?: string;
  stats?: AccountStats;
}

export interface AccountStats {
  total: number;
  compliant: number;
  nonCompliant: number;
  unmatched: number;
  orphan: number;
  unmanaged: number;
  failed: number;
}

type Json = Record<string, unknown>;
const on = (v: unknown) => String(v ?? "").toLowerCase() === "enabled";
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});

export function toLifecycleView(record: Json, stats?: Json): LifecycleView {
  const prov = obj(record.provisioning);
  const pol = obj(prov.policies);
  const adopt = obj(pol.adoptionPolicy);
  const self = String(obj(obj(record._links).self).href ?? "");
  return {
    appId: String(record._id ?? record.id ?? self.split("/").pop() ?? ""),
    name: String(record.name ?? "Application"),
    templateId: record.templateId === undefined ? undefined : String(record.templateId),
    provisioning: on(pol.provPolicy),
    deprovisioning: on(pol.deProvPolicy),
    deprovAction: String(pol.deProvAction ?? "unknown").toLowerCase(),
    gracePeriod: typeof pol.gracePeriod === "number" ? pol.gracePeriod : undefined,
    passwordSync: String(pol.passwordSync ?? "unknown"),
    matching: (Array.isArray(adopt.matchingAttributes) ? (adopt.matchingAttributes as Json[]) : []).map((m) => ({
      sourceId: String(m.sourceId ?? ""),
      targetName: String(m.targetName ?? ""),
    })),
    remediation: obj(adopt.remediationPolicy).policy ? String(obj(adopt.remediationPolicy).policy) : undefined,
    reverseMappings: Array.isArray(prov.reverseAttributeMappings) ? prov.reverseAttributeMappings.length : 0,
    provisioningState: prov.provisioningState === undefined ? undefined : String(prov.provisioningState),
    stats: stats ? toStats(stats) : undefined,
  };
}

export function toStats(s: Json): AccountStats {
  const n = (k: string) => (typeof s[k] === "number" ? (s[k] as number) : 0);
  return {
    total: n("totalAccounts"),
    compliant: n("totalCompliantCount"),
    nonCompliant: n("totalNonCompliantCount"),
    unmatched: n("totalUnmatchedCount"),
    orphan: n("totalOrphanCount"),
    unmanaged: n("totalUnmanagedCount"),
    failed: n("totalFailedCount"),
  };
}

/** Campaign configuration (GET /v2.0/campaigns, CampaignConfiguration). */
export interface CampaignView {
  id: string;
  name: string;
  /** userassignment | groupassignment | account | groupmembership */
  type: string;
  priority?: string;
  reviewerType?: string;
  /** rejectAll | approveAll | doNothing (IBM default doNothing) */
  overdueAction: string;
  signOff?: string;
  durationDays?: number;
  applications: string[];
  continuous: boolean;
  preview: boolean;
}

export function toCampaignView(c: Json): CampaignView {
  const apps = Array.isArray(c.applications) ? (c.applications as unknown[]) : [];
  return {
    id: String(c.id ?? c._id ?? ""),
    name: String(c.name ?? "Campaign"),
    type: String(c.type ?? "userassignment"),
    priority: c.priority ? String(c.priority) : undefined,
    reviewerType: c.reviewerType ? String(c.reviewerType) : undefined,
    overdueAction: String(c.overdueAction ?? "doNothing"),
    signOff: c.signOff ? String(c.signOff) : undefined,
    durationDays: typeof c.duration === "number" ? Math.round(c.duration / 86_400_000) : undefined,
    applications: apps.map((a) => (typeof a === "object" && a ? String((a as Json).id ?? (a as Json).applicationId ?? "") : String(a))),
    continuous: c.continuous === true,
    preview: c.preview === true,
  };
}

export const CAMPAIGN_TYPE_LABEL: Record<string, string> = {
  userassignment: "User entitlement",
  groupassignment: "Group entitlement",
  account: "Account",
  groupmembership: "Group membership",
};
