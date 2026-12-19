import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { recordToRequest } from "@/lib/server/app-edit";
import { collectLifecycle } from "@/lib/server/lifecycle-collect";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

export type { AccountRow, LifecyclePayload } from "@/lib/server/lifecycle-collect";

/** GET /api/verify/lifecycle: account lifecycle per app, account compliance, campaigns. */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  try {
    const payload = await collectLifecycle(tenantId);
    if (!isSandboxTenantId(tenantId)) recordLiveEvidence(tenantId, "viewed", "lifecycle");
    return NextResponse.json(payload);
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_LIFECYCLE_ERROR", messageDescription: err.messageDescription ?? "Couldn't read applications." }, { status: err.status ?? 502 });
  }
}

interface PostBody {
  tenantId?: string;
  demoMode?: boolean;
  action?: "policy" | "sync" | "campaign";
  appId?: string;
  deprovisioning?: boolean;
  deprovAction?: "delete" | "suspend";
  gracePeriod?: number;
  matching?: { sourceId: string; targetName: string }[];
  campaignId?: string;
  overdueAction?: "rejectAll" | "approveAll" | "doNothing";
}

const bad = (m: string) => NextResponse.json({ messageId: "VS_LIFECYCLE_BAD_REQUEST", messageDescription: m }, { status: 400 });

/**
 * POST /api/verify/lifecycle: practice tenant only. Lifecycle changes create, suspend and
 * delete accounts in real target apps, so Verify Studio leaves live edits to the console.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as PostBody;
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      { messageId: "VS_LIFECYCLE_LIVE_READ_ONLY", messageDescription: "Live lifecycle settings are read-only here. Change them in Applications → app → Account lifecycle / Account sync, and Applications → Access certification." },
      { status: 403 },
    );
  }
  try {
    if (body.action === "sync") {
      if (!body.appId) return bad("Send appId.");
      await verifyApiRequest(tenantId, `/v1.0/applications/${encodeURIComponent(body.appId)}/reconciliation`, { method: "POST", body: JSON.stringify({ action: "start" }) });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "campaign") {
      if (!body.campaignId || !["rejectAll", "approveAll", "doNothing"].includes(String(body.overdueAction))) return bad("Send campaignId and overdueAction (rejectAll, approveAll or doNothing).");
      await verifyApiRequest(tenantId, `/v2.0/campaigns/${encodeURIComponent(body.campaignId)}`, { method: "PUT", body: JSON.stringify({ overdueAction: body.overdueAction }) });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "policy") {
      if (!body.appId) return bad("Send appId.");
      if (body.gracePeriod !== undefined && (!Number.isInteger(body.gracePeriod) || body.gracePeriod < 0 || body.gracePeriod > 365)) return bad("gracePeriod must be 0–365 days.");
      if (body.matching && (body.matching.length > 5 || body.matching.some((m) => !m.sourceId || !m.targetName))) return bad("matching: up to 5 pairs of sourceId and targetName.");
      const rec = (await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(body.appId)}`)).data;
      const req2 = recordToRequest(rec);
      const prov = (req2.provisioning ?? {}) as Json;
      const pol = { ...((prov.policies as Json | undefined) ?? {}) };
      if (typeof body.deprovisioning === "boolean") pol.deProvPolicy = body.deprovisioning ? "enabled" : "disabled";
      if (body.deprovAction) pol.deProvAction = body.deprovAction;
      if (body.gracePeriod !== undefined) pol.gracePeriod = body.gracePeriod;
      if (body.matching) pol.adoptionPolicy = { ...((pol.adoptionPolicy as Json | undefined) ?? {}), matchingAttributes: body.matching };
      req2.provisioning = { ...prov, policies: pol };
      await verifyApiRequest(tenantId, `/v1.0/applications/${encodeURIComponent(body.appId)}`, { method: "PUT", body: JSON.stringify(req2) });
      return NextResponse.json({ ok: true });
    }
    return bad("action must be policy, sync or campaign.");
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_LIFECYCLE_ERROR", messageDescription: err.messageDescription ?? "Couldn't save." }, { status: err.status ?? 502 });
  }
}
