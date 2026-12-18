/**
 * Learning path: data privacy and consent (Phase 7.4). Checks: src/lib/server/learning/privacy-checks.ts.
 * Facts quote IBM's "Managing privacy rules", "Managing the privacy policy", "Managing privacy
 * purposes" and the "Data privacy and consent" developer guide.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const RULES_DOC = { label: "IBM Verify: Managing privacy rules", url: `${DOCS}policy-managing-privacy-rules` };
const POLICY_DOC = { label: "IBM Verify: Managing the privacy policy", url: `${DOCS}consent-data-privacy-policy` };
const PURPOSE_DOC = { label: "IBM Verify: Managing privacy purposes", url: `${DOCS}consent-managing-privacy-purposes` };
const GUIDE = { label: "IBM Verify developer guide: Data privacy and consent", url: "https://docs.verify.ibm.com/verify/docs/privacy-and-consent" };

export const PRIVACY_101: LearningPath = {
  id: "privacy",
  title: "Consent that means something: purposes, rules and approvals",
  audience: "Admins asked to make an app GDPR-ready, or to explain why a user was (or wasn't) asked",
  summary:
    "Verify answers one question for apps: may I use this attribute for this purpose? Learn how purposes, the ordered privacy policy and each rule's decision produce that answer, and how a rule can ask for consent and then ignore it.",
  status: "available",
  items: [
    {
      id: "m-dua-trace",
      kind: "mission",
      title: "Trace a data usage approval",
      minutes: 5,
      scenario: "healthy",
      why: "Every app that asks Verify for consent goes through this decision. Knowing the order lets you predict what a user sees.",
      steps: [
        { text: "Open Data Privacy & Consent and read the policy: the rules in the order they're checked.", href: "/privacy" },
        { text: "Simulate Marketing for a user in the EU with no consent. Which rule decides?" },
        { text: "Change the user's answer to Opt in, then Opt out, and compare." },
        { text: "Simulate Shipping. Why is it approved without asking?" },
      ],
      checks: [],
      hints: {
        nudge: "Read the trace from the top: the first rule that triggers decides.",
        pointer: "IBM: \"Implicit consent assumes that the user consents if they did not explicitly deny the consent.\"",
        solution: "EU marketing is decided by \"EU marketing opt-in\" (Explicit consent), so a user with no answer must be asked; Shipping uses Implicit consent, so it's approved unless the user denied.",
      },
      adminConsolePath: "Data privacy & consent → Data privacy policy",
      takeaway: "The decision comes from the first triggering rule in the policy, then the user's answer, in that order.",
      sources: [RULES_DOC, POLICY_DOC],
    },
    {
      id: "lab-marketing-consent",
      kind: "lab",
      title: "Lab: marketing emails to EU users who never opted in",
      minutes: 10,
      scenario: "marketing-consent-bypass",
      ticket:
        "DPO-1142 · Complaint: a customer in Germany received our newsletter but says she never ticked the marketing box. Our privacy policy has an 'EU marketing opt-in' rule, so how did this happen? Make EU marketing require a real opt-in, keep customers who did opt in subscribed, and don't break shipping notices.",
      why: "Two common ways consent stops working: a catch-all rule placed first, and a rule whose decision ignores the user.",
      steps: [
        { text: "Open Data Privacy & Consent and read the findings.", href: "/privacy" },
        { text: "Simulate Marketing for an EU user with no consent. Note which rule decides and why." },
        { text: "Move the general rule to the end of the policy and save the order." },
        { text: "Edit the EU rule: decision Explicit consent, and untick the opt-in default." },
        { text: "Simulate again with no consent, and with Opt in." },
      ],
      checks: [
        { id: "priv-eu-reached", label: "EU marketing is decided by the EU rule" },
        { id: "priv-eu-asks", label: "An EU user with no opt-in must be asked" },
        { id: "priv-not-prechecked", label: "The opt-in isn't ticked by default" },
        { id: "priv-optin-honoured", label: "Customers who opted in stay approved" },
        { id: "priv-catchall-kept", label: "The general rule stays, last; shipping still works" },
      ],
      hints: {
        nudge: "Run the simulator. Is the EU rule even reached?",
        pointer: "IBM: \"If no conditions are set, the rule is always triggered\" and \"Allow and Deny are explicit decisions that are made by this rule regardless of the user's consent.\"",
        solution: "Order: Shipping notices, EU marketing opt-in, General consent. EU rule: decision Explicit consent, \"selected by default\" off.",
      },
      adminConsolePath: "Data privacy & consent → Data privacy policy → Edit policy / Rules",
      takeaway: "Specific rules before the catch-all, and a rule that asks for consent must also use the answer.",
      sources: [RULES_DOC, POLICY_DOC],
    },
    {
      id: "quiz-privacy",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on purposes, rules and consent decisions.",
      passMark: 3,
      sources: [RULES_DOC, POLICY_DOC, PURPOSE_DOC, GUIDE],
      questions: [
        {
          id: "q-priv-noconditions",
          prompt: "A privacy rule has no conditions. When does it trigger?",
          options: [
            { id: "a", text: "Always" },
            { id: "b", text: "Never, until a condition is added" },
            { id: "c", text: "Only for purposes it was created with" },
            { id: "d", text: "Only when it's the default rule" },
          ],
          correct: "a",
          explanation: "IBM: \"If no conditions are set, the rule is always triggered.\" That's why a catch-all belongs at the end of the policy.",
          conceptId: "privacy_rule",
        },
        {
          id: "q-priv-allow",
          prompt: "A rule's consent type is Opt in or opt out, its decision Allow. The user opted out. What's the decision?",
          options: [
            { id: "a", text: "Approved: Allow applies regardless of the user's consent" },
            { id: "b", text: "Denied, because the user opted out" },
            { id: "c", text: "Consent required again" },
            { id: "d", text: "Rejected as an invalid rule" },
          ],
          correct: "a",
          explanation: "IBM: \"Allow and Deny are explicit decisions that are made by this rule regardless of the user's consent.\"",
          conceptId: "privacy_rule",
        },
        {
          id: "q-priv-implicit",
          prompt: "Decision Implicit consent. The user has never answered. What happens?",
          options: [
            { id: "a", text: "Approved: assumed to consent unless they denied" },
            { id: "b", text: "The app must ask first" },
            { id: "c", text: "Denied until they answer" },
            { id: "d", text: "The next rule is checked" },
          ],
          correct: "a",
          explanation: "IBM: \"Implicit consent assumes that the user consents if they did not explicitly deny the consent.\"",
          conceptId: "privacy_rule",
        },
        {
          id: "q-priv-reconsent",
          prompt: "You publish a new version of a purpose and choose \"Require users to re-consent\". What about consents to the old version?",
          options: [
            { id: "a", text: "They no longer apply; users must consent again" },
            { id: "b", text: "They carry over to the new version" },
            { id: "c", text: "They're deleted from the consent list" },
            { id: "d", text: "They apply until the old version expires" },
          ],
          correct: "a",
          explanation: "IBM: \"Require users to re-consent: The previous consent no longer applies and the users must consent to the new version of the purpose.\"",
          conceptId: "data_purpose",
        },
      ],
    },
  ],
};
