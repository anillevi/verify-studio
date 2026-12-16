/**
 * Learning path: Reading a customer HAR. Phase 3.3.
 * Checks: src/lib/server/learning/har-checks.ts. Cases: src/lib/server/har-cases.ts.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const HAR_SPEC = "https://w3c.github.io/web-performance/specs/HAR/Overview.html";
const RFC9700 = "https://www.rfc-editor.org/rfc/rfc9700";
const CHROME_HAR = "https://developer.chrome.com/docs/devtools/network/reference#save-as-har";

const caseChecks = (id: string, label: string) => [
  { id: `har-${id}-opened`, label: `Opened: ${label}` },
  { id: `har-${id}-diagnosed`, label: "Named the root cause" },
];

export const HAR_101: LearningPath = {
  id: "har-reading",
  title: "Reading a customer HAR",
  audience: "Admins and support engineers who get 'it doesn't work' tickets",
  summary:
    "A HAR file is a recording of everything the browser sent and received. Learn to capture one safely, find the failing hop, and hand support a redacted copy.",
  status: "available",
  items: [
    {
      id: "lab-har-redirect",
      kind: "lab",
      title: "Case 1: the SPA that bounces back",
      minutes: 6,
      scenario: "har-casebook",
      ticket: "CASE-5521 · 'Sign-in fails on our new React app, it just goes back to /auth/callback with an error.'",
      why: "Most SSO tickets are decided by one hop. Reading the redirect chain is faster than guessing at configuration.",
      steps: [
        { text: "Open HAR Autopsy → Case files and open Case 1.", href: "/har#cases" },
        { text: "In the timeline, find the first hop with an error. Look at the redirect it returns." },
        { text: "Compare the redirect_uri the app sent with what the error says." },
        { text: "Pick the root cause and submit it, then run the check." },
      ],
      checks: caseChecks("redirect", "the SPA case"),
      hints: {
        nudge: "Two findings are flagged. Only one of them actually stopped the sign-in.",
        pointer: "Look at the Location header on the /authorize hop: it carries error=…",
        solution: "invalid_redirect_uri: the app sends a URI (with a trailing slash) that isn't registered. Register the exact one.",
      },
      adminConsolePath: "Applications → (app) → Sign-on → Redirect URIs",
      takeaway: "Redirect URIs are compared as exact strings. Read the error in the redirect, not just the status code.",
      sources: [
        { label: "RFC 9700 §2.1: exact redirect URI matching", url: `${RFC9700}#section-2.1` },
        { label: "HAR 1.2 format", url: HAR_SPEC },
      ],
    },
    {
      id: "lab-har-entitled",
      kind: "lab",
      title: "Case 2: signed in, then denied",
      minutes: 5,
      scenario: "har-casebook",
      ticket: "CASE-5534 · 'Password and MFA work, then I get Access Denied on the CRM.'",
      why: "Authentication (who you are) and authorization (what you may use) fail in different places. The HAR shows which one it was.",
      steps: [
        { text: "Open Case 2 in HAR Autopsy's case files.", href: "/har#cases" },
        { text: "Follow the hops: where does authentication finish, and what happens next?" },
        { text: "Submit the fix an admin should make, then run the check." },
      ],
      checks: caseChecks("entitled", "the denied case"),
      hints: {
        nudge: "Did the password and MFA steps succeed?",
        pointer: "Read the response on the access-denied page.",
        solution: "The user isn't entitled to the app. Grant access to the user or one of their groups.",
      },
      adminConsolePath: "Applications → (app) → Entitlements",
      takeaway: "Successful sign-in followed by 'access denied' is an entitlement problem, not MFA or a password.",
      sources: [{ label: "Verify API: Update application entitlements", url: `${REF}/updateentitlements` }],
    },
    {
      id: "lab-har-push",
      kind: "lab",
      title: "Case 3: the push that never arrives",
      minutes: 5,
      scenario: "har-casebook",
      ticket: "CASE-5540 · 'The login page spins on \"Approve on your phone\" and then fails.'",
      why: "Push MFA works by polling. A HAR full of identical requests looks scary; HAR Autopsy collapses them so you can see the start and the end.",
      steps: [
        { text: "Open Case 3 in HAR Autopsy's case files.", href: "/har#cases" },
        { text: "Find the 'polls collapsed' finding and the hop after the polling ends." },
        { text: "Submit what happened, then run the check." },
      ],
      checks: caseChecks("push-timeout", "the push case"),
      hints: {
        nudge: "How many times did the browser ask 'approved yet?' and what was the answer each time?",
        pointer: "Every poll said PENDING. Read the last response.",
        solution: "The verification stayed pending until it timed out: the user never approved it.",
      },
      adminConsolePath: "Directory → Users → (user) → Authentication factors",
      takeaway: "Repeated PENDING polls then a timeout means the phone never approved. Check notifications and the app registration; offer another factor.",
      sources: [{ label: "Verify API: factor enrollments", url: `${REF}/listfactorenrollments_20` }],
    },
    {
      id: "lab-har-script",
      kind: "lab",
      title: "Case 4: the script with three errors",
      minutes: 6,
      scenario: "har-casebook",
      ticket: "CASE-5551 · 'Our onboarding script fails at different steps every run.'",
      why: "API HARs often contain several failures. Each status code points to a different fix.",
      steps: [
        { text: "Open Case 4 in HAR Autopsy's case files.", href: "/har#cases" },
        { text: "List every error hop and its status: 409, 403, 429." },
        { text: "Submit the explanation that covers all three, then run the check." },
      ],
      checks: caseChecks("admin-script", "the script case"),
      hints: {
        nudge: "Would one expired token produce three different status codes?",
        pointer: "409 = conflict, 403 = forbidden, 429 = too many requests.",
        solution: "Three causes: the user already exists, the API client lacks an entitlement, and the script is rate limited.",
      },
      adminConsolePath: "Security → API access → (client) → Entitlements",
      takeaway: "Read every error, not only the first. 401 is 'who are you?', 403 is 'not allowed', 409 is 'already exists', 429 is 'slow down'.",
      sources: [{ label: "Verify API: Create user (409 'The user exists.')", url: `${REF}/createuser` }],
    },
    {
      id: "quiz-har",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "HARs contain passwords, cookies and tokens. Handling them safely matters as much as reading them.",
      passMark: 4,
      sources: [
        { label: "Chrome DevTools: 'sanitized' HAR drops only Cookie, Set-Cookie, Authorization", url: CHROME_HAR },
        { label: "HAR 1.2 format", url: HAR_SPEC },
      ],
      questions: [
        {
          id: "q-har-what",
          prompt: "A customer emails you a raw HAR from a failed login. What might it contain?",
          options: [
            { id: "a", text: "Session cookies, tokens and possibly the password they typed" },
            { id: "b", text: "Only URLs and status codes" },
            { id: "c", text: "Nothing sensitive, because HTTPS encrypts it" },
            { id: "d", text: "Only the parts of the page the user saw" },
          ],
          correct: "a",
          explanation: "A HAR records requests as the browser saw them, after TLS decryption: headers, cookies, form posts and response bodies.",
        },
        {
          id: "q-har-where",
          prompt: "You removed the Cookie and Authorization headers. Where else can an OAuth authorization code still leak?",
          options: [
            { id: "a", text: "The callback URL, the Location header and the next request's Referer" },
            { id: "b", text: "Nowhere else; those are the only places" },
            { id: "c", text: "Only in the token response body" },
            { id: "d", text: "In the TLS certificate" },
          ],
          correct: "a",
          explanation: "The code travels in the redirect URL, so it appears in the Location header, the callback request URL and query string, and often in the Referer of the following request. Chrome's 'Export HAR (sanitized)' only drops Cookie, Set-Cookie and Authorization, so these stay.",
        },
        {
          id: "q-har-saml",
          prompt: "Is a SAMLResponse in a HAR safe to share because it's base64?",
          options: [
            { id: "a", text: "No. Base64 is an encoding, not encryption: anyone can decode the assertion" },
            { id: "b", text: "Yes, base64 is encrypted" },
            { id: "c", text: "Yes, because it's signed" },
            { id: "d", text: "Only if it's in the request, not the response" },
          ],
          correct: "a",
          explanation: "Base64 decodes in one step. A signed assertion is tamper-evident, not secret, and may be replayable while it's valid.",
        },
        {
          id: "q-har-keep",
          prompt: "What should a good redaction keep so support can still diagnose the problem?",
          options: [
            { id: "a", text: "Status codes, error ids, client_id, redirect_uri and correlation IDs" },
            { id: "b", text: "Nothing: delete every header and body" },
            { id: "c", text: "The session cookie, so support can reproduce it" },
            { id: "d", text: "The id_token, so support can check the claims" },
          ],
          correct: "a",
          explanation: "Identifiers and errors explain the failure; credentials don't. If support needs claims, share the decoded claims you choose, not the token.",
        },
        {
          id: "q-har-401-403",
          prompt: "An API call returns 403 with an entitlement error. What's the fix?",
          options: [
            { id: "a", text: "Add the named entitlement to the API client" },
            { id: "b", text: "Get a new access token: it expired" },
            { id: "c", text: "Retry with backoff" },
            { id: "d", text: "Change the request to a PATCH" },
          ],
          correct: "a",
          explanation: "403 means the caller is known but not allowed. An expired token gives 401; rate limiting gives 429.",
        },
      ],
    },
  ],
};
