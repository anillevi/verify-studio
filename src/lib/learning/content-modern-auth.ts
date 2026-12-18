/**
 * Learning path: modern auth (Phase 6.1). Checks: src/lib/server/learning/oauth-checks.ts.
 * Tenant facts were read from a live tenant's two discovery documents (2026-12-18) and
 * the documented app fields (Verify API getapplication: additionalConfig). FAPI facts
 * quote the FAPI 2.0 Security Profile (final) §5.3.2.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const FAPI = { label: "FAPI 2.0 Security Profile (final)", url: "https://openid.net/specs/fapi-security-profile-2_0-final.html" };
const RFC = (n: number, label: string) => ({ label: `RFC ${n}: ${label}`, url: `https://www.rfc-editor.org/rfc/rfc${n}` });
const APP = { label: "Verify API: Update an application (additionalConfig)", url: `${REF}/updateapplication` };

export const MODERN_AUTH_101: LearningPath = {
  id: "modern-auth",
  title: "Modern auth: OAuth 2.1, FAPI 2.0 and passkeys",
  audience: "Admins asked to make an app 'FAPI compliant', 'phishing-resistant' or 'OAuth 2.1 ready'",
  summary:
    "Why PKCE, PAR, DPoP and passkeys exist, which ones your tenant offers on which endpoint, and how to turn them on for one app without breaking sign-in.",
  status: "available",
  items: [
    {
      id: "m-two-endpoints",
      kind: "mission",
      title: "Your tenant has two OAuth endpoints",
      minutes: 5,
      scenario: "healthy",
      why: "Most 'Verify doesn't support DPoP' tickets are apps pointed at the older endpoint. The two endpoints advertise different features.",
      steps: [
        { text: "Open the OAuth 2.1 & Passkey Lab and read the readiness table.", href: "/passkey" },
        { text: "Compare the /oauth2 and /oidc/endpoint/default columns. Which features are only on /oauth2?" },
        { text: "Open each discovery URL and find dpop_signing_alg_values_supported." },
      ],
      checks: [],
      hints: {
        nudge: "Look for 'none' in the legacy document's algorithm lists.",
        pointer: "An app uses /oauth2 when its additionalConfig.oidcv3 is true.",
        solution: "On /oauth2: DPoP, signed request objects, the RFC 9207 iss parameter, token exchange and CIBA. The legacy endpoint advertises 'none' for DPoP and request objects.",
      },
      adminConsolePath: "Applications → (app) → Sign-on → OpenID Connect settings",
      takeaway: "Check which endpoint an app uses before deciding the tenant lacks a feature.",
      sources: [
        RFC(8414, "OAuth 2.0 Authorization Server Metadata"),
        { label: "Verify API: Get an application (oidcv3)", url: `${REF}/getapplication` },
      ],
    },
    {
      id: "lab-fapi-payments",
      kind: "lab",
      title: "Lab: get the Payments API through a FAPI 2.0 review",
      minutes: 12,
      scenario: "fapi-payments",
      ticket:
        "SEC-2207 · The bank's security review rejected our Payments API client: 'not FAPI 2.0'. It was copied from the old portal app. Make it pass without breaking user sign-in.",
      why: "FAPI 2.0 is the security profile open-banking and other high-value APIs ask for. Each requirement maps to a setting you can change on the app.",
      steps: [
        { text: "Open the Payments API in the readiness view and read each failed item.", href: "/passkey" },
        { text: "Turn off the grants FAPI rejects. Keep the authorization code grant." },
        { text: "Require PKCE and pushed authorization requests." },
        { text: "Bind tokens with DPoP and use key-based client authentication on the /oauth2 endpoint." },
        { text: "Shorten the access-token lifetime, then apply the changes." },
      ],
      checks: [
        { id: "fapi-grants", label: "No implicit or password grant" },
        { id: "fapi-code-flow", label: "Still a confidential client with the authorization code grant" },
        { id: "fapi-pkce-par", label: "PKCE and pushed authorization requests are required" },
        { id: "fapi-sender-constrained", label: "Tokens are DPoP-bound and the client authenticates with a key" },
        { id: "fapi-endpoint", label: "The app uses /oauth2 and tokens last an hour or less" },
      ],
      hints: {
        nudge: "FAPI 2.0 §5.3.2 lists what the server 'shall' do. Each line is one setting.",
        pointer: "The settings are grantTypes, requirePkceVerification and additionalConfig: oidcv3, requirePushAuthorize, dpopBoundAccessTokens, clientAuthMethod.",
        solution: "Turn off implicit and ROPC; requirePkceVerification true; oidcv3, requirePushAuthorize and dpopBoundAccessTokens true; clientAuthMethod private_key_jwt; accessTokenExpiry 3600 or less.",
      },
      adminConsolePath: "Applications → Payments API → Sign-on",
      takeaway: "FAPI isn't one switch: it's PAR + PKCE + sender-constrained tokens + key-based client auth, with the risky grants off.",
      sources: [FAPI, APP, RFC(9126, "Pushed Authorization Requests"), RFC(9449, "DPoP")],
    },
    {
      id: "quiz-modern-auth",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on why each modern-auth feature exists.",
      passMark: 4,
      sources: [FAPI, RFC(9449, "DPoP"), RFC(9126, "PAR")],
      questions: [
        {
          id: "q-ma-dpop",
          prompt: "An attacker copies a DPoP-bound access token from a log. Why can't they use it?",
          options: [
            { id: "a", text: "Each call needs a proof signed with the client's private key" },
            { id: "b", text: "The token is encrypted" },
            { id: "c", text: "DPoP tokens last only 60 seconds" },
            { id: "d", text: "The API checks the caller's IP address" },
          ],
          correct: "a",
          explanation: "RFC 9449: the token carries the key's thumbprint (cnf.jkt). Without the private key there's no valid DPoP proof.",
          conceptId: "dpop_proof",
        },
        {
          id: "q-ma-par",
          prompt: "What does requiring pushed authorization requests protect?",
          options: [
            { id: "a", text: "The authorization request can't be read or changed in the browser" },
            { id: "b", text: "The access token can't be replayed" },
            { id: "c", text: "The user's password never reaches the app" },
            { id: "d", text: "Refresh tokens are rotated" },
          ],
          correct: "a",
          explanation: "RFC 9126: the client POSTs the request to /par over the back channel and the browser only carries a short-lived request_uri.",
          conceptId: "par_request_uri",
        },
        {
          id: "q-ma-endpoint",
          prompt: "DPoP is on, but the client says the tenant ignores its DPoP header. What do you check first?",
          options: [
            { id: "a", text: "That the app uses /oauth2 (oidcv3), not /oidc/endpoint/default" },
            { id: "b", text: "That the tenant has a passkey relying party" },
            { id: "c", text: "That PKCE uses plain" },
            { id: "d", text: "That the token lifetime is under an hour" },
          ],
          correct: "a",
          explanation: "On Verify the legacy endpoint advertises DPoP 'none'. Only /oauth2 advertises DPoP algorithms.",
          conceptId: "verify_oauth_endpoints",
        },
        {
          id: "q-ma-fapi-grants",
          prompt: "Which grant does FAPI 2.0 say the server shall reject?",
          options: [
            { id: "a", text: "Resource owner password credentials" },
            { id: "b", text: "Authorization code" },
            { id: "c", text: "Refresh token" },
            { id: "d", text: "Client credentials" },
          ],
          correct: "a",
          explanation: "FAPI 2.0 §5.3.2.1: 'shall reject requests using the resource owner password credentials grant'. OAuth 2.1 removes it too.",
          conceptId: "oauth21_deprecated_grants",
        },
        {
          id: "q-ma-passkey",
          prompt: "Why is a passkey phishing-resistant when an OTP isn't?",
          options: [
            { id: "a", text: "The browser only uses it on the site it was created for (the RP ID)" },
            { id: "b", text: "It's longer than an OTP" },
            { id: "c", text: "It's stored in the cloud" },
            { id: "d", text: "It expires after 30 seconds" },
          ],
          correct: "a",
          explanation: "WebAuthn binds each credential to the relying party ID; a look-alike domain gets nothing to sign. An OTP can be typed into any site.",
          conceptId: "webauthn_authdata_flags",
        },
      ],
    },
  ],
};
