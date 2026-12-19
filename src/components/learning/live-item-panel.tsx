"use client";

/**
 * Live mode of a mission or lab: runs it on the learner's own tenant.
 * Shows a preflight first (what it needs, creates and checks), asks for the
 * tenant name on Prod-tagged tenants, and asks what to clean up at the end.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Circle, Flag, Loader2, Play, ShieldCheck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStudio } from "@/components/providers/studio-provider";
import { LiveCleanupDialog } from "@/components/learning/live-cleanup-dialog";
import { useLiveRun, type FinishResult, type LiveCheckRun } from "@/components/learning/use-live-run";
import { afterCommit } from "@/hooks/use-resource";
import type { MissionOrLab } from "@/lib/learning/content";
import { markLiveCompleted, type LearningProgress } from "@/lib/learning/progress";

export function LiveItemPanel({
  item,
  tenantId,
  update,
  onTicket,
}: {
  item: MissionOrLab;
  tenantId: string;
  update: (fn: (p: LearningProgress) => LearningProgress) => void;
  onTicket: (live: { ticket?: string; steps?: { text: string; href?: string }[] }) => void;
}) {
  const { safeMode, setSafeMode, demoMode, setDemoMode, activeTenantId, setActiveTenantId } = useStudio();
  const studioOnTenant = !demoMode && activeTenantId === tenantId;
  const live = useLiveRun(item.id, tenantId);
  const { preflight, loadPreflight } = live;
  const [busy, setBusy] = useState<"preflight" | "start" | "check" | null>("preflight");
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState("");
  const [run, setRun] = useState<LiveCheckRun | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [finished, setFinished] = useState<FinishResult | null>(null);

  // Load the preflight whenever the item, the tenant or its write lock changes.
  useEffect(
    () =>
      afterCommit(() => {
        setBusy("preflight");
        setError(null);
        loadPreflight()
          .then((p) => onTicket({ ticket: p?.ticket, steps: p?.steps }))
          .catch((e: Error) => setError(e.message))
          .finally(() => setBusy(null));
      }),
    [loadPreflight, onTicket, safeMode]
  );

  const start = async () => {
    setBusy("start");
    setError(null);
    setRun(null);
    setFinished(null);
    try {
      await live.start(confirm || undefined);
      setConfirm("");
      // The steps use Studio's modules, which talk to the active tenant: point them at this one.
      if (demoMode) setDemoMode(false);
      if (activeTenantId !== tenantId) setActiveTenantId(tenantId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("check");
    setError(null);
    try {
      const r = await live.check();
      setRun(r);
      if (r.passed) update((p) => markLiveCompleted(p, item.id, r.tenantLabel ?? preflight?.tenantLabel ?? "live tenant"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const finish = async (remove: string[]) => {
    const r = await live.finish(remove);
    setFinished(r);
    setCleanupOpen(false);
    await loadPreflight();
  };

  if (busy === "preflight" && !preflight) {
    return (
      <p className="text-sm text-muted-foreground flex items-center gap-2" data-testid="live-preflight-loading">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking what this run needs on your tenant…
      </p>
    );
  }
  if (!preflight) {
    return error ? (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        {error}
      </p>
    ) : null;
  }
  if (!preflight.liveReady) {
    return (
      <div className="rounded-md border border-border bg-surface-sunken px-4 py-3 text-[14px]" data-testid="live-not-ready">
        <strong>Practice only for now.</strong> {preflight.reason}
      </div>
    );
  }

  const missing = preflight.entitlements.filter((e) => !e.ok);
  const blockedByLock = preflight.writes && !preflight.writable;
  const confirmOk = !preflight.needsTypedConfirm || confirm.trim() === preflight.tenantLabel;
  const canStart = busy === null && !blockedByLock && confirmOk && !live.running;
  const defs = preflight.checks;

  return (
    <div className="space-y-4" data-testid="live-panel">
      <section aria-label="Before you start" className="rounded-md border border-border px-4 py-3 space-y-2 text-[14px]" data-testid="live-preflight">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          <strong>Runs on {preflight.tenantLabel}</strong>
          <Badge variant={preflight.environment === "Prod" ? "destructive" : preflight.environment === "Stage" ? "warning" : "secondary"}>
            {preflight.environment}
          </Badge>
        </div>
        <div>
          <span className="font-medium">Creates on your tenant: </span>
          {preflight.creates.length ? (
            <ul className="list-disc pl-5" data-testid="live-creates">
              {preflight.creates.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : (
            <span data-testid="live-creates-none">nothing. This run only reads.</span>
          )}
        </div>
        {preflight.entitlementsUnknown ? (
          <p className="text-xs text-muted-foreground">{preflight.entitlementsUnknown}</p>
        ) : (
          <div data-testid="live-entitlements">
            <span className="font-medium">API permissions: </span>
            {missing.length === 0 ? (
              <span className="text-emerald-700 dark:text-emerald-300">your API client holds everything this run calls.</span>
            ) : (
              <ul className="list-disc pl-5 text-amber-800 dark:text-amber-300">
                {missing.map((m) => (
                  <li key={m.endpoint}>
                    <code className="font-mono text-[13px]">
                      {m.method} {m.path}
                    </code>{" "}
                    needs one of: {m.anyOf.join(", ")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {preflight.writes ? (
          <p className="text-xs text-muted-foreground">
            Every resource is named <code className="font-mono">vs-learn-…</code>, and you choose what to delete when you finish.
          </p>
        ) : null}
        {blockedByLock ? (
          <p className="flex items-center gap-2 text-amber-800 dark:text-amber-300" data-testid="live-locked">
            <AlertTriangle className="h-4 w-4" aria-hidden /> This run writes to the tenant, and it is read-only.
            <Button size="sm" variant="outline" onClick={() => setSafeMode(false)}>
              Unlock writes
            </Button>
          </p>
        ) : null}
        {preflight.needsTypedConfirm && !live.running ? (
          <label className="block space-y-1" data-testid="live-prod-confirm">
            <span className="text-red-700 dark:text-red-300">
              This tenant is tagged <strong>Prod</strong>. Type its name, <strong>{preflight.tenantLabel}</strong>, to start.
            </span>
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Tenant name" autoComplete="off" />
          </label>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={start} disabled={!canStart} data-testid="live-start">
          {busy === "start" ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
          {busy === "start" && preflight.writes ? "Setting up…" : `Start on ${preflight.tenantLabel}`}
        </Button>
        <Button variant="outline" onClick={check} disabled={busy !== null || !live.running} data-testid="live-check">
          {busy === "check" ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
          Check my work
        </Button>
        <Button variant="ghost" onClick={() => setCleanupOpen(true)} disabled={busy !== null || !live.running} data-testid="live-finish">
          <Flag aria-hidden /> Finish run
        </Button>
        {live.running ? <Badge variant="info">Run in progress</Badge> : null}
      </div>

      {live.running && !studioOnTenant ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-amber-800 dark:text-amber-300" data-testid="live-switch-tenant">
          <AlertTriangle className="h-4 w-4" aria-hidden /> Studio is pointed at another tenant, so your steps won&apos;t count toward this run.
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDemoMode(false);
              setActiveTenantId(tenantId);
            }}
          >
            Use {preflight.tenantLabel}
          </Button>
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <section aria-label="Checks" aria-live="polite">
        <h3 className="text-sm font-semibold mb-2">Auto-checks on your tenant</h3>
        <ul className="space-y-1.5 text-[14px]" data-testid="live-check-results">
          {defs.map((c) => {
            const r = run?.results.find((x) => x.id === c.id);
            return (
              <li key={c.id} className="flex items-start gap-2" data-check-id={c.id} data-passed={r ? String(r.passed) : "unknown"}>
                {r ? (
                  r.passed ? (
                    <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" aria-label="Passed" />
                  ) : (
                    <XCircle className="h-4 w-4 mt-0.5 text-red-500 shrink-0" aria-label="Not yet" />
                  )
                ) : (
                  <Circle className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" aria-label="Not checked" />
                )}
                <span>
                  {c.label}
                  {r?.detail ? <span className="block text-xs text-muted-foreground">{r.detail}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        {run?.passed ? (
          <div className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-[14px]" data-testid="live-passed">
            <strong>Done on a real tenant.</strong> {item.takeaway}
            <p className="mt-1 text-xs text-muted-foreground">Finish the run to choose what to clean up.</p>
          </div>
        ) : null}
        {finished ? (
          <p className="mt-3 text-sm" data-testid="live-finished">
            Run finished. Removed {finished.removed.length}, kept {finished.kept.length}
            {finished.failed.length ? `, ${finished.failed.length} could not be removed: ${finished.failed.map((f) => `${f.resource.name} (${f.error})`).join("; ")}` : ""}.
          </p>
        ) : null}
      </section>

      <LiveCleanupDialog
        open={cleanupOpen}
        tenantLabel={preflight.tenantLabel}
        seeded={live.seeded}
        onDone={finish}
        onCancel={() => setCleanupOpen(false)}
      />
    </div>
  );
}
