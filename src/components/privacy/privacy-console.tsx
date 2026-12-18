"use client";

/**
 * Data Privacy & Consent: purposes, the privacy policy in check order, consent counts and a data
 * usage approval simulator. Live tenants are read-only; consent records stay on the server and
 * only counts are shown.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { PrivacyPayload } from "@/app/api/verify/privacy/route";
import { PURPOSE_STATE } from "@/lib/privacy/model";
import type { PrivacyFinding } from "@/lib/privacy/review";
import { DuaSimulator } from "@/components/privacy/dua-simulator";
import { PolicyOrder } from "@/components/privacy/policy-order";

const SEV: Record<PrivacyFinding["severity"], string> = {
  high: "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200",
  medium: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  low: "border-slate-300 bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-200",
  info: "border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
};

export function PrivacyConsole() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const qs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const [data, setData] = useState<PrivacyPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await studioFetch(`/api/verify/privacy?${qs}`);
    const d = (await res.json().catch(() => ({}))) as PrivacyPayload & { messageDescription?: string };
    setLoading(false);
    if (!res.ok) return setError(d.messageDescription ?? "Couldn't read data privacy settings.");
    setData(d);
  }, [qs]);
  useEffect(() => void load(), [load]);

  const put = async (body: object, ok: string) => {
    setBusy(true);
    const res = await studioFetch("/api/verify/privacy", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ demoMode: true, ...body }) });
    const d = (await res.json().catch(() => ({}))) as { messageDescription?: string };
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: ok } : { ok: false, text: d.messageDescription ?? "Couldn't save." });
    if (res.ok) await load();
  };

  const names = new Map(data?.purposes.map((p) => [p.id, p.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Data privacy
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Data Privacy &amp; Consent</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Apps ask Verify: may I use this attribute for this purpose? See how purposes, the ordered privacy policy and each rule&apos;s decision produce the answer, and simulate it for any user.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Reload
        </Button>
      </div>

      <GuidedCallout title="How to read this">
        Rules are checked from the top. A rule with no conditions always triggers, so it belongs last. Explicit consent needs a yes from the user; implicit consent approves unless they said no; Allow and Deny ignore the user entirely.
      </GuidedCallout>
      {!sandbox && (
        <p className="text-xs text-muted-foreground" data-testid="priv-live-note">
          Live tenant: read-only. Change settings in Data privacy &amp; consent. Consent records stay on the server; only counts are shown.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {data?.warnings.map((w) => <p key={w} className="text-xs text-amber-800 dark:text-amber-300">{w}</p>)}

      {data && (
        <>
          <section aria-labelledby="priv-review" className="space-y-2">
            <h2 id="priv-review" className="text-lg font-semibold">Review</h2>
            {data.findings.length === 0 ? (
              <p className="text-sm text-emerald-800 dark:text-emerald-300" data-testid="priv-findings">No findings.</p>
            ) : (
              <ul className="space-y-2" data-testid="priv-findings">
                {data.findings.map((f, i) => (
                  <li key={`${f.id}-${f.ruleId ?? i}`} data-finding={f.id} className={`rounded-md border p-3 text-sm ${SEV[f.severity]}`}>
                    <p className="font-medium flex items-center gap-2">
                      <span className="inline-flex items-center gap-1"><ShieldAlert className="h-4 w-4" aria-hidden /><span className="uppercase text-[11px] tracking-wide">{f.severity}</span></span>
                      {f.title}
                    </p>
                    <p className="mt-1">{f.detail}</p>
                    <p className="mt-1 text-xs">Fix: {f.fix}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.purposes.length > 0 && <DuaSimulator purposes={data.purposes} rules={data.rules} ruleList={data.ruleList} />}

          <PolicyOrder
            rules={data.rules}
            ruleList={data.ruleList}
            editable={sandbox}
            busy={busy}
            onOrder={(ruleList) => void put({ action: "order", ruleList }, "Saved the policy order to the practice tenant.")}
            onRule={(ruleId, change) => void put({ action: "rule", ruleId, ...change }, "Saved the rule to the practice tenant.")}
          />
          {msg && <p role="status" data-testid="priv-msg" className={msg.ok ? "text-sm text-emerald-800 dark:text-emerald-300" : "text-sm text-red-700 dark:text-red-400"}>{msg.text}</p>}

          <section aria-labelledby="priv-purposes" className="space-y-2">
            <h2 id="priv-purposes" className="text-lg font-semibold">Purposes ({data.purposes.length})</h2>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Purposes">
              <table className="w-full text-sm" data-testid="priv-purposes">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr><th className="py-1 pr-3">Purpose</th><th className="py-1 pr-3">Status</th><th className="py-1 pr-3">Attributes</th><th className="py-1 pr-3">Consent valid</th><th className="py-1 pr-3">New version</th></tr>
                </thead>
                <tbody>
                  {data.purposes.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="py-1 pr-3">{p.name}{p.category === "eula" && <span className="text-xs text-muted-foreground"> (EULA)</span>}</td>
                      <td className="py-1 pr-3">{PURPOSE_STATE[p.state] ?? p.state}{p.activeVersion ? ` v${p.activeVersion}` : ""}</td>
                      <td className="py-1 pr-3">{p.attributes.map((a) => a.id + (a.mandatory ? " (required)" : "")).join(", ") || "–"}</td>
                      <td className="py-1 pr-3">{p.defaultConsentDuration !== undefined ? `${p.defaultConsentDuration} days` : "–"}</td>
                      <td className="py-1 pr-3">{p.previousConsentApply ? "Old consent still applies" : "Users re-consent"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="priv-consents" className="space-y-2">
            <h2 id="priv-consents" className="text-lg font-semibold">User consents ({data.consentTotal})</h2>
            <ul className="text-sm space-y-1" data-testid="priv-consents">
              {data.consentSummary.map((c) => (
                <li key={c.purposeId}>
                  <span className="font-medium">{names.get(c.purposeId) ?? "Another purpose or EULA"}</span>: {Object.entries(c.byState).map(([k, v]) => `${v} ${k}`).join(", ")}{c.expired ? `, ${c.expired} expired` : ""}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
