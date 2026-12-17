import { NextResponse } from "next/server";
import { resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { recentThemeAudit } from "@/lib/server/themes";

export const dynamic = "force-dynamic";

/** GET /api/verify/themes/audit — this tenant's recent theme saves and refusals. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  return NextResponse.json({ audit: recentThemeAudit(tenantId) });
}
