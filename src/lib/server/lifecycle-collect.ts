/** Read-only lifecycle collection, shared by /api/verify/lifecycle and the Posture Auditor. */
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";
import { toCampaignView, toLifecycleView, type CampaignView, type LifecycleView } from "@/lib/lifecycle/model";
import { reviewLifecycle, type LifecycleFinding } from "@/lib/lifecycle/leaver";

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
 * GET /v1.0/applications/{id} (manageAppAccessAdmin), /accounts?accountStats=true
 * (manageAppAccessAdmin, manageappaccessowner or readappconfig), /reconciliation/status,
 * GET /v2.0/campaigns (manageAccessCertification). All reads. Throws when the app list can't be read.
 */
export async function collectLifecycle(tenantId: string): Promise<LifecyclePayload> {
const warnings: string[] = [];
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
  return { sandbox: isSandboxTenantId(tenantId), apps, campaigns, campaignNote, findings: reviewLifecycle(apps, campaigns), warnings };
}
