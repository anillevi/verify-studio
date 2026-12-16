"use client";

import React, { useMemo, useState } from "react";
import { Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeEntitlement, leastPrivilegeFor } from "@/lib/verify-api/entitlements";
import { endpointLabel } from "@/lib/verify-api/manifest";
import { API_TASKS, endpointsForTasks } from "@/lib/verify-api/tasks";

export interface NewApiClientRequest {
  clientName: string;
  enabled: boolean;
  entitlements: string[];
  ipFilterOp: "allow" | null;
  ipFilters: string[];
}

/**
 * Pick the tasks a client must do; get the smallest documented entitlement
 * set, an optional IP allow-list, and the exact POST /v1.0/apiclients body.
 */
export function LeastPrivilegeBuilder({
  onCreate,
  creating,
  writeLocked,
}: {
  onCreate: (req: NewApiClientRequest) => void;
  creating: boolean;
  writeLocked: boolean;
}) {
  const [name, setName] = useState("");
  const [tasks, setTasks] = useState<string[]>([]);
  const [ips, setIps] = useState("");
  const plan = useMemo(() => leastPrivilegeFor(endpointsForTasks(tasks)), [tasks]);
  const ipFilters = ips
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const request: NewApiClientRequest = {
    clientName: name.trim(),
    enabled: true,
    entitlements: plan.entitlements,
    ipFilterOp: ipFilters.length ? "allow" : null,
    ipFilters,
  };
  const body = JSON.stringify(
    { ...request, ...(request.ipFilterOp ? {} : { ipFilters: undefined }) },
    null,
    2
  );
  const canCreate = Boolean(request.clientName) && plan.entitlements.length > 0 && !writeLocked && !creating;

  const toggle = (id: string) => setTasks((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));

  return (
    <div className="space-y-3" data-testid="least-privilege-builder">
      <label className="block space-y-1 text-[13px]">
        <span className="text-xs text-muted-foreground">Client name</span>
        <input
          className="w-full rounded-md border border-border bg-background px-2 py-1.5"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Helpdesk Unlock Bot"
          data-testid="lp-name"
        />
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-xs text-muted-foreground">What must it do?</legend>
        {API_TASKS.map((t) => (
          <label key={t.id} className="flex items-start gap-2 text-[13px]">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-primary"
              checked={tasks.includes(t.id)}
              onChange={() => toggle(t.id)}
              data-testid={`lp-task-${t.id}`}
            />
            <span>
              {t.label} <span className="text-xs text-muted-foreground">· {t.who}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="block space-y-1 text-[13px]">
        <span className="text-xs text-muted-foreground">Allowed caller IPs / CIDRs (recommended)</span>
        <input
          className="w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono text-xs"
          value={ips}
          onChange={(e) => setIps(e.target.value)}
          placeholder="10.20.0.0/16, 198.51.100.20"
          data-testid="lp-ips"
        />
      </label>

      <div className="rounded-md border border-border bg-surface-sunken p-3 text-[13px] space-y-1.5">
        <div className="font-semibold">Entitlements to grant ({plan.entitlements.length})</div>
        {plan.entitlements.length === 0 ? (
          <p className="text-xs text-muted-foreground">Pick at least one task.</p>
        ) : (
          <ul className="space-y-1" data-testid="lp-entitlements">
            {plan.entitlements.map((e) => (
              <li key={e} className="text-xs">
                <code className="font-mono">{e}</code> — {describeEntitlement(e).label}
                <span className="text-muted-foreground">
                  {" "}
                  (for{" "}
                  {plan.reasons
                    .filter((r) => r.entitlement === e)
                    .map((r) => endpointLabel(r.endpoint))
                    .join(", ")}
                  )
                </span>
              </li>
            ))}
          </ul>
        )}
        {plan.unknown.length ? (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            Not computed (entitlement not documented yet): {plan.unknown.map((u) => endpointLabel(u)).join(", ")}.
          </p>
        ) : null}
        {!ipFilters.length && plan.entitlements.length ? (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            No IP allow-list: a leaked secret would work from anywhere.
          </p>
        ) : null}
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Request body (POST /v1.0/apiclients)</summary>
        <pre className="mt-1.5 rounded bg-surface-terminal text-surface-terminal-foreground p-2.5 overflow-x-auto" data-testid="lp-body">
          {body}
        </pre>
        <Button variant="ghost" size="sm" onClick={() => void navigator.clipboard?.writeText(body)}>
          <Copy className="h-3.5 w-3.5" /> Copy
        </Button>
      </details>

      <Button onClick={() => onCreate(request)} disabled={!canCreate} data-testid="lp-create">
        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        Create API client
      </Button>
      {writeLocked ? (
        <p className="text-xs text-muted-foreground">Read-only Safe Mode is on. Copy the body, or unlock writes first.</p>
      ) : null}
    </div>
  );
}
