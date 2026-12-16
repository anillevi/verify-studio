/**
 * Token X-Ray case files (Phase 2.3): deliberately broken tokens for the
 * token-debugging labs. Tokens are signed with the practice tenant's demo key
 * (or, for the "unknown kid" case, a second key that isn't in the JWKS).
 * Server-only.
 */
import { generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { DEMO_ISSUER, DEMO_KID, getDemoKeyBundle } from "@/lib/server/demo-crypto";

export type XRayCaseId = "nonce-replay" | "unknown-kid" | "clock-skew" | "missing-scope";

export interface XRayCaseOption {
  id: string;
  text: string;
}

export interface XRayCase {
  id: XRayCaseId;
  title: string;
  /** What the app (or the API) expected; passed to the inspector. */
  context: { expectedClientId: string; expectedNonce?: string; expectedClaims?: string[]; requestedScopes?: string[] };
  /** What the learner sees next to the token. */
  facts: string[];
  /** Diagnostic id the inspector must report for this token. */
  expectedDiagnostic: string;
  question: string;
  options: XRayCaseOption[];
  correct: string;
  /** Shown after answering. */
  explanation: string;
}

const CLIENT_ID = "7a4e91c2-3b8f-49d1-a210-reactspa001";
const ROTATED_KID = "verify-old-rs256-key-2025";

export const XRAY_CASES: Record<XRayCaseId, XRayCase> = {
  "nonce-replay": {
    id: "nonce-replay",
    title: "Sign-in loop: 'invalid nonce'",
    context: { expectedClientId: CLIENT_ID, expectedNonce: "n-7f3a9c2e41" },
    facts: [
      "The app's log: 'ID token rejected: nonce mismatch'.",
      "Nonce the app stored in its session before redirecting: n-7f3a9c2e41.",
      "It happens when users press Back after signing in, or open two tabs.",
    ],
    expectedDiagnostic: "nonce-mismatch",
    question: "What is the app seeing?",
    options: [
      { id: "replay", text: "An ID token issued for a different (older) sign-in attempt, being replayed" },
      { id: "expired", text: "An expired ID token" },
      { id: "badsig", text: "An ID token with a forged signature" },
      { id: "disable", text: "A bug in the nonce check; turn nonce validation off" },
    ],
    correct: "replay",
    explanation:
      "The token's nonce isn't the one this session sent, so it belongs to another sign-in attempt. Rejecting it is correct: that is what the nonce is for. Fix the app so each attempt stores its own nonce (per tab), and never turn the check off.",
  },
  "unknown-kid": {
    id: "unknown-kid",
    title: "API returns 401 after a key rotation",
    context: { expectedClientId: CLIENT_ID },
    facts: [
      "The API log: 'JWT signature verification failed'.",
      "It started right after the tenant's signing key was rotated.",
      "The API downloaded the tenant's JWKS once, at start-up, three weeks ago.",
    ],
    expectedDiagnostic: "kid-not-in-jwks",
    question: "What is the right fix?",
    options: [
      { id: "refetch", text: "Have the API fetch the JWKS again when it sees an unknown kid (and cache it with a lifetime)" },
      { id: "nosig", text: "Turn off signature verification until the keys settle down" },
      { id: "hs256", text: "Switch the app to HS256 with a shared secret" },
      { id: "newapp", text: "Create a new application in Verify to get new keys" },
    ],
    correct: "refetch",
    explanation:
      "The token header names a key id (kid) that isn't in the JWKS the API has. After a rotation, an API that pinned the old key set can't verify new tokens. JWT libraries can refetch the JWKS on an unknown kid; never disable verification.",
  },
  "clock-skew": {
    id: "clock-skew",
    title: "Fresh tokens rejected as 'not yet valid'",
    context: { expectedClientId: CLIENT_ID },
    facts: [
      "Only one of the three app servers rejects tokens: 'token used before issued'.",
      "Signing in again doesn't help.",
      "That server is a new VM; nobody has checked its clock.",
    ],
    expectedDiagnostic: "clock-skew",
    question: "What is the right fix?",
    options: [
      { id: "ntp", text: "Sync the server's clock with NTP, and allow a small clock tolerance (about 60 s)" },
      { id: "lifetime", text: "Make Verify's token lifetime much longer" },
      { id: "noexp", text: "Stop checking iat, nbf and exp on that server" },
      { id: "reissue", text: "Ask users to clear their cookies" },
    ],
    correct: "ntp",
    explanation:
      "The token's iat is in the future compared with that server's clock, so the server is behind. A longer token lifetime doesn't change iat. Fix the clock and allow a small tolerance; keep checking the time claims.",
  },
  "missing-scope": {
    id: "missing-scope",
    title: "Welcome page shows 'Hello, undefined'",
    context: { expectedClientId: CLIENT_ID, expectedClaims: ["email"], requestedScopes: ["openid", "profile"] },
    facts: [
      "The app greets users by their email address, read from the ID token.",
      "Sign-in works, and the token is valid.",
      "The app's authorize request asks for: scope=openid profile.",
    ],
    expectedDiagnostic: "expected-claim-missing",
    question: "Why is the email claim missing?",
    options: [
      { id: "scope", text: "The app didn't request the email scope, so Verify didn't include email claims" },
      { id: "attr", text: "The users have no email address in Cloud Directory" },
      { id: "sig", text: "The token was tampered with and the claim removed" },
      { id: "aud", text: "The token was issued for a different client" },
    ],
    correct: "scope",
    explanation:
      "Standard claims come with scopes: email and email_verified with the 'email' scope (OIDC Core §5.4). Add 'email' to the requested scopes. If a custom claim is missing, check the app's attribute mappings instead.",
  },
};

export function isXRayCaseId(v: unknown): v is XRayCaseId {
  return typeof v === "string" && v in XRAY_CASES;
}

let rotatedKey: Promise<CryptoKey> | null = null;
function getRotatedKey(): Promise<CryptoKey> {
  rotatedKey ??= generateKeyPair("RS256", { extractable: false }).then((k) => k.privateKey);
  return rotatedKey;
}

/** Mint the case's broken ID token. */
export async function buildXRayCaseToken(id: XRayCaseId): Promise<string> {
  const { privateKey } = await getDemoKeyBundle();
  const now = Math.floor(Date.now() / 1000);
  const base: Record<string, unknown> = {
    sub: "demo-u-maya",
    aud: CLIENT_ID,
    name: "Maya Patel",
    preferred_username: "maya.patel",
    email: "maya.patel@acmecloud.io",
    email_verified: true,
    nonce: "n-7f3a9c2e41",
    auth_time: now - 20,
  };
  let iat = now - 15;
  let key: CryptoKey = privateKey;
  let kid = DEMO_KID;

  switch (id) {
    case "nonce-replay":
      base.nonce = "n-0c11d4b8e9"; // from an earlier attempt
      break;
    case "unknown-kid":
      key = await getRotatedKey();
      kid = ROTATED_KID;
      break;
    case "clock-skew":
      iat = now + 300; // issuer clock is 5 minutes ahead of this server
      base.auth_time = now + 290;
      break;
    case "missing-scope":
      delete base.email;
      delete base.email_verified;
      break;
  }

  return new SignJWT(base)
    .setProtectedHeader({ alg: "RS256", typ: "JWT", kid })
    .setIssuer(DEMO_ISSUER)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key);
}
