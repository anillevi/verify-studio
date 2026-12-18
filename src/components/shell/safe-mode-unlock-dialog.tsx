"use client";

import React, { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DURATIONS = [5, 15, 30, 60];
type Duration = number | "always";

/**
 * Asks for a reason + duration before the server grants a time-boxed write
 * unlock for the active live tenant. Teaches *why* the guardrail exists.
 */
export function SafeModeUnlockDialog() {
  const { safeModeUnlockDialogOpen, setSafeModeUnlockDialogOpen, unlockTenantWrites, activeTenant } =
    useStudio();
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState<Duration>(15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isProd = activeTenant?.environment === "Prod";
  const [confirmText, setConfirmText] = useState("");

  // Each opening starts a fresh form (adjust state during render).
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const openKey = safeModeUnlockDialogOpen ? `${activeTenant?.id ?? ""}:${isProd}` : null;
  if (openedFor !== openKey) {
    setOpenedFor(openKey);
    if (openKey) {
      setReason("");
      setMinutes(isProd ? 5 : 15);
      setError(null);
      setConfirmText("");
    }
  }

  const canSubmit =
    reason.trim().length >= 3 && (!isProd || confirmText.trim() === activeTenant?.label) && !busy;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const res = await unlockTenantWrites(reason.trim(), minutes);
    setBusy(false);
    if (res.ok) setSafeModeUnlockDialogOpen(false);
    else setError(res.message ?? "Unlock failed");
  }

  return (
    <Dialog open={safeModeUnlockDialogOpen} onOpenChange={setSafeModeUnlockDialogOpen}>
      <DialogContent className="max-w-md" data-testid="safe-mode-unlock-dialog">
        <form onSubmit={onSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className={isProd ? "h-5 w-5 text-red-500" : "h-5 w-5 text-amber-500"} />
              Unlock writes on {activeTenant?.label ?? "tenant"}
            </DialogTitle>
            <DialogDescription>
              Live tenants are read-only by default. Unlocking lets Verify Studio create, change, or
              delete configuration on <code className="font-mono">{activeTenant?.tenantUrl}</code> until the
              timer runs out, or until you lock it again if you choose that. The lock is enforced on the server.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="unlock-reason">Reason (kept for this session)</Label>
            <Input
              id="unlock-reason"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Onboard Payroll app — CHG-1234"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="unlock-minutes">Unlock for</Label>
            <select
              id="unlock-minutes"
              className="h-9 w-full rounded-md border border-border-strong bg-background px-2 text-sm"
              value={String(minutes)}
              onChange={(e) => setMinutes(e.target.value === "always" ? "always" : Number(e.target.value))}
            >
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
              <option value="always">Until I lock it again (turn off read-only)</option>
            </select>
          </div>

          {minutes === "always" ? (
            <p
              data-testid="safe-mode-always-warning"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-900 dark:text-amber-200"
            >
              This tenant stays writable until you click <strong>Write OK</strong> in the top bar to lock it
              again, including after Verify Studio restarts. Every write still goes through the same
              server checks, and other tools (such as the MCP server) follow their own permissions.
            </p>
          ) : null}

          {isProd ? (
            <div className="space-y-1.5">
              <Label htmlFor="unlock-confirm">
                Production tenant — type <strong>{activeTenant?.label}</strong> to confirm
              </Label>
              <Input id="unlock-confirm" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
            </div>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Why this exists: most identity outages come from well-intended changes made in the wrong
            tenant. A short, explicit unlock window keeps exploration safe and makes every write a
            conscious decision.
          </p>

          {error ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSafeModeUnlockDialogOpen(false)}>
              Keep read-only
            </Button>
            <Button type="submit" disabled={!canSubmit} variant={isProd ? "destructive" : "default"}>
              {busy ? "Unlocking…" : minutes === "always" ? "Turn off read-only" : `Unlock for ${minutes} min`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
