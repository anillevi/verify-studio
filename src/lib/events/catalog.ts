/**
 * Event catalog (Phase 7.5). Wording is IBM's, from "Event types and payloads", "Management event
 * payload", "Authentication event payload", "SSO event payload" and the getallevents reference.
 */

export interface EventTypeInfo {
  id: string;
  label: string;
  /** IBM's "Used for" column: the console reports built on this type. */
  usedFor: string[];
  /** In the default set when event_type isn't sent (getallevents: "management, sso and authentication"). */
  isDefault: boolean;
  what: string;
}

export const EVENT_TYPES: EventTypeInfo[] = [
  { id: "authentication", label: "Authentication", usedFor: ["Authentication activity", "MFA activity", "Password intelligence", "User activity"], isDefault: true, what: "A sign-in step: first factor, MFA or federation, with the identity source used." },
  { id: "sso", label: "Single sign-on", usedFor: ["Application usage", "User activity"], isDefault: true, what: "A user was sent into an application (SAML or OpenID Connect)." },
  { id: "management", label: "Management", usedFor: ["Account sync history", "Admin activity", "Consent activity", "Fulfillment activity", "User activity"], isDefault: true, what: "Someone (a user, an API client or the system) changed configuration or a user." },
  { id: "token", label: "Token", usedFor: [], isDefault: false, what: "An OAuth or OIDC token was issued, refreshed or revoked." },
  { id: "slo", label: "Single log-out", usedFor: ["User activity"], isDefault: false, what: "A single log-out request." },
  { id: "adaptive_risk", label: "Adaptive risk", usedFor: ["Adaptive access"], isDefault: false, what: "An adaptive access risk assessment." },
  { id: "privacy_consent", label: "Privacy consent", usedFor: ["Consent activity"], isDefault: false, what: "A user gave, changed or withdrew a privacy consent." },
  { id: "account_sync", label: "Account sync", usedFor: ["Account sync history"], isDefault: false, what: "An application account sync (reconciliation) ran." },
  { id: "cert_campaign", label: "Certification campaign", usedFor: ["Campaign activity"], isDefault: false, what: "Access certification campaign activity." },
  { id: "threat", label: "Threat", usedFor: ["Threat detection"], isDefault: false, what: "A threat detection event." },
  { id: "risk", label: "Risk", usedFor: [], isDefault: false, what: "A risk event." },
];

/** Management `data.resource` values with IBM's description (Management event payload). */
export const MANAGEMENT_RESOURCES: Record<string, string> = {
  access_policy: "Access policy selections: modified",
  api_client: "API client created, deleted, modified",
  app_consent: "Application consent: deleted",
  application: "Application: created, deleted, modified",
  auth_factor: "Authentication factor: created, deleted, modified",
  authenticator_profile: "Registration profiles: created, deleted, modified",
  certificate: "Certificate: created, deleted, modified",
  entitlement: "Entitlement: granted, revoked",
  flow: "Flow: created, modified, exported, published, deleted, traceURLGenerated",
  group: "Group: created, deleted, modified",
  identity_source: "Identity source: created, deleted, modified",
  mfa_device: "MFA device: created, deleted, modified",
  password_policy: "Policy: created, deleted, modified",
  privacy_policy: "Privacy policy: modified",
  privacy_rule: "Privacy rule: created, deleted, modified",
  purpose: "Purpose: modified",
  theme: "Theme: created, deleted, modified",
  token: "Token: revoked, reactivated",
  user: "User: created, deleted, modified, reset password, expiration",
};

/** Authentication `data.subtype` (Authentication event payload). */
export const AUTH_SUBTYPES: Record<string, string> = {
  user_password: "Cloud Directory or LDAP pass-through password",
  mfa: "Second factor used for authentication",
  passwordless: "First factor used for authentication",
  federation: "SAML or OIDC federation",
  social: "Social providers like Facebook and LinkedIn",
  certificate: "Certificate sign-in from a managed mobile device",
  kerberos: "Kerberos sign-in from a managed mobile device",
  "token-exchange": "Used in the browser ROPC flow",
  socialjwt: "Mobile apps like WeChat",
};

/** `data.performedby_type`: "API, Device, System, or User". */
export const PERFORMED_BY: Record<string, string> = { user: "an admin user", api: "an API client", system: "Verify itself", device: "a device" };

export const typeInfo = (id: string) => EVENT_TYPES.find((t) => t.id === id);

/**
 * getallevents: "Event types must be in a comma separated list that is surrounded by quotes"
 * e.g. event_type="authentication","management". Same for resource and filter_value.
 */
export function quotedList(values: string[]): string {
  return values
    .map((v) => v.trim())
    .filter((v) => /^[\w.-]+$/.test(v))
    .map((v) => `"${v}"`)
    .join(",");
}

/** Reverse of quotedList, tolerant of unquoted input. */
export function parseQuotedList(v: string | null): string[] {
  return (v ?? "")
    .split(",")
    .map((x) => x.trim().replace(/^\\?"|\\?"$/g, "").toLowerCase())
    .filter(Boolean);
}
