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
};

export function teardownKinds(): string[] {
  return Object.keys(DELETE_PATHS);
}

export async function teardownResource(tenantId: string, r: SeededResource): Promise<void> {
  const path = DELETE_PATHS[r.kind];
  if (!path) throw new Error(`No cleanup for resource kind '${r.kind}'.`);
  if (!r.name.startsWith("vs-learn-") && !r.learnerCreated) throw new Error(`Refusing to delete '${r.name}': not created by a lab.`);
  try {
    await verifyApiRequest(tenantId, path(r.id), { method: "DELETE" });
  } catch (e) {
    if ((e as { status?: number }).status === 404) return;
    throw e;
  }
}
