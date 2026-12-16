import { NextResponse } from "next/server";
import { listAudit } from "@/lib/server/helpdesk-audit";
import { resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";

export const dynamic = "force-dynamic";

/** GET /api/verify/mfa/audit?tenantId=… — the server-side helpdesk log, newest first. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  return NextResponse.json({ entries: listAudit(tenantId).slice(0, 100) });
}
