"use client";

/**
 * MFA Rescue: find the caller, record how you verified them, preview a reset,
 * confirm it, and see the server-side helpdesk log. State: use-rescue-state.ts.
 */
import React from "react";
import { AlertTriangle, CheckCircle2, Info, LifeBuoy, Loader2 } from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Card, CardContent } from "@/components/ui/card";
import { RescueContext } from "@/components/mfa/rescue-context";
import { useRescueState } from "@/components/mfa/use-rescue-state";
import { CallerSearch } from "@/components/mfa/caller-search";
import { CallerVerificationCard } from "@/components/mfa/caller-verification-card";
import { FactorList } from "@/components/mfa/factor-list";
import { RescueConfirmDialog } from "@/components/mfa/rescue-confirm-dialog";
import { HelpdeskAuditLog } from "@/components/mfa/helpdesk-audit-log";
import { VishingDrills } from "@/components/mfa/vishing-drills";

export function MfaRescueKiosk() {
  const { experienceMode } = useStudio();
  const rescue = useRescueState();
  const { caller, loadingFactors, errorMsg, notice, preview } = rescue;

  return (
    <RescueContext.Provider value={rescue}>
      <div className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <LifeBuoy className="h-4 w-4" />
            <span>Directory &amp; operations · Tier-1 Helpdesk</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">Tier-1 Helpdesk MFA Rescue Kiosk</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Recover locked accounts and lost MFA devices safely: verify the caller out of band, preview each change, and keep
            an audit trail on the server.
          </p>
        </div>

        {experienceMode === "guided" ? (
          <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
            <div className="space-y-1">
              <p className="font-semibold">Guardrails against social-engineering MFA resets</p>
              <p>
                Attackers phone helpdesks posing as employees to get MFA reset. The server refuses any reset without a recorded
                verification method and ticket, runs only previewed actions, asks you to type the username for high-risk ones,
                and logs every attempt — and Safe Mode still blocks live writes.
              </p>
            </div>
          </div>
        ) : null}

        {errorMsg && !preview ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : null}
        {notice ? (
          <div role="status" data-testid="rescue-notice" className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-3">
            <CallerSearch />
          </div>
          <div className="lg:col-span-8 space-y-4 min-w-0">
            {loadingFactors && !caller ? (
              <Card>
                <CardContent className="py-16 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Fetching enrolled authenticators from IBM Verify...
                </CardContent>
              </Card>
            ) : caller ? (
              <>
                <CallerVerificationCard />
                <FactorList />
              </>
            ) : (
              <Card>
                <CardContent className="py-16 text-center text-sm text-muted-foreground">
                  Select a caller on the left to inspect lock state and enrolled MFA factors.
                </CardContent>
              </Card>
            )}
            <HelpdeskAuditLog />
          </div>
        </div>

        <VishingDrills />
        <RescueConfirmDialog />
      </div>
    </RescueContext.Provider>
  );
}
