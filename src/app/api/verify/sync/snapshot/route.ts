import { NextResponse } from "next/server";
import { resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { captureSnapshot, fingerprint } from "@/lib/server/sync/capture";
import { NOT_FOUND, tenantMeta } from "@/lib/server/sync/tenant-meta";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";

export const dynamic = "force-dynamic";

/**
 * GET /api/verify/sync/snapshot?tenantId= — read-only capture (GETs only, so
 * allowed in Safe Mode). Returns the snapshot file content and its fingerprint.
 * Ids for apply are kept on the server and never returned.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const meta = await tenantMeta(tenantId);
  if (!meta) return NextResponse.json(NOT_FOUND, { status: 404 });
  const { snapshot } = await captureSnapshot(tenantId, meta);
  if (isSandboxTenantId(tenantId)) getSandboxState().sync.exports += 1;
  return NextResponse.json({ snapshot, fingerprint: fingerprint(snapshot) });
}
