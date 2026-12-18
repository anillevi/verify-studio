/**
 * Modern-auth readiness (Phase 6.1). Two inputs, both read-only:
 *  - discovery documents. A Verify tenant has two OAuth endpoints (seen live 2026-12-18):
 *    /oauth2 (apps with additionalConfig.oidcv3 = true) advertises DPoP, token exchange,
 *    CIBA, signed request objects and RFC 9207 `iss`; the legacy /oidc/endpoint/default
 *    advertises DPoP "none" and none of those.
 *  - an app's documented settings (GET /v1.0/applications/{id}: providers.oidc.properties
 *    .additionalConfig and grantTypes, providers.oidc.requirePkceVerification).
 * Checks quote the FAPI 2.0 Security Profile (final, sections read 2026-12-18).
 */

export type Discovery = Record<string, unknown>;

export interface EndpointCaps {
  issuer: string;
  par: boolean;
  requirePar: boolean;
  dpopAlgs: string[];
  pkceS256: boolean;
  pkcePlain: boolean;
  mtlsBound: boolean;
  issParam: boolean;
  requestObjectAlgs: string[];
  clientAuth: string[];
  grants: string[];
  rarTypes: string[];
  backchannelLogout: boolean;
  ciba: boolean;
  tokenExchange: boolean;
  deviceFlow: boolean;
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const real = (algs: string[]) => algs.filter((a) => a.toLowerCase() !== "none");

export function endpointCaps(d: Discovery): EndpointCaps {
  const grants = list(d.grant_types_supported);
  const pkce = list(d.code_challenge_methods_supported);
  return {
    issuer: String(d.issuer ?? ""),
    par: typeof d.pushed_authorization_request_endpoint === "string",
    requirePar: d.require_pushed_authorization_requests === true,
    dpopAlgs: real(list(d.dpop_signing_alg_values_supported)),
    pkceS256: pkce.includes("S256"),
    pkcePlain: pkce.includes("plain"),
    mtlsBound: d.tls_client_certificate_bound_access_tokens === true,
    issParam: d.authorization_response_iss_parameter_supported === true,
    requestObjectAlgs: real(list(d.request_object_signing_alg_values_supported)),
    clientAuth: list(d.token_endpoint_auth_methods_supported),
    grants,
    rarTypes: list(d.authorization_details_types_supported),
    backchannelLogout: d.backchannel_logout_supported === true,
    ciba: grants.includes("urn:openid:params:grant-type:ciba") || grants.some((g) => g.endsWith(":ciba")),
    tokenExchange: grants.some((g) => g.includes("token-exchange")),
    deviceFlow: grants.some((g) => g.includes("device_code")),
  };
}

export interface Feature {
  id: string;
  name: string;
  spec: { label: string; url: string };
  why: string;
  /** What each endpoint advertises. */
  oauth2: boolean | null;
  legacy: boolean | null;
  detail: string;
}

const RFC = (n: number) => `https://www.rfc-editor.org/rfc/rfc${n}`;

/** Tenant features, compared across the two endpoints. null = that document wasn't readable. */
export function tenantFeatures(oauth2?: EndpointCaps, legacy?: EndpointCaps): Feature[] {
  const f = (id: string, name: string, spec: Feature["spec"], why: string, pick: (c: EndpointCaps) => boolean, detail: (c?: EndpointCaps) => string): Feature => ({
    id, name, spec, why, oauth2: oauth2 ? pick(oauth2) : null, legacy: legacy ? pick(legacy) : null, detail: detail(oauth2 ?? legacy),
  });
  return [
    f("pkce", "PKCE with S256", { label: "RFC 7636", url: RFC(7636) }, "Stops a stolen authorization code being swapped for tokens. OAuth 2.1 requires it for every client.", (c) => c.pkceS256, (c) => (c?.pkcePlain ? "plain is also accepted: require S256 per app." : "")),
    f("par", "Pushed authorization requests", { label: "RFC 9126", url: RFC(9126) }, "The client sends the request over the back channel, so it can't be read or changed in the browser.", (c) => c.par, () => "Enforced per app with requirePushAuthorize."),
    f("dpop", "DPoP-bound tokens", { label: "RFC 9449", url: RFC(9449) }, "A stolen access token is useless without the client's private key.", (c) => c.dpopAlgs.length > 0, (c) => (c?.dpopAlgs.length ? c.dpopAlgs.join(", ") : "Advertises only 'none'.")),
    f("mtls", "Certificate-bound tokens", { label: "RFC 8705", url: RFC(8705) }, "Binds tokens to the client's TLS certificate: the other FAPI option besides DPoP.", (c) => c.mtlsBound, () => ""),
    f("iss", "Issuer in the authorization response", { label: "RFC 9207", url: RFC(9207) }, "Lets a client that talks to several servers detect mix-up attacks.", (c) => c.issParam, () => ""),
    f("jar", "Signed request objects", { label: "RFC 9101", url: RFC(9101) }, "The authorization request is signed by the client, so it can't be tampered with.", (c) => c.requestObjectAlgs.length > 0, (c) => (c?.requestObjectAlgs.length ? c.requestObjectAlgs.slice(0, 4).join(", ") + "…" : "Advertises only 'none'.")),
    f("pkjwt", "private_key_jwt client auth", { label: "OIDC Core §9", url: "https://openid.net/specs/openid-connect-core-1_0.html#ClientAuthentication" }, "The client proves itself with a key, not a shared secret that can leak.", (c) => c.clientAuth.includes("private_key_jwt") || c.clientAuth.includes("tls_client_auth"), (c) => c?.clientAuth.join(", ") ?? ""),
    f("exchange", "Token exchange", { label: "RFC 8693", url: RFC(8693) }, "A service swaps a token for a narrower one to call the next service, instead of passing the user's token on.", (c) => c.tokenExchange, () => ""),
    f("ciba", "Client-initiated backchannel auth", { label: "OpenID CIBA", url: "https://openid.net/specs/openid-client-initiated-backchannel-authentication-core-1_0.html" }, "Sign-in approved on the user's phone, started by a call-centre or kiosk app.", (c) => c.ciba, () => ""),
    f("rar", "Rich authorization requests", { label: "RFC 9396", url: RFC(9396) }, "Asks for a specific action ('pay €50 to X') instead of a broad scope.", (c) => c.rarTypes.length > 0, (c) => (c?.rarTypes.length ? c.rarTypes.join(", ") : "Not advertised: no authorization_details_types_supported.")),
  ];
}

/** The app settings the checklist reads. */
export interface AppAuthConfig {
  id: string;
  name: string;
  grants: Record<string, boolean>;
  requirePkce: boolean;
  isPublic: boolean;
  oidcv3?: boolean;
  requirePushAuthorize?: boolean;
  dpopBoundAccessTokens?: boolean;
  certificateBoundAccessTokens?: boolean;
  clientAuthMethod?: string;
  accessTokenExpiry?: number;
}

const bool = (v: unknown) => v === true || v === "true";

/** Reads GET /v1.0/applications/{id}. Missing additionalConfig fields stay undefined. */
export function appAuthConfig(app: Record<string, unknown>): AppAuthConfig | null {
  const oidc = (app.providers as Record<string, Record<string, unknown>> | undefined)?.oidc;
  if (!oidc) return null;
  const props = (oidc.properties ?? {}) as Record<string, unknown>;
  const ac = (props.additionalConfig ?? {}) as Record<string, unknown>;
  const gt = (props.grantTypes ?? {}) as Record<string, unknown>;
  const opt = (k: string) => (k in ac ? bool(ac[k]) : undefined);
  return {
    id: String(app.id ?? ""),
    name: String(app.name ?? app.id ?? ""),
    grants: Object.fromEntries(Object.entries(gt).map(([k, v]) => [k, bool(v)])),
    requirePkce: bool(oidc.requirePkceVerification),
    isPublic: bool(props.doNotGenerateClientSecret),
    oidcv3: opt("oidcv3"),
    requirePushAuthorize: opt("requirePushAuthorize"),
    dpopBoundAccessTokens: opt("dpopBoundAccessTokens"),
    certificateBoundAccessTokens: opt("certificateBoundAccessTokens"),
    clientAuthMethod: typeof ac.clientAuthMethod === "string" ? ac.clientAuthMethod : undefined,
    accessTokenExpiry: typeof props.accessTokenExpiry === "number" ? props.accessTokenExpiry : undefined,
  };
}

export interface CheckItem {
  id: string;
  label: string;
  status: "pass" | "fail" | "na";
  why: string;
  fix: string;
  /** The documented field to change. */
  field: string;
}

const FAPI = "FAPI 2.0 Security Profile";

/**
 * The FAPI 2.0 / OAuth 2.1 checklist for one app. Interactive sign-in apps (authorization
 * code) get the full list; machine-only apps (client credentials) only the parts that apply.
 */
export function fapiChecklist(a: AppAuthConfig): CheckItem[] {
  const interactive = a.grants.authorizationCode === true;
  const c = (id: string, label: string, ok: boolean | "na", why: string, fix: string, field: string): CheckItem => ({ id, label, status: ok === "na" ? "na" : ok ? "pass" : "fail", why, fix, field });
  return [
    c("endpoint", "Uses the /oauth2 endpoint", a.oidcv3 === true, "Only /oauth2 offers DPoP, signed request objects and the iss parameter on Verify.", "Turn on oidcv3 (the app can then be used only at /oauth2), and point the client at /oauth2/.well-known/openid-configuration.", "additionalConfig.oidcv3"),
    c("no-implicit", "No implicit grant", !a.grants.implicit, "Tokens in the URL fragment leak through history and referrers. Removed in OAuth 2.1.", "Turn the implicit grant off; use the authorization code grant with PKCE.", "grantTypes.implicit"),
    c("no-ropc", "No password grant", !a.grants.ropc, `The app sees the user's password and MFA is bypassed. ${FAPI} §5.3.2.1 rejects it; OAuth 2.1 removes it.`, "Turn ROPC off; use authorization code, or client credentials for machines.", "grantTypes.ropc"),
    c("pkce", "PKCE required", interactive ? a.requirePkce : "na", `${FAPI} §5.3.2.2: PKCE with S256 on every code flow (OAuth 2.1 too).`, "Set requirePkceVerification to true, and have the client send S256.", "requirePkceVerification"),
    c("par", "Pushed authorization requests only", interactive ? a.requirePushAuthorize === true : "na", `${FAPI} §5.3.2.2: the server only accepts pushed requests.`, "Turn on requirePushAuthorize; the client then calls the PAR endpoint first.", "additionalConfig.requirePushAuthorize"),
    c("bound", "Sender-constrained tokens", a.dpopBoundAccessTokens === true || a.certificateBoundAccessTokens === true, `${FAPI} §5.3.2.1: access tokens are bound to the client with DPoP or mTLS.`, "Turn on dpopBoundAccessTokens (or certificateBoundAccessTokens with mTLS).", "additionalConfig.dpopBoundAccessTokens"),
    c("confidential", "Confidential client", !a.isPublic, `${FAPI} §5.3.2.1: only confidential clients (the app can keep a key).`, "Give the app a client credential (turn off 'no client secret') and keep it on a server.", "doNotGenerateClientSecret"),
    c("client-auth", "Key-based client authentication", a.isPublic ? "na" : a.clientAuthMethod === "private_key_jwt" || a.clientAuthMethod === "tls_client_auth", `${FAPI} §5.3.2.1: private_key_jwt or mTLS, not a shared secret.`, "Set clientAuthMethod to private_key_jwt and register the client's JWKS.", "additionalConfig.clientAuthMethod"),
    c("lifetime", "Access tokens last an hour or less", (a.accessTokenExpiry ?? 7200) <= 3600, `${FAPI} §6.1: short-lived access tokens with refresh tokens narrow the window for attacks.`, "Lower accessTokenExpiry to 3600 or less; use refresh tokens for long sessions.", "accessTokenExpiry"),
  ];
}

export function checklistScore(items: CheckItem[]): { passed: number; total: number } {
  const counted = items.filter((i) => i.status !== "na");
  return { passed: counted.filter((i) => i.status === "pass").length, total: counted.length };
}
