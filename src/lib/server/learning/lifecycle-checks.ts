/**
 * Lab checks for "Joiners, movers, leavers" (Phase 7.3), scenario "leaver-keeps-access".
 * They read the practice tenant's Salesforce app, its accounts and the quarterly campaign.
 * Over-fixes fail: suspending the employees' accounts too, or deleting the campaign.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { CRM_APP_ID, LEAVER_USER_ID } from "@/lib/server/sandbox/lifecycle";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };
const app = (s: SandboxState) => s.apps.find((a) => a.id === CRM_APP_ID);
const accounts = (s: SandboxState) => s.lifecycle.accounts[CRM_APP_ID] ?? [];

export const LIFECYCLE_LAB_CHECKS: Record<string, Check> = {
  "lc-deprov-on": (s) => {
    const p = app(s)?.provisioning?.policies;
    if (!p) return { passed: false, detail: "Salesforce CRM is gone. Reload the lab." };
    return p.deProvPolicy === "enabled"
      ? { passed: true }
      : { passed: false, detail: "Deprovisioning is still disabled: Verify never removes an account when access is taken away." };
  },
  "lc-adoption": (s) => {
    const m = app(s)?.provisioning?.policies.adoptionPolicy.matchingAttributes ?? [];
    return m.length > 0
      ? { passed: true }
      : { passed: false, detail: "No adoption rule: Verify can't tell whose account is whose, so every account is unmatched." };
  },
  "lc-leaver-suspended": (s) => {
    const d = accounts(s).find((a) => a.ownerId === LEAVER_USER_ID || a.userName.startsWith("david.park"));
    if (!d) return { passed: false, detail: "David's account record is missing. Reload the lab." };
    if (d.ownerId !== LEAVER_USER_ID) return { passed: false, detail: "David's account has no owner yet. Add the adoption rule and run an account sync." };
    return d.status === "SUSPENDED" ? { passed: true } : { passed: false, detail: "David's account is still active. Run an account sync after fixing the policies." };
  },
  "lc-employees-active": (s) => {
    const hit = accounts(s).filter((a) => /elena|marcus|priya/.test(a.userName) && a.status !== "ACTIVE");
    return hit.length === 0
      ? { passed: true }
      : { passed: false, detail: `${hit.map((a) => a.userName.split("@")[0]).join(", ")} lost their CRM account. Only the leaver should be suspended.` };
  },
  "lc-campaign-safe": (s) => {
    const c = s.lifecycle.campaigns.find((x) => x.id === "camp-q-crm");
    if (!c) return { passed: false, detail: "Keep the quarterly review: auditors expect it." };
    return c.overdueAction !== "approveAll"
      ? { passed: true }
      : { passed: false, detail: "The review still approves every entitlement nobody looked at." };
  },
};
