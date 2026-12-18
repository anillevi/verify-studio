/**
 * Practice-tenant discovery documents and the FAPI lab app. Both documents copy the
 * feature fields a live tenant advertised (2026-12-18), not their URLs: /oauth2 has
 * DPoP, signed request objects, RFC 9207 iss, token exchange and CIBA; the legacy
 * /oidc/endpoint/default has DPoP "none" and request objects "none".
 *
 * Lab "fapi-payments": a new payments API client must meet FAPI 2.0, but it was set
 * up like the old portal app: legacy endpoint, implicit and password grants on, no
 * PKCE, no PAR, bearer tokens, client secret, 2-hour tokens.
 */
import { DEMO_TENANT_URL } from "@/lib/server/sandbox/urls";

const ALGS = ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512"];

/**
 * Live shape (2026-12-18): /oauth2 keeps every endpoint under the issuer; the legacy issuer
 * /oidc/endpoint/default serves its endpoints from /v1.0/endpoint/default.
 */
function doc(issuer: string, endpoints: string, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    issuer,
    authorization_endpoint: `${endpoints}/authorize`,
    token_endpoint: `${endpoints}/token`,
    pushed_authorization_request_endpoint: `${endpoints}/par`,
    jwks_uri: `${endpoints}/jwks`,
    userinfo_endpoint: `${endpoints}/userinfo`,
    introspection_endpoint: `${endpoints}/introspect`,
    revocation_endpoint: `${endpoints}/revoke`,
    end_session_endpoint: `${endpoints}/rplogout`,
    code_challenge_methods_supported: ["plain", "S256"],
    scopes_supported: ["openid", "profile", "email", "phone"],
    response_types_supported: ["none", "code", "token", "id_token", "code token", "code id_token", "token id_token", "code token id_token"],
    id_token_signing_alg_values_supported: ALGS,
    tls_client_certificate_bound_access_tokens: true,
    backchannel_logout_supported: true,
    ...extra,
  };
}

export function sandboxDiscovery(): { oauth2: Record<string, unknown>; legacy: Record<string, unknown> } {
  return {
    oauth2: doc(`${DEMO_TENANT_URL}/oauth2`, `${DEMO_TENANT_URL}/oauth2`, {
      grant_types_supported: ["authorization_code", "implicit", "password", "refresh_token", "client_credentials", "urn:ietf:params:oauth:grant-type:jwt-bearer", "policyauth", "urn:ietf:params:oauth:grant-type:device_code", "urn:ietf:params:oauth:grant-type:token-exchange", "urn:ietf:params:oauth:grant-type:pre-authorized_code", "urn:openid:params:grant-type:ciba"],
      dpop_signing_alg_values_supported: ALGS,
      request_object_signing_alg_values_supported: ALGS,
      authorization_response_iss_parameter_supported: true,
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "private_key_jwt", "tls_client_auth"],
    }),
    legacy: doc(`${DEMO_TENANT_URL}/oidc/endpoint/default`, `${DEMO_TENANT_URL}/v1.0/endpoint/default`, {
      grant_types_supported: ["authorization_code", "implicit", "password", "refresh_token", "client_credentials", "urn:ietf:params:oauth:grant-type:jwt-bearer", "policyauth", "urn:ietf:params:oauth:grant-type:device_code"],
      dpop_signing_alg_values_supported: ["none"],
      request_object_signing_alg_values_supported: ["none"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "private_key_jwt", "client_secret_jwt"],
    }),
  };
}

export { FAPI_APP_ID, legacyAdditionalConfig } from "@/lib/server/sandbox/oauth-app";
