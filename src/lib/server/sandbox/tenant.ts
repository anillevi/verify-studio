import type { TenantProfileStored } from "@/lib/types";
import { DEMO_TENANT_URL } from "@/lib/server/demo-crypto";

/**
 * The practice ("sandbox") tenant. It is addressed with the same tenantId the
 * UI already uses for Demo Mode, so every route can treat it like any other
 * tenant: verifyApiRequest() routes calls for it to the in-process fake
 * Verify API instead of the network.
 */
export const SANDBOX_TENANT_ID = "__demo__";

export function isSandboxTenantId(tenantId: string | null | undefined): boolean {
  return tenantId === SANDBOX_TENANT_ID;
}

/**
 * Resolve the effective tenant for a request. Demo Mode, or a request with no
 * tenant at all, always lands on the practice tenant — never on a live one.
 */
export function resolveTenantId(input: {
  tenantId?: string | null;
  demoMode?: string | boolean | null;
}): string {
  const demo = input.demoMode === true || input.demoMode === "true";
  if (demo || !input.tenantId) return SANDBOX_TENANT_ID;
  return input.tenantId;
}

export function resolveTenantIdFromSearch(searchParams: URLSearchParams): string {
  return resolveTenantId({
    tenantId: searchParams.get("tenantId"),
    demoMode: searchParams.get("demoMode"),
  });
}

export function getSandboxTenant(): TenantProfileStored {
  return {
    id: SANDBOX_TENANT_ID,
    label: "Practice Tenant",
    environment: "Dev",
    tenantUrl: DEMO_TENANT_URL,
    clientId: "practice-tenant-client",
    clientSecret: "",
    hasClientSecret: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    isDemo: true,
  };
}
