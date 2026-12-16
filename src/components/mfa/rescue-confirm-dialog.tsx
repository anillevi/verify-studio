"use client";

/** Two-step confirmation: shows the server's preview, then confirms it. */
import React, { useState } from "react";
import { AlertTriangle, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useRescue } from "@/components/mfa/rescue-context";

export function RescueConfirmDialog() {
  const { preview, setPreview, confirmPreview, caller, busyAction, errorMsg, verification } = useRescue();
  const [typed, setTyped] = useState("");
  if (!preview || !caller) return null;
  const busy = busyAction !== null;
  const high = preview.risk.level === "high";
  const typedOk = !preview.requiresTypedUserName || typed.trim().toLowerCase() === caller.userName.toLowerCase();
  const close = () => {
    setTyped("");
    setPreview(null);
  };

  return (
    <Dialog open onOpenChange={(o) => (!o ? close() : undefined)}>
      <DialogContent data-testid="rescue-confirm" data-risk={preview.risk.level}>
        <DialogHeader>
          <DialogTitle>
            {preview.action === "unlock_user" ? `Unlock ${caller.displayName}?` : `Remove "${preview.factor?.label}"?`}
          </DialogTitle>
          <DialogDescription>
            Step 2 of 2. Nothing has changed yet. Ticket {verification.ticket.toUpperCase()} — this will be logged.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="rounded-md bg-surface-terminal text-surface-terminal-foreground p-2 font-mono text-[11px] break-all" data-testid="rescue-request">
            {preview.request}
            {preview.requestBody ? <pre className="mt-1 whitespace-pre-wrap">{JSON.stringify(preview.requestBody, null, 2)}</pre> : null}
          </div>
          {high ? (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 space-y-1 text-red-800 dark:text-red-300" role="alert">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> High-risk change
              </p>
              {preview.risk.reasons.map((r) => (
                <p key={r}>{r}</p>
              ))}
            </div>
          ) : null}
          {preview.notes.map((n) => (
            <p key={n} className="text-xs text-muted-foreground">
              {n}
            </p>
          ))}
          {preview.requiresTypedUserName ? (
            <label className="block space-y-1">
              <span className="font-medium">
                Type <code className="font-mono">{caller.userName}</code> to confirm
              </span>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} className="font-mono text-xs" data-testid="rescue-typed-name" />
            </label>
          ) : null}
          {preview.safeModeBlocked ? (
            <p className="text-xs flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
              <Lock className="h-3.5 w-3.5" /> Safe Mode is on for this tenant: confirming will be refused (and logged).
            </p>
          ) : null}
          {errorMsg ? <p className="text-xs text-red-500">{errorMsg}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy || !typedOk}
            onClick={() => void confirmPreview(typed).then(() => setTyped(""))}
            data-testid="rescue-confirm-button"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Confirm {preview.action === "unlock_user" ? "unlock" : "removal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
