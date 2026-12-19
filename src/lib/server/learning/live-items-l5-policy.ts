/**
 * L5 live lab: access-policy rule order (docs/LIVE-LEARNING-PLAN.md §2 Group D).
 *
 * Changing a real access policy can lock everyone out, so Start creates a **new**
 * `vs-learn-` policy (POST /v5.0/policyvault/accesspolicy) that no application uses.
 * Its rules are the practice lab's buggy 'Workforce apps' policy, with the group ids
 * pointing at three empty `vs-learn-` groups Start also creates. The learner fixes it
 * in the simulator (which saves only lab policies on live); checks read it back and
 * run the practice checks with the personas mapped onto the planted groups.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { POLICY_LAB_CHECKS } from "@/lib/server/learning/policy-checks";
import { buildScenario } from "@/lib/server/sandbox/state";
import { WORKFORCE_POLICY_ID, workforcePolicy } from "@/lib/server/sandbox/policies";
import { evidenceList } from "@/lib/server/learning/session";
import { VERIFY_API } from "@/lib/verify-api/manifest";

type Json = Record<string, unknown>;

/** Practice group id → the role of the group the lab plants for it. */
export const POLICY_GROUPS: Record<string, string> = { "grp-admins": "admins", "grp-all": "employees", "grp-partner": "contractors" };

/** Replaces group ids inside groupIds conditions (both directions use the same walk). */
export function mapGroupIds(rules: Json[], map: Record<string, string>): Json[] {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    const o = v as Json;
    if (o.name === "groupIds" && Array.isArray(o.values)) return { ...o, values: o.values.map((x) => map[String(x)] ?? x) };
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]));
  };
  return rules.map((r) => walk(r) as Json);
}

const groupMap = (ctx: LiveCheckContext) => {
  const byRole = Object.fromEntries(ctx.session.seeded.filter((r) => r.kind === "group").map((r) => [r.role, r.id]));
  return Object.fromEntries(Object.entries(POLICY_GROUPS).map(([practice, role]) => [practice, byRole[role]])) as Record<string, string>;
};

async function seedPolicy(ctx: LiveSeedContext) {
  const ids: Record<string, string> = {};
  for (const [practice, role] of Object.entries(POLICY_GROUPS)) {
    const displayName = ctx.name(role);
    const res = await ctx.send<Json>("POST", VERIFY_API.scimGroupCreate.path, { schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"], displayName });
    const id = String(res.data?.id ?? "");
    if (!id) throw new Error("The tenant created a group but didn't return its id.");
    ctx.track({ kind: "group", id, name: displayName, role });
    ids[practice] = id;
  }
  const rules = mapGroupIds((workforcePolicy(true).rules ?? []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "id"))), ids);
  const name = ctx.name();
  const res = await ctx.send<Json>("POST", VERIFY_API.accessPolicyCreate.path, {
    name,
    description: "Verify Studio live lab: 'Workforce apps' with two bugs. Assigned to no application; safe to delete.",
    rules,
    meta: { state: "ACTIVE", schema: "urn:access:policy:5.0:schema", scope: ["administrators"], enforcementType: "fedSSO", label: "vs-learn lab" },
  });
  const id = String(res.data?.id ?? "") || (res.location ?? "").split("/").pop() || "";
  if (!id) throw new Error("The tenant created the policy but didn't return its id.");
  ctx.track({ kind: "accessPolicy", id, name, role: "policy" });
}

const policyCheck = (id: string) => async (ctx: LiveCheckContext) => {
  const planted = ctx.session.seeded.find((r) => r.kind === "accessPolicy");
  if (!planted) return { passed: false, detail: "Start the lab first." };
  const live = await ctx.get<Json>(VERIFY_API.accessPolicyGet.path.replace("{policyId}", encodeURIComponent(planted.id)));
  // Map the planted groups back to the practice ids, so the practice personas and checks apply unchanged.
  const back = Object.fromEntries(Object.entries(groupMap(ctx)).map(([practice, liveId]) => [liveId, practice]));
  const s = buildScenario("policy-rule-order");
  s.policies = s.policies.map((p) => (p.id === WORKFORCE_POLICY_ID ? { ...p, rules: mapGroupIds((live.rules as Json[] | undefined) ?? [], back) } : p));
  const r = POLICY_LAB_CHECKS[id](s);
  // Verified live: for a few seconds after a save the tenant can still return the previous revision.
  return r.passed || !evidenceList(ctx.session, "policy-saved").includes(planted.id)
    ? r
    : { ...r, detail: `${r.detail ?? ""} If you saved just now, wait a few seconds and check again: the tenant can briefly return the previous version.`.trim() };
};

const savedCheck = async (ctx: LiveCheckContext) => {
  const planted = ctx.session.seeded.find((r) => r.kind === "accessPolicy");
  return planted && evidenceList(ctx.session, "policy-saved").includes(planted.id)
    ? { passed: true }
    : { passed: false, detail: "Save the fixed rules from the simulator's draft editor (Save to the lab policy)." };
};

export const L5_POLICY_ITEMS: Record<string, LiveItem> = {
  "lab-policy-order": {
    endpoints: ["accessPoliciesList", "accessPolicyCreate", "accessPolicyGet", "accessPolicyUpdate", "accessPolicyDelete", "scimGroupCreate", "scimGroupDelete"],
    creates: ["One access policy (vs-learn-…) assigned to no application", "Three empty groups (vs-learn-…-admins, -employees, -contractors) the policy's rules refer to"],
    ticket:
      "SEC-2419 · Audit found that admins can sign in without MFA, and contractors are blocked in the office (10.20.0.0/16) but not at home. Studio created a copy of the 'Workforce apps' policy on your tenant as vs-learn-… (no app uses it, so nobody's sign-in changes) with three vs-learn groups for admins, employees and contractors. Fix it; employees must keep signing in normally.",
    steps: [
      { text: "Open Access policies, pick the vs-learn-… policy. Note the three vs-learn group ids its rules use.", href: "/policies" },
      { text: "Simulate an admin and a contractor (in 10.20.0.0/16 and outside it): paste the group id into Groups. Which rule decides?" },
      { text: "In the draft editor, move the admins rule above the employees rule, and fix the contractor rule's IP operator." },
      { text: "Simulate all four again, then Save to the lab policy and run the check." },
    ],
    checks: [
      { id: "pol-admins-mfa", label: "Admins are asked for MFA every time" },
      { id: "pol-employees-in", label: "Employees are still allowed" },
      { id: "pol-contractor-office", label: "Contractors in the office get in" },
      { id: "pol-contractor-away", label: "Contractors outside the office are blocked" },
      { id: "pol-catch-all", label: "The policy still ends with a catch-all rule" },
      { id: "pol-saved", label: "The fixed policy was saved" },
    ],
    seed: seedPolicy,
    liveChecks: {
      ...Object.fromEntries(Object.keys(POLICY_LAB_CHECKS).map((id) => [id, policyCheck(id)])),
      "pol-saved": savedCheck,
    },
  },
};
