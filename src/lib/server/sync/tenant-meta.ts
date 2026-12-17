import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { getSandboxTenant, isSandboxTenantId } from "@/lib/server/sandbox/tenant";

/** Label, environment and URL of a tenant (no secrets). Null when unknown. */
export async function tenantMeta(tenantId: string): Promise<{ label: string; environment: string; tenantUrl: string } | null> {
  const t = isSandboxTenantId(tenantId) ? getSandboxTenant() : await getTenantWithSecret(tenantId);
  return t ? { label: t.label, environment: t.environment, tenantUrl: t.tenantUrl } : null;
}

export const NOT_FOUND = { messageId: "TENANT_NOT_FOUND", messageDescription: "Selected tenant was not found." };
