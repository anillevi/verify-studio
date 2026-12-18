import zlib from "zlib";
import {
  compactVerify,
  createRemoteJWKSet,
  decodeJwt,
  decodeProtectedHeader,
  importJWK,
  type JWTPayload,
} from "jose";
import { XMLParser } from "fast-xml-parser";
import type {
  DecodedClaimRow,
  XRayDiagnostic,
  XRayInspectionResult,
} from "@/lib/types";
import { formatTimestamp, normalizeTenantUrl } from "@/lib/utils";
import { DEMO_DISCOVERY_DOC, DEMO_ISSUER, DEMO_TENANT_URL, getDemoKeyBundle } from "@/lib/server/demo-crypto";
import { fetchOidcDiscovery } from "@/lib/server/verify-client";

const CLAIM_META: Record<
  string,
  { plainEnglish: string; verifySource: string; scope?: string; isTimestamp?: boolean }
> = {
  sub: {
    plainEnglish: "Unique immutable subject identifier for the authenticated user.",
    verifySource: "Cloud Directory User ID",
    scope: "openid",
  },
  iss: {
    plainEnglish: "Exact IBM Verify issuer URL that signed this token.",
    verifySource: "Verify OIDC Endpoint",
    scope: "openid",
  },
  aud: {
    plainEnglish: "Intended recipient (audience) — must match your app's client_id.",
    verifySource: "OIDC Application Client ID",
    scope: "openid",
  },
  exp: {
    plainEnglish: "Expiration timestamp after which the token must be rejected.",
    verifySource: "App Token Lifetime Policy",
    isTimestamp: true,
  },
  iat: {
    plainEnglish: "Timestamp when IBM Verify minted and signed this token.",
    verifySource: "Verify Authorization Server",
    isTimestamp: true,
  },
  nbf: {
    plainEnglish: "Not-Before timestamp; token is invalid prior to this time.",
    verifySource: "Verify Authorization Server",
    isTimestamp: true,
  },
  auth_time: {
    plainEnglish: "Time when the end-user actively authenticated.",
    verifySource: "Verify Session Manager",
    scope: "openid",
    isTimestamp: true,
  },
  nonce: {
    plainEnglish: "One-time anti-replay value echoed from the /authorize request.",
    verifySource: "Echoed /authorize parameter",
    scope: "openid",
  },
  amr: {
    plainEnglish: "Authentication methods used during sign-in (e.g., pwd, otp, fido2).",
    verifySource: "Verify MFA / Adaptive Access",
    scope: "openid",
  },
  at_hash: {
    plainEnglish: "Hash binding this ID token to the companion access_token.",
    verifySource: "Verify OIDC Token Service",
    scope: "openid",
  },
  email: {
    plainEnglish: "User's primary email address.",
    verifySource: "Cloud Directory: emails.work",
    scope: "email",
  },
  email_verified: {
    plainEnglish: "Whether the user's email has been verified in Cloud Directory.",
    verifySource: "Cloud Directory: email_verified",
    scope: "email",
  },
  preferred_username: {
    plainEnglish: "Human-readable username used to sign in.",
    verifySource: "Cloud Directory: userName",
    scope: "profile",
  },
  name: {
    plainEnglish: "User's full display name.",
    verifySource: "Cloud Directory: displayName",
    scope: "profile",
  },
  given_name: {
    plainEnglish: "User's first / given name.",
    verifySource: "Cloud Directory: name.givenName",
    scope: "profile",
  },
  family_name: {
    plainEnglish: "User's last / family name.",
    verifySource: "Cloud Directory: name.familyName",
    scope: "profile",
  },
  groupIds: {
    plainEnglish: "IBM Verify group memberships for RBAC / authorization.",
    verifySource: "Custom Attribute Mapping: groupIds",
    scope: "Custom / profile",
  },
  groups: {
    plainEnglish: "Mapped group names or IDs for role-based access control.",
    verifySource: "Custom Attribute Mapping: groups",
    scope: "Custom / profile",
  },
  realmName: {
    plainEnglish: "IBM Verify identity source realm (e.g., cloudIdentityRealm).",
    verifySource: "Verify Identity Source",
    scope: "openid",
  },
  uniqueSecurityName: {
    plainEnglish: "Unique login security name inside the Verify identity realm.",
    verifySource: "Verify Cloud Directory",
    scope: "openid",
  },
  client_id: {
    plainEnglish: "OAuth 2.0 client identifier that requested this access token.",
    verifySource: "OIDC Application Client ID",
  },
  scope: {
    plainEnglish: "Space-delimited OAuth 2.0 scopes granted to this access token.",
    verifySource: "Verify OAuth2 Consent / Policy",
  },
  grant_id: {
    plainEnglish: "Internal Verify grant identifier tracking token revocation.",
    verifySource: "Verify OAuth2 Grant Store",
  },
  department: {
    plainEnglish: "User's organizational department.",
    verifySource: "Cloud Directory: enterprise.department",
    scope: "Custom mapping",
  },
};

function looksLikeJwt(input: string): boolean {
  const parts = input.split(".");
  return (
    parts.length === 3 &&
    parts.every((p) => p.length > 0 && /^[A-Za-z0-9_-]+$/.test(p))
  );
}

function tryDecodeSamlXml(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("<") && /Response|Assertion/i.test(trimmed)) {
    return trimmed;
  }

  // Handle URL-encoded or raw Base64 SAMLResponse
  const maybeUnescaped = trimmed.includes("%") ? decodeURIComponent(trimmed) : trimmed;
  const compact = maybeUnescaped.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/=_-]+$/.test(compact) || compact.length < 40) {
    return null;
  }

  try {
    const buf = Buffer.from(compact, "base64");
    const utf8 = buf.toString("utf8");
    if (utf8.includes("<") && /Response|Assertion/i.test(utf8)) {
      return utf8;
    }
    // Try HTTP-Redirect DEFLATE decompression
    const inflated = zlib.inflateRawSync(buf).toString("utf8");
    if (inflated.includes("<") && /Response|Assertion/i.test(inflated)) {
      return inflated;
    }
  } catch {
    // Not a valid Base64/deflated SAML payload
  }

  return null;
}

function formatXmlIndented(xml: string): string {
  try {
    const cleaned = xml.replace(/>\s*</g, ">\n<").trim();
    const lines = cleaned.split("\n");
    let indent = 0;
    return lines
      .map((line) => {
        if (/^<\/.+>/.test(line)) indent = Math.max(0, indent - 1);
        const padded = "  ".repeat(indent) + line;
        if (
          /^<[^!?/][^>]*[^/]>$/.test(line) &&
          !line.includes("</")
        ) {
          indent += 1;
        }
        return padded;
      })
      .join("\n");
  } catch {
    return xml;
  }
}

export async function inspectTokenOrSaml(params: {
  input: string;
  activeTenantUrl?: string;
  expectedClientId?: string;
  demoMode?: boolean;
  requestedScopes?: string[];
}): Promise<XRayInspectionResult> {
  const raw = params.input.trim();
  const activeBase = normalizeTenantUrl(
    params.activeTenantUrl || (params.demoMode ? DEMO_TENANT_URL : "")
  );

  // 1. Check SAML 2.0 XML / Base64
  const samlXml = tryDecodeSamlXml(raw);
  if (samlXml) {
    return inspectSamlXml(samlXml, raw, activeBase);
  }

  // 2. Check JWT (3-segment compact JWS)
  if (looksLikeJwt(raw)) {
    return await inspectJwtToken(raw, activeBase, params.expectedClientId, params.demoMode, params.requestedScopes);
  }

  // 3. Fallback: Opaque Access Token
  return inspectOpaqueToken(raw, params.requestedScopes);
}

async function inspectJwtToken(
  raw: string,
  activeTenantBase: string,
  expectedClientId?: string,
  demoMode?: boolean,
  requestedScopes?: string[]
): Promise<XRayInspectionResult> {
  let header: Record<string, unknown> = {};
  let payload: JWTPayload = {};

  try {
    header = decodeProtectedHeader(raw) as Record<string, unknown>;
    payload = decodeJwt(raw);
  } catch (err) {
    return {
      kind: "opaque",
      raw,
      claims: [],
      diagnostics: [
        {
          id: "jwt-parse-error",
          severity: "error",
          title: "Malformed JWT Structure",
          explanation:
            err instanceof Error ? err.message : "Could not Base64URL-decode JWT header or payload.",
          whyItMatters:
            "A valid JWS JWT must contain Base64URL-encoded JSON in both the header and payload segments.",
          fix: "Check that you copied the full token without extra quotes or line breaks.",
        },
      ],
    };
  }

  // Signature verification against JWKS
  const alg = typeof header.alg === "string" ? header.alg : undefined;
  const kid = typeof header.kid === "string" ? header.kid : undefined;
  const tokenIss = typeof payload.iss === "string" ? normalizeTenantUrl(payload.iss) : "";

  let signatureVerification: XRayInspectionResult["signatureVerification"] = {
    status: "unverified",
    algorithm: alg,
    kid,
    message: "No JWKS URI available to verify cryptographic signature.",
  };

  const isDemoIssuer =
    tokenIss === DEMO_ISSUER ||
    tokenIss.startsWith(DEMO_TENANT_URL) ||
    (Boolean(demoMode) && (!tokenIss || tokenIss.includes("demo.verify.ibm.com")));

  if (isDemoIssuer) {
    try {
      const { publicJwk } = await getDemoKeyBundle();
      const key = await importJWK(publicJwk, "RS256");
      await compactVerify(raw, key);
      signatureVerification = {
        status: "demo-verified",
        algorithm: alg ?? "RS256",
        kid: kid ?? publicJwk.kid,
        jwksUri: DEMO_DISCOVERY_DOC.jwks_uri,
        message: "Signature cryptographically verified against Demo Tenant RS256 JWKS.",
      };
    } catch {
      signatureVerification = {
        status: "invalid",
        algorithm: alg,
        kid,
        jwksUri: DEMO_DISCOVERY_DOC.jwks_uri,
        message:
          "Signature verification failed against Demo Tenant JWKS (token may be tampered or signed by another key).",
      };
    }
  } else {
    // Attempt live JWKS lookup from token issuer or active tenant
    const lookupBase = tokenIss.startsWith("https://")
      ? tokenIss.replace(/\/(oidc|v1\.0)\/endpoint\/default$/, "")
      : activeTenantBase;

    if (lookupBase && lookupBase.startsWith("https://")) {
      let jwksUri = `${lookupBase}/oidc/endpoint/default/jwks`;
      try {
        const disc = await fetchOidcDiscovery(lookupBase);
        if (disc.discovery.jwks_uri) {
          jwksUri = disc.discovery.jwks_uri;
        }
      } catch {
        // Fallback to standard Verify jwks_uri
      }

      try {
        const jwks = createRemoteJWKSet(new URL(jwksUri));
        await compactVerify(raw, jwks);
        signatureVerification = {
          status: "verified",
          algorithm: alg,
          kid,
          jwksUri,
          message: `Signature cryptographically verified via ${jwksUri}`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Verification error";
        const isFetchErr = /fetch|ENOTFOUND|ECONNREFUSED|network/i.test(msg);
        signatureVerification = {
          status: isFetchErr ? "unverified" : "invalid",
          algorithm: alg,
          kid,
          jwksUri,
          message: isFetchErr
            ? `Could not reach JWKS endpoint (${jwksUri}): ${msg}`
            : `Signature invalid or kid '${kid ?? "none"}' not found in ${jwksUri}: ${msg}`,
        };
      }
    }
  }

  // Build Claim-to-Source Mapping Table
  const claims: DecodedClaimRow[] = Object.entries(payload).map(([name, value]) => {
    const meta = CLAIM_META[name];
    const isTs = meta?.isTimestamp && typeof value === "number";
    const displayValue =
      typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);

    return {
      name,
      value,
      displayValue,
      formattedTimestamp: isTs ? formatTimestamp(value as number) : undefined,
      plainEnglish:
        meta?.plainEnglish ?? "Custom application or directory claim included in the JWT payload.",
      verifySource: meta?.verifySource ?? "Custom Attribute Mapping (Verify Sign-On)",
      scopeRequirement: meta?.scope,
    };
  });

  // Verify SaaS Diagnostics Engine
  const diagnostics: XRayDiagnostic[] = [];
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. Signature check diagnostic
  if (
    signatureVerification.status === "verified" ||
    signatureVerification.status === "demo-verified"
  ) {
    diagnostics.push({
      id: "sig-valid",
      severity: "pass",
      title: `Valid ${signatureVerification.algorithm ?? "JWT"} Signature`,
      explanation: `Matched key ID (kid) "${signatureVerification.kid ?? "default"}" in Verify JWKS.`,
      whyItMatters:
        "Proves IBM Verify minted this token and no claims were altered in transit.",
    });
  } else if (signatureVerification.status === "invalid") {
    diagnostics.push({
      id: "sig-invalid",
      severity: "error",
      title: "JWT Signature Verification Failed",
      explanation: signatureVerification.message,
      whyItMatters:
        "Never trust unverified JWT payloads—an attacker can Base64-encode arbitrary claims without knowing Verify's private key.",
      fix: "Confirm the active tenant matches the token's issuer (iss) and that the signing key hasn't rotated.",
    });
  } else {
    diagnostics.push({
      id: "sig-unverified",
      severity: "warning",
      title: "Signature Not Verified Offline",
      explanation: signatureVerification.message,
      whyItMatters:
        "Decoding Base64 alone does not prove authenticity; connect a live tenant or switch to Demo Mode to verify against JWKS.",
    });
  }

  // 2. Expiration & Clock Skew checks
  if (typeof payload.exp === "number") {
    if (payload.exp <= nowSec) {
      const agoSec = nowSec - payload.exp;
      diagnostics.push({
        id: "token-expired",
        severity: "error",
        title: "Token Is Expired",
        explanation: `Expired at ${formatTimestamp(payload.exp)} (${Math.floor(agoSec / 60)}m ${agoSec % 60}s ago).`,
        whyItMatters:
          "Short-lived tokens limit blast radius if leaked. APIs and apps MUST reject expired JWTs.",
        fix: "Re-authenticate via /authorize or use a refresh_token to mint a fresh token.",
      });
    } else if (payload.exp - nowSec < 120) {
      diagnostics.push({
        id: "token-expiring-soon",
        severity: "warning",
        title: "Token Expiring Within 2 Minutes",
        explanation: `Expires at ${formatTimestamp(payload.exp)}.`,
        whyItMatters:
          "Proactively refresh tokens 60s before expiry to prevent sudden 401 errors mid-request.",
      });
    } else {
      diagnostics.push({
        id: "token-fresh",
        severity: "pass",
        title: "Token Within Validity Window",
        explanation: `Valid until ${formatTimestamp(payload.exp)}.`,
        whyItMatters: "Both iat and exp timestamps are valid relative to the current UTC clock.",
      });
    }
  }

  if (typeof payload.iat === "number" && payload.iat > nowSec + 60) {
    diagnostics.push({
      id: "clock-skew",
      severity: "warning",
      title: "Clock Skew Detected (iat in the future)",
      explanation: `iat (${formatTimestamp(payload.iat)}) is ${payload.iat - nowSec}s ahead of local system time.`,
      whyItMatters:
        "Server clock drift greater than 60s causes strict OIDC libraries to reject freshly issued tokens.",
      fix: "Sync your local or server clock with NTP and configure a small clock tolerance (e.g., 30–60s).",
    });
  }

  // 3. Issuer mismatch check against active tenant
  if (activeTenantBase && tokenIss) {
    const activeHost = new URL(activeTenantBase).host;
    let tokenHost = "";
    try {
      tokenHost = new URL(tokenIss).host;
    } catch {}
    if (tokenHost && tokenHost !== activeHost) {
      diagnostics.push({
        id: "iss-mismatch",
        severity: "warning",
        title: "Issuer (iss) Mismatch Against Active Tenant",
        explanation: `Token issuer host is "${tokenHost}", while your active Verify tenant is "${activeHost}".`,
        whyItMatters:
          "Validating iss prevents tokens from a Dev or third-party tenant from being accepted by a Prod application.",
        fix: "Switch the top Tenant Switcher to match the token's tenant, or update your app's configured issuer URI.",
      });
    }
  }

  // 4. Audience mismatch check
  if (expectedClientId && payload.aud) {
    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(expectedClientId)) {
      diagnostics.push({
        id: "aud-mismatch",
        severity: "error",
        title: "Audience (aud) Mismatch",
        explanation: `Token aud is ${JSON.stringify(payload.aud)}, but expected client_id is "${expectedClientId}".`,
        whyItMatters:
          "Audience validation stops a token minted for App A from being replayed against App B.",
        fix: "Ensure your app verifies aud === YOUR_CLIENT_ID and that you are testing the matching Verify application.",
      });
    }
  }

  // 5. Missing openid scope warning (if provided)
  if (requestedScopes && requestedScopes.length > 0 && !requestedScopes.includes("openid")) {
    diagnostics.push({
      id: "missing-openid-scope",
      severity: "warning",
      title: "Missing 'openid' Scope — No ID Token Issued",
      explanation: `Requested scopes were [${requestedScopes.join(", ")}] without 'openid'.`,
      whyItMatters:
        "Without the 'openid' scope, IBM Verify treats the flow as pure OAuth 2.0 and omits id_token.",
      fix: "Add 'openid' to your requested scopes (e.g., 'openid profile email').",
    });
  }

  // 6. Access Token vs ID Token hint
  if (header.typ === "at+jwt" || (typeof payload.scope === "string" && !payload.nonce)) {
    diagnostics.push({
      id: "jwt-access-token",
      severity: "info",
      title: "JWT Access Token Detected",
      explanation:
        "This is a self-contained JWT Access Token (authorization) that APIs can validate offline via JWKS.",
      whyItMatters:
        "ID Tokens authenticate the user to your app; Access Tokens authorize API calls based on scopes and group claims.",
    });
  }

  return {
    kind: "jwt",
    raw,
    header,
    payload: payload as Record<string, unknown>,
    signatureVerification,
    claims,
    diagnostics,
  };
}

function inspectOpaqueToken(raw: string, requestedScopes?: string[]): XRayInspectionResult {
  const diagnostics: XRayDiagnostic[] = [
    {
      id: "opaque-token-detected",
      severity: "info",
      title: "Opaque Access Token Detected (Not a JWT)",
      explanation:
        "This token does not contain 3 dot-separated Base64URL JWT segments—it is an opaque reference string.",
      whyItMatters:
        "IBM Verify issues opaque access tokens by default to avoid exposing internal claims to clients. Resource servers cannot decode them locally.",
      fix: "Either validate it server-side via POST {tenant}/oidc/endpoint/default/introspect, OR enable JWT Access Tokens in IBM Verify (Application -> Sign-On -> Access Token Format: JWT).",
    },
  ];

  if (requestedScopes && !requestedScopes.includes("openid")) {
    diagnostics.push({
      id: "missing-openid-opaque",
      severity: "warning",
      title: "Missing 'openid' Scope",
      explanation: "No 'openid' scope was requested, so Verify only returned an access token.",
      whyItMatters: "OIDC authentication requires 'openid' to mint a signed JWT ID Token.",
      fix: "Include 'openid' in your scope list.",
    });
  }

  return {
    kind: "opaque",
    raw,
    claims: [
      {
        name: "token_length",
        value: raw.length,
        displayValue: `${raw.length} characters`,
        plainEnglish: "Opaque reference token string issued by Verify's OAuth 2.0 token store.",
        verifySource: "Verify OAuth2 Token Store (Reference Token)",
      },
    ],
    diagnostics,
  };
}

function inspectSamlXml(
  xml: string,
  raw: string,
  activeTenantBase: string
): XRayInspectionResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    removeNSPrefix: true,
    parseTagValue: false,
  });

  const parsed = parser.parse(xml) as Record<string, unknown>;
  const response = (parsed.Response as Record<string, unknown> | undefined) ?? undefined;
  const assertion =
    (response?.Assertion as Record<string, unknown> | undefined) ??
    (parsed.Assertion as Record<string, unknown> | undefined) ??
    {};

  const responseId = typeof response?.["@_ID"] === "string" ? response["@_ID"] : undefined;
  const destination =
    typeof response?.["@_Destination"] === "string" ? response["@_Destination"] : undefined;

  const issuerRaw = assertion.Issuer ?? response?.Issuer;
  const issuer =
    typeof issuerRaw === "string"
      ? issuerRaw
      : typeof (issuerRaw as Record<string, unknown> | undefined)?.["#text"] === "string"
        ? String((issuerRaw as Record<string, unknown>)["#text"])
        : undefined;

  const statusObj = (response?.Status as Record<string, unknown> | undefined)?.StatusCode as
    | Record<string, unknown>
    | undefined;
  const statusCode =
    typeof statusObj?.["@_Value"] === "string" ? statusObj["@_Value"] : undefined;

  const subject = (assertion.Subject as Record<string, unknown> | undefined) ?? {};
  const nameIdRaw = subject.NameID;
  const nameId =
    typeof nameIdRaw === "string"
      ? nameIdRaw
      : typeof (nameIdRaw as Record<string, unknown> | undefined)?.["#text"] === "string"
        ? String((nameIdRaw as Record<string, unknown>)["#text"])
        : undefined;
  const nameIdFormat =
    typeof (nameIdRaw as Record<string, unknown> | undefined)?.["@_Format"] === "string"
      ? String((nameIdRaw as Record<string, unknown>)["@_Format"])
      : undefined;

  const conditions = (assertion.Conditions as Record<string, unknown> | undefined) ?? {};
  const notBefore =
    typeof conditions["@_NotBefore"] === "string" ? conditions["@_NotBefore"] : undefined;
  const notOnOrAfter =
    typeof conditions["@_NotOnOrAfter"] === "string" ? conditions["@_NotOnOrAfter"] : undefined;

  const audRest = conditions.AudienceRestriction as Record<string, unknown> | undefined;
  const audience =
    typeof audRest?.Audience === "string"
      ? audRest.Audience
      : Array.isArray(audRest?.Audience)
        ? String(audRest.Audience[0])
        : undefined;

  const authnStmt = (assertion.AuthnStatement as Record<string, unknown> | undefined) ?? {};
  const authnCtx = authnStmt.AuthnContext as Record<string, unknown> | undefined;
  const authnContext =
    typeof authnCtx?.AuthnContextClassRef === "string"
      ? authnCtx.AuthnContextClassRef
      : undefined;

  const signaturePresent = Boolean(response?.Signature || assertion?.Signature);

  // Extract AttributeStatement attributes
  const claims: DecodedClaimRow[] = [];
  if (nameId) {
    claims.push({
      name: "NameID",
      value: nameId,
      displayValue: nameId,
      plainEnglish: "Primary SAML Subject identifier telling the Service Provider who signed in.",
      verifySource: "SAML Sign-On -> Subject Name Identifier",
      scopeRequirement: nameIdFormat ? nameIdFormat.split(":").pop() : "Subject",
    });
  }
  if (issuer) {
    claims.push({
      name: "Issuer",
      value: issuer,
      displayValue: issuer,
      plainEnglish: "Identity Provider entity URI that issued this SAML assertion.",
      verifySource: "IBM Verify SAML 2.0 Federation",
      scopeRequirement: "<Issuer>",
    });
  }
  if (audience) {
    claims.push({
      name: "AudienceRestriction",
      value: audience,
      displayValue: audience,
      plainEnglish: "Service Provider Entity ID / Provider ID allowed to consume this assertion.",
      verifySource: "SAML App -> Provider ID",
      scopeRequirement: "<Conditions>",
    });
  }

  const attrStmt = assertion.AttributeStatement as Record<string, unknown> | undefined;
  const rawAttrs = attrStmt?.Attribute;
  const attrList = Array.isArray(rawAttrs) ? rawAttrs : rawAttrs ? [rawAttrs] : [];

  for (const attr of attrList) {
    const a = attr as Record<string, unknown>;
    const attrName = String(a["@_Name"] ?? "Attribute");
    const rawVal = a.AttributeValue;
    const vals = Array.isArray(rawVal)
      ? rawVal.map((v) =>
          typeof v === "object" && v !== null && "#text" in (v as Record<string, unknown>)
            ? String((v as Record<string, unknown>)["#text"])
            : String(v)
        )
      : rawVal !== undefined
        ? [
            typeof rawVal === "object" &&
            rawVal !== null &&
            "#text" in (rawVal as Record<string, unknown>)
              ? String((rawVal as Record<string, unknown>)["#text"])
              : String(rawVal),
          ]
        : [];

    const meta = CLAIM_META[attrName];
    claims.push({
      name: attrName,
      value: vals.length === 1 ? vals[0] : vals,
      displayValue: vals.length === 1 ? vals[0] : JSON.stringify(vals),
      plainEnglish: meta?.plainEnglish ?? "SAML 2.0 AttributeStatement claim sent to your Service Provider.",
      verifySource: meta?.verifySource ?? "Verify SAML Attribute Mapping",
      scopeRequirement: "<AttributeStatement>",
    });
  }

  // SAML Diagnostics Engine
  const diagnostics: XRayDiagnostic[] = [];
  const nowMs = Date.now();

  if (signaturePresent) {
    diagnostics.push({
      id: "saml-sig-present",
      severity: "pass",
      title: "XML Digital Signature Element Present",
      explanation:
        "Found <ds:Signature> block protecting the SAML assertion/response integrity.",
      whyItMatters:
        "Your Service Provider must validate this XML signature using the X.509 certificate from IBM Verify's IdP Metadata XML.",
    });
  } else {
    diagnostics.push({
      id: "saml-sig-missing",
      severity: "error",
      title: "No XML Digital Signature Found",
      explanation: "Neither <samlp:Response> nor <saml:Assertion> contains a <ds:Signature> element.",
      whyItMatters:
        "Unsigned SAML responses can be forged by anyone in the browser.",
      fix: "Enable 'Sign Assertion' (and optionally 'Sign Response') in your Verify SAML app Sign-On configuration.",
    });
  }

  if (notBefore && notOnOrAfter) {
    const nbMs = Date.parse(notBefore);
    const noaMs = Date.parse(notOnOrAfter);
    if (!Number.isNaN(noaMs) && nowMs >= noaMs) {
      diagnostics.push({
        id: "saml-expired",
        severity: "error",
        title: "SAML Assertion Expired (NotOnOrAfter passed)",
        explanation: `NotOnOrAfter was ${notOnOrAfter}.`,
        whyItMatters:
          "SAML assertions have short validity windows (typically 5 minutes) to prevent replay attacks.",
        fix: "Initiate a fresh SP-Initiated SSO login or verify clock synchronization between Verify and your SP.",
      });
    } else if (!Number.isNaN(nbMs) && nowMs < nbMs - 60_000) {
      diagnostics.push({
        id: "saml-not-yet-valid",
        severity: "warning",
        title: "SAML Assertion NotBefore Is In The Future",
        explanation: `NotBefore is ${notBefore}, which is ahead of the local clock.`,
        whyItMatters: "Clock skew can cause legitimate SAML logins to fail immediately.",
        fix: "Sync SP server time via NTP or allow 60s skew in your SAML SP library.",
      });
    } else {
      diagnostics.push({
        id: "saml-window-ok",
        severity: "pass",
        title: "SAML Conditions Validity Window OK",
        explanation: `Valid from ${notBefore} until ${notOnOrAfter}.`,
        whyItMatters: "Assertion timestamps are within the allowed UTC validity range.",
      });
    }
  }

  if (!destination) {
    diagnostics.push({
      id: "saml-missing-destination",
      severity: "warning",
      title: "Missing Destination Attribute on Response",
      explanation: "<samlp:Response> does not declare a Destination ACS URL.",
      whyItMatters:
        "The Destination attribute lets the SP verify that the assertion was intended for its exact ACS endpoint.",
      fix: "Configure the exact Assertion Consumer Service URL in your Verify SAML application.",
    });
  }

  if (!audience) {
    diagnostics.push({
      id: "saml-missing-audience",
      severity: "error",
      title: "Missing <AudienceRestriction> Entity ID",
      explanation: "No <saml:Audience> was found under <saml:Conditions>.",
      whyItMatters:
        "Without an AudienceRestriction, an assertion minted for one SP could be replayed to another SP.",
      fix: "Set Provider ID (Entity ID) in your Verify SAML application configuration.",
    });
  }

  if (activeTenantBase && issuer && issuer.startsWith("https://")) {
    try {
      const issHost = new URL(issuer).host;
      const activeHost = new URL(activeTenantBase).host;
      if (issHost !== activeHost) {
        diagnostics.push({
          id: "saml-issuer-diff",
          severity: "info",
          title: "SAML Issuer Host Differs From Active Tenant",
          explanation: `Assertion Issuer host is "${issHost}" vs active tenant "${activeHost}".`,
          whyItMatters: "Ensure your SP imported metadata from the exact Verify tenant issuing this assertion.",
        });
      }
    } catch {}
  }

  return {
    kind: "saml",
    raw,
    samlSummary: {
      responseId,
      issuer,
      destination,
      statusCode,
      nameId,
      nameIdFormat,
      audience,
      notBefore,
      notOnOrAfter,
      authnContext,
      signaturePresent,
      formattedXml: formatXmlIndented(xml),
    },
    claims,
    diagnostics,
  };
}
