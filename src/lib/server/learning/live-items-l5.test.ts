import { describe, expect, it } from "vitest";
import { mapGroupIds, POLICY_GROUPS } from "@/lib/server/learning/live-items-l5-policy";
import { workforcePolicy } from "@/lib/server/sandbox/policies";
import { POLICY_LAB_CHECKS } from "@/lib/server/learning/policy-checks";
import { buildScenario } from "@/lib/server/sandbox/state";

describe("L5 policy lab", () => {
  const live = { "grp-admins": "LIVE-A", "grp-all": "LIVE-E", "grp-partner": "LIVE-C" };
  const back = Object.fromEntries(Object.entries(live).map(([k, v]) => [v, k]));

  it("plants one group per practice group the policy uses", () => {
    const used = new Set(JSON.stringify(workforcePolicy(true).rules).match(/grp-[a-z]+/g));
    expect([...used].sort()).toEqual(Object.keys(POLICY_GROUPS).sort());
  });

  it("maps group ids out and back, so the practice checks grade the live policy", () => {
    const planted = mapGroupIds(workforcePolicy(true).rules ?? [], live);
    expect(JSON.stringify(planted)).not.toContain("grp-");
    const grade = (rules: Record<string, unknown>[]) => {
      const s = buildScenario("policy-rule-order");
      s.policies = s.policies.map((p) => (p.id === "pol-workforce" ? { ...p, rules: mapGroupIds(rules, back) } : p));
      return Object.values(POLICY_LAB_CHECKS).map((c) => c(s).passed);
    };
    expect(grade(planted)).toContain(false);
    expect(grade(mapGroupIds(workforcePolicy(false).rules ?? [], live)).every(Boolean)).toBe(true);
  });
});
