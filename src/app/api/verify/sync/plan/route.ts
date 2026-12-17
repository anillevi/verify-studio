import { NextResponse } from "next/server";
import { resolveTenantId } from "@/lib/server/sandbox/tenant";
import { planPromotion } from "@/lib/server/sync/promote";
import { NOT_FOUND, tenantMeta } from "@/lib/server/sync/tenant-meta";
import { parseSnapshot } from "@/lib/sync/types";
import type { EnvMapping } from "@/lib/sync/canonical";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  source?: unknown;
  mappings?: EnvMapping[];
}

/**
 * POST /api/verify/sync/plan — dry run. Reads the target (GETs only), diffs the
 * uploaded source snapshot against it and returns the plan. Nothing is written,
 * so it works in Safe Mode.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  const meta = await tenantMeta(tenantId);
  if (!meta) return NextResponse.json(NOT_FOUND, { status: 404 });
  const parsed = parseSnapshot(body.source);
  if (!parsed.snapshot) {
    return NextResponse.json({ messageId: "VS_SYNC_BAD_SNAPSHOT", messageDescription: `Not a Verify Studio snapshot file: ${parsed.error}` }, { status: 400 });
  }
  const mappings = (Array.isArray(body.mappings) ? body.mappings : [])
    .filter((m) => m && typeof m.from === "string" && typeof m.to === "string" && m.from.trim())
    .slice(0, 20)
    .map((m) => ({ from: m.from.trim(), to: m.to.trim() }));
  const result = await planPromotion(tenantId, parsed.snapshot, meta, mappings);
  return NextResponse.json({ planId: result.planId, plan: result.plan, diff: result.diff });
}
