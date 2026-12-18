/**
 * Learning path: account lifecycle and access certification (Phase 7.3).
 * Checks: src/lib/server/learning/lifecycle-checks.ts. Facts quote IBM's "Managing an account
 * lifecycle", "Setting account synchronization for the application" and "Creating a campaign".
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const LC_DOC = { label: "IBM Verify: Managing an account lifecycle", url: `${DOCS}applications-managing-account-lifecycle` };
const SYNC_DOC = { label: "IBM Verify: Setting account synchronization", url: `${DOCS}applications-setting-account-synchronization-application` };
const CAMP_DOC = { label: "IBM Verify: Creating a campaign", url: `${DOCS}certification-creating-campaign` };

export const LIFECYCLE_101: LearningPath = {
  id: "lifecycle",
  title: "Joiners, movers, leavers: accounts and access reviews",
  audience: "Admins who connect apps for provisioning or run access reviews",
  summary:
    "Signing in is one half of access; the account in the app is the other. Learn what Verify does to app accounts when someone joins or leaves, how account sync finds owners, and how certification campaigns catch what slipped through.",
  status: "available",
  items: [
    {
      id: "m-leaver-map",
      kind: "mission",
      title: "What happens when someone leaves?",
      minutes: 5,
      scenario: "healthy",
      why: "Disabling a user stops them signing in. Whether their accounts in each app go too depends on settings most admins never look at.",
      steps: [
        { text: "Open Lifecycle & Access Reviews and pick 'Their access to the app is removed'.", href: "/lifecycle" },
        { text: "Read the outcome for each app. Apps that don't provision keep any account they have." },
        { text: "Switch to 'They're disabled in Verify' and compare." },
      ],
      checks: [],
      hints: {
        nudge: "Look for apps where provisioning is off.",
        pointer: "IBM: with provisioning disabled \"The account is created outside of Verify\", so Verify never touches it.",
        solution: "None of the practice apps provision, so every outcome is 'kept': accounts there are someone else's job.",
      },
      adminConsolePath: "Applications → app → Account lifecycle",
      takeaway: "For every app, know who removes the account when someone leaves: Verify, or a person.",
      sources: [LC_DOC],
    },
    {
      id: "lab-leaver-keeps-access",
      kind: "lab",
      title: "Lab: the contractor who left still has a CRM account",
      minutes: 12,
      scenario: "leaver-keeps-access",
      ticket:
        "AUD-7781 · Audit: David Park's contract ended last month and he's disabled in Verify, but Salesforce CRM still lists him as an active user. Last quarter's access review 'certified' everyone, though nobody opened it. Fix Salesforce CRM so leavers are removed, get David's account suspended, and make sure the next review can't pass by default. Don't touch employees' accounts.",
      why: "The three classic lifecycle gaps: deprovisioning off, accounts with no owner, and a review that approves by default.",
      steps: [
        { text: "Open Lifecycle & Access Reviews and read the findings for Salesforce CRM.", href: "/lifecycle" },
        { text: "Turn on deprovisioning (keep the delete action and the 30-day grace period)." },
        { text: "Add an adoption rule: Verify attribute email = target attribute Email." },
        { text: "Run an account sync and check who owns each account." },
        { text: "Change the quarterly review's end action so unreviewed access isn't approved." },
      ],
      checks: [
        { id: "lc-deprov-on", label: "Deprovisioning is enabled on Salesforce CRM" },
        { id: "lc-adoption", label: "An adoption rule maps accounts to owners" },
        { id: "lc-leaver-suspended", label: "David's account is owned and suspended" },
        { id: "lc-employees-active", label: "Employees keep their CRM accounts" },
        { id: "lc-campaign-safe", label: "The review no longer approves unreviewed access" },
      ],
      hints: {
        nudge: "Why can't Verify suspend David's account even though he's disabled? Look at who owns it.",
        pointer: "IBM: \"If no mapping attribute is specified with the adoption policy, then all the accounts that are fetched from target are shown as unmatched.\" An account with no owner can't follow its owner's status.",
        solution: "Enable deprovisioning; adoption pair attr-email → Email; run account sync (David's account is adopted and suspended because he's disabled); campaign end action Take no action or Reject all.",
      },
      adminConsolePath: "Applications → Salesforce CRM → Account lifecycle / Account sync; Applications → Access certification",
      takeaway: "Deprovisioning removes access, adoption tells Verify whose account is whose, and a review must never pass by default.",
      sources: [LC_DOC, SYNC_DOC, CAMP_DOC],
    },
    {
      id: "quiz-lifecycle",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on account lifecycle and reviews.",
      passMark: 3,
      sources: [LC_DOC, SYNC_DOC, CAMP_DOC],
      questions: [
        {
          id: "q-lc-deprov",
          prompt: "Provisioning is enabled, deprovisioning disabled. A user's entitlement to the app is removed. What happens to their account?",
          options: [
            { id: "a", text: "Nothing: it's deprovisioned outside of Verify, if anyone does it" },
            { id: "b", text: "It's suspended, then deleted after the grace period" },
            { id: "c", text: "It's deleted immediately" },
            { id: "d", text: "It's suspended until an admin restores it" },
          ],
          correct: "a",
          explanation: "IBM: with deprovisioning Disabled, \"The account is deprovisioned outside of Verify.\"",
          conceptId: "deprovisioning",
        },
        {
          id: "q-lc-adopt",
          prompt: "Account sync runs with no adoption attribute pairs. How are the fetched accounts shown?",
          options: [
            { id: "a", text: "All unmatched" },
            { id: "b", text: "Matched by username automatically" },
            { id: "c", text: "All compliant" },
            { id: "d", text: "The sync refuses to run" },
          ],
          correct: "a",
          explanation: "IBM: \"If no mapping attribute is specified with the adoption policy, then all the accounts that are fetched from target are shown as unmatched.\"",
          conceptId: "adoption_policy",
        },
        {
          id: "q-lc-disable",
          prompt: "A user with a provisioned account is disabled in Verify. What does Verify do to the account?",
          options: [
            { id: "a", text: "Suspends it, and restores it if the user is enabled again" },
            { id: "b", text: "Deletes it after the grace period" },
            { id: "c", text: "Nothing until their entitlement is removed" },
            { id: "d", text: "Resets its password" },
          ],
          correct: "a",
          explanation: "IBM: \"Whenever a user is disabled or enabled in Verify, Verify suspends or restores the account on the target application.\"",
          conceptId: "deprovisioning",
        },
        {
          id: "q-lc-overdue",
          prompt: "A campaign closes with its end action set to Approve all. A reviewer never opened it. What happens?",
          options: [
            { id: "a", text: "Every unreviewed entitlement is granted" },
            { id: "b", text: "Unreviewed entitlements are rejected" },
            { id: "c", text: "Nothing changes; that's the default" },
            { id: "d", text: "The campaign stays open until reviewed" },
          ],
          correct: "a",
          explanation: "IBM: Approve all \"grants the entitlement to any unreviewed users and groups.\" Take no action is the default.",
          conceptId: "certification_campaign",
        },
      ],
    },
  ],
};
