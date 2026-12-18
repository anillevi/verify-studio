import { describe, expect, it } from "vitest";
import { normalizePolicy } from "./normalize";
import { simulatePolicy, unreachableRules, POLICY_SKIPPED } from "./eval";
import { ipMatches } from "./ip";
import { timeMatches } from "./time";
import type { SimContext } from "./types";
import { policyJson, presetPolicies, workforcePolicy, OFFICE_RANGE } from "@/lib/server/sandbox/policies";

const ctx = (over: Partial<SimContext> = {}): SimContext => ({ context: {}, subject: {}, ...over });
const preset = (name: string) => normalizePolicy(policyJson(presetPolicies().find((p) => p.name.startsWith(name))!));

describe("normalize", () => {
  it("reads the GET shape (conditions array, result.action)", () => {
    const p = preset("Allow access from desktops");
    expect(p.predefined).toBe(true);
    expect(p.subscriptionsNeeded).toEqual(["mdm.subscription"]);
    expect(p.rules.map((r) => r.action)).toEqual(["ACTION_ALLOW", "ACTION_ALLOW", "ACTION_DENY"]);
    expect(p.rules[0].conditions[0].attributes).toHaveLength(2);
  });
  it("reads IBM's documented POST shape (conditions object, extendedAction)", () => {
    const p = normalizePolicy({
      name: "x",
      rules: [
        { id: "1", name: "ip", conditions: { ipAddress: { opCode: "MATCH", values: ["10.0.0.0/8"] } }, result: { extendedAction: { action: "ACTION_ALLOW" }, authnMethods: [] } },
        { id: "100", name: "deny", conditions: {}, result: { extendedAction: { action: "ACTION_DENY" } } },
      ],
    });
    expect(p.rules[0].conditions[0]).toMatchObject({ type: "ipAddress", opCode: "MATCH", values: ["10.0.0.0/8"] });
    expect(p.rules[1].conditions).toEqual([]);
    expect(p.rules[1].action).toBe("ACTION_DENY");
  });
});

describe("first match", () => {
  const p = preset("Allow access from desktops");
  it("allows a desktop, a compliant phone; denies a non-compliant phone", () => {
    expect(simulatePolicy(p, ctx({ context: { devicePlatform: ["WINDOWS"] } })).decision).toBe("ACTION_ALLOW");
    const phone = simulatePolicy(p, ctx({ context: { devicePlatform: ["IOS"], deviceCompliance: ["COMPLIANT"] } }));
    expect(phone).toMatchObject({ decision: "ACTION_ALLOW", firstMatch: "allow_compliant_mobile" });
    const bad = simulatePolicy(p, ctx({ context: { devicePlatform: ["ANDROID"], deviceCompliance: ["NONCOMPLIANT"] } }));
    expect(bad.decision).toBe("ACTION_DENY");
    expect(bad.rules.map((r) => r.status)).toEqual(["not-matched", "not-matched", "matched"]);
  });
  it("skips a policy needing a missing subscription and returns MFA", () => {
    const r = simulatePolicy(p, ctx({ subscriptions: [] }));
    expect(r.decision).toBe(POLICY_SKIPPED);
    expect(r.notes[0]).toMatch(/policy is skipped/);
  });
  it("stops at the first match: rule order matters", () => {
    const buggy = normalizePolicy(policyJson(workforcePolicy(true)));
    const fixed = normalizePolicy(policyJson(workforcePolicy(false)));
    const admin = ctx({ subject: { groupIds: ["grp-admins", "grp-all"] } });
    expect(simulatePolicy(buggy, admin).decision).toBe("ACTION_ALLOW");
    expect(simulatePolicy(fixed, admin).decision).toBe("ACTION_MFA_ALWAYS");
    expect(simulatePolicy(buggy, admin).rules.slice(1).every((r) => r.status === "skipped")).toBe(true);
  });
  it("contractor rule: NOMATCH blocks only outside the office", () => {
    const fixed = normalizePolicy(policyJson(workforcePolicy(false)));
    const c = (ip: string) => simulatePolicy(fixed, ctx({ subject: { groupIds: ["grp-partner"] }, ip })).decision;
    expect(c("10.20.4.7")).toBe("ACTION_MFA_PER_SESSION");
    expect(c("203.0.113.9")).toBe("ACTION_DENY");
    expect(OFFICE_RANGE).toBe("10.20.0.0/16");
  });
});

describe("operators", () => {
  const one = (opCode: string, values: string[]) =>
    normalizePolicy({ name: "t", rules: [{ id: "1", name: "r", conditions: [{ type: "subjectAttributes", attributes: [{ name: "groupIds", opCode, values }] }], result: { action: "ACTION_DENY" } }, { id: "100", name: "d", conditions: [], result: { action: "ACTION_ALLOW" } }] });
  const run = (op: string, values: string[], have: string[]) => simulatePolicy(one(op, values), ctx({ subject: { groupIds: have } })).decision;
  it("EQ needs all values, IN one, NEQ none (IBM's definitions)", () => {
    expect(run("EQ", ["a", "b"], ["a"])).toBe("ACTION_ALLOW");
    expect(run("EQ", ["a", "b"], ["b", "a", "c"])).toBe("ACTION_DENY");
    expect(run("IN", ["a", "b"], ["b"])).toBe("ACTION_DENY");
    expect(run("NEQ", ["a"], ["b"])).toBe("ACTION_DENY");
    expect(run("NEQ", ["a"], ["a"])).toBe("ACTION_ALLOW");
  });
});

describe("alwaysRun and unknowns", () => {
  const base = (extra: object[]) =>
    normalizePolicy({ name: "t", rules: [{ id: "1", name: "allow", conditions: [], result: { action: "ACTION_ALLOW" } }, ...extra] });
  it("combines alwaysRun with the first match, most restrictive wins", () => {
    const p = base([{ id: "2", name: "risky", alwaysRun: true, conditions: [{ type: "contextAttributes", attributes: [{ name: "x-risk", opCode: "IN", values: ["high"] }] }], result: { action: "ACTION_MFA_ALWAYS" } }]);
    expect(simulatePolicy(p, ctx({ context: { "x-risk": ["high"] } }))).toMatchObject({ decision: "ACTION_MFA_ALWAYS", alwaysRunMatches: ["risky"] });
    expect(simulatePolicy(p, ctx()).decision).toBe("ACTION_ALLOW");
  });
  it("factor lifetime fires when the factor is older than its validity", () => {
    const p = base([{ id: "2", name: "reauth", alwaysRun: true, conditions: { factorLifetimeAttributes: { attributes: [{ name: "anyFactor", opCode: "EQ", values: ["120"] }] } }, result: { extendedAction: { action: "ACTION_MFA_OVERRIDE" } } }]);
    expect(simulatePolicy(p, ctx({ factorAgeSeconds: { anyFactor: 60 } })).decision).toBe("ACTION_ALLOW");
    const r = simulatePolicy(p, ctx({ factorAgeSeconds: { anyFactor: 600 } }));
    expect(r.decision).toBe("ACTION_MFA_OVERRIDE");
    expect(r.notes.join(" ")).toMatch(/doesn't spell out/);
  });
  it("is honest when a risk signal decides", () => {
    const p = normalizePolicy({ name: "t", rules: [{ id: "1", name: "new device", conditions: { trusteer: { enabled: "true" } }, result: { extendedAction: { action: "ACTION_MFA_ALWAYS" } } }, { id: "100", name: "d", conditions: {}, result: { extendedAction: { action: "ACTION_ALLOW" } } }] });
    expect(simulatePolicy(p, ctx()).decision).toBe("UNDETERMINED");
  });
  it("finds rules after a catch-all", () => {
    const p = base([{ id: "3", name: "never", conditions: [], result: { action: "ACTION_DENY" } }]);
    expect(unreachableRules(p)).toEqual(["never"]);
  });
});

describe("ip and time", () => {
  it("matches CIDR, ranges and lists", () => {
    expect(ipMatches("10.20.1.1", ["10.20.0.0/16"])).toBe(true);
    expect(ipMatches("10.21.1.1", ["10.20.0.0/16"])).toBe(false);
    expect(ipMatches("192.168.1.50", ["192.168.1.10 - 192.168.1.99"])).toBe(true);
    expect(ipMatches("8.8.8.8", ["1.1.1.1, 8.8.8.8"])).toBe(true);
    expect(ipMatches("::1", ["10.0.0.0/8"])).toBeNull();
  });
  it("applies days, hours and time zones", () => {
    const attrs = [{ name: "timeZone", opCode: "EQ", values: ["UTC+10"] }, { name: "Monday", opCode: "EQ", values: ["09:00-17:00"] }];
    // 2026-12-14 is a Monday. 23:30 UTC Sunday = 09:30 Monday in UTC+10.
    expect(timeMatches(attrs, "2026-12-13T23:30").outcome).toBe("match");
    expect(timeMatches(attrs, "2026-12-14T08:00").outcome).toBe("no-match");
    expect(timeMatches([{ name: "timeZone", opCode: "EQ", values: ["Australia/Brisbane"] }, ...attrs.slice(1)], "2026-12-13T23:30").outcome).toBe("match");
    expect(timeMatches([{ name: "startDate", opCode: "EQ", values: ["2027-01-01 00:00:00"] }], "2026-12-14T08:00").outcome).toBe("no-match");
  });
});

import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { runChecks } from "@/lib/server/learning/checks";
import { WORKFORCE_POLICY_ID } from "@/lib/server/sandbox/policies";
import { normalizeRule, toApiRules } from "./normalize";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";

describe("access policy lab", () => {
  const failed = () => runChecks("lab-policy-order")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const rulesNow = () => (getSandboxState().policies.find((p) => p.id === WORKFORCE_POLICY_ID)!.rules ?? []).map(normalizeRule);
  const save = (rules: ReturnType<typeof rulesNow>) =>
    handleSandboxRequest("PUT", `/v5.0/policyvault/accesspolicy/${WORKFORCE_POLICY_ID}`, JSON.stringify({ rules: toApiRules(rules) }));

  it("starts with the two bugs and passes once fixed through the API", () => {
    loadSandboxScenario("policy-rule-order");
    expect(failed()).toEqual(["pol-admins-mfa", "pol-contractor-away", "pol-contractor-office"]);
    const [emp, adm, con, last] = rulesNow();
    con.conditions[1].opCode = "NOMATCH";
    const r = save([adm, con, emp, last]);
    expect(r.status).toBe(200);
    expect(failed()).toEqual([]);
  });
  it("fails over-fixes", () => {
    loadSandboxScenario("policy-rule-order");
    const [emp, adm, con, last] = rulesNow();
    adm.conditions = [];
    adm.action = "ACTION_MFA_ALWAYS";
    save([adm, con, emp, last]);
    expect(failed()).toContain("pol-employees-in");
    loadSandboxScenario("policy-rule-order");
    const r2 = rulesNow();
    save([r2[1], r2[0]]);
    expect(failed()).toContain("pol-catch-all");
  });
  it("refuses edits to predefined policies", () => {
    loadSandboxScenario("healthy");
    const r = handleSandboxRequest("PUT", "/v5.0/policyvault/accesspolicy/pol-default", JSON.stringify({ rules: [] }));
    expect(r.status).toBe(400);
  });
});
