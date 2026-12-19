/**
 * Deletes one lab-created resource on a live tenant. Only kinds listed here can
 * be seeded, and every path comes from the API manifest. A 404 counts as
 * already removed, so cleanup can safely run twice.
 */
import { verifyApiRequest } from "@/lib/server/verify-client";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import type { SeededResource } from "@/lib/server/learning/session";

const DELETE_PATHS: Record<string, (id: string) => string> = {
  application: (id) => VERIFY_API.applicationDelete.path.replace("{applicationId}", encodeURIComponent(id)),
  apiClient: (id) => VERIFY_API.apiClientDelete.path.replace("{clientId}", encodeURIComponent(id)),
  user: (id) => VERIFY_API.scimUserDelete.path.replace("{id}", encodeURIComponent(id)),
  group: (id) => VERIFY_API.scimGroupDelete.path.replace("{id}", encodeURIComponent(id)),
  attribute: (id) => VERIFY_API.attributeDelete.path.replace("{attrId}", encodeURIComponent(id)),
  accessPolicy: (id) => VERIFY_API.accessPolicyDelete.path.replace("{policyId}", encodeURIComponent(id)),
  theme: (id) => VERIFY_API.themeDelete.path.replace("{themeId}", encodeURIComponent(id)),
};

/** Verified live: /v2.0/Users and /v2.0/Groups answer 406 CSIAI0211E without SCIM media types. */
export const SCIM_HEADERS = { Accept: "application/scim+json", "Content-Type": "application/scim+json" };
export const isScimPath = (p: string) => /^\/v2\.0\/(Users|Groups)(\/|\?|$)/.test(p);

export function teardownKinds(): string[] {
  return Object.keys(DELETE_PATHS);
}

export async function teardownResource(tenantId: string, r: SeededResource): Promise<void> {
  const path = DELETE_PATHS[r.kind];
  if (!path) throw new Error(`No cleanup for resource kind '${r.kind}'.`);
  if (!r.name.startsWith("vs-learn-") && !r.learnerCreated) throw new Error(`Refusing to delete '${r.name}': not created by a lab.`);
  try {
    const p = path(r.id);
    await verifyApiRequest(tenantId, p, { method: "DELETE", ...(isScimPath(p) ? { headers: SCIM_HEADERS } : {}) });
  } catch (e) {
    if ((e as { status?: number }).status === 404) return;
    throw e;
  }
}
