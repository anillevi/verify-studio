"use client";

/**
 * Asked every time a live run ends (decision 4): which of the resources the
 * lab created should be deleted now. Everything is ticked by default; what's
 * kept stays on the tenant and is listed under Leftovers.
 */
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SeededResource } from "@/components/learning/use-live-run";

const KIND_LABELS: Record<string, string> = {
  application: "Application",
  apiClient: "API client",
  user: "User",
  group: "Group",
  factor: "Authenticator",
  theme: "Theme",
  attribute: "Attribute",
};

export function LiveCleanupDialog({
  open,
  tenantLabel,
  seeded,
  onDone,
  onCancel,
}: {
  open: boolean;
  tenantLabel: string;
  seeded: SeededResource[];
  /** Called with the ids to delete (empty: keep everything). */
  onDone: (remove: string[]) => Promise<void>;
  onCancel: () => void;
}) {
  // A fresh dialog body per opening, so the ticks reset every time.
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? undefined : onCancel())}>
      <DialogContent className="max-w-lg" data-testid="live-cleanup-dialog">
        {open ? <CleanupBody tenantLabel={tenantLabel} seeded={seeded} onDone={onDone} onCancel={onCancel} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CleanupBody({
  tenantLabel,
  seeded,
  onDone,
  onCancel,
}: {
  tenantLabel: string;
  seeded: SeededResource[];
  onDone: (remove: string[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(seeded.map((r) => r.id)));
  const [busy, setBusy] = useState<"delete" | "keep" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: "delete" | "keep") => {
    setBusy(kind);
    setError(null);
    try {
      await onDone(kind === "delete" ? [...ticked] : []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Trash2 className="h-4 w-4" aria-hidden /> Clean up {tenantLabel}?
        </DialogTitle>
        <DialogDescription>
          {seeded.length
            ? "This run created these resources on your tenant. Choose what to delete now; anything you keep is listed under Leftovers on the Learn page."
            : "This run didn't create anything on your tenant. Finish the run?"}
        </DialogDescription>
      </DialogHeader>
      {seeded.length ? (
        <ul className="space-y-1.5 text-[14px] max-h-64 overflow-auto" tabIndex={0} role="region" aria-label="Lab resources">
          {seeded.map((r) => (
            <li key={r.id}>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={ticked.has(r.id)}
                  onChange={(e) =>
                    setTicked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(r.id);
                      else next.delete(r.id);
                      return next;
                    })
                  }
                  data-testid={`cleanup-${r.id}`}
                />
                <span>
                  <span className="font-mono text-[13px]">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {KIND_LABELS[r.kind] ?? r.kind}
                    {r.learnerCreated ? " · you created this during the mission" : ""}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <DialogFooter className="gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy !== null}>
          Not yet
        </Button>
        {seeded.length ? (
          <>
            <Button variant="outline" onClick={() => run("keep")} disabled={busy !== null} data-testid="cleanup-keep">
              {busy === "keep" ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Keep all for now
            </Button>
            <Button onClick={() => run("delete")} disabled={busy !== null || ticked.size === 0} data-testid="cleanup-delete">
              {busy === "delete" ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
              Delete selected ({ticked.size})
            </Button>
          </>
        ) : (
          <Button onClick={() => run("keep")} disabled={busy !== null} data-testid="cleanup-finish">
            Finish
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
