/**
 * Learning path: Debugging tokens. Phase 2.3 — Token X-Ray.
 * Each lab is a Token X-Ray case file (src/lib/server/xray-cases.ts);
 * checks live in src/lib/server/learning/xray-checks.ts.
 */
import type { LearningPath, MissionOrLab } from "@/lib/learning/content-types";

const OIDC_CORE = "https://openid.net/specs/openid-connect-core-1_0.html";
const DOCS = "https://docs.verify.ibm.com/verify";

function caseLab(p: {
  caseId: string;
  title: string;
  ticket: string;
  why: string;
  nudge: string;
  pointer: string;
  solution: string;
  takeaway: string;
  sources: MissionOrLab["sources"];
}): MissionOrLab {
  return {
    id: `lab-xray-${p.caseId}`,
    kind: "lab",
    title: p.title,
    minutes: 5,
    scenario: "token-debugging",
    ticket: p.ticket,
    why: p.why,
    steps: [
      { text: "Open the case file in Token X-Ray. It loads the token from the ticket.", href: `/xray?case=${p.caseId}` },
      { text: "Read the signature banner and the diagnostics. Compare the claims with the facts in the case file." },
      { text: "Pick a diagnosis and submit it, then come back and run the check." },
    ],
    checks: [
      { id: `xray-${p.caseId}-inspected`, label: "You inspected the token in Token X-Ray" },
      { id: `xray-${p.caseId}-diagnosed`, label: "You picked the right diagnosis" },
    ],
    hints: { nudge: p.nudge, pointer: p.pointer, solution: p.solution },
    adminConsolePath: "Not an admin-console fix: the cause is in the app or its environment. X-Ray shows the evidence.",
    takeaway: p.takeaway,
    sources: p.sources,
  };
}

export const TOKENS_101: LearningPath = {
  id: "debugging-tokens",
  title: "Debugging tokens",
  audience: "Admins who get 'sign-in broke' tickets",
  summary:
    "Most 'Verify is broken' tickets are really a token the app rejected. Read a token like an expert: nonce, signing key, clock and scopes.",
  status: "available",
  items: [
    caseLab({
      caseId: "nonce-replay",
      title: "Lab: 'invalid nonce' sign-in loop",
      ticket:
        "INC-4610 · Users who press Back after signing in to the Partner Portal get stuck in a loop: 'ID token rejected: nonce mismatch'. The developer asks whether you can 'turn nonce off in Verify'.",
      why: "The nonce is the app's proof that an ID token was issued for this sign-in, not replayed from another. Admins are often asked to weaken it; you need to know why not.",
      nudge: "Compare the token's nonce claim with the one the app stored.",
      pointer: "They differ, so the token belongs to an earlier sign-in attempt.",
      solution: "Diagnosis: a token from another attempt is being replayed. The app should keep one nonce per attempt.",
      takeaway: "A nonce mismatch means the app is protecting itself correctly. Fix how the app stores nonces; never ask to disable the check.",
      sources: [{ label: "OIDC Core §3.1.3.7: ID token validation (nonce)", url: `${OIDC_CORE}#IDTokenValidation` }],
    }),
    caseLab({
      caseId: "unknown-kid",
      title: "Lab: 401s after a signing-key rotation",
      ticket:
        "INC-4633 · The Orders API rejects every request since this morning: 'JWT signature verification failed'. Sign-in itself works fine.",
      why: "Tokens name the key that signed them (kid). When keys rotate, APIs that cached old keys break, and it looks like Verify is down.",
      nudge: "Look at the signature banner: which key id does the header name, and is it in the JWKS?",
      pointer: "The kid isn't in the published JWKS. The API holds an old copy of the key set.",
      solution: "Diagnosis: refetch the JWKS on an unknown kid, and cache it with a lifetime.",
      takeaway: "Verifiers must look keys up by kid and refresh the JWKS when they meet a new one. Disabling verification is never the fix.",
      sources: [
        { label: "RFC 7515 §4.1.4: the kid header", url: "https://www.rfc-editor.org/rfc/rfc7515#section-4.1.4" },
        { label: "OIDC Core §10.1.1: rotating signing keys", url: `${OIDC_CORE}#RotateSigKeys` },
      ],
    }),
    caseLab({
      caseId: "clock-skew",
      title: "Lab: fresh tokens 'used before issued'",
      ticket:
        "INC-4651 · One of three HR portal servers rejects tokens with 'token used before issued'. Users are bounced back to sign-in on that server only.",
      why: "Token validity is all about time: iat, nbf and exp. One server with a wrong clock rejects valid tokens and the problem seems random.",
      nudge: "Compare the token's iat with the current time.",
      pointer: "iat is minutes in the future for that server, so its clock is behind.",
      solution: "Diagnosis: sync the server clock with NTP and allow a small clock tolerance.",
      takeaway: "When only one server rejects tokens, suspect its clock. Allow about a minute of tolerance and keep checking time claims.",
      sources: [{ label: "RFC 7519 §4.1.6: the iat claim", url: "https://www.rfc-editor.org/rfc/rfc7519#section-4.1.6" }],
    }),
    caseLab({
      caseId: "missing-scope",
      title: "Lab: 'Hello, undefined' after sign-in",
      ticket:
        "INC-4677 · After the Partner Portal's latest release, the welcome page says 'Hello, undefined'. Sign-in works; nothing changed in Verify.",
      why: "Claims are released by scope. A one-word change in an app's authorize request removes claims, and the ticket lands on the identity team.",
      nudge: "Which claim does the app read, and is it in the token?",
      pointer: "email is missing, and the app only requests 'openid profile'.",
      solution: "Diagnosis: the app stopped requesting the email scope.",
      takeaway: "Missing standard claim → check the requested scopes. Missing custom claim → check the app's attribute mappings.",
      sources: [
        { label: "OIDC Core §5.4: claims requested by scope", url: `${OIDC_CORE}#ScopeClaims` },
        { label: "Verify API: Create application (attribute mappings)", url: `${DOCS}/reference/createapplication` },
      ],
    }),
    {
      id: "quiz-tokens",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 3,
      why: "Retrieval practice locks in the four token checks.",
      passMark: 3,
      sources: [{ label: "OIDC Core §3.1.3.7: ID token validation", url: `${OIDC_CORE}#IDTokenValidation` }],
      questions: [
        {
          id: "q-which-first",
          prompt: "An API rejects a token. Which check tells you whether the token is genuine at all?",
          options: [
            { id: "a", text: "The signature, using the key named by kid from the issuer's JWKS" },
            { id: "b", text: "The exp claim" },
            { id: "c", text: "The sub claim" },
            { id: "d", text: "Decoding the payload: if it decodes, it's genuine" },
          ],
          correct: "a",
          explanation:
            "Anyone can create a JWT that decodes. Only a valid signature from a key the issuer publishes proves Verify issued it.",
          conceptId: "kid",
        },
        {
          id: "q-nonce",
          prompt: "Where does the nonce in an ID token come from?",
          options: [
            { id: "a", text: "The app sends it in the /authorize request; Verify copies it into the ID token" },
            { id: "b", text: "Verify generates it and the app ignores it" },
            { id: "c", text: "It's the hash of the access token" },
            { id: "d", text: "It's the user's session id" },
          ],
          correct: "a",
          explanation: "The app generates the nonce, sends it, and checks the ID token carries the same value.",
          conceptId: "nonce",
        },
        {
          id: "q-skew",
          prompt: "Only one server rejects fresh tokens as 'not yet valid'. The likeliest cause?",
          options: [
            { id: "a", text: "That server's clock is behind" },
            { id: "b", text: "The token lifetime is too short" },
            { id: "c", text: "Verify's signing key rotated" },
            { id: "d", text: "The user lacks an entitlement" },
          ],
          correct: "a",
          explanation:
            "A key rotation or missing entitlement would affect every server. A per-server time error points to that server's clock.",
        },
        {
          id: "q-email",
          prompt: "The ID token has no email claim. What do you check first?",
          options: [
            { id: "a", text: "Whether the app requested the email scope" },
            { id: "b", text: "The JWKS" },
            { id: "c", text: "The token's signature algorithm" },
            { id: "d", text: "The tenant's password policy" },
          ],
          correct: "a",
          explanation: "Standard claims are released per scope; email comes with the email scope.",
        },
      ],
    },
  ],
};
