import { NextResponse } from "next/server";
import { resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { listSyncAudit } from "@/lib/server/sync/promote";

export const dynamic = "force-dynamic";

/** GET /api/verify/sync/audit?tenantId= — promotion audit, newest first. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  return NextResponse.json({ entries: listSyncAudit(tenantId).slice(0, 100) });
}
