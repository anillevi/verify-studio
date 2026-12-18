/** Leaf module (no imports) so sandbox/state can use it without an import cycle. */
export const FAPI_APP_ID = "demo-app-payments";

/** The documented additionalConfig fields the lab uses, as the legacy-style app has them. */
export function legacyAdditionalConfig(): Record<string, unknown> {
  return {
    oidcv3: false,
    requirePushAuthorize: false,
    dpopBoundAccessTokens: false,
    certificateBoundAccessTokens: false,
    validateDPoPProofJti: false,
    dpopProofSigningAlg: "RS256",
    clientAuthMethod: "default",
  };
}
