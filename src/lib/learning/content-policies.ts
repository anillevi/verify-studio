/**
 * Learning path: access policies (Phase 7). Checks: src/lib/server/learning/policy-checks.ts.
 * Facts quote IBM's "Managing access policies through APIs" and "Managing policy rules".
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const API_DOC = { label: "IBM Verify: Managing access policies through APIs", url: `${DOCS}security-managing-access-policies-through-apis` };
const RULES_DOC = { label: "IBM Verify: Managing policy rules", url: `${DOCS}policies-managing-policy-rules` };
const LIST = { label: "Verify API: retrieve access policies", url: "https://docs.verify.ibm.com/verify/reference/listaccesspolicies" };

export const POLICIES_101: LearningPath = {
  id: "access-policies",
  title: "Access policies: who gets in, and when MFA is asked",
  audience: "Admins who assign or edit access policies for SSO apps",
  summary:
    "An access policy is an ordered list of rules. Verify uses the first rule whose conditions all match. Simulate sign-ins before you publish, so a rule order mistake doesn't let admins in without MFA.",
  status: "available",
  items: [
    {
      id: "m-policy-simulator",
      kind: "mission",
      title: "Read a policy the way Verify does",
      minutes: 6,
      scenario: "healthy",
      why: "Policy names describe intent; the rules decide. Tracing a few sign-ins through the rules shows what really happens.",
      steps: [
        { text: "Open the Access Policy Simulator and pick 'Allow access from desktops and compliant mobile devices; block otherwise'.", href: "/policies" },
        { text: "Simulate a Windows desktop, then an Android phone that isn't compliant. Note which rule decides each one." },
        { text: "Untick 'Device Management subscription' and simulate again. The policy is skipped and the result is MFA." },
        { text: "Pick 'Workforce apps' and simulate the four people. Read the trace for each." },
      ],
      checks: [],
      hints: {
        nudge: "Read the rules from the top and stop at the first one whose conditions are all true.",
        pointer: "A rule with no conditions always matches, so anything below it is never reached.",
        solution: "Desktops match allow_desktop; a non-compliant phone falls to deny_otherwise. Without the subscription IBM skips the policy and returns MFA.",
      },
      adminConsolePath: "Security → Access policies",
      takeaway: "Order is part of the policy. The first full match wins, so put narrow rules above broad ones.",
      sources: [API_DOC, RULES_DOC, LIST],
    },
    {
      id: "lab-policy-order",
      kind: "lab",
      title: "Lab: admins get in without MFA",
      minutes: 12,
      scenario: "policy-rule-order",
      ticket:
        "SEC-2419 · Audit found that Verify-Admins can sign in to the workforce apps without MFA, and contractors complain they're blocked in the office (10.20.0.0/16) but not at home. Fix the 'Workforce apps' policy. Employees must keep signing in normally.",
      why: "Two of the most common policy bugs: a broad allow above a narrow MFA rule, and an IP operator the wrong way round.",
      steps: [
        { text: "Open the simulator, pick 'Workforce apps' and simulate Elena (admin) and David (contractor) in and out of the office.", href: "/policies" },
        { text: "Find the rule that decides Elena's sign-in. Is it the one you'd expect?" },
        { text: "In the draft editor, move the admins rule above the employees rule." },
        { text: "Fix the contractor rule so it blocks only outside the office range." },
        { text: "Simulate all four people again, then save the draft." },
      ],
      checks: [
        { id: "pol-admins-mfa", label: "Admins are asked for MFA every time" },
        { id: "pol-employees-in", label: "Employees are still allowed" },
        { id: "pol-contractor-office", label: "Contractors in the office get in" },
        { id: "pol-contractor-away", label: "Contractors outside the office are blocked" },
        { id: "pol-catch-all", label: "The policy still ends with a catch-all rule" },
      ],
      hints: {
        nudge: "Elena is in All-Employees too. Which rule does she match first?",
        pointer: "First match wins, so allow_employees catches admins before mfa_admins is read. And IBM's MATCH means 'one of these IPs'; you want the opposite.",
        solution: "Order: mfa_admins, block_contractors_offsite, allow_employees, mfa_otherwise. Contractor rule: ipAddress NOMATCH 10.20.0.0/16.",
      },
      adminConsolePath: "Security → Access policies → Workforce apps → Edit draft → Policy rules (arrows) → Publish",
      takeaway: "Simulate the people a policy is for, including the ones it should block, before you publish.",
      sources: [API_DOC, RULES_DOC],
    },
    {
      id: "quiz-access-policies",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on how Verify evaluates policies.",
      passMark: 4,
      sources: [API_DOC, RULES_DOC],
      questions: [
        {
          id: "q-pol-first",
          prompt: "Rule 1 allows All-Employees. Rule 2 asks admins for MFA. An admin is also in All-Employees. What happens?",
          options: [
            { id: "a", text: "Allowed: rule 1 matches first and evaluation stops" },
            { id: "b", text: "MFA: the most restrictive matching rule wins" },
            { id: "c", text: "MFA: group rules beat broader rules" },
            { id: "d", text: "It depends on which rule was created first" },
          ],
          correct: "a",
          explanation: "IBM: rules are evaluated on a first-match basis; when all conditions in a rule are true its result is returned and no further processing is done.",
          conceptId: "policy_first_match",
        },
        {
          id: "q-pol-always",
          prompt: "When does 'most restrictive wins' apply?",
          options: [
            { id: "a", text: "Between the first match and rules marked alwaysRun" },
            { id: "b", text: "Between every rule that matches" },
            { id: "c", text: "Between policies assigned to the same app" },
            { id: "d", text: "Never: the first match always decides alone" },
          ],
          correct: "a",
          explanation: "IBM: an alwaysRun rule is evaluated in addition to the first match; the results are combined and the most restrictive action is applied.",
          conceptId: "policy_always_run",
        },
        {
          id: "q-pol-ip",
          prompt: "You want to block contractors outside 10.20.0.0/16. Which ipAddress operator?",
          options: [
            { id: "a", text: "NOMATCH 10.20.0.0/16" },
            { id: "b", text: "MATCH 10.20.0.0/16" },
            { id: "c", text: "NEQ 10.20.0.0/16" },
            { id: "d", text: "IN 10.20.0.0/16" },
          ],
          correct: "a",
          explanation: "IBM documents MATCH and NOMATCH as the ipAddress operators. The block rule must fire when the IP is not in the range: NOMATCH.",
          conceptId: "policy_operators",
        },
        {
          id: "q-pol-sub",
          prompt: "A device-compliance policy is assigned on a tenant without the Device Management subscription. What do users get?",
          options: [
            { id: "a", text: "An MFA decision: the policy is skipped" },
            { id: "b", text: "Blocked: the policy fails closed" },
            { id: "c", text: "Allowed: unknown conditions are ignored" },
            { id: "d", text: "An error page" },
          ],
          correct: "a",
          explanation: "IBM: where a policy requires a subscription the tenant isn't entitled to, the policy is skipped and an MFA decision is returned.",
          conceptId: "policy_subscription_skip",
        },
        {
          id: "q-pol-last",
          prompt: "Why should the last rule have no conditions?",
          options: [
            { id: "a", text: "So every sign-in gets a decision you chose" },
            { id: "b", text: "Verify rejects policies without one" },
            { id: "c", text: "It makes the policy run faster" },
            { id: "d", text: "It's needed for alwaysRun rules to work" },
          ],
          correct: "a",
          explanation: "A rule with an empty condition always matches, so it catches everyone the earlier rules didn't. IBM's default rule is always last.",
          conceptId: "policy_first_match",
        },
      ],
    },
  ],
};
