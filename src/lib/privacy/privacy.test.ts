import { describe, expect, it } from "vitest";
import { toPurposeView, toRuleView } from "./model";
import { policyRules, simulateDua } from "./simulate";
import { reviewPrivacy } from "./review";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";
import { EU_RULE_ID, GENERAL_RULE_ID, SHIPPING_RULE_ID, euMarketingRule, generalRule, shippingRule } from "@/lib/server/sandbox/privacy";

type J = Record<string, unknown>;
const NOW = 1800000000;
const req = (method: string, path: string, body?: object) => handleSandboxRequest(method, path, body ? JSON.stringify(body) : "");
const purposes = [
  toPurposeView({ id: "marketing", name: "Marketing", state: 1, tags: ["marketing"], activeVersion: 2, previousConsentApply: false }),
  toPurposeView({ id: "shipping", name: "Shipping", state: 1 }),
  toPurposeView({ id: "draft", name: "Draft", state: 0 }),
];
const eu = { purposeId: "marketing", attributeId: "email", continentCode: "EU" };

describe("privacy model", () => {
  it("reads IBM's fields and defaults", () => {
    const r = toRuleView({ id: "r", name: "R", legalCategory: 3, decision: { result: "assent_explicit", script: "x" }, conditions: [{ purposeId: "p", geography: { countryCode: "de" } }] });
    expect(r.decision).toBe("ASSENT_EXPLICIT");
    expect(r.hasScript).toBe(true);
    expect(r.discloseable).toBe(true);
    expect(r.conditions[0].geography).toEqual({ countryCode: "DE" });
    expect(toRuleView({ id: "x", decision: {} }).decision).toBe("ALLOW");
  });
});

describe("data usage approval simulator", () => {
  const good = policyRules([SHIPPING_RULE_ID, EU_RULE_ID, GENERAL_RULE_ID], [shippingRule(), euMarketingRule(true), generalRule()].map(toRuleView));
  it("first triggering rule decides, the rest aren't reached", () => {
    const r = simulateDua(eu, good, purposes, NOW);
    expect(r.decidedBy?.ruleId).toBe(EU_RULE_ID);
    expect(r.outcome).toBe("consent-required");
    expect(r.trace.map((t) => t.status)).toEqual(["no-match", "triggered", "not-reached"]);
  });
  it("explicit consent follows the user's answer; implicit approves unless denied", () => {
    expect(simulateDua({ ...eu, consent: { state: 3, purposeVersion: 2 } }, good, purposes, NOW).outcome).toBe("approved");
    expect(simulateDua({ ...eu, consent: { state: 4, purposeVersion: 2 } }, good, purposes, NOW).outcome).toBe("denied");
    expect(simulateDua({ purposeId: "shipping" }, good, purposes, NOW).outcome).toBe("approved");
    expect(simulateDua({ purposeId: "shipping", consent: { state: 2 } }, good, purposes, NOW).outcome).toBe("denied");
  });
  it("old-version and expired consents don't count when re-consent is required", () => {
    expect(simulateDua({ ...eu, consent: { state: 3, purposeVersion: 1 } }, good, purposes, NOW).outcome).toBe("consent-required");
    expect(simulateDua({ ...eu, consent: { state: 3, purposeVersion: 2, expired: true } }, good, purposes, NOW).outcome).toBe("consent-required");
  });
  it("Allow ignores the user's answer; inactive rules and draft purposes", () => {
    const bad = policyRules([EU_RULE_ID], [euMarketingRule(false)].map(toRuleView));
    expect(simulateDua({ ...eu, consent: { state: 4 } }, bad, purposes, NOW).outcome).toBe("approved");
    const later = toRuleView({ ...generalRule(), startTime: NOW + 10 });
    expect(simulateDua(eu, [later], purposes, NOW).trace[0].status).toBe("skipped-inactive");
    expect(simulateDua({ purposeId: "draft" }, good, purposes, NOW).outcome).toBe("unusable");
    expect(simulateDua({ ...eu, continentCode: "NA" }, policyRules([EU_RULE_ID], [euMarketingRule(true)].map(toRuleView)), purposes, NOW).outcome).toBe("no-rule");
  });
});

describe("privacy review", () => {
  it("flags the shadowing catch-all, Allow-with-consent and pre-ticked opt-in", () => {
    const rules = [shippingRule(), euMarketingRule(false), generalRule()].map(toRuleView);
    const ids = reviewPrivacy([GENERAL_RULE_ID, SHIPPING_RULE_ID, EU_RULE_ID], rules, purposes, NOW).map((f) => f.id);
    expect(ids).toEqual(["PRIV-RULE-SHADOWED", "PRIV-ALLOW-IGNORES-CONSENT", "PRIV-PRECHECKED"]);
    expect(reviewPrivacy([SHIPPING_RULE_ID, EU_RULE_ID, GENERAL_RULE_ID], [shippingRule(), euMarketingRule(true), generalRule()].map(toRuleView), purposes, NOW)).toEqual([]);
    expect(reviewPrivacy([], [], purposes, NOW).map((f) => f.id)).toEqual(["PRIV-NO-POLICY"]);
  });
});

describe("marketing consent lab", () => {
  const failed = () => runChecks("lab-marketing-consent")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const putRule = (id: string, change: J) => {
    const cur = req("GET", `/config/v1.0/privacy/rules/${id}`).data as J;
    const { id: _drop, ...rest } = cur;
    void _drop;
    return req("PUT", `/config/v1.0/privacy/rules/${id}`, { ...rest, ...change });
  };
  it("fails at the start and passes once fixed", () => {
    loadSandboxScenario("marketing-consent-bypass");
    expect(failed()).toEqual(["priv-catchall-kept", "priv-eu-asks", "priv-eu-reached", "priv-not-prechecked"]);
    expect(req("PUT", "/config/v1.0/privacy/policies/default", { ruleList: [SHIPPING_RULE_ID, EU_RULE_ID, GENERAL_RULE_ID] }).status).toBe(204);
    expect(failed()).toEqual(["priv-eu-asks", "priv-not-prechecked"]);
    const cur = req("GET", `/config/v1.0/privacy/rules/${EU_RULE_ID}`).data as J;
    expect(putRule(EU_RULE_ID, { decision: { ...(cur.decision as J), result: "ASSENT_EXPLICIT" }, assentUIDefault: false }).status).toBe(204);
    expect(failed()).toEqual([]);
    expect((req("GET", "/config/v1.0/privacy/policies/default").data as J).version).toBe(2);
  });
  it("fails over-fixes and rejects bad bodies", () => {
    loadSandboxScenario("marketing-consent-bypass");
    req("PUT", "/config/v1.0/privacy/policies/default", { ruleList: [SHIPPING_RULE_ID, EU_RULE_ID] });
    putRule(EU_RULE_ID, { decision: { result: "DENY" }, assentUIDefault: false });
    expect(failed()).toEqual(["priv-catchall-kept", "priv-eu-asks", "priv-optin-honoured"]);
    expect(req("PUT", "/config/v1.0/privacy/policies/default", { ruleList: ["nope"] }).status).toBe(400);
    expect(req("PUT", "/config/v1.0/privacy/policies/default", { ruleList: [EU_RULE_ID, EU_RULE_ID] }).status).toBe(400);
    expect(putRule(EU_RULE_ID, { decision: { result: "MAYBE" } }).status).toBe(400);
    expect(getSandboxState().privacy.rules.length).toBe(3);
  });
});
