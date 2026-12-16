/**
 * Focused edits to an existing application, for the hub's Edit panel and the
 * App Wizard labs. IBM's PUT /v1.0/applications/{applicationId} replaces the
 * whole application (docs: updateapplication), so the server reads the
 * current record, changes one setting, keeps only documented request fields,
 * validates against IBM's schema, then PUTs it back.
 */
import { APPLICATION_REQUEST_KEYS, validateApplicationRequest, type PayloadIssue } from "@/lib/verify-api/schemas/application";

type Json = Record<string, unknown>;

export type AppEdit =
  | { kind: "redirectUris"; redirectUris: string[] }
  | { kind: "samlNameId"; defaultNameIdFormat: string; subjectAttributeId: string };

const OIDC_PROP_KEYS = [
  "grantTypes", "redirectUris", "idTokenSigningAlg", "accessTokenExpiry", "refreshTokenExpiry",
  "doNotGenerateClientSecret", "generateRefreshToken", "renewRefreshToken", "renewRefreshTokenExpiry",
  "signIdToken", "signingCertificate", "sendAllKnownUserAttributes", "jwksUri", "consentType",
  "additionalConfig", "idTokenEncryptAlg", "idTokenEncryptEnc", "idTokenEncryptKey", "entityType", "entityId",
];
const OIDC_KEYS = [
  "applicationUrl", "properties", "restrictScopes", "scopes", "entitlements", "restrictEntitlements",
  "grantProperties", "token", "consentAction", "requirePkceVerification", "jwtBearerProperties",
];
const SAML_PROP_KEYS = [
  "generateUniqueID", "signAuthnResponse", "signatureAlgorithm", "validateAuthnRequest", "encryptAssertion",
  "ici_reserved_subjectNameID", "includeAllAttributes", "defaultNameIdFormat", "companyName", "providerId",
  "assertionConsumerServiceUrl", "signatureValidationKeyIdentifier", "blockEncryptionAlgorithm",
  "encryptionKeyIdentifier", "uniqueID", "sessionNotOnOrAfter", "signingKeyIdentifier",
];
const SAML_KEYS = ["justInTimeProvisioning", "properties", "assertionConsumerService", "manageNameIDService", "singleLogoutService", "additionalProperties"];
const SSO_KEYS = ["domainName", "spssoUrl", "targetUrl", "idpInitiatedSSOSupport", "userOptions"];
const PROVISIONING_KEYS = ["authentication", "attributeMappings", "reverseAttributeMappings", "policies", "extension", "provisioningState"];
const POLICY_KEYS = ["provPolicy", "deProvPolicy", "deProvAction", "passwordSync", "adoptionPolicy", "gracePeriod"];

function pick(o: unknown, keys: string[]): Json | undefined {
  if (!o || typeof o !== "object") return undefined;
  const out: Json = {};
  for (const k of keys) {
    const v = (o as Json)[k];
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

/** Turn a GET record into a documented request body (drops _links, ids, read-only fields). */
export function recordToRequest(record: Json): Json {
  const body = pick(record, APPLICATION_REQUEST_KEYS as string[]) ?? {};
  const providers = (record.providers as Json | undefined) ?? {};
  const out: Json = { sso: pick(providers.sso, SSO_KEYS) ?? {} };
  if (providers.oidc) {
    const oidc = pick(providers.oidc, OIDC_KEYS) ?? {};
    const props = pick((providers.oidc as Json).properties, OIDC_PROP_KEYS);
    if (props) oidc.properties = props;
    if (oidc.token && typeof oidc.token === "object") oidc.token = pick(oidc.token, ["accessTokenType", "audiences", "attributeMappings"]);
    out.oidc = oidc;
  }
  if (providers.saml) {
    const saml = pick(providers.saml, SAML_KEYS) ?? {};
    const props = pick((providers.saml as Json).properties, SAML_PROP_KEYS);
    if (props) saml.properties = props;
    // Only send SAML if it is a SAML app (OIDC apps often carry a stub saml block with companyName only).
    if (props?.providerId) out.saml = saml;
  }
  body.providers = out;
  const prov = pick(record.provisioning, PROVISIONING_KEYS) ?? {};
  if (prov.policies) prov.policies = pick(prov.policies, POLICY_KEYS);
  body.provisioning = prov;
  if (body.templateId !== undefined) body.templateId = String(body.templateId);
  return body;
}

export function applyEdit(body: Json, edit: AppEdit): { body?: Json; error?: string } {
  const providers = body.providers as Json;
  if (edit.kind === "redirectUris") {
    const oidc = providers.oidc as Json | undefined;
    if (!oidc) return { error: "Only OpenID Connect applications have redirect URIs." };
    const uris = edit.redirectUris.map((u) => u.trim()).filter(Boolean);
    for (const u of uris) {
      try {
        const url = new URL(u);
        if (url.protocol !== "https:" && url.protocol !== "http:") return { error: `'${u}' must be an http(s) URL.` };
      } catch {
        return { error: `'${u}' is not a valid URL.` };
      }
    }
    oidc.properties = { ...((oidc.properties as Json) ?? {}), redirectUris: uris };
    return { body };
  }
  const saml = providers.saml as Json | undefined;
  if (!saml) return { error: "Only SAML applications have a NameID." };
  saml.properties = {
    ...((saml.properties as Json) ?? {}),
    defaultNameIdFormat: edit.defaultNameIdFormat,
    ici_reserved_subjectNameID: edit.subjectAttributeId,
  };
  return { body };
}

export function checkRequest(body: Json): PayloadIssue[] {
  return validateApplicationRequest(body).issues;
}
