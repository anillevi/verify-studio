import { NextResponse } from "next/server";
import { isSafeModeBlocked, safeModeBlockedPayload } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { applyPromotion, recordSyncAudit } from "@/lib/server/sync/promote";
import { NOT_FOUND, tenantMeta } from "@/lib/server/sync/tenant-meta";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  planId?: string;
  stepIds?: string[];
  acceptWeaker?: string[];
  /** The target tenant's label, typed by the user. */
  typedTarget?: string;
}

/**
 * POST /api/verify/sync/apply — runs selected steps of a plan. Safe Mode is
 * enforced for live tenants, the target's label must be typed, the plan must
 * be fresh (see promote.ts), and every attempt is audited.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  const meta = await tenantMeta(tenantId);
  if (!meta) return NextResponse.json(NOT_FOUND, { status: 404 });
  if (isSafeModeBlocked(tenantId, isSandboxTenantId(tenantId))) {
    recordSyncAudit({ tenantId, phase: "refused", detail: "Safe Mode" });
    return NextResponse.json(safeModeBlockedPayload(), { status: 403, headers: { "x-verify-upstream": "sync apply [BLOCKED: SAFE MODE]" } });
  }
  if ((body.typedTarget ?? "").trim() !== meta.label) {
    recordSyncAudit({ tenantId, phase: "refused", detail: "Target name not typed" });
    return NextResponse.json(
      { messageId: "VS_SYNC_CONFIRM_TARGET", messageDescription: `Type the target tenant's name (${meta.label}) to confirm.` },
      { status: 400 }
    );
  }
  const out = await applyPromotion(tenantId, meta, {
    planId: String(body.planId ?? ""),
    stepIds: Array.isArray(body.stepIds) ? body.stepIds.map(String) : [],
    acceptWeaker: Array.isArray(body.acceptWeaker) ? body.acceptWeaker.map(String) : [],
  });
  if (out.ok) return NextResponse.json({ ok: true, results: out.results });
  return NextResponse.json({ messageId: out.messageId, messageDescription: out.message, results: out.results ?? [] }, { status: out.status });
}
