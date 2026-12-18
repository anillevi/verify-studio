import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { recordToRequest } from "@/lib/server/app-edit";
import { toCampaignView, toLifecycleView, type CampaignView, type LifecycleView } from "@/lib/lifecycle/model";
import { reviewLifecycle, type LifecycleFinding } from "@/lib/lifecycle/leaver";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;
type Err = { status?: number; messageId?: string; messageDescription?: string };

export interface AccountRow {
  accountId: string;
  userName: string;
  status: string;
  finerStatus: string;
  owner?: string;
}

export interface LifecyclePayload {
  sandbox: boolean;
  apps: (LifecycleView & { accounts?: AccountRow[]; lastSync?: string })[];
  /** null when the tenant doesn't answer the certification API (not subscribed, or no entitlement). */
  campaigns: CampaignView[] | null;
  campaignNote?: string;
  findings: LifecycleFinding[];
  warnings: string[];
}

const ADMIN = { headers: { "x-admin-invocation": "true" } };

/**
 * GET /api/verify/lifecycle: account lifecycle per app, account compliance, campaigns.
 * GET /v1.0/applications/{id} (manageAppAccessAdmin), /accounts?accountStats=true
 * (manageAppAccessAdmin, manageappaccessowner or readappconfig), /reconciliation/status,
 * GET /v2.0/campaigns (manageAccessCertification). All reads.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const warnings: string[] = [];
  try {
    const list = await verifyApiRequest<Json>(tenantId, "/v1.0/applications");
    const summaries = (((list.data._embedded as Json | undefined)?.applications as Json[]) ?? []).slice(0, 50);
    const apps: LifecyclePayload["apps"] = [];
    for (const s of summaries) {
      const id = String(((s._links as Json | undefined)?.self as Json | undefined)?.href ?? s._id ?? "").split("/").pop() ?? "";
      let rec: Json;
      try {
        rec = (await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}`)).data;
      } catch (e) {
        warnings.push(`Couldn't read ${String(s.name ?? id)} (${(e as Err).status ?? "error"}). Reading lifecycle needs manageAppAccessAdmin.`);
        continue;
      }
      const v = toLifecycleView({ ...rec, _id: rec._id ?? id });
      let stats: Json | undefined;
      let accounts: AccountRow[] | undefined;
      let lastSync: string | undefined;
      if (v.provisioning) {
        try {
          const a = (await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}/accounts?accountStats=true`)).data;
          stats = a.complianceStats as Json | undefined;
          accounts = ((a.accounts as Json[]) ?? []).slice(0, 50).map((x) => ({
            accountId: String(x.accountId ?? ""),
            userName: String(x.userName ?? ""),
            status: String(x.status ?? ""),
            finerStatus: String(x.finerStatus ?? ""),
            owner: (x.owner as Json | undefined)?.userName ? String((x.owner as Json).userName) : undefined,
          }));
          const r = (await verifyApiRequest<Json>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}/reconciliation/status`)).data;
          lastSync = r.reconEndTime ? String(r.reconEndTime) : undefined;
        } catch {
          warnings.push(`Couldn't read accounts for ${v.name}.`);
        }
      }
      apps.push({ ...toLifecycleView({ ...rec, _id: rec._id ?? id }, stats), accounts, lastSync });
    }
    let campaigns: CampaignView[] | null = null;
    let campaignNote: string | undefined;
    try {
      const c = (await verifyApiRequest<Json>(tenantId, "/v2.0/campaigns", ADMIN)).data;
      const arr = (Array.isArray(c) ? c : ((c.campaigns ?? c.resources ?? c.items) as Json[] | undefined)) as Json[] | undefined;
      if (Array.isArray(arr)) campaigns = arr.map(toCampaignView);
      else campaignNote = "The certification API didn't return a campaign list (this tenant may not have Identity Governance, or the API client lacks manageAccessCertification).";
    } catch (e) {
      campaignNote = `Couldn't read campaigns (${(e as Err).status ?? "error"}). Needs manageAccessCertification.`;
    }
    const payload: LifecyclePayload = { sandbox: isSandboxTenantId(tenantId), apps, campaigns, campaignNote, findings: reviewLifecycle(apps, campaigns), warnings };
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
