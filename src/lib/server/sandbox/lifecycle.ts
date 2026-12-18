/**
 * Practice-tenant account lifecycle, accounts and certification campaigns. Shapes follow
 * IBM's ProvisioningBean / ProvisioningPoliciesBean, GetAccountListResponseBean
 * (AccountClass, UserAccountStats) and CampaignConfiguration. Values seen on the live
 * tenant: provPolicy/deProvPolicy "enabled"/"disabled", deProvAction "delete", gracePeriod 30.
 *
 * Scenario "leaver-keeps-access": David Park left (disabled in Verify). Salesforce CRM has
 * deprovisioning off and no adoption rule, so his account and 2 unowned accounts remain,
 * and the quarterly campaign approves everything nobody reviewed.
 */

export interface SandboxProvisioning {
  provisioningState: string;
  policies: {
    provPolicy: string;
    deProvPolicy: string;
    deProvAction: string;
    passwordSync: string;
    gracePeriod?: number;
    adoptionPolicy: { matchingAttributes: { sourceId: string; targetName: string }[]; remediationPolicy: { policy: string } };
  };
  reverseAttributeMappings: { sourceId: string; targetName: string }[];
}

export interface SandboxAccount {
  accountId: string;
  userName: string;
  /** ACTIVE | SUSPENDED */
  status: string;
  /** COMPLIANT | NON_COMPLIANT | UNMATCHED | ORPHANED | UNMANAGED */
  finerStatus: string;
  ownerId?: string;
  creationTime: number;
  deletionTime?: number;
}

export interface SandboxCampaign {
  id: string;
  name: string;
  type: string;
  priority: string;
  reviewerType: string;
  overdueAction: string;
  signOff: string;
  duration: number;
  applications: { id: string }[];
  continuous: boolean;
  preview: boolean;
  mitigationAction: { type: string; reminderInterval: number };
}

export interface SandboxLifecycle {
  accounts: Record<string, SandboxAccount[]>;
  campaigns: SandboxCampaign[];
  /** Last completed account sync per app. */
  lastSync: Record<string, string>;
  syncs: number;
}

export const CRM_APP_ID = "app-salesforce";
export const LEAVER_USER_ID = "demo-u-contractor";
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 2, 1);

export function provisioningFor(healthy: boolean): SandboxProvisioning {
  return {
    provisioningState: "enabled",
    policies: {
      provPolicy: "enabled",
      deProvPolicy: healthy ? "enabled" : "disabled",
      deProvAction: "delete",
      passwordSync: "disabled",
      gracePeriod: 30,
      adoptionPolicy: { matchingAttributes: healthy ? [{ sourceId: "attr-email", targetName: "Email" }] : [], remediationPolicy: { policy: "NONE" } },
    },
    reverseAttributeMappings: [],
  };
}

/** Accounts on the CRM: the four directory users plus two created in the CRM by hand. */
export function crmAccounts(adopted: boolean): SandboxAccount[] {
  const a = (userName: string, ownerId: string | undefined, status = "ACTIVE", i = 0): SandboxAccount => ({
    accountId: `crm-${userName.split("@")[0]}`,
    userName,
    status,
    finerStatus: adopted ? (ownerId ? "COMPLIANT" : "ORPHANED") : "UNMATCHED",
    ...(adopted && ownerId ? { ownerId } : {}),
    creationTime: T0 + i * DAY,
  });
  return [
    a("elena.rostova@acme-corp.com", "demo-u-elena", "ACTIVE", 0),
    a("marcus.chen@acme-corp.com", "demo-u-marcus", "ACTIVE", 1),
    a("priya.nair@acme-corp.com", "demo-u-priya", "ACTIVE", 2),
    a("david.park@partner-vendor.io", LEAVER_USER_ID, "ACTIVE", 3),
    a("svc-crm-import@acme-corp.com", undefined, "ACTIVE", 4),
  ];
}

export function quarterlyCampaign(safe: boolean): SandboxCampaign {
  return {
    id: "camp-q-crm",
    name: "Quarterly CRM access review",
    type: "userassignment",
    priority: "high",
    reviewerType: "manager",
    overdueAction: safe ? "doNothing" : "approveAll",
    signOff: "eoc",
    duration: 14 * DAY,
    applications: [{ id: CRM_APP_ID }],
    continuous: false,
    preview: false,
    mitigationAction: safe ? { type: "reminder", reminderInterval: 3 } : { type: "none", reminderInterval: 0 },
  };
}

/** Default: no app provisions accounts (like the live tenant). */
export function defaultLifecycle(): SandboxLifecycle {
  return { accounts: {}, campaigns: [], lastSync: {}, syncs: 0 };
}

/** Scenario app: Salesforce, SAML, provisioned by Verify. */
export const SALESFORCE_APP = {
  id: CRM_APP_ID,
  name: "Salesforce CRM",
  companyName: "Acme Corp",
  description: "Sales CRM. Accounts are provisioned by Verify.",
  templateId: "1",
  protocol: "saml" as const,
  providerId: "https://acme.my.salesforce.com",
  acsUrl: "https://acme.my.salesforce.com/saml/acs",
  applicationState: true,
  createdAt: "2026-03-01T09:00:00Z",
  signAssertion: true,
  entitlementType: "assigned_only",
  birthRightAccess: false,
};

export function leaverLifecycle(): SandboxLifecycle {
  return {
    accounts: { [CRM_APP_ID]: crmAccounts(false) },
    campaigns: [quarterlyCampaign(false)],
    lastSync: {},
    syncs: 0,
  };
}

export function accountStats(appId: string, list: SandboxAccount[]) {
  const c = (s: string) => list.filter((x) => x.finerStatus === s).length;
  return {
    applicationId: appId,
    totalAccounts: list.length,
    totalCompliantCount: c("COMPLIANT"),
    totalNonCompliantCount: c("NON_COMPLIANT"),
    totalUnmatchedCount: c("UNMATCHED"),
    totalOrphanCount: c("ORPHANED"),
    totalUnmanagedCount: c("UNMANAGED"),
    totalFailedCount: 0,
    totalNoneCount: 0,
  };
}
