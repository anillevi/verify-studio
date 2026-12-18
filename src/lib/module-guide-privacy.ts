/** Guide for /privacy (Phase 7.4). Merged into MODULE_GUIDES. */
import type { ModuleGuideEntry } from "@/lib/module-guides";

export const PRIVACY_GUIDE: ModuleGuideEntry = {
  route: "/privacy",
  title: "Data Privacy & Consent Guide",
  subtitle: "Why was this user asked, or not?",
  purpose:
    "Reads purposes, privacy rules, the policy's rule order and consent counts, reviews them against IBM's documented behaviour, and simulates a data usage approval in the browser.",
  howToSteps: [
    "Read the findings first: rule order and rule decisions cause most surprises.",
    "Simulate a purpose for a user: pick a continent, country and the user's answer so far.",
    "Read the trace: rules are checked from the top and the first that triggers decides.",
    "Check each purpose's \"New version\" column: it decides whether old consents still count.",
  ],
  verifyApis: ["GET /config/v1.0/privacy/purposes", "GET /config/v1.0/privacy/rules", "GET /config/v1.0/privacy/policies/default", "GET /config/v1.0/privacy/consents"],
  requiredEntitlements: ["readPurpose", "readPrivacyPolicy", "readPrivacyConsent"],
  tips: [
    {
      title: "A rule with no conditions catches everything",
      detail: "IBM: \"If no conditions are set, the rule is always triggered.\" Keep it last: \"The default rule is always the last rule in the sequence.\"",
    },
    {
      title: "Allow means the user isn't asked",
      detail: "IBM: \"Allow and Deny are explicit decisions that are made by this rule regardless of the user's consent.\" Use Explicit consent for opt-ins.",
    },
    {
      title: "Consent records stay put",
      detail: "Consents say who agreed to what. Verify Studio keeps them on the server and shows counts only.",
    },
  ],
  links: [
    { title: "IBM: Managing privacy rules", url: "https://www.ibm.com/docs/en/security-verify?topic=policy-managing-privacy-rules", source: "IBM Docs", summary: "Conditions, consent types and decisions." },
    { title: "IBM: Managing the privacy policy", url: "https://www.ibm.com/docs/en/security-verify?topic=consent-data-privacy-policy", source: "IBM Docs", summary: "The sequence rules are checked in." },
    { title: "IBM: Managing privacy purposes", url: "https://www.ibm.com/docs/en/security-verify?topic=consent-managing-privacy-purposes", source: "IBM Docs", summary: "Purpose versions, publishing and re-consent." },
    { title: "IBM Verify developer guide: Data privacy and consent", url: "https://docs.verify.ibm.com/verify/docs/privacy-and-consent", source: "IBM Verify Developer", summary: "A worked example with Shipping and a country-specific rule." },
  ],
};
