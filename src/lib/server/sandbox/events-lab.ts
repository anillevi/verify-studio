/**
 * Practice-tenant events for the Events & Reports lab (Phase 7.5), in IBM's raw event shape
 * (event_type, data.*, geoip) from "Management event payload", "Authentication event payload"
 * and "SSO event payload". Times are offsets from now.
 */

type Json = Record<string, unknown>;

export interface SandboxEventsLab {
  /** Extra raw events, with `offsetMs` relative to the request time. */
  extra: (Json & { offsetMs: number })[];
  /** The filters the learner ran (type and resource lists), for the lab checks. */
  queries: { types: string[]; resources: string[] }[];
  answers: { actor?: string; change?: string };
}

export const LOST_ACCESS_USER = "marcus.chen@acme-corp.com";
export const HR_SYNC_CLIENT = "hr-sync-job";

const MIN = 60_000;
const geo = { country_iso_code: "US", country_name: "United States", city_name: "Austin" };

function mgmt(id: string, offsetMs: number, resource: string, action: string, d: Json): Json & { offsetMs: number } {
  return { id, offsetMs, event_type: "management", correlationid: `CORR-${id}`, geoip: geo, data: { resource, action, result: "success", origin: "203.0.113.10", ...d } };
}

/** Scenario "who-removed-access": Marcus's CRM entitlement was revoked by the HR sync API client. */
export function lostAccessEvents(): SandboxEventsLab["extra"] {
  const out: SandboxEventsLab["extra"] = [];
  // Noise: tokens and sign-ins, like the live tenant (mostly token events).
  for (let i = 0; i < 30; i++) {
    out.push({
      id: `evt-lab-tok-${i}`,
      offsetMs: -(i * 37 + 5) * MIN,
      event_type: "token",
      correlationid: `CORR-tok-${i}`,
      geoip: geo,
      data: { action: "issued", result: "success", token_type: "access_token", grant_type: "client_credentials", client_name: i % 3 ? "reporting-dashboard" : HR_SYNC_CLIENT, id_token: "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJwcmFjdGljZSJ9.c2lnbmF0dXJlLXByYWN0aWNl", at_hash: "practice-hash" },
    });
  }
  for (const [i, u] of ["elena.rodriguez@acme-corp.com", "priya.sharma@acme-corp.com", LOST_ACCESS_USER].entries()) {
    out.push({ id: `evt-lab-auth-${i}`, offsetMs: -(26 * 60 + i * 13) * MIN, event_type: "authentication", geoip: geo, data: { subtype: "user_password", action: "login", result: "success", username: u, realm: "cloudIdentityRealm", cause: "Authentication Successful" } });
  }
  out.push(mgmt("evt-lab-grp", -20 * 60 * MIN, "group", "modified", { performedby_type: "user", performedby_username: "elena.rodriguez@acme-corp.com", group_name: "Marketing", cause: "Group modified" }));
  // The answer: an API client revoked the entitlement, 18 hours ago.
  out.push(
    mgmt("evt-lab-revoke", -18 * 60 * MIN, "entitlement", "revoked", {
      performedby_type: "api",
      performedby_clientname: HR_SYNC_CLIENT,
      applicationname: "Salesforce CRM",
      entitlementname: "Salesforce CRM",
      targetid_username: LOST_ACCESS_USER,
      cause: "Entitlement revoked",
    })
  );
  out.push(mgmt("evt-lab-theme", -9 * 60 * MIN, "theme", "modified", { performedby_type: "user", performedby_username: "priya.sharma@acme-corp.com", cause: "Theme modified" }));
  // The symptom: Marcus's next SSO into the CRM failed.
  out.push({
    id: "evt-lab-sso-fail",
    offsetMs: -3 * 60 * MIN,
    event_type: "sso",
    correlationid: "CORR-sso-fail",
    geoip: geo,
    data: { subtype: "saml", action: "authenticate", result: "failure", username: LOST_ACCESS_USER, applicationname: "Salesforce CRM", cause: "The user is not entitled to access the application." },
  });
  return out;
}

export function defaultEventsLab(): SandboxEventsLab {
  return { extra: [], queries: [], answers: {} };
}

export const ACTOR_OPTIONS = [
  { id: "admin-elena", label: "An admin in the console (Elena)" },
  { id: "api-hr-sync", label: `An API client (${HR_SYNC_CLIENT})` },
  { id: "system", label: "Verify itself (system)" },
  { id: "self", label: "Marcus himself" },
] as const;
export const CHANGE_OPTIONS = [
  { id: "entitlement-revoked", label: "His entitlement to the app was revoked" },
  { id: "user-disabled", label: "His account was disabled" },
  { id: "group-removed", label: "He was removed from a group" },
  { id: "password-reset", label: "His password was reset" },
] as const;
export const LAB_ANSWER = { actor: "api-hr-sync", change: "entitlement-revoked" };
