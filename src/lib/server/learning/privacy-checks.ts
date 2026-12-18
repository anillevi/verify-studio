/**
 * Lab checks for "Consent that means something" (Phase 7.4), scenario "marketing-consent-bypass".
 * They run the data usage approval simulator against the practice tenant's policy, so a lab passes
 * only when the behaviour is right. Over-fixes fail: denying shipping, or dropping the catch-all rule.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { toPurposeView, toRuleView } from "@/lib/privacy/model";
import { policyRules, simulateDua, type DuaRequest } from "@/lib/privacy/simulate";
import { EU_RULE_ID, GENERAL_RULE_ID, MARKETING_PURPOSE_ID } from "@/lib/server/sandbox/privacy";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };
const NOW = () => Math.floor(Date.now() / 1000);

function run(s: SandboxState, req: DuaRequest) {
  const rules = s.privacy.rules.map(toRuleView);
  return simulateDua(req, policyRules(s.privacy.policy.ruleList, rules), s.privacy.purposes.map(toPurposeView), NOW());
}
const euNoConsent: DuaRequest = { purposeId: MARKETING_PURPOSE_ID, attributeId: "email", continentCode: "EU", countryCode: "DE" };

export const PRIVACY_LAB_CHECKS: Record<string, Check> = {
  "priv-eu-reached": (s) => {
    const r = run(s, euNoConsent);
    return r.decidedBy?.ruleId === EU_RULE_ID
      ? { passed: true }
      : { passed: false, detail: `EU marketing requests are decided by "${r.decidedBy?.name ?? "no rule"}", not "EU marketing opt-in". Check the rule order.` };
  },
  "priv-eu-asks": (s) => {
    const r = run(s, euNoConsent);
    if (r.outcome === "consent-required") return { passed: true };
    return { passed: false, detail: r.outcome === "approved" ? "An EU user who never opted in is still approved for marketing." : `EU marketing now returns "${r.outcome}". It should ask the user, not ${r.outcome === "denied" ? "always deny" : "fail"}.` };
  },
  "priv-not-prechecked": (s) => {
    const r = s.privacy.rules.find((x) => x.id === EU_RULE_ID);
    if (!r) return { passed: false, detail: "The EU rule is gone. Reload the lab." };
    return r.assentUIDefault === true ? { passed: false, detail: "The opt-in box is still ticked by default." } : { passed: true };
  },
  "priv-optin-honoured": (s) => {
    const r = run(s, { ...euNoConsent, consent: { state: 3, purposeVersion: 1 } });
    return r.outcome === "approved" ? { passed: true } : { passed: false, detail: "A user who opted in is no longer approved for marketing. Don't deny everyone." };
  },
  "priv-catchall-kept": (s) => {
    const list = s.privacy.policy.ruleList;
    if (!list.includes(GENERAL_RULE_ID)) return { passed: false, detail: "The general rule was removed from the policy. Keep it last as the default for everything else." };
    if (list[list.length - 1] !== GENERAL_RULE_ID) return { passed: false, detail: "The general rule should be last: IBM says the default rule is always the last in the sequence." };
    const ship = run(s, { purposeId: "shipping", attributeId: "email", continentCode: "EU" });
    return ship.outcome === "approved" ? { passed: true } : { passed: false, detail: "Shipping notices stopped being approved. Only marketing needed fixing." };
  },
};
