/**
 * Access policy concepts (Phase 7). Quotes are from IBM's "Managing access policies
 * through APIs" and "Managing policy rules" (IBM Verify SaaS documentation).
 */
import type { ConceptEntry } from "@/lib/concepts";

export const POLICY_CONCEPTS: Record<string, ConceptEntry> = {
  policy_first_match: {
    id: "policy_first_match",
    term: "First-match rule evaluation",
    category: "Security",
    whatItIs:
      "Verify checks an access policy's rules from the top. IBM: \"Rules are evaluated on a first-match basis. When a match of all conditions in a rule evaluates to true, the result of the rule is returned ... No further processing is completed.\"",
    whyItMatters:
      "A broad rule placed above a narrow one hides it. Put the most specific rules (admins, contractors) first and the catch-all last.",
    inVerify: "Security → Access policies → Edit draft: use the arrows to reorder rules. \"The default rule is always last in the sequence.\"",
  },
  policy_always_run: {
    id: "policy_always_run",
    term: "alwaysRun rules",
    category: "Security",
    whatItIs:
      "A rule flag that makes Verify evaluate the rule even after another rule matched. IBM: \"The result of the first-match and the alwaysRun parameter are combined and the most restrictive action is applied.\"",
    whyItMatters: "Use it for checks that must apply to everyone, such as re-asking for MFA after a factor gets old (factor lifetime).",
    inVerify: "Set through the API (\"alwaysRun\": true). Factor-lifetime rules \"must be an alwaysRun rule with no other conditions\".",
  },
  policy_operators: {
    id: "policy_operators",
    term: "Policy operators (EQ, IN, NEQ, MATCH)",
    category: "Security",
    whatItIs:
      "IBM: EQ \"All of the values are present\"; NEQ \"None of the values are present\"; IN \"One or more of the values are present\"; MATCH / NOMATCH for IP addresses, ranges or subnets.",
    whyItMatters: "Picking MATCH where you meant NOMATCH turns a 'block outside the office' rule into 'block inside the office'.",
    inVerify: "In the editor they show as Is one of, Is none of, Contains each of. The API uses the opCode names.",
  },
  policy_subscription_skip: {
    id: "policy_subscription_skip",
    term: "Policies that need a subscription",
    category: "Security",
    whatItIs:
      "Some conditions (device platform and compliance) need the Device Management subscription. IBM: if the tenant isn't entitled, \"the policy is skipped. A multi-factor authentication (MFA) decision is returned.\"",
    whyItMatters: "A device policy on a tenant without the subscription doesn't block anyone; it asks everyone for MFA.",
    inVerify: "GET /v5.0/policyvault/accesspolicy returns validations.subscriptionsNeeded, e.g. mdm.subscription.",
  },
};
