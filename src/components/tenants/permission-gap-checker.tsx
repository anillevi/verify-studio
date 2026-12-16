"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, CircleHelp } from "lucide-react";
import { describeEntitlement, permissionGaps, unusedEntitlements } from "@/lib/verify-api/entitlements";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import { API_TASKS, getApiTask } from "@/lib/verify-api/tasks";
import type { ApiClientSummary } from "@/app/api/verify/apiclients/route";

/**
 * "This task needs X — your client has Y." Pure UI over the manifest: nothing
 * is sent to the tenant.
 */
export function PermissionGapChecker({ clients }: { clients: ApiClientSummary[] }) {
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [taskId, setTaskId] = useState(API_TASKS[0].id);
  const client = clients.find((c) => c.id === clientId) ?? clients[0];
  const task = getApiTask(taskId)!;
  const gaps = useMemo(
    () => (client ? permissionGaps(task.endpoints, client.entitlements) : []),
    [client, task]
  );
  const unused = client ? unusedEntitlements(task.endpoints, client.entitlements) : [];

  if (!client) return <p className="text-[13px] text-muted-foreground">No API clients to check.</p>;

  return (
    <div className="space-y-3" data-testid="permission-gap-checker">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[13px]">
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">API client</span>
          <select
            className="w-full rounded-md border border-border bg-background px-2 py-1.5"
            value={client.id}
            onChange={(e) => setClientId(e.target.value)}
            data-testid="gap-client"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.clientName}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted-foreground">Task it must do</span>
          <select
            className="w-full rounded-md border border-border bg-background px-2 py-1.5"
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
            data-testid="gap-task"
          >
            {API_TASKS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ul className="divide-y divide-border rounded-md border border-border text-[13px]">
        {gaps.map((g) => (
          <li key={g.endpoint} className="p-2.5 flex items-start gap-2" data-gap-endpoint={g.endpoint} data-ok={g.ok}>
            {!g.known ? (
              <CircleHelp className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" aria-label="Unknown" />
            ) : g.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" aria-label="Allowed" />
            ) : (
              <CircleAlert className="h-4 w-4 text-red-500 shrink-0 mt-0.5" aria-label="Missing" />
            )}
            <div className="min-w-0 space-y-0.5">
              <code className="font-mono text-xs">
                {g.method} {g.path}
              </code>
              <div className="text-xs text-muted-foreground">{VERIFY_API[g.endpoint].summary}</div>
              {!g.known ? (
                <div className="text-xs text-muted-foreground">Required entitlement not documented in Verify Studio yet.</div>
              ) : g.ok ? null : (
                <div className="text-xs text-red-700 dark:text-red-300">
                  Will fail with <strong>403</strong>. Add any one of:{" "}
                  {g.anyOf.map((e, i) => (
                    <span key={e}>
                      {i ? ", " : ""}
                      <code className="font-mono" title={describeEntitlement(e).label}>
                        {e}
                      </code>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {unused.length ? (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="gap-unused">
          Not needed for this task: {unused.map((e) => describeEntitlement(e).id).join(", ")}. If the client only does this
          task, remove them (least privilege).
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Required entitlements come from each endpoint&apos;s IBM doc page. Any one listed entitlement is enough.
      </p>
    </div>
  );
}
