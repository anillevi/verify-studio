"use client";

/** One provisioning app: lifecycle settings, accounts, and (practice tenant) edits. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { LifecyclePayload } from "@/app/api/verify/lifecycle/route";

type App = LifecyclePayload["apps"][number];
export type LifecycleChange = { deprovisioning?: boolean; matching?: { sourceId: string; targetName: string }[] };

const ATTRS = [
  { id: "attr-email", label: "email" },
  { id: "attr-pref-username", label: "preferred_username" },
];

export function AppLifecycleCard({ app, editable, busy, onSave, onSync }: { app: App; editable: boolean; busy: boolean; onSave: (c: LifecycleChange) => void; onSync: () => void }) {
  const [attr, setAttr] = useState(ATTRS[0].id);
  const [target, setTarget] = useState("Email");
  const s = app.stats;
  const id = app.appId;
  return (
    <section aria-label={`${app.name} lifecycle`} data-testid={`lc-app-${id}`} className="rounded-lg border p-4 space-y-3">
      <h3 className="font-semibold">{app.name}</h3>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <div><dt className="text-xs text-muted-foreground">Provisioning</dt><dd>{app.provisioning ? "enabled" : "disabled"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Deprovisioning</dt><dd data-testid="lc-deprov">{app.deprovisioning ? "enabled" : "disabled"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Deprovision action</dt><dd>{app.deprovAction}{app.gracePeriod !== undefined ? ` · ${app.gracePeriod} days grace` : ""}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Adoption rule</dt><dd data-testid="lc-adoption">{app.matching.length ? app.matching.map((m) => `${m.sourceId} = ${m.targetName}`).join(", ") : "none"}</dd></div>
      </dl>
      {s && (
        <p className="text-xs text-muted-foreground" data-testid="lc-stats">
          {s.total} accounts: {s.compliant} compliant, {s.nonCompliant} non-compliant, {s.unmatched} unmatched, {s.orphan} orphaned{app.lastSync ? ` · last account sync ${new Date(app.lastSync).toLocaleString()}` : " · never synced"}
        </p>
      )}
      {app.accounts && app.accounts.length > 0 && (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${app.name} accounts`}>
          <table className="w-full text-sm" data-testid="lc-accounts">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1 pr-3">Account</th><th className="py-1 pr-3">Owner</th><th className="py-1 pr-3">Status</th><th className="py-1 pr-3">Compliance</th></tr>
            </thead>
            <tbody>
              {app.accounts.map((a) => (
                <tr key={a.accountId} data-account={a.userName} data-status={a.status} className="border-t">
                  <td className="py-1 pr-3">{a.userName}</td>
                  <td className="py-1 pr-3">{a.owner ?? "–"}</td>
                  <td className="py-1 pr-3">{a.status}</td>
                  <td className="py-1 pr-3">{a.finerStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-3 border-t pt-3">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onSave({ deprovisioning: !app.deprovisioning })}>
            {app.deprovisioning ? "Disable" : "Enable"} deprovisioning
          </Button>
          <div className="space-y-1">
            <label htmlFor={`lc-attr-${id}`} className="text-xs">Verify attribute</label>
            <select id={`lc-attr-${id}`} className="h-8 rounded-md border border-input bg-background px-2 text-sm block" value={attr} onChange={(e) => setAttr(e.target.value)}>
              {ATTRS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor={`lc-target-${id}`} className="text-xs">Target attribute</label>
            <input id={`lc-target-${id}`} className="h-8 rounded-md border border-input bg-background px-2 text-sm block" value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
          <Button size="sm" variant="outline" disabled={busy || !target.trim()} onClick={() => onSave({ matching: [{ sourceId: attr, targetName: target.trim() }] })}>
            Set adoption rule
          </Button>
          <Button size="sm" disabled={busy} onClick={onSync} data-testid="lc-sync">Run account sync</Button>
        </div>
      )}
    </section>
  );
}
