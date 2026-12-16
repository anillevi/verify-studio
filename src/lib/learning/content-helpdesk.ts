/**
 * Learning path: Helpdesk MFA Rescue. Phase 3.2.
 * Checks: src/lib/server/learning/mfa-checks.ts (+ the older Marcus labs in checks.ts).
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const CISA = "https://www.cisa.gov/news-events/cybersecurity-advisories/aa23-320a";
const NIST = "https://pages.nist.gov/800-63-4/sp800-63b.html";

export const HELPDESK_101: LearningPath = {
  id: "helpdesk-rescue",
  title: "Helpdesk MFA Rescue",
  audience: "Admins and Tier-1 staff who reset MFA for callers",
  summary:
    "MFA resets are a favourite target for attackers who phone the helpdesk. Learn to verify a caller, remove only the right authenticator, and leave an audit trail.",
  status: "available",
  items: [
    {
      id: "lab-vishing-drills",
      kind: "lab",
      title: "Drill: real caller or vishing?",
      minutes: 8,
      scenario: "vishing-drill",
      ticket:
        "TRAIN-031 · Three recorded calls from this week. For each, decide what a careful helpdesk analyst should do.",
      why: "In 2023 CISA and the FBI described attackers who call helpdesks, posing as staff, to get passwords reset and MFA moved to their own devices. The helpdesk is the control.",
      steps: [
        { text: "Open MFA Rescue and scroll to the vishing drills.", href: "/mfa-rescue#drills" },
        { text: "Read each transcript and pick a decision." },
        { text: "A wrong choice won't reveal the answer — think about what would prove who's calling." },
        { text: "When all three are right, run the check." },
      ],
      checks: [
        { id: "drill-urgent-exec", label: "The urgent executive" },
        { id: "drill-second-call", label: "The second call" },
        { id: "drill-verified-callback", label: "The callback that checks out" },
      ],
      hints: {
        nudge: "Which facts in each call could an attacker already know? An employee ID? A manager's name?",
        pointer: "Calling back on a number you already hold proves more than anything the caller says. A caller who learned the process on an earlier call is a warning sign.",
        solution: "Urgent executive → call back. Second call → refuse and escalate. Verified callback → go ahead.",
      },
      adminConsolePath: "Your helpdesk runbook (Verify has no built-in caller verification)",
      takeaway:
        "Nothing the caller tells you proves who they are. Verify out of band — a callback on the HR number, video against the badge photo, or the manager on another channel — before touching MFA.",
      sources: [
        { label: "CISA AA23-320A: Scattered Spider (helpdesk social engineering)", url: CISA },
        { label: "NIST SP 800-63B-4: authenticator types", url: NIST },
      ],
    },
    {
      id: "lab-passkey-stolen",
      kind: "lab",
      title: "Lab: stolen laptop, audited removal",
      minutes: 7,
      scenario: "passkey-only-user",
      ticket:
        "INC-1187 · Elena Rostova's MacBook (with her passkey) was stolen. You called her back on the HR number. Her phone's TOTP app still works. Remove what's needed.",
      why: "Removing an authenticator is a security change. The helpdesk log is the evidence an auditor (or incident responder) will ask for: who, when, why, and how the caller was verified.",
      steps: [
        { text: "Open MFA Rescue and select Elena Rostova.", href: "/mfa-rescue" },
        { text: "Record how you verified her (callback), the ticket INC-1187, and confirm the device." },
        { text: "Preview the removal of the stolen laptop's passkey. Read the request and the risk." },
        { text: "Confirm it, then check the helpdesk log, and run the check." },
      ],
      checks: [
        { id: "elena-passkey-removed", label: "The stolen laptop's passkey is removed" },
        { id: "elena-totp-kept", label: "Her working TOTP app is kept" },
        { id: "elena-audited", label: "The log shows the removal with INC-1187 and the callback" },
      ],
      hints: {
        nudge: "Only one of her two authenticators lived on the laptop.",
        pointer: "The passkey labelled 'Stolen MacBook Pro' is the one. Pick 'Called back on the number in the HR record' as the method.",
        solution: "Select Elena → method: callback, ticket INC-1187, tick device confirmed → Preview on the passkey → Confirm.",
      },
      adminConsolePath: "Directory → Users & groups → Elena Rostova → Authentication factors",
      takeaway:
        "Remove the one compromised authenticator, keep the rest, and make the log tell the whole story. A passkey delete is DELETE /v2.0/factors/fido2/registrations/{id} and needs manageEnrollMFAMethodAnyUser.",
      sources: [
        { label: "Verify API: Delete a FIDO registration", url: `${REF}/deletefidoregistration_v20` },
        { label: "Verify API: List factor enrollments", url: `${REF}/listfactorenrollments_20` },
      ],
    },
    {
      id: "quiz-helpdesk",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice for the rules you'll need on a live call.",
      passMark: 4,
      sources: [
        { label: "CISA AA23-320A", url: CISA },
        { label: "Verify API: factor enrollments", url: `${REF}/listfactorenrollments_20` },
      ],
      questions: [
        {
          id: "q-proof",
          prompt: "Which of these best proves a caller is the employee they claim to be?",
          options: [
            { id: "a", text: "You call them back on the number in the HR record" },
            { id: "b", text: "They give their employee ID and manager's name" },
            { id: "c", text: "They call from a number with the company's area code" },
            { id: "d", text: "They already have a ticket number" },
          ],
          correct: "a",
          explanation: "IDs, names and tickets can be gathered or created by an attacker; caller ID can be spoofed. A callback to a number you already held is out of band.",
        },
        {
          id: "q-scope",
          prompt: "A user lost their phone (TOTP) but still has a passkey on their laptop. What do you remove?",
          options: [
            { id: "a", text: "Only the TOTP enrolment on the lost phone" },
            { id: "b", text: "All their authenticators, so they re-enrol cleanly" },
            { id: "c", text: "The passkey, because it's the strongest" },
            { id: "d", text: "Nothing — disable the account instead" },
          ],
          correct: "a",
          explanation: "Remove exactly the compromised factor. Removing everything leaves the account protected only by its password until they re-enrol.",
        },
        {
          id: "q-weak",
          prompt: "Why are SMS codes a weaker fallback than an authenticator app?",
          options: [
            { id: "a", text: "They follow the phone number, which a SIM swap can move to an attacker" },
            { id: "b", text: "They are longer and harder to type" },
            { id: "c", text: "Verify sends them unencrypted inside the tenant" },
            { id: "d", text: "They expire too slowly to be useful" },
          ],
          correct: "a",
          explanation: "SMS is tied to the number, not the device; CISA notes attackers use SIM swaps, and NIST treats phone-network codes as 'restricted'.",
        },
        {
          id: "q-entitlement",
          prompt: "Your API client gets 403 deleting another user's TOTP. Which entitlement is missing?",
          options: [
            { id: "a", text: "manageEnrollMFAMethodAnyUser" },
            { id: "b", text: "manageEnrollMFAMethod" },
            { id: "c", text: "readEnrollMFAMethodAnyUser" },
            { id: "d", text: "manageUsers" },
          ],
          correct: "a",
          explanation: "manageEnrollMFAMethod covers your own enrolments; ...AnyUser is needed for someone else's. read... only reads.",
        },
        {
          id: "q-last",
          prompt: "Why does Verify Studio ask you to type the username before removing someone's last authenticator?",
          options: [
            { id: "a", text: "Afterwards, whoever has the password can enrol a new device" },
            { id: "b", text: "Verify's API requires the username in the DELETE call" },
            { id: "c", text: "It deletes the user account too" },
            { id: "d", text: "It is the only way to write the audit log" },
          ],
          correct: "a",
          explanation: "With no authenticator left, the next sign-in can enrol a new one — so a mistaken or socially engineered removal is a takeover path. The extra step is a deliberate pause.",
        },
      ],
    },
  ],
};
