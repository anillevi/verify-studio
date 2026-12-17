import { NextResponse } from "next/server";
import { buildVerifyProxyResponseHeaders } from "@/lib/server/verify-client";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { getSandboxTenant, isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { collectPostureInput } from "@/lib/server/posture-collect";
import { listHistory, recordScan } from "@/lib/server/posture-history";
import { runPosture } from "@/lib/posture/engine";

export const dynamic = "force-dynamic";

/**
 * GET /api/verify/posture/scan — read-only posture scan (GETs only; allowed in
 * Safe Mode). Records a summary in history and returns the diff to the last scan.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const sandbox = isSandboxTenantId(tenantId);
  const tenant = sandbox ? getSandboxTenant() : await getTenantWithSecret(tenantId);
  if (!tenant) {
    return NextResponse.json({ messageId: "TENANT_NOT_FOUND", messageDescription: "Selected tenant was not found." }, { status: 404 });
  }

  const { input, headers } = await collectPostureInput(tenantId);
  const report = runPosture({
    ...input,
    tenantLabel: `${tenant.label} (${tenant.environment})`,
    tenantUrl: tenant.tenantUrl,
    environment: tenant.environment,
    isDemo: sandbox,
  });
  const diff = recordScan(tenantId, sandbox, report);
  const history = listHistory(tenantId, sandbox).map((h) => ({ scannedAt: h.scannedAt, score: h.score, grade: h.grade }));

  return NextResponse.json(
    { report, diff, history },
    { headers: buildVerifyProxyResponseHeaders("GET /v1.0/applications + /v1.0/apiclients + /v5.0/policyvault/accesspolicy + /v1.0/events", headers) }
  );
}
