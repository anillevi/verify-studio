/**
 * IBM Verify API-client entitlements, as named on docs.verify.ibm.com, plus
 * the logic for "which entitlements does this task need?".
 *
 * Labels are copied from the doc pages (the text in brackets after each id,
 * e.g. "readUsers (Read all users but not group memberships)"), checked
 * 2026-12-15. Exceptions, marked labelFromDocs:false: readAttributes,
 * manageAttributes and manageTemplates appear in the docs without a label.
 *
 * `highRisk` is Verify Studio's own classification (tenant-wide write or
 * privilege-granting rights), not an IBM designation.
 */
import { listEndpoints, VERIFY_API, type VerifyApiEndpoint, type VerifyApiId } from "./manifest";

export type EntitlementAccess = "read" | "write";

export interface EntitlementInfo {
  id: string;
  label: string;
  access: EntitlementAccess;
  /** High-impact rights that should never sit on an automation client without a reason. */
  highRisk?: boolean;
  /** False when the label is Verify Studio's wording rather than IBM's. */
  labelFromDocs?: boolean;
}

const E = (id: string, label: string, access: EntitlementAccess, highRisk = false): EntitlementInfo => ({
  id,
  label,
  access,
  ...(highRisk ? { highRisk } : {}),
});

export const ENTITLEMENTS: Record<string, EntitlementInfo> = Object.fromEntries(
  [
    E("readAPIClients", "Read API clients", "read"),
    E("manageAPIClients", "Manage API clients", "write", true),
    E("manageAppAccessAdmin", "Manage application lifecycle", "write"),
    E("manageAppAccessOwner", "Manage application entitlements", "write"),
    E("readAccessPolicies", "Read Access Policies", "read"),
    E("manageAccessPolicies", "Manage Access Policies", "write", true),
    { ...E("readAttributes", "Read attributes", "read"), labelFromDocs: false },
    { ...E("manageAttributes", "Manage attributes", "write"), labelFromDocs: false },
    E("readUsers", "Read all users but not group memberships", "read"),
    E("readUsersGroupMembership", "Read all users and group memberships", "read"),
    E("readUsersStandardGroupMembership", "Read all users and standard group memberships", "read"),
    E("readUserGroups", "Read users and groups", "read"),
    E("readGroups", "Read all groups but not their members", "read"),
    E("readStandardGroups", "Read standard groups but not their members", "read"),
    E("readGroupMembers", "Read all groups and their members", "read"),
    E("readStandardGroupMembers", "Read standard groups and their members", "read"),
    E("manageUserGroups", "Manage users and groups", "write", true),
    E("manageAllUserGroups", "Synchronize users and groups", "write", true),
    E("manageUserStandardGroups", "Manage users and standard groups", "write"),
    E("manageUsers", "Manage all users", "write", true),
    E("manageUsersInStandardGroups", "Manage users in standard groups", "write"),
    E("updateAnyUser", "Update any user", "write"),
    E("manageGroups", "Manage all groups but not their members", "write"),
    E("manageStandardGroups", "Manage standard groups but not their members", "write"),
    E("manageGroupMembers", "Manage all group and their members", "write"),
    E("manageStandardGroupMembers", "Manage standard groups and their members", "write"),
    { ...E("manageTemplates", "Manage templates", "write"), labelFromDocs: false },
  ].map((e) => [e.id, e])
);

export function describeEntitlement(id: string): EntitlementInfo {
  return (
    ENTITLEMENTS[id] ?? {
      id,
      label: "Not in Verify Studio's catalogue yet",
      access: /^read/.test(id) ? "read" : "write",
    }
  );
}

/** An endpoint is "known" when its entitlements were copied from the docs. */
export function endpointEntitlementsKnown(e: VerifyApiEndpoint): boolean {
  return Boolean(e.entitlementsVerified) && e.entitlements.length > 0;
}

/** True when the client holds at least one of the endpoint's entitlements (docs use "or"). */
export function clientCanCall(e: VerifyApiEndpoint, clientEntitlements: Iterable<string>): boolean {
  if (!endpointEntitlementsKnown(e)) return true;
  const have = new Set(clientEntitlements);
  return e.entitlements.some((x) => have.has(x));
}

/**
 * Pick the narrowest entitlement that satisfies an endpoint: read-only before
 * write, not high-risk before high-risk, and otherwise the docs' order.
 */
export function narrowestEntitlement(e: VerifyApiEndpoint): string | undefined {
  if (!endpointEntitlementsKnown(e)) return undefined;
  const rank = (id: string) => {
    const info = describeEntitlement(id);
    return (info.access === "read" ? 0 : 2) + (info.highRisk ? 1 : 0);
  };
  return [...e.entitlements].sort((a, b) => rank(a) - rank(b) || e.entitlements.indexOf(a) - e.entitlements.indexOf(b))[0];
}

export interface LeastPrivilegeResult {
  /** Minimal set of entitlements to request. */
  entitlements: string[];
  /** Endpoints whose entitlement isn't documented yet, so it can't be computed. */
  unknown: VerifyApiId[];
  /** Endpoint → entitlement chosen for it (for the "why is this here?" explanation). */
  reasons: { endpoint: VerifyApiId; entitlement: string }[];
}

/**
 * Smallest entitlement set covering every endpoint. Greedy: first reuse an
 * entitlement already chosen if it also covers this endpoint, otherwise add
 * the narrowest one.
 */
export function leastPrivilegeFor(endpoints: VerifyApiId[]): LeastPrivilegeResult {
  const chosen: string[] = [];
  const unknown: VerifyApiId[] = [];
  const reasons: LeastPrivilegeResult["reasons"] = [];
  const unique = [...new Set(endpoints)];
  // Writes first: a write entitlement may also satisfy a later read on the same
  // resource (e.g. manageUserGroups covers GET /v2.0/Users), avoiding a redundant read.
  unique.sort((a, b) => Number(VERIFY_API[a].method === "GET") - Number(VERIFY_API[b].method === "GET"));
  for (const id of unique) {
    const e = VERIFY_API[id] as VerifyApiEndpoint;
    if (!endpointEntitlementsKnown(e)) {
      unknown.push(id);
      continue;
    }
    const reuse = e.entitlements.find((x) => chosen.includes(x));
    const pick = reuse ?? narrowestEntitlement(e)!;
    if (!reuse) chosen.push(pick);
    reasons.push({ endpoint: id, entitlement: pick });
  }
  return { entitlements: chosen, unknown, reasons };
}

export interface PermissionGap {
  endpoint: VerifyApiId;
  method: string;
  path: string;
  ok: boolean;
  /** When !ok: the entitlements, any one of which would fix it. */
  anyOf: string[];
  known: boolean;
}

export function permissionGaps(endpoints: VerifyApiId[], clientEntitlements: Iterable<string>): PermissionGap[] {
  const have = [...clientEntitlements];
  return [...new Set(endpoints)].map((id) => {
    const e = VERIFY_API[id] as VerifyApiEndpoint;
    const known = endpointEntitlementsKnown(e);
    const ok = clientCanCall(e, have);
    return { endpoint: id, method: e.method, path: e.path, ok, anyOf: ok ? [] : [...e.entitlements], known };
  });
}

/** Entitlements held that no listed endpoint needs: candidates to remove. */
export function unusedEntitlements(endpoints: VerifyApiId[], clientEntitlements: string[]): string[] {
  const needed = new Set(endpoints.flatMap((id) => [...(VERIFY_API[id] as VerifyApiEndpoint).entitlements]));
  return clientEntitlements.filter((x) => !needed.has(x));
}

export function allKnownEntitlementIds(): string[] {
  const fromManifest = listEndpoints().flatMap((e) => (endpointEntitlementsKnown(e) ? e.entitlements : []));
  return [...new Set([...Object.keys(ENTITLEMENTS), ...fromManifest])];
}
