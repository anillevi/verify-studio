/**
 * Data privacy concepts (Phase 7.4). Quotes are from IBM's "Managing privacy purposes", "Managing
 * privacy rules", "Managing the privacy policy" and the "Data privacy and consent" guide.
 */
import type { ConceptEntry } from "@/lib/concepts";

export const PRIVACY_CONCEPTS: Record<string, ConceptEntry> = {
  data_purpose: {
    id: "data_purpose",
    term: "Data purpose",
    category: "Governance",
    whatItIs:
      "IBM: \"Purposes define what the user's attributes can be used for.\" A purpose lists attributes, access types and how long a consent is valid by default. Versions are Draft, Active, Expired or Canceled.",
    whyItMatters: "Users consent to a purpose, not to an attribute in general. Publishing a version with \"Require users to re-consent\" means \"The previous consent no longer applies\".",
    inVerify: "Data privacy & consent → Data purposes (API: /config/v1.0/privacy/purposes).",
  },
  privacy_rule: {
    id: "privacy_rule",
    term: "Privacy rule and decision",
    category: "Governance",
    whatItIs:
      "Conditions (purpose, attribute, access type, geography, tag, group) plus a consent type and a decision: Explicit consent, Implicit consent, Allow or Deny. IBM: \"Allow and Deny are explicit decisions that are made by this rule regardless of the user's consent.\"",
    whyItMatters: "A rule that shows an opt-in but decides Allow asks the user and then ignores the answer.",
    inVerify: "Data privacy & consent → Data privacy policy → Rules.",
  },
  privacy_policy: {
    id: "privacy_policy",
    term: "Privacy policy (rule order)",
    category: "Governance",
    whatItIs:
      "IBM: \"The privacy policy defines the sequence in which the rules are checked\". \"The default rule is always the last rule in the sequence.\" Only rules in the policy are checked.",
    whyItMatters: "\"If no conditions are set, the rule is always triggered\", so a catch-all placed first hides every rule below it.",
    inVerify: "Data privacy & consent → Data privacy policy → Edit policy (API: /config/v1.0/privacy/policies/default, ruleList).",
  },
  data_usage_approval: {
    id: "data_usage_approval",
    term: "Data usage approval",
    category: "Governance",
    whatItIs:
      "The runtime question an app asks: may I use this attribute for this purpose for this user? Verify checks the policy and the user's consent and returns approved true or false per attribute (POST /v1.0/privacy/data-usage-approval, performDUA).",
    whyItMatters: "Apps don't need to know privacy law; they follow the answer. The answer is only as good as the rules and their order.",
    inVerify: "Called by apps, or by Verify itself for OIDC consent. Verify Studio simulates it in the browser and never calls it on live tenants.",
  },
};
