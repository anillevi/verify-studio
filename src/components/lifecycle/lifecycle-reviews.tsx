"use client";

/**
 * Lifecycle & Access Reviews: what Verify does to app accounts when people join and leave,
 * who owns each account, and whether access reviews can pass by default. Live tenants are
 * read-only; on the practice tenant you can change lifecycle settings, run account sync and
 * change a campaign's end action.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { LifecyclePayload } from "@/app/api/verify/lifecycle/route";
import { CAMPAIGN_TYPE_LABEL } from "@/lib/lifecycle/model";
import type { LeaverEvent } from "@/lib/lifecycle/leaver";
import { LeaverSimulator, LifecycleFindings } from "@/components/lifecycle/leaver-panel";
import { AppLifecycleCard, type LifecycleChange } from "@/components/lifecycle/app-lifecycle-card";

const END_ACTION: Record<string, string> = { doNothing: "Take no action", approveAll: "Approve all", rejectAll: "Reject all" };

export function LifecycleReviews() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const qs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const [data, setData] = useState<LifecyclePayload | null>(null);
  const [event, setEvent] = useState<LeaverEvent>("entitlement-removed");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await studioFetch(`/api/verify/lifecycle?${qs}`);
    const d = (await res.json().catch(() => ({}))) as LifecyclePayload & { messageDescription?: string };
    setLoading(false);
    if (!res.ok) return setError(d.messageDescription ?? "Couldn't read applications.");
    setData(d);
  }, [qs]);
  useEffect(() => void load(), [load]);

  const post = async (body: object, ok: string) => {
    setBusy(true);
    const res = await studioFetch("/api/verify/lifecycle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ demoMode: true, ...body }) });
    const d = (await res.json().catch(() => ({}))) as { messageDescription?: string };
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: ok } : { ok: false, text: d.messageDescription ?? "Couldn't save." });
    if (res.ok) await load();
  };

  const provisioned = data?.apps.filter((a) => a.provisioning) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <UserMinus className="h-4 w-4" aria-hidden /> Identity governance
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Lifecycle &amp; Access Reviews</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Single sign-on decides who can sign in. The account inside each app is the other half of access. See what happens to those accounts when people leave, and whether your access reviews can pass by default.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Reload
        </Button>
      </div>

      <GuidedCallout title="How to read this">
        Apps that provision get accounts created by Verify. Deprovisioning decides whether Verify also removes them, and account sync&apos;s adoption rule decides whose account is whose. Accounts with no owner follow nobody.
      </GuidedCallout>
      {!sandbox && (
        <p className="text-xs text-muted-foreground" data-testid="lc-live-note">
          Live tenant: read-only. Change settings in Applications → app → Account lifecycle / Account sync, and Applications → Access certification.
        </p>
      )}

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {data?.warnings.map((w) => <p key={w} className="text-xs text-amber-800 dark:text-amber-300">{w}</p>)}

      {data && (
        <>
          <LeaverSimulator apps={data.apps} event={event} setEvent={setEvent} />

          <section aria-labelledby="lc-review" className="space-y-2">
            <h2 id="lc-review" className="text-lg font-semibold">Review</h2>
            <LifecycleFindings findings={data.findings} />
          </section>

          <section aria-labelledby="lc-apps" className="space-y-3">
            <h2 id="lc-apps" className="text-lg font-semibold">Apps that provision accounts ({provisioned.length})</h2>
            {provisioned.length === 0 && <p className="text-sm text-muted-foreground">No app provisions accounts. Accounts in those apps are managed outside Verify.</p>}
            {provisioned.map((a) => (
              <AppLifecycleCard
                key={a.appId}
                app={a}
                editable={sandbox}
                busy={busy}
                onSave={(c: LifecycleChange) => void post({ action: "policy", appId: a.appId, ...c }, `Saved ${a.name} to the practice tenant.`)}
                onSync={() => void post({ action: "sync", appId: a.appId }, `Account sync finished for ${a.name}.`)}
              />
            ))}
          </section>

          <section aria-labelledby="lc-camps" className="space-y-2">
            <h2 id="lc-camps" className="text-lg font-semibold">Access certification campaigns</h2>
            {data.campaigns === null ? (
              <p className="text-sm text-muted-foreground" data-testid="lc-campaign-note">{data.campaignNote}</p>
            ) : data.campaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground">No campaigns.</p>
            ) : (
              <ul className="space-y-2" data-testid="lc-campaigns">
                {data.campaigns.map((c) => (
                  <li key={c.id} data-campaign={c.id} className="rounded-md border p-3 text-sm space-y-1">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {CAMPAIGN_TYPE_LABEL[c.type] ?? c.type}{c.priority ? ` · ${c.priority} priority` : ""}{c.durationDays ? ` · ${c.durationDays} days` : ""}{c.reviewerType ? ` · reviewer: ${c.reviewerType}` : ""}
                    </p>
                    <div className="flex items-center gap-2">
                      <label htmlFor={`lc-end-${c.id}`} className="text-xs">At the end, unreviewed access:</label>
                      {sandbox ? (
                        <select
                          id={`lc-end-${c.id}`}
                          data-testid="lc-end-action"
                          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                          value={c.overdueAction}
                          disabled={busy}
                          onChange={(e) => void post({ action: "campaign", campaignId: c.id, overdueAction: e.target.value }, `Saved "${c.name}".`)}
                        >
                          {Object.entries(END_ACTION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      ) : (
                        <span id={`lc-end-${c.id}`}>{END_ACTION[c.overdueAction] ?? c.overdueAction}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {msg && (
            <p role="status" data-testid="lc-msg" className={msg.ok ? "text-sm text-emerald-800 dark:text-emerald-300" : "text-sm text-red-700 dark:text-red-400"}>
              {msg.text}
            </p>
          )}
        </>
      )}
    </div>
  );
}
