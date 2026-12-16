"use client";

/** Step 3: the caller's authenticators, each explained, with a Preview-first reset. */
import React from "react";
import { Fingerprint, KeyRound, Loader2, Mail, Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { useRescue } from "@/components/mfa/rescue-context";
import { FACTOR_TYPES } from "@/lib/mfa/rescue-policy";
import type { MfaFactorRecord } from "@/lib/server/verify-scim";
import { cn } from "@/lib/utils";

function factorIcon(type: MfaFactorRecord["type"]) {
  if (type === "fido2") return Fingerprint;
  if (type === "emailotp") return Mail;
  if (type === "totp" || type === "smsotp" || type === "signature") return Smartphone;
  return KeyRound;
}

const STRENGTH_STYLE = {
  "phishing-resistant": "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  strong: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  fallback: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
};

export function FactorList() {
  const { caller, factors, factorsAccessible, factorsWarning, callerVerified, busyAction, requestPreview } = useRescue();
  if (!caller) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          3. Enrolled MFA authenticators ({factors.length})
          <ConceptPopover term="mfa_assurance_levels" />
        </CardTitle>
        <CardDescription>
          From <code className="font-mono">GET /v2.0/factors</code>. Reset shows you the exact request and its risk before
          anything changes.
        </CardDescription>
        <GuidedCallout title="What happens after a factor reset">
          Removing a lost authenticator doesn&apos;t touch the password. At the next sign-in, if no remaining factor satisfies
          the app&apos;s access policy, Verify prompts the user to enrol a new one — which is why removing the last one is risky.
        </GuidedCallout>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {!factorsAccessible ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            {factorsWarning || "Grant readEnrollMFAMethodAnyUser to your API client to see authenticators."}
          </div>
        ) : factors.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
            No enrolled MFA factors found for <strong>{caller.displayName}</strong>.
          </div>
        ) : (
          factors.map((f) => {
            const Icon = factorIcon(f.type);
            const info = FACTOR_TYPES[f.type] ?? FACTOR_TYPES.other;
            return (
              <div
                key={f.id}
                data-testid={`factor-${f.id}`}
                className="rounded-lg border border-border bg-surface-sunken p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-md bg-card border border-border flex items-center justify-center shrink-0 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-[14px] text-foreground truncate">{f.label}</div>
                    <div className="text-xs font-mono text-muted-foreground truncate">
                      {info.name}
                      {f.target ? ` · ${f.target}` : ""} · ID: {f.id}
                    </div>
                    <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5">
                      <span className={cn("rounded border px-1.5 py-px font-medium", STRENGTH_STYLE[info.strength])}>{info.strength}</span>
                      <span>{info.explain}</span>
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!callerVerified || busyAction === f.id}
                  title={callerVerified ? "Preview removing this authenticator" : "Verify the caller first"}
                  aria-label={`Reset factor: ${f.label}`}
                  onClick={() => void requestPreview("delete_factor", f)}
                  className="shrink-0"
                >
                  {busyAction === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Reset factor
                </Button>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
