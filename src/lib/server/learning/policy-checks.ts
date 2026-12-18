/**
 * Lab checks for "Access policies" (Phase 7). They run the simulator on the practice
 * tenant's 'Workforce apps' policy with four people. Over-fixes fail: blocking employees,
 * blocking contractors in the office, or removing the catch-all rule.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { WORKFORCE_POLICY_ID, policyJson } from "@/lib/server/sandbox/policies";
import { normalizePolicy } from "@/lib/policy/normalize";
import { simulatePolicy } from "@/lib/policy/eval";
import type { SimContext } from "@/lib/policy/types";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

export const PERSONAS: Record<string, { label: string; ctx: SimContext }> = {
  admin: { label: "Elena (Verify-Admins), at home", ctx: { context: {}, subject: { groupIds: ["grp-admins", "grp-all"] }, ip: "198.51.100.23" } },
  employee: { label: "Marcus (All-Employees), at home", ctx: { context: {}, subject: { groupIds: ["grp-sales", "grp-all"] }, ip: "198.51.100.40" } },
  contractorOffice: { label: "David (contractor), in the office", ctx: { context: {}, subject: { groupIds: ["grp-partner"] }, ip: "10.20.8.14" } },
  contractorAway: { label: "David (contractor), at a café", ctx: { context: {}, subject: { groupIds: ["grp-partner"] }, ip: "203.0.113.77" } },
};

const ACTION_TEXT: Record<string, string> = {
  ACTION_ALLOW: "allowed",
  ACTION_DENY: "blocked",
  ACTION_MFA_ALWAYS: "asked for MFA every time",
  ACTION_MFA_PER_SESSION: "asked for MFA once per session",
};
const say = (a: string) => ACTION_TEXT[a] ?? a;

function decide(s: SandboxState, persona: keyof typeof PERSONAS) {
  const p = s.policies.find((x) => x.id === WORKFORCE_POLICY_ID);
  if (!p) return null;
  return simulatePolicy(normalizePolicy(policyJson(p)), PERSONAS[persona].ctx);
}

const expect = (persona: keyof typeof PERSONAS, ok: (a: string) => boolean, want: string): Check => (s) => {
  const r = decide(s, persona);
  if (!r) return { passed: false, detail: "The 'Workforce apps' policy is gone. Reload the lab." };
  const got = String(r.decision);
  return ok(got)
    ? { passed: true }
    : { passed: false, detail: `${PERSONAS[persona].label} is ${say(got)}${r.firstMatch ? ` by '${r.firstMatch}'` : ""}; should be ${want}.` };
};

const isMfa = (a: string) => a === "ACTION_MFA_ALWAYS";

export const POLICY_LAB_CHECKS: Record<string, Check> = {
  "pol-admins-mfa": expect("admin", isMfa, "asked for MFA every time"),
  "pol-employees-in": expect("employee", (a) => a === "ACTION_ALLOW", "allowed"),
  "pol-contractor-office": expect("contractorOffice", (a) => a !== "ACTION_DENY", "let in (with MFA)"),
  "pol-contractor-away": expect("contractorAway", (a) => a === "ACTION_DENY", "blocked"),
  "pol-catch-all": (s) => {
    const p = s.policies.find((x) => x.id === WORKFORCE_POLICY_ID);
    const rules = p ? normalizePolicy(policyJson(p)).rules.filter((r) => !r.alwaysRun) : [];
    const last = rules[rules.length - 1];
    return last && last.conditions.length === 0
      ? { passed: true }
      : { passed: false, detail: "Keep a last rule with no conditions, so nobody falls through the policy." };
  },
};
