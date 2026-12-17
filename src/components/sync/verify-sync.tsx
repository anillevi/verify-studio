"use client";

/**
 * Verify Sync: promote configuration from one environment's snapshot file to
 * a target tenant. Export → review in git → plan (dry run) → gated apply.
 */
import { AlertTriangle, GitCompareArrows } from "lucide-react";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { SyncContext, useSyncState } from "@/components/sync/use-sync-state";
import { SyncMappingsPane, SyncSourcePane } from "@/components/sync/sync-source";
import { SyncAuditPane, SyncPlanPane } from "@/components/sync/sync-plan";

export function VerifySyncWorkbench() {
  const state = useSyncState();
  return (
    <SyncContext.Provider value={state}>
      <div className="space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <GitCompareArrows className="h-4 w-4" /> Change management
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Verify Sync: Dev → Stage → Prod</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Promote applications and API clients from a snapshot file to {state.target.label}. You always see a dry-run plan first, and
            nothing is written until you pick the steps and type the tenant&apos;s name.
          </p>
        </div>
        <GuidedCallout title="Why promote from a file">
          Making the same change by hand in three consoles is how environments drift apart. Exporting Dev to a file gives you a record of what changed,
          a review in a pull request, and a plan you can check before Prod changes.
        </GuidedCallout>
        {state.error ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2" data-testid="sync-error">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {state.error}
          </div>
        ) : null}
        <SyncSourcePane />
        <SyncMappingsPane />
        <SyncPlanPane />
        <SyncAuditPane />
      </div>
    </SyncContext.Provider>
  );
}
