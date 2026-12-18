/**
 * Zod schema for the documented subset of IBM Verify's application request
 * body (`ApplicationRequestBean`), used by POST /v1.0/applications and
 * PUT /v1.0/applications/{applicationId}.
 *
 * Source: the OpenAPI document embedded in
 *   https://docs.verify.ibm.com/verify/reference/createapplication (read 2026-12-15).
 *
 * Every object is `.strict()`, so a key that is not in IBM's schema is reported
 * as an issue: Verify Studio must not send fields it has invented.
 * Field types follow the docs exactly (many booleans are the strings "true"/"false").
 */
import { z } from "zod";

const flag = z.enum(["true", "false"]);

/** AssertionConsumerServiceBean: required index and url. */
const assertionConsumerService = z
  .object({ index: z.number().int(), url: z.string().url(), default: z.boolean().optional() })
  .strict();

/** SAMLPropertiesBean: providerId and assertionConsumerServiceUrl are required. */
const samlProperties = z
  .object({
    providerId: z.string().min(1),
    assertionConsumerServiceUrl: z.string().url(),
    companyName: z.string().optional(),
    defaultNameIdFormat: z.string().optional(),
    ici_reserved_subjectNameID: z.string().optional(),
    signAuthnResponse: flag.optional(),
    /** Docs: "Supported values are RSA-SHA1, RSA-SHA256, RSA-SHA512, ECDSA-SHA256, ECDSA-SHA384, ECDSA-SHA512". */
    signatureAlgorithm: z
      .enum(["RSA-SHA1", "RSA-SHA256", "RSA-SHA512", "ECDSA-SHA256", "ECDSA-SHA384", "ECDSA-SHA512"])
      .optional(),
    validateAuthnRequest: flag.optional(),
    encryptAssertion: flag.optional(),
    includeAllAttributes: flag.optional(),
    generateUniqueID: flag.optional(),
    uniqueID: z.string().optional(),
    sessionNotOnOrAfter: z.string().optional(),
    signingKeyIdentifier: z.string().optional(),
    signatureValidationKeyIdentifier: z.string().optional(),
    blockEncryptionAlgorithm: z.string().optional(),
    encryptionKeyIdentifier: z.string().optional(),
  })
  .strict();

/** SAMLBean: assertionConsumerService and properties are required. */
const saml = z
  .object({
    assertionConsumerService: z.array(assertionConsumerService).min(1),
    properties: samlProperties,
    justInTimeProvisioning: z.string().optional(),
    manageNameIDService: z.array(z.unknown()).optional(),
    singleLogoutService: z.array(z.unknown()).optional(),
    additionalProperties: z.unknown().optional(),
  })
  .strict();

/**
 * GrantTypesBean: every grant is the string "true" or "false".
 * A live tenant also returns grant flags the docs don't list (preAuthorizedCode
 * and ciba, observed 2026-12-15). They are allowed through (as "true"/"false")
 * so an edit sends them back unchanged instead of silently resetting them.
 */
const grantTypes = z
  .object({
    authorizationCode: flag.optional(),
    implicit: flag.optional(),
    deviceFlow: flag.optional(),
    ropc: flag.optional(),
    jwtBearer: flag.optional(),
    policyAuth: flag.optional(),
    clientCredentials: flag.optional(),
    tokenExchange: flag.optional(),
  })
  .catchall(flag);

const oidcProperties = z
  .object({
    grantTypes: grantTypes.optional(),
    redirectUris: z.array(z.string()).optional(),
    idTokenSigningAlg: z.string().optional(),
    /** Docs: "Access token lifetime, in seconds". */
    accessTokenExpiry: z.number().int().positive().optional(),
    refreshTokenExpiry: z.number().int().positive().optional(),
    doNotGenerateClientSecret: flag.optional(),
    generateRefreshToken: flag.optional(),
    renewRefreshToken: flag.optional(),
    renewRefreshTokenExpiry: z.number().int().optional(),
    signIdToken: z.string().optional(),
    signingCertificate: z.string().optional(),
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
    sendAllKnownUserAttributes: flag.optional(),
    jwksUri: z.string().optional(),
    consentType: z.string().optional(),
    additionalConfig: z.unknown().optional(),
    idTokenEncryptAlg: z.string().optional(),
    idTokenEncryptEnc: z.string().optional(),
    idTokenEncryptKey: z.string().optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
  })
  .strict();

/** JWTAttributeMapBean: sourceId (a /v1.0/attributes id) and targetName are required. */
const jwtAttributeMapping = z.object({ sourceId: z.string().min(1), targetName: z.string().min(1) }).strict();

const oidcToken = z
  .object({
    accessTokenType: z.enum(["default", "jwt"]).optional(),
    audiences: z.array(z.string()).optional(),
    attributeMappings: z.array(jwtAttributeMapping).optional(),
  })
  .strict();

const oidc = z
  .object({
    applicationUrl: z.string().optional(),
    properties: oidcProperties.optional(),
    restrictScopes: flag.optional(),
    scopes: z.array(z.unknown()).optional(),
    entitlements: z.array(z.string()).optional(),
    restrictEntitlements: z.boolean().optional(),
    grantProperties: z.unknown().optional(),
    token: oidcToken.optional(),
    consentAction: z.string().optional(),
    requirePkceVerification: z.enum(["false", "true"]).optional(),
    jwtBearerProperties: z.unknown().optional(),
  })
  .strict();

/**
 * SSOBean. The docs mark `domainName` as required, but applications created
 * without it are accepted and stored (observed on a live tenant, 2026-12-15),
 * so it is optional here and flagged in the dry-run notes instead.
 */
const sso = z
  .object({
    domainName: z.string().optional(),
    spssoUrl: z.string().optional(),
    targetUrl: z.string().optional(),
    idpInitiatedSSOSupport: z.string().optional(),
    userOptions: z.string().optional(),
  })
  .strict();

/** ProviderBean: sso is required. */
const providers = z
  .object({
    sso,
    saml: saml.optional(),
    oidc: oidc.optional(),
    bookmark: z.unknown().optional(),
    wsfed: z.unknown().optional(),
  })
  .strict();

const provisioningPolicies = z
  .object({
    provPolicy: z.string().optional(),
    deProvPolicy: z.string().optional(),
    deProvAction: z.string().optional(),
    passwordSync: z.string().optional(),
    adoptionPolicy: z.unknown().optional(),
    gracePeriod: z.number().int().optional(),
  })
  .strict();

/** ProvisioningBean (required on the request, all of its own fields are optional). */
const provisioning = z
  .object({
    authentication: z.unknown().optional(),
    attributeMappings: z.array(z.unknown()).optional(),
    reverseAttributeMappings: z.array(z.unknown()).optional(),
    policies: provisioningPolicies.optional(),
    extension: z.unknown().optional(),
    provisioningState: z.string().optional(),
  })
  .strict();

/** ApplicationRequestBean: name, providers, provisioning and templateId are required. */
export const applicationRequestSchema = z
  .object({
    name: z.string().min(1),
    templateId: z.string().min(1),
    providers,
    provisioning,
    properties: z.record(z.string(), z.unknown()).optional(),
    attributeMappings: z.array(z.unknown()).optional(),
    applicationState: z.boolean().optional(),
    description: z.string().optional(),
    authPolicy: z.unknown().optional(),
    provisioningMode: z.string().optional(),
    identitySources: z.array(z.unknown()).optional(),
    visibleOnLaunchpad: z.boolean().optional(),
    customization: z.object({ themeId: z.string().optional() }).strict().optional(),
    devportalSettings: z.unknown().optional(),
    apiAccessClients: z.array(z.unknown()).optional(),
    adaptiveAuthentication: z.unknown().optional(),
    owners: z.array(z.unknown()).optional(),
    target: z.record(z.string(), z.unknown()).optional(),
    customIcon: z.string().optional(),
    defaultIcon: z.string().optional(),
  })
  .strict();

export type ApplicationRequest = z.infer<typeof applicationRequestSchema>;

/** Top-level keys IBM documents for the request body (used to strip GET-only fields before a PUT). */
export const APPLICATION_REQUEST_KEYS = Object.keys(applicationRequestSchema.shape) as (keyof ApplicationRequest)[];

export interface PayloadIssue {
  /** Dotted path, e.g. "providers.saml.properties.providerId". */
  path: string;
  message: string;
  /** "undocumented" = a key IBM's schema does not define. */
  kind: "invalid" | "missing" | "undocumented";
}

/** zod 4 dropped `received` from invalid_type issues, so look the value up. */
function valueAt(root: unknown, path: PropertyKey[]): unknown {
  let cur: unknown = root;
  for (const k of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[k];
  }
  return cur;
}

export function validateApplicationRequest(payload: unknown): { ok: boolean; issues: PayloadIssue[] } {
  const r = applicationRequestSchema.safeParse(payload);
  if (r.success) return { ok: true, issues: [] };
  const issues: PayloadIssue[] = [];
  for (const i of r.error.issues) {
    const base = i.path.join(".");
    if (i.code === "unrecognized_keys") {
      for (const k of i.keys) {
        issues.push({ path: base ? `${base}.${k}` : k, message: "Not in IBM's documented request schema.", kind: "undocumented" });
      }
    } else if (i.code === "invalid_type" && valueAt(payload, i.path) === undefined) {
      issues.push({ path: base, message: "Required by IBM's documented schema.", kind: "missing" });
    } else {
      issues.push({ path: base, message: i.message, kind: "invalid" });
    }
  }
  return { ok: false, issues };
}

/**
 * EntitlementBean for POST /v1.0/owner/applications/{applicationId}/entitlements.
 * Source: https://docs.verify.ibm.com/verify/reference/updateentitlements (read 2026-12-15).
 * Assignee.subjectType "tells whether the assignee is user/group/dynamicRole".
 */
export const entitlementUpdateSchema = z
  .object({
    birthRightAccess: z.boolean().optional(),
    requestAccess: z.boolean().optional(),
    additions: z
      .array(
        z
          .object({
            assignee: z.object({ subjectId: z.string().min(1), subjectType: z.enum(["user", "group", "dynamicRole"]) }).strict(),
            grantType: z.string().optional(),
          })
          .strict()
      )
      .optional(),
    deletions: z.array(z.string()).optional(),
  })
  .strict();

export type EntitlementUpdate = z.infer<typeof entitlementUpdateSchema>;
