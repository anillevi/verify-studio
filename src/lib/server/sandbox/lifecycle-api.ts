/**
 * Practice-tenant lifecycle API:
 * - GET /v1.0/applications/{id}/accounts[?accountStats=true]  (GetAccountListResponseBean)
 * - GET /v1.0/applications/{id}/reconciliation/status          (GetLastReconStatusResponseBean)
 * - POST /v1.0/applications/{id}/reconciliation {"action":"start"} (ReconciliationBean; 200 {reconciliationId})
 * - GET /v2.0/campaigns, GET/PUT /v2.0/campaigns/{id}          (CampaignConfiguration, documented fields only)
 * Disabling a user in Verify suspends their provisioned accounts (IBM: "Whenever a user is
 * disabled or enabled in Verify, Verify suspends or restores the account").
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { accountStats, type SandboxAccount } from "@/lib/server/sandbox/lifecycle";

type Json = Record<string, unknown>;
interface Res {
  status: number;
  data: unknown;
}
const fail = (status: number, messageId: string, messageDescription: string): Res => ({ status, data: { messageId, messageDescription } });

/** Attribute id → directory user field, for the adoption rule. */
const ATTR_FIELD: Record<string, (u: Json) => string | undefined> = {
  "attr-email": (u) => (Array.isArray(u.emails) ? String((u.emails[0] as Json)?.value ?? "") : (u.email as string | undefined)) || String(u.userName ?? ""),
  "attr-pref-username": (u) => String(u.userName ?? ""),
};

/** Re-run adoption the way IBM describes it, and apply the leaver rules. */
export function reconcile(s: SandboxState, appId: string): void {
  const app = s.apps.find((a) => a.id === appId);
  const list = s.lifecycle.accounts[appId];
  if (!app?.provisioning || !list) return;
  const pol = app.provisioning.policies;
  const pairs = pol.adoptionPolicy.matchingAttributes;
  const users = s.directory.users as unknown as Json[];
  const entitled = new Set([...(app.entitledUserIds ?? [])]);
  for (const g of app.entitledGroupIds ?? []) for (const u of users) if (((u.groups as Json[] | undefined) ?? []).some((x) => x.id === g || x.value === g)) entitled.add(String(u.id));
  for (const acct of list) {
    // "Any accounts that are provisioned to the target from Verify or manually adopted ... are not assigned to new owners."
    if (!acct.ownerId && pairs.length) {
      const owner = users.find((u) => pairs.some((p) => ATTR_FIELD[p.sourceId]?.(u)?.toLowerCase() === acct.userName.toLowerCase() && p.targetName));
      if (owner) acct.ownerId = String(owner.id);
    }
    if (!pairs.length && !acct.ownerId) {
      acct.finerStatus = "UNMATCHED";
      continue;
    }
    if (!acct.ownerId) {
      acct.finerStatus = "ORPHANED";
      continue;
    }
    const owner = users.find((u) => u.id === acct.ownerId);
    acct.finerStatus = "COMPLIANT";
    if (owner && owner.active === false && acct.status === "ACTIVE") acct.status = "SUSPENDED";
    if (pol.deProvPolicy === "enabled" && !entitled.has(acct.ownerId)) {
      acct.status = "SUSPENDED";
      acct.deletionTime = Date.now() + (pol.gracePeriod ?? 30) * 86_400_000;
    }
  }
  s.lifecycle.lastSync[appId] = new Date().toISOString();
  s.lifecycle.syncs += 1;
}

function accountView(s: SandboxState, a: SandboxAccount): Json {
  const u = (s.directory.users as unknown as Json[]).find((x) => x.id === a.ownerId);
  return {
    accountId: a.accountId,
    userName: a.userName,
    status: a.status,
    finerStatus: a.finerStatus,
    creationTime: a.creationTime,
    ...(a.deletionTime ? { deletionTime: a.deletionTime } : {}),
    ...(u ? { owner: { id: u.id, userName: u.userName, realm: "cloudIdentityRealm" } } : {}),
  };
}

/** Allowed values are IBM's (CampaignConfiguration). Reviewer types come from the tenant, so they aren't editable here. */
const CAMPAIGN_EDITABLE = ["overdueAction", "signOff", "priority"] as const;
const ALLOWED: Record<string, string[]> = {
  overdueAction: ["rejectAll", "approveAll", "doNothing"],
  signOff: ["auto", "manual", "eoc", "no_signoff"],
  priority: ["high", "medium", "low"],
};

export function handleLifecycle(s: SandboxState, method: string, seg: string[], q: URLSearchParams, body: unknown): Res | null {
  if (seg[0] === "v2.0" && seg[1] === "campaigns") {
    if (!seg[2] && method === "GET") return { status: 200, data: { totalCount: s.lifecycle.campaigns.length, campaigns: s.lifecycle.campaigns } };
    const c = s.lifecycle.campaigns.find((x) => x.id === seg[2]);
    if (!c) return fail(404, "CSIBP0404E", "The campaign was not found.");
    if (method === "GET") return { status: 200, data: c };
    if (method !== "PUT") return fail(405, "SANDBOX_METHOD_NOT_ALLOWED", `${method} isn't supported for campaigns in the practice tenant.`);
    const b = (body ?? {}) as Json;
    for (const k of CAMPAIGN_EDITABLE) {
      if (b[k] === undefined) continue;
      if (!ALLOWED[k].includes(String(b[k]))) return fail(400, "SANDBOX_INVALID_INPUT", `${k} must be one of ${ALLOWED[k].join(", ")}.`);
      c[k] = String(b[k]);
    }
    const ma = b.mitigationAction as Json | undefined;
    if (ma && (ma.type === "none" || ma.type === "reminder")) c.mitigationAction = { type: String(ma.type), reminderInterval: Number(ma.reminderInterval ?? 0) };
    return { status: 200, data: c };
  }
  if (!(seg[0] === "v1.0" && seg[1] === "applications" && seg[2])) return null;
  const app = s.apps.find((a) => a.id === seg[2]);
  if (seg[3] === "accounts" && method === "GET") {
    if (!app) return fail(404, "SANDBOX_NOT_FOUND", `Application '${seg[2]}' was not found.`);
    const list = s.lifecycle.accounts[app.id] ?? [];
    const search = q.get("search") ?? "";
    const m = /finerStatus=([A-Z_]+)/.exec(search);
    const shown = m ? list.filter((a) => a.finerStatus === m[1]) : list;
    return {
      status: 200,
      data: {
        totalCount: shown.length,
        count: shown.length,
        page: 1,
        limit: 50,
        templateId: app.templateId,
        accounts: shown.map((a) => accountView(s, a)),
        ...(q.get("accountStats") === "true" ? { complianceStats: accountStats(app.id, list) } : {}),
      },
    };
  }
  if (seg[3] === "reconciliation") {
    if (!app) return fail(404, "SANDBOX_NOT_FOUND", `Application '${seg[2]}' was not found.`);
    if (seg[4] === "status" && method === "GET") {
      const at = s.lifecycle.lastSync[app.id];
      return { status: 200, data: at ? { applicationId: app.id, reconStatus: "COMPLETED", reconEndTime: at, reconOpType: "FULL" } : { reconStatus: "" } };
    }
    if (!seg[4] && method === "POST") {
      const action = String(((body ?? {}) as Json).action ?? "");
      if (action !== "start" && action !== "stop") return fail(400, "SANDBOX_INVALID_INPUT", "action must be start or stop.");
      if (!app.provisioning) return fail(400, "SANDBOX_INVALID_INPUT", "Account sync needs provisioning enabled on the Account lifecycle tab.");
      if (action === "start") reconcile(s, app.id);
      return { status: 200, data: { reconciliationId: `recon-${app.id}-${s.lifecycle.syncs + 1}` } };
    }
  }
  return null;
}
