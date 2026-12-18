/**
 * "What happens when someone leaves?" and lifecycle review rules. Outcomes quote IBM's
 * "Managing an account lifecycle" and "Setting account synchronization for the application".
 */
import type { CampaignView, LifecycleView } from "@/lib/lifecycle/model";

export type LeaverEvent = "entitlement-removed" | "user-disabled";
export type Outcome = "removed" | "suspended" | "kept" | "unknown";

export interface LeaverResult {
  appId: string;
  outcome: Outcome;
  text: string;
  ibm: string;
}

export function leaverOutcome(app: LifecycleView, event: LeaverEvent): LeaverResult {
  const base = { appId: app.appId };
  if (!app.provisioning) {
    return {
      ...base,
      outcome: "kept",
      text: "Verify doesn't manage accounts in this app. Any account there stays until someone removes it in the app itself.",
      ibm: "Provisioning Disabled: \"The account is created outside of Verify.\"",
    };
  }
  if (event === "user-disabled") {
    return {
      ...base,
      outcome: "suspended",
      text: "The account in the app is suspended, and restored if the user is enabled again.",
      ibm: "\"Whenever a user is disabled or enabled in Verify, Verify suspends or restores the account on the target application.\"",
    };
  }
  if (!app.deprovisioning) {
    return {
      ...base,
      outcome: "kept",
      text: "The entitlement goes, but the account stays active in the app. Someone has to remove it by hand.",
      ibm: "Deprovisioning Disabled: \"The account is deprovisioned outside of Verify.\"",
    };
  }
  if (app.deprovAction === "delete") {
    const days = app.gracePeriod ?? 30;
    return {
      ...base,
      outcome: days > 0 ? "suspended" : "removed",
      text: days > 0 ? `The account is suspended now and deleted after ${days} days.` : "The account is deleted.",
      ibm: "\"Select the number of days that the account can be maintained in a suspended state after its entitlement is removed. The default setting is 30 days.\"",
    };
  }
  if (app.deprovAction === "suspend") {
    return {
      ...base,
      outcome: "suspended",
      text: "The account is suspended in the app and never deleted by Verify.",
      ibm: "Deprovision action: \"either suspend or delete the account.\"",
    };
  }
  return { ...base, outcome: "unknown", text: `Deprovisioning is on, with action "${app.deprovAction}". IBM doesn't document what this value does.`, ibm: "" };
}

export type Severity = "high" | "medium" | "low" | "info";
export interface LifecycleFinding {
  id: string;
  severity: Severity;
  appId?: string;
  campaignId?: string;
  title: string;
  detail: string;
  fix: string;
}

export function reviewLifecycle(apps: LifecycleView[], campaigns: CampaignView[] | null): LifecycleFinding[] {
  const f: LifecycleFinding[] = [];
  for (const a of apps) {
    if (a.provisioning && !a.deprovisioning) {
      f.push({
        id: "LC-DEPROV-OFF",
        severity: "high",
        appId: a.appId,
        title: `${a.name}: leavers keep their accounts`,
        detail: "Verify creates accounts here but never removes them. IBM: with deprovisioning disabled \"The account is deprovisioned outside of Verify.\"",
        fix: "Applications → this app → Account lifecycle: enable deprovisioning and choose a deprovision action.",
      });
    }
    if (a.provisioning && a.stats && a.stats.total > 0 && a.matching.length === 0) {
      f.push({
        id: "LC-NO-ADOPTION",
        severity: "medium",
        appId: a.appId,
        title: `${a.name}: no adoption rule, so no account has an owner`,
        detail: "IBM: \"If no mapping attribute is specified with the adoption policy, then all the accounts that are fetched from target are shown as unmatched.\"",
        fix: "Account sync tab → Adoption policy → + Attribute pairs: map a Verify attribute to the target attribute that holds the same value.",
      });
    }
    if (a.stats && a.stats.unmatched > 0 && a.matching.length > 0) {
      f.push({
        id: "LC-UNMATCHED",
        severity: "medium",
        appId: a.appId,
        title: `${a.name}: ${a.stats.unmatched} account(s) have no owner`,
        detail: "IBM: \"Any accounts for which an owner cannot be found is marked as unmatched.\" Nobody reviews these in an entitlement campaign.",
        fix: "Check the adoption attribute pair, or assign owners manually from the app's Accounts view.",
      });
    }
    if (a.remediation === "ON_CI" && a.reverseMappings === 0) {
      f.push({
        id: "LC-REVERSE-MISSING",
        severity: "low",
        appId: a.appId,
        title: `${a.name}: remediation updates Verify, but nothing is mapped back`,
        detail: "IBM: \"If remediation is set to Update IBM Security Verify with the target application's values, at least one reverse mapping needs to exist\".",
        fix: "Account sync tab → Reverse attribute mapping: add at least one mapping.",
      });
    }
  }
  for (const c of campaigns ?? []) {
    if (c.overdueAction === "approveAll") {
      f.push({
        id: "CERT-APPROVE-ALL",
        severity: "high",
        campaignId: c.id,
        title: `Campaign "${c.name}" approves everything nobody reviewed`,
        detail: "IBM: Approve all \"grants the entitlement to any unreviewed users and groups.\" A reviewer who ignores the campaign certifies all access.",
        fix: "Edit the campaign: set the end action to Take no action or Reject all, and turn on reminders.",
      });
    }
  }
  return f;
}
