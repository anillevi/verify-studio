/** Guide for /policies (Phase 7). Merged into MODULE_GUIDES. */
import type { ModuleGuideEntry } from "@/lib/module-guides";

export const POLICIES_GUIDE: ModuleGuideEntry = {
  route: "/policies",
  title: "Access Policy Simulator Guide",
  subtitle: "What would Verify decide for this sign-in?",
  purpose:
    "Reads your access policies and evaluates their rules for a sign-in you describe: groups, IP, device, time and how long ago MFA was done. The trace shows which rule decided and why each condition was true or false.",
  howToSteps: [
    "Pick a policy. IBM presets are marked; your own policies come first.",
    "Pick a person or set the signals yourself. Unknown signals count as 'not sent'.",
    "Read the decision and the trace: evaluation stops at the first rule whose conditions are all true.",
    "On the practice tenant, reorder rules or change operators and simulate the draft before saving it.",
  ],
  verifyApis: ["GET /v5.0/policyvault/accesspolicy"],
  requiredEntitlements: ["readAccessPolicies (or manageAccessPolicies)"],
  tips: [
    {
      title: "Simulate the people a policy should block",
      detail: "Most policy bugs let someone in. Try the contractor outside the office and the non-compliant phone, not just the happy path.",
    },
    {
      title: "Device rules need a subscription",
      detail: "IBM: if the tenant lacks the subscription a condition needs, the policy is skipped and an MFA decision is returned. Untick the subscription box to see it.",
    },
    {
      title: "Risk signals aren't simulated",
      detail: "New device (Trusteer), location history and adaptive access risk come from Verify at sign-in. The trace marks them 'can't simulate' instead of guessing.",
    },
  ],
  links: [
    {
      title: "IBM: Managing access policies through APIs",
      url: "https://www.ibm.com/docs/en/security-verify?topic=security-managing-access-policies-through-apis",
      source: "IBM Docs",
      summary: "First-match evaluation, alwaysRun, operators, condition types and the JSON format.",
    },
    {
      title: "IBM: Managing policy rules",
      url: "https://www.ibm.com/docs/en/security-verify?topic=policies-managing-policy-rules",
      source: "IBM Docs",
      summary: "Condition types and actions in the policy editor, and how to reorder rules.",
    },
    {
      title: "Verify API: retrieve access policies",
      url: "https://docs.verify.ibm.com/verify/reference/listaccesspolicies",
      source: "IBM Verify API",
      summary: "GET /v5.0/policyvault/accesspolicy (readAccessPolicies or manageAccessPolicies).",
    },
  ],
};
