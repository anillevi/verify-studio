/**
 * HAR case library: each case is a bundled sample HAR plus a question about
 * what went wrong. Learners must load the HAR (recorded on the server when the
 * case is opened) and pick the root cause. Answers stay here, like X-Ray cases.
 * Facts behind each answer are from IBM's docs (cited per case).
 */
import type { SampleHarId } from "@/lib/har-samples";

const DOCS = "https://docs.verify.ibm.com/verify";

export interface HarCase {
  id: string;
  sample: SampleHarId;
  title: string;
  ticket: string;
  question: string;
  options: { id: string; text: string }[];
  /** Server-only. */
  answer: string;
  /** Server-only, shown after a correct answer. */
  lesson: string;
  source: { label: string; url: string };
}

export const HAR_CASES: HarCase[] = [
  {
    id: "redirect",
    sample: "redirect-pkce-fail",
    title: "The SPA that bounces back with an error",
    ticket: "CASE-5521 · 'Sign-in fails on our new React app, it just goes back to /auth/callback with an error.'",
    question: "From the HAR, what is the root cause?",
    options: [
      { id: "redirect", text: "The redirect_uri the app sent isn't registered on the Verify application" },
      { id: "entitlement", text: "The user isn't entitled to the application" },
      { id: "pkce", text: "Verify rejected the request because PKCE is missing" },
      { id: "cors", text: "The browser blocked the token call (CORS)" },
    ],
    answer: "redirect",
    lesson:
      "The callback carries error=invalid_redirect_uri. Authorization servers compare redirect URIs by exact string match, so scheme, host, port and the trailing slash all count: register the URI the app actually sends. The missing PKCE is a separate warning — fix it too, but it isn't what failed here.",
    source: { label: "RFC 9700 §2.1: exact redirect URI matching", url: "https://www.rfc-editor.org/rfc/rfc9700#section-2.1" },
  },
  {
    id: "entitled",
    sample: "entitlement-denied",
    title: "Signed in, then 'Access denied'",
    ticket: "CASE-5534 · 'Password and MFA work, then I get Access Denied on the CRM.'",
    question: "What should the admin change?",
    options: [
      { id: "entitlement", text: "Give the user (or one of their groups) access to the application" },
      { id: "mfa", text: "Re-enrol the user's MFA" },
      { id: "redirect", text: "Fix the redirect URI" },
      { id: "unlock", text: "Unlock the user's account" },
    ],
    answer: "entitlement",
    lesson:
      "Authentication succeeded (302s through authsvc); the failure is the access-denied page saying only entitled users can sign on. Grant access on the application's entitlements (to the user or a group) — the API equivalent needs manageAppAccessAdmin or manageAppAccessOwner.",
    source: { label: "Verify API: Update application entitlements", url: `${DOCS}/reference/updateentitlements` },
  },
  {
    id: "push-timeout",
    sample: "mfa-polling-timeout",
    title: "The push that never arrives",
    ticket: "CASE-5540 · 'The login page spins on \"Approve on your phone\" and then fails.'",
    question: "What does the HAR show?",
    options: [
      { id: "timeout", text: "The browser polled while the push verification stayed pending, then it timed out" },
      { id: "rate", text: "The tenant hit its API rate limit" },
      { id: "wrong-factor", text: "The user has no push authenticator enrolled" },
      { id: "server", text: "Verify returned a 500 server error" },
    ],
    answer: "timeout",
    lesson:
      "A verification was created (201), polled while its state stayed PENDING, and the last poll returned a timeout error. The user never approved in time: check the phone gets notifications and the Verify app is still registered, and offer a fallback factor. (Error ids in this sample HAR are illustrative; quote the real one from your customer's HAR.)",
    source: { label: "IBM Verify API reference", url: `${DOCS}/reference` },
  },
  {
    id: "admin-script",
    sample: "scim-admin-errors",
    title: "The provisioning script with three errors",
    ticket: "CASE-5551 · 'Our onboarding script fails at different steps every run.'",
    question: "Which statement about the three failures is right?",
    options: [
      { id: "three", text: "409 = user already exists, 403 = API client missing an entitlement, 429 = rate limited" },
      { id: "one", text: "They are all caused by one expired token" },
      { id: "outage", text: "Verify was having an outage" },
      { id: "scim", text: "The SCIM filter syntax is wrong in each call" },
    ],
    answer: "three",
    lesson:
      "Three different causes, three different fixes: check-then-create (or PATCH) for 409s, add the named entitlement to the API client for the 403, and back off and retry on 429. An expired token would be 401 on every call.",
    source: { label: "Verify API: Create user — 409 'The user exists.'", url: `${DOCS}/reference/createuser` },
  },
];

export function publicHarCase(c: HarCase) {
  return { id: c.id, sample: c.sample, title: c.title, ticket: c.ticket, question: c.question, options: c.options, source: c.source };
}

export function gradeHarCase(id: string, answer: string) {
  const c = HAR_CASES.find((x) => x.id === id);
  if (!c) return null;
  return c.answer === answer
    ? { correct: true, lesson: c.lesson }
    : { correct: false, hint: "Not quite. Find the first hop that failed: what status and message does it carry?" };
}
