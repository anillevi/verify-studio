"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleSlash, ExternalLink, Loader2, ShieldAlert, Wrench, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { ReadinessPayload } from "@/app/api/verify/protocol-lab/readiness/route";
import type { CheckItem } from "@/lib/oauth/readiness";
import { cn } from "@/lib/utils";
import { ModernAuthExplainers } from "@/components/passkey/modern-auth-explainers";

type App = ReadinessPayload["apps"][number];

/** Which hardening change fixes which checklist item. */
const FIXES: Record<string, { key: string; value: unknown; label: string }> = {
  endpoint: { key: "oidcv3", value: true, label: "Use the /oauth2 endpoint (oidcv3)" },
  "no-implicit": { key: "disableImplicit", value: true, label: "Turn off the implicit grant" },
  "no-ropc": { key: "disableRopc", value: true, label: "Turn off the password (ROPC) grant" },
  pkce: { key: "requirePkce", value: true, label: "Require PKCE" },
  par: { key: "requirePushAuthorize", value: true, label: "Accept only pushed authorization requests" },
  bound: { key: "dpopBoundAccessTokens", value: true, label: "Issue DPoP-bound access tokens" },
  "client-auth": { key: "clientAuthMethod", value: "private_key_jwt", label: "Client auth: private_key_jwt" },
  lifetime: { key: "accessTokenExpiry", value: 3600, label: "Access tokens: 3600 s" },
};

function Cell({ v }: { v: boolean | null }) {
  if (v === null) return <span className="text-muted-foreground">unreadable</span>;
  return v ? (
    <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
      <CheckCircle2 className="h-4 w-4" aria-hidden /> Yes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <CircleSlash className="h-4 w-4" aria-hidden /> No
    </span>
  );
}

export function ProtocolReadiness() {
  const { activeTenant, demoMode, safeMode, setSafeModeUnlockDialogOpen } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const qs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const tenantBody = useMemo(() => (sandbox ? { demoMode: true } : { tenantId: activeTenant!.id }), [sandbox, activeTenant]);
  const [data, setData] = useState<ReadinessPayload | null>(null);
  const [appId, setAppId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await studioFetch(`/api/verify/protocol-lab/readiness?${qs}`);
    const d = (await res.json().catch(() => ({}))) as ReadinessPayload & { messageDescription?: string };
    if (!res.ok) return setError(d.messageDescription ?? "Couldn't read the tenant.");
    setData(d);
    setAppId((cur) => (d.apps.some((a) => a.id === cur) ? cur : d.apps[0]?.id ?? ""));
  }, [qs]);

  useEffect(() => {
    void load();
  }, [load]);

  const app = data?.apps.find((a) => a.id === appId);
  return (
    <section aria-labelledby="pr-h" className="space-y-4" data-testid="pr-readiness">
      <div>
        <h2 id="pr-h" className="text-lg font-semibold flex items-center gap-1.5">
          Tenant readiness: two endpoints <ConceptPopover term="verify_oauth_endpoints" />
        </h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Read from both public discovery documents. Features are offered per endpoint, then turned on per app.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {data && (
        <>
          {data.warnings.map((w) => (
            <p key={w} className="text-xs text-amber-800 dark:text-amber-300">{w}</p>
          ))}
          <div tabIndex={0} role="region" aria-label="Features by endpoint" className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="pr-features">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="font-normal py-1">Feature</th>
                  <th className="font-normal">/oauth2</th>
                  <th className="font-normal">/oidc/endpoint/default</th>
                  <th className="font-normal">Why it matters</th>
                </tr>
              </thead>
              <tbody>
                {data.features.map((f) => (
                  <tr key={f.id} className="border-t align-top" data-feature={f.id}>
                    <td className="py-1.5 pr-2">
                      <div className="font-medium">{f.name}</div>
                      <a href={f.spec.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary inline-flex items-center gap-0.5">
                        {f.spec.label} <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    </td>
                    <td className="pr-2"><Cell v={f.oauth2} /></td>
                    <td className="pr-2"><Cell v={f.legacy} /></td>
                    <td className="text-xs text-muted-foreground">
                      {f.why} {f.detail && <span className="block text-foreground/80">{f.detail}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ModernAuthExplainers rar={data.features.find((f) => f.id === "rar")} />
          <AppChecklist apps={data.apps} app={app} appId={appId} setAppId={setAppId} sandbox={sandbox} safeMode={safeMode} tenantBody={tenantBody} onSaved={load} onLocked={() => setSafeModeUnlockDialogOpen(true)} />
        </>
      )}
    </section>
  );
}

function AppChecklist(props: {
  apps: App[];
  app?: App;
  appId: string;
  setAppId: (id: string) => void;
  sandbox: boolean;
  safeMode: boolean;
  tenantBody: Record<string, unknown>;
  onSaved: () => Promise<void>;
  onLocked: () => void;
}) {
  const { apps, app, sandbox, safeMode } = props;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setPicked(new Set());
    setMsg(null);
  }, [props.appId]);
  if (!apps.length) return <p className="text-sm text-muted-foreground">No OpenID Connect apps to check.</p>;
  const failing = app?.checklist.filter((c) => c.status === "fail" && FIXES[c.id]) ?? [];
  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const apply = async () => {
    if (!app) return;
    if (!sandbox && safeMode) return props.onLocked();
    setBusy(true);
    setMsg(null);
    try {
      const changes = Object.fromEntries([...picked].map((id) => [FIXES[id].key, FIXES[id].value]));
      const res = await studioFetch(`/api/verify/applications/${encodeURIComponent(app.id)}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...props.tenantBody, edit: { kind: "hardening", changes } }),
      });
      const d = (await res.json().catch(() => ({}))) as { messageId?: string; messageDescription?: string };
      if (!res.ok) {
        if (d.messageId === "SAFE_MODE_READ_ONLY") props.onLocked();
        setMsg({ ok: false, text: d.messageDescription ?? "The change failed." });
        return;
      }
      setMsg({ ok: true, text: `Applied ${picked.size} change${picked.size === 1 ? "" : "s"} with PUT /v1.0/applications/${app.id}. Tell the app's developers: the client must now send what you required.` });
      setPicked(new Set());
      await props.onSaved();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <h3 className="font-semibold flex items-center gap-1.5">
        FAPI 2.0 checklist for one app <ConceptPopover term="fapi2_profile" />
      </h3>
      <label className="flex flex-col gap-1 text-sm max-w-md">
        <span className="text-xs text-muted-foreground">Application (lowest score first)</span>
        <select className="rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={props.appId} onChange={(e) => props.setAppId(e.target.value)} data-testid="pr-app">
          {apps.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {a.score.passed}/{a.score.total}
            </option>
          ))}
        </select>
      </label>
      {app && (
        <ul className="grid md:grid-cols-2 gap-2" data-testid="pr-checklist">
          {app.checklist.map((c) => <CheckRow key={c.id} c={c} picked={picked.has(c.id)} onToggle={FIXES[c.id] && c.status === "fail" ? () => toggle(c.id) : undefined} />)}
        </ul>
      )}
      {failing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setPicked(new Set(failing.map((f) => f.id)))}>Select all fixes</Button>
          <Button size="sm" onClick={() => void apply()} disabled={busy || picked.size === 0} className="bg-emerald-700 hover:bg-emerald-800 text-white" data-testid="pr-apply">
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Wrench className="h-4 w-4 mr-1" />}
            {!sandbox && safeMode ? "Unlock to apply" : `Apply ${picked.size} selected`}
          </Button>
          {!sandbox && (
            <span className="text-xs text-amber-800 dark:text-amber-300 inline-flex items-center gap-1">
              <ShieldAlert className="h-4 w-4" aria-hidden /> Live app: clients that don&apos;t send PKCE, PAR or DPoP will stop working.
            </span>
          )}
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("text-sm", msg.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-400")} data-testid="pr-msg">
          {msg.text}
        </p>
      )}
    </div>
  );
}

function CheckRow({ c, picked, onToggle }: { c: CheckItem; picked: boolean; onToggle?: () => void }) {
  const fix = FIXES[c.id];
  return (
    <li className="rounded-md border p-2 text-sm" data-check={c.id} data-status={c.status}>
      <div className="flex items-center gap-1.5 font-medium">
        {c.status === "pass" ? <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden /> : c.status === "fail" ? <XCircle className="h-4 w-4 text-red-700" aria-hidden /> : <CircleSlash className="h-4 w-4 text-muted-foreground" aria-hidden />}
        {c.label}
        <span className="sr-only">: {c.status === "na" ? "doesn't apply" : c.status}</span>
      </div>
      <p className="text-xs text-muted-foreground mt-0.5">{c.why}</p>
      {c.status === "fail" && <p className="text-xs mt-0.5"><span className="font-medium">Fix:</span> {c.fix} <code className="text-[11px]">{c.field}</code></p>}
      {onToggle && fix && (
        <label className="mt-1 flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={picked} onChange={onToggle} data-fix={c.id} /> {fix.label}
        </label>
      )}
    </li>
  );
}
