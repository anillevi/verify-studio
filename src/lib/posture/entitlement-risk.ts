/**
 * How risky is an API client entitlement? Built on IBM's published list
 * (entitlement-catalog.ts). The groupings are Verify Studio's judgement from
 * IBM's own descriptions; each group says why.
 */
import { catalogEntitlement } from "@/lib/posture/entitlement-catalog";

export type EntitlementRisk = "takeover" | "secret-read" | "write" | "read" | "unknown";

/** Undocumented ids are still classified by their prefix, so a manage* id counts as a write. */
export function riskByPrefix(id: string): "write" | "read" {
  return /^(read|list)/.test(id) ? "read" : "write";
}

/**
 * Entitlements that let a stolen client widen its own access or take over
 * sign-in for the whole tenant. Reason per id, from IBM's description.
 */
export const TAKEOVER_ENTITLEMENTS: Record<string, string> = {
  manageAPIClients:
    "Can create, update and delete other API clients, and pass its other entitlements on to them (IBM: Managing API clients).",
  manageAdminGroup: "Manage administrator group: can make any account a tenant administrator.",
  manageIdentitySources: "Manage identity providers: can add an identity provider that signs anyone in.",
  manageAccessPolicies: "Manage access policies: can remove MFA requirements from sign-in.",
  manageCerts: "Manage certificates: can replace the keys used to sign tokens and SAML assertions.",
  manageTenantProperties: "Manage tenant properties: changes tenant-wide settings.",
  manageAuthenticatorsConfig: "Manage authenticators configuration: changes how MFA works for everyone.",
  manageFederations: "Manage federations: can add a trusted federation partner.",
};

export function classifyEntitlement(id: string): EntitlementRisk {
  if (!catalogEntitlement(id)) return "unknown";
  if (TAKEOVER_ENTITLEMENTS[id]) return "takeover";
  if (/AndClientSecret$/.test(id)) return "secret-read";
  if (/^(read|list)/.test(id)) return "read";
  return "write";
}

export interface EntitlementProfile {
  takeover: string[];
  secretRead: string[];
  write: string[];
  read: string[];
  /** Not in IBM's published table (also counted in write/read by prefix). */
  unknown: string[];
}

export function profileEntitlements(ids: string[]): EntitlementProfile {
  const p: EntitlementProfile = { takeover: [], secretRead: [], write: [], read: [], unknown: [] };
  for (const id of new Set(ids)) {
    const r = classifyEntitlement(id);
    if (r === "takeover") p.takeover.push(id);
    else if (r === "secret-read") p.secretRead.push(id);
    else if (r === "write") p.write.push(id);
    else if (r === "read") p.read.push(id);
    else {
      p.unknown.push(id);
      if (riskByPrefix(id) === "write") p.write.push(id);
      else p.read.push(id);
    }
  }
  return p;
}
