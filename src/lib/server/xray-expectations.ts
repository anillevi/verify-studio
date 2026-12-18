/**
 * Diagnostics that need to know what the app expected (nonce, claims) or
 * which keys the issuer publishes. Applied after the generic JWT inspection.
 * Server-only.
 */
import type { XRayDiagnostic, XRayInspectionResult } from "@/lib/types";
import { DEMO_DISCOVERY_DOC, DEMO_KID } from "@/lib/server/demo-crypto";

export interface XRayExpectations {
  expectedNonce?: string;
  expectedClaims?: string[];
}

export function applyExpectationDiagnostics(result: XRayInspectionResult, exp: XRayExpectations): XRayInspectionResult {
  if (result.kind !== "jwt") return result;
  const payload = result.payload ?? {};
  const header = result.header ?? {};
  const add: XRayDiagnostic[] = [];

  if (exp.expectedNonce) {
    if (payload.nonce !== exp.expectedNonce) {
      add.push({
        id: "nonce-mismatch",
        severity: "error",
        title: "Nonce doesn't match this sign-in attempt",
        explanation: `Token nonce is ${JSON.stringify(payload.nonce ?? null)}; the app sent "${exp.expectedNonce}".`,
        whyItMatters:
          "The nonce ties an ID token to one /authorize request. A different nonce means the token belongs to another attempt and may be a replay (OIDC Core §3.1.3.7).",
        fix: "Reject the token (the app is right to), then store one nonce per sign-in attempt, e.g. per tab, and clear it after use.",
      });
    } else {
      add.push({
        id: "nonce-match",
        severity: "pass",
        title: "Nonce matches this sign-in attempt",
        explanation: `Token nonce equals the value the app sent ("${exp.expectedNonce}").`,
        whyItMatters: "This proves the ID token was issued for this request and isn't a replay.",
      });
    }
  }

  const sig = result.signatureVerification;
  if (sig?.status === "invalid" && sig.jwksUri === DEMO_DISCOVERY_DOC.jwks_uri && header.kid && header.kid !== DEMO_KID) {
    add.push({
      id: "kid-not-in-jwks",
      severity: "error",
      title: "Signing key id (kid) isn't in the issuer's JWKS",
      explanation: `Header kid "${String(header.kid)}" isn't among the published keys (${DEMO_KID}).`,
      whyItMatters:
        "Verifiers pick the public key by kid. After a key rotation, a verifier holding an old JWKS copy can't find the new key, or a token was signed by a key the issuer never published.",
      fix: "Refetch the JWKS from the discovery document's jwks_uri when an unknown kid appears, cache it with a lifetime, and never skip verification.",
    });
  }

  for (const claim of exp.expectedClaims ?? []) {
    if (payload[claim] === undefined) {
      add.push({
        id: "expected-claim-missing",
        severity: "error",
        title: `Claim "${claim}" is missing`,
        explanation: `The app reads "${claim}", but the token doesn't contain it.`,
        whyItMatters:
          "Standard OIDC claims are released per scope (email → email scope, name → profile scope). Custom claims come from the app's attribute mappings.",
        fix: "Check the requested scopes first, then the application's attribute mappings in Verify.",
      });
    }
  }

  return add.length ? { ...result, diagnostics: [...add, ...result.diagnostics] } : result;
}
