/** Privacy setup review (Phase 7.4). Each finding quotes the IBM behaviour it relies on. */
import type { PurposeView, RuleView } from "@/lib/privacy/model";
import { ruleLifetime } from "@/lib/privacy/model";
import { policyRules } from "@/lib/privacy/simulate";

export interface PrivacyFinding {
  id: "PRIV-NO-POLICY" | "PRIV-RULE-SHADOWED" | "PRIV-ALLOW-IGNORES-CONSENT" | "PRIV-PRECHECKED" | "PRIV-RULE-EXPIRED" | "PRIV-RULE-UNUSED" | "PRIV-SCRIPT";
  severity: "high" | "medium" | "low" | "info";
  ruleId?: string;
  title: string;
  detail: string;
  fix: string;
}

export function reviewPrivacy(ruleList: string[], rules: RuleView[], purposes: PurposeView[], now: number): PrivacyFinding[] {
  const out: PrivacyFinding[] = [];
  const ordered = policyRules(ruleList, rules);
  if (ordered.length === 0 && purposes.some((p) => p.state === 1 && p.category !== "eula")) {
    out.push({
      id: "PRIV-NO-POLICY",
      severity: "medium",
      title: "The privacy policy has no rules",
      detail: "Rules decide how each data usage approval is answered and what kind of consent to ask for. With none in the policy, IBM doesn't document what an approval request returns.",
      fix: "Data privacy & consent → Data privacy policy → Edit policy → Add rules.",
    });
  }
  ordered.forEach((r, i) => {
    const later = ordered.slice(i + 1);
    if (r.conditions.length === 0 && later.length > 0 && ruleLifetime(r, now) === "active") {
      out.push({
        id: "PRIV-RULE-SHADOWED",
        severity: "high",
        ruleId: r.id,
        title: `"${r.name}" catches everything before ${later.length} other rule${later.length > 1 ? "s" : ""}`,
        detail: `IBM: "If no conditions are set, the rule is always triggered." It's at position ${i + 1}, so ${later.map((x) => `"${x.name}"`).join(", ")} can't be reached (assuming the first triggered rule decides).`,
        fix: "Move the rule with no conditions to the end of the policy, or give it conditions.",
      });
    }
  });
  for (const r of rules) {
    if (r.decision === "ALLOW" && (r.legalCategory === 3 || r.legalCategory === 4)) {
      out.push({
        id: "PRIV-ALLOW-IGNORES-CONSENT",
        severity: "high",
        ruleId: r.id,
        title: `"${r.name}" asks for consent but ignores the answer`,
        detail: `Its consent type asks the user, but its decision is Allow. IBM: "Allow and Deny are explicit decisions that are made by this rule regardless of the user's consent."`,
        fix: "Set the decision to Explicit consent (or Implicit consent for opt-out style).",
      });
    }
    if (r.assentUIDefault && r.legalCategory === 3) {
      out.push({
        id: "PRIV-PRECHECKED",
        severity: "medium",
        ruleId: r.id,
        title: `"${r.name}" pre-selects the opt-in`,
        detail: "\"Opt-in consent is selected by default when presented to the user\" is on, so the box is already ticked. Many privacy regulations don't accept pre-ticked boxes as consent.",
        fix: "Edit the rule and clear \"Opt-in consent is selected by default\".",
      });
    }
    if (r.hasScript) {
      out.push({ id: "PRIV-SCRIPT", severity: "info", ruleId: r.id, title: `"${r.name}" decides with a script`, detail: "IBM: the script supersedes the result. Verify Studio shows the result field but can't run the script.", fix: "Check the script's behaviour in the console." });
    }
  }
  const inPolicy = new Set(ruleList);
  for (const r of ordered) {
    if (ruleLifetime(r, now) === "expired") out.push({ id: "PRIV-RULE-EXPIRED", severity: "low", ruleId: r.id, title: `"${r.name}" has expired`, detail: "Its lifetime ended, so it's skipped when the policy is checked.", fix: "Reset or clear the expiration date, or remove it from the policy." });
  }
  for (const r of rules) {
    if (!inPolicy.has(r.id)) out.push({ id: "PRIV-RULE-UNUSED", severity: "info", ruleId: r.id, title: `"${r.name}" isn't in the policy`, detail: "Only rules in the policy are checked.", fix: "Add it to the policy, or delete it." });
  }
  const rank = { high: 0, medium: 1, low: 2, info: 3 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
