"use client";

import { usePosture } from "@/components/posture/use-posture-state";
import { SEVERITY_CHIP } from "@/components/posture/posture-findings";
import { classifyEntitlement } from "@/lib/posture/entitlement-risk";
import { catalogEntitlement } from "@/lib/posture/entitlement-catalog";
import { cn } from "@/lib/utils";

const ENT_TONE = {
  takeover: "bg-red-500/15 text-red-700 dark:text-red-300",
  "secret-read": "bg-orange-500/15 text-orange-800 dark:text-orange-300",
  write: "bg-secondary",
  read: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  unknown: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-dashed border-amber-500/60",
} as const;

export function PostureRuleCatalog() {
  const { report } = usePosture();
  if (!report) return null;
  return (
    <section className="rounded-lg border border-border bg-card" data-testid="posture-rules">
      <h2 className="text-sm font-semibold px-4 py-3 border-b border-border">What was checked ({report.rules.length} rules)</h2>
      <table className="w-full text-xs">
        <thead className="text-muted-foreground">
          <tr className="text-left">
            <th className="px-4 py-2 font-medium">Rule</th>
            <th className="px-2 py-2 font-medium">Severity</th>
            <th className="px-2 py-2 font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {report.rules.map((r) => (
            <tr key={r.ruleId} className="border-t border-border" data-testid={`rule-${r.ruleId}`} data-status={r.status}>
              <td className="px-4 py-2">
                <code>{r.ruleId}</code> v{r.version} · {r.title}
              </td>
              <td className="px-2 py-2">
                <span className={cn("rounded border px-1.5 py-0.5 text-[10px] uppercase", SEVERITY_CHIP[r.severity])}>{r.severity}</span>
              </td>
              <td className="px-2 py-2">
                {r.status === "failed" ? `${r.hits} finding(s)` : r.status === "passed" ? "passed" : <span title={r.skippedReason}>not checked: {r.skippedReason}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function PostureApiClients() {
  const { report } = usePosture();
  if (!report) return null;
  return (
    <section className="rounded-lg border border-border bg-card" data-testid="posture-api-clients">
      <div className="px-4 py-3 border-b border-border space-y-1">
        <h2 className="text-sm font-semibold">API clients ({report.apiClients.length})</h2>
        {report.inventory.apiClientsTotal > report.apiClients.length ? (
          <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="posture-clients-partial">
            The tenant reports {report.inventory.apiClientsTotal} clients; the scan read the first {report.apiClients.length} (the API returns at most 1000 per page).
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Colours: <span className={cn("rounded px-1", ENT_TONE.takeover)}>can take over the tenant</span>{" "}
          <span className={cn("rounded px-1", ENT_TONE["secret-read"])}>reads secrets</span>{" "}
          <span className={cn("rounded px-1", ENT_TONE.write)}>changes things</span>{" "}
          <span className={cn("rounded px-1", ENT_TONE.read)}>read only</span>{" "}
          <span className={cn("rounded px-1", ENT_TONE.unknown)}>not in IBM&apos;s table</span>
        </p>
      </div>
      <ul>
        {report.apiClients.slice(0, 100).map((c) => (
          <li key={c.id} className="px-4 py-3 border-b border-border last:border-0 space-y-1.5" data-testid={`posture-client-${c.id}`} data-risk={c.risk}>
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-medium">{c.clientName}</span>
              <span className={cn("rounded border px-1.5 py-0.5 text-[10px] uppercase", SEVERITY_CHIP[c.risk])}>{c.risk}</span>
              {!c.enabled ? <span className="text-xs text-muted-foreground">disabled</span> : null}
              <span className="text-xs text-muted-foreground">
                {c.ipFilterOp === "allow" ? `IP allow list: ${c.ipFilters.join(", ")}` : c.ipFilterOp === "deny" ? "IP deny list only" : "no IP filter"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {c.entitlements.map((e) => (
                <code key={e} title={catalogEntitlement(e)?.description ?? "Not in IBM's published table; treated by its prefix"} className={cn("rounded px-1.5 py-0.5 text-[11px]", ENT_TONE[classifyEntitlement(e)])}>
                  {e}
                </code>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {report.apiClients.length > 100 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground border-t border-border">
          Showing the 100 riskiest of {report.apiClients.length}. Export JSON for the full list.
        </p>
      ) : null}
    </section>
  );
}
