"use client";

/** Step 2: record how the caller was verified. The server enforces the same rules. */
import React from "react";
import { CheckCircle2, ClipboardCheck, Loader2, RefreshCw, ShieldCheck, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useRescue } from "@/components/mfa/rescue-context";
import { VERIFICATION_METHODS, type VerificationMethod } from "@/lib/mfa/rescue-policy";

export function CallerVerificationCard() {
  const { caller, verification, setVerification, problems, callerVerified, busyAction, requestPreview, loadCallerFactors, isDemo, safeMode } =
    useRescue();
  if (!caller) return null;
  const set = (patch: Partial<typeof verification>) => setVerification({ ...verification, ...patch });
  const problem = (f: string) => problems.find((p) => p.field === f)?.message;

  return (
    <Card data-testid="caller-verification" data-verified={String(callerVerified)}>
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-primary" />
            2. Verify caller identity — {caller.displayName}
            <ConceptPopover term="caller_verification_gate" />
          </CardTitle>
          <CardDescription className="font-mono text-xs">
            {caller.userName} · {caller.department || caller.realm}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {caller.locked ? (
            <Button
              size="sm"
              disabled={!callerVerified || busyAction === "unlock_user"}
              onClick={() => void requestPreview("unlock_user")}
            >
              {busyAction === "unlock_user" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
              Unlock account
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Account unlocked
            </span>
          )}
          <Button variant="outline" size="icon" onClick={() => void loadCallerFactors(caller.id, true)} aria-label="Refresh factors">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-[13px]">
        <fieldset className="space-y-1.5">
          <legend className="font-medium mb-1">How did you verify the caller, out of band?</legend>
          {(Object.keys(VERIFICATION_METHODS) as VerificationMethod[]).map((m) => (
            <label key={m} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="verification-method"
                value={m}
                checked={verification.method === m}
                onChange={() => set({ method: m })}
                className="h-4 w-4 accent-primary"
              />
              <span>{VERIFICATION_METHODS[m]}</span>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">
            An employee ID, a manager&apos;s name or the number they called from is not proof: attackers collect those.
          </p>
        </fieldset>
        <label className="block space-y-1">
          <span className="font-medium">Ticket number</span>
          <Input
            value={verification.ticket}
            onChange={(e) => set({ ticket: e.target.value })}
            placeholder="INC-1043"
            className="h-8 w-48 font-mono text-xs"
            data-testid="verification-ticket"
            aria-invalid={Boolean(verification.ticket && problem("ticket"))}
          />
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={verification.deviceConfirmed}
            onChange={(e) => set({ deviceConfirmed: e.target.checked })}
            className="h-4 w-4 accent-primary"
          />
          <span>The caller confirmed which device is lost or broken</span>
        </label>
        <div className="text-xs pt-1" role="status">
          {callerVerified ? (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" />
              Caller verified. Every action is previewed first and logged on the server
              {!isDemo && safeMode ? " (turn off Safe Mode in the top bar to write live)" : ""}.
            </span>
          ) : (
            <span className="text-muted-foreground">{problems[0]?.message}</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
