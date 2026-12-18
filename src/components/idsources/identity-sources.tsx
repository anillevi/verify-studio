"use client";

/**
 * Sign-in & Identity Sources: every identity source, the sign-in pages they produce for end
 * users and administrators, and a review. Live tenants are read-only; the practice tenant
 * lets you change enabled and the show / JIT / linking flags. Secret values never reach the
 * browser: the API returns only whether each one is masked.
 */
import { useCallback, useEffect, useState } from "react";
import { DoorOpen, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { IdentitySourcesPayload } from "@/app/api/verify/identity-sources/route";
import type { IdentitySourceView } from "@/lib/idsources/model";
import { SignInPreview, SourceFindings } from "@/components/idsources/signin-preview";

const FLAGS: { key: string; label: string; get: (s: IdentitySourceView) => boolean | undefined }[] = [
  { key: "show_end_user", label: "Show to users", get: (s) => s.showEndUser },
  { key: "show_admin_user", label: "Show to administrators", get: (s) => s.showAdminUser },
  { key: "jitEnabled", label: "JIT provisioning", get: (s) => s.jit },
  { key: "identityLinkingEnabled", label: "Identity linking", get: (s) => s.linking },
];
const yes = (v: boolean | undefined) => (v === undefined ? "–" : v ? "on" : "off");

export function IdentitySources() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const qs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const [data, setData] = useState<IdentitySourcesPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await studioFetch(`/api/verify/identity-sources?${qs}`);
    const d = (await res.json().catch(() => ({}))) as IdentitySourcesPayload & { messageDescription?: string };
    setLoading(false);
    if (!res.ok) return setError(d.messageDescription ?? "Couldn't read identity sources.");
    setData(d);
  }, [qs]);
  useEffect(() => void load(), [load]);

  const save = async (s: IdentitySourceView, change: { enabled?: boolean; flags?: Record<string, boolean> }) => {
    setBusy(true);
    const res = await studioFetch("/api/verify/identity-sources", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demoMode: true, sourceId: s.id, ...change }),
    });
    const d = (await res.json().catch(() => ({}))) as { messageDescription?: string };
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: `Saved ${s.name} to the practice tenant.` } : { ok: false, text: d.messageDescription ?? "Couldn't save." });
    if (res.ok) await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <DoorOpen className="h-4 w-4" aria-hidden /> Authentication
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Sign-in &amp; Identity Sources</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Each enabled identity source is a door on your sign-in page. See which doors users and administrators get, and what happens when a stranger walks through one.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Reload
        </Button>
      </div>

      <GuidedCallout title="How to read this">
        A source shows on a sign-in page when it is enabled and its &quot;show&quot; flag is on. Social sources never appear for administrators, and IBMid is for administrators only.
        Hiding a source from the sign-in page doesn&apos;t disable it: apps can still select it.
      </GuidedCallout>
      {!sandbox && (
        <p className="text-xs text-muted-foreground" data-testid="ids-live-note">
          Live tenant: read-only. Change sources in Authentication → Identity providers and Security → Sign-in options.
        </p>
      )}

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {data?.warnings.map((w) => (
        <p key={w} className="text-xs text-amber-800 dark:text-amber-300">{w}</p>
      ))}

      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <SignInPreview view={data.user} />
            <SignInPreview view={data.admin} />
          </div>

          <section aria-labelledby="ids-review" className="space-y-2">
            <h2 id="ids-review" className="text-lg font-semibold">Review</h2>
            <SourceFindings findings={data.findings} />
          </section>

          <section aria-labelledby="ids-list" className="space-y-2">
            <h2 id="ids-list" className="text-lg font-semibold">Identity sources ({data.sources.length})</h2>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Identity sources table">
              <table className="w-full text-sm" data-testid="ids-table">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">Realm</th>
                    <th className="py-2 pr-3">Enabled</th>
                    {FLAGS.map((f) => (
                      <th key={f.key} className="py-2 pr-3">{f.label}</th>
                    ))}
                    <th className="py-2 pr-3">Secrets</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((s) => (
                    <tr key={s.id} data-source={s.id} className="border-t align-top">
                      <td className="py-2 pr-3">
                        <span className="font-medium">{s.name}</span>
                        <span className="block text-xs text-muted-foreground">{s.typeName} · {s.category}{s.status === "unconfigured" ? " · unconfigured" : ""}</span>
                      </td>
                      <td className="py-2 pr-3 text-xs">{s.realm ?? "–"}</td>
                      <td className="py-2 pr-3">
                        {sandbox ? (
                          <input
                            type="checkbox"
                            aria-label={`Enabled: ${s.name}`}
                            checked={s.enabled}
                            disabled={busy}
                            onChange={(e) => void save(s, { enabled: e.target.checked })}
                          />
                        ) : (
                          yes(s.enabled)
                        )}
                      </td>
                      {FLAGS.map((f) => (
                        <td key={f.key} className="py-2 pr-3">
                          {sandbox && f.get(s) !== undefined ? (
                            <input
                              type="checkbox"
                              aria-label={`${f.label}: ${s.name}`}
                              checked={f.get(s) === true}
                              disabled={busy}
                              onChange={(e) => void save(s, { flags: { [f.key]: e.target.checked } })}
                            />
                          ) : (
                            yes(f.get(s))
                          )}
                        </td>
                      ))}
                      <td className="py-2 pr-3 text-xs">
                        {s.secrets.length === 0
                          ? "–"
                          : s.secrets.map((x) => (
                              <span key={x.key} className="block">
                                {x.key}: {x.empty ? "empty" : x.masked ? "masked" : "readable by API"}
                              </span>
                            ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              First-factor policy: {data.firstFactorPolicies === null ? "couldn't read" : data.firstFactorPolicies.length ? data.firstFactorPolicies.join(", ") : "none configured"}. Values of secrets are never sent to this page.
            </p>
            {msg && (
              <p role="status" data-testid="ids-msg" className={msg.ok ? "text-sm text-emerald-800 dark:text-emerald-300" : "text-sm text-red-700 dark:text-red-400"}>
                {msg.text}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
