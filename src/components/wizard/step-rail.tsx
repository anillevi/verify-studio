"use client";

import React from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWizard } from "@/components/wizard/wizard-context";
import { cn } from "@/lib/utils";

export const WIZARD_STEPS = [
  { id: 1, title: "Stack & Protocol", subtitle: "OIDC or SAML preset" },
  { id: 2, title: "Sign-On Config", subtitle: "Grants, URIs & lifetimes" },
  { id: 3, title: "Claims & Access", subtitle: "Attributes & entitlements" },
  { id: 4, title: "Review & Provision", subtitle: "Dry run, JSON & Starter Kit" },
];

export function StepRail() {
  const { step, setStep, provisionedApp } = useWizard();
  return (
    <nav aria-label="Wizard steps" className="grid grid-cols-2 lg:grid-cols-4 border-b border-border">
      {WIZARD_STEPS.map((s) => {
        const isCurrent = step === s.id;
        const isCompleted = step > s.id || (s.id === 4 && Boolean(provisionedApp));
        return (
          <button
            key={s.id}
            type="button"
            aria-current={isCurrent ? "step" : undefined}
            onClick={() => {
              if (s.id <= step || (s.id === 2 && step === 1)) setStep(s.id);
            }}
            className={cn(
              "flex items-center gap-3 px-3 py-3 text-left border-b-2 -mb-[1px] transition-colors duration-150 cursor-pointer",
              isCurrent
                ? "border-primary text-foreground"
                : isCompleted
                  ? "border-emerald-500/70 text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <span
              className={cn(
                "h-6 w-6 rounded-full text-[13px] font-semibold flex items-center justify-center shrink-0 tabular-nums",
                isCurrent
                  ? "bg-primary text-primary-foreground"
                  : isCompleted
                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                    : "bg-surface-sunken border border-border text-muted-foreground"
              )}
            >
              {isCompleted && !isCurrent ? <Check className="h-3.5 w-3.5" /> : s.id}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold truncate">{s.title}</div>
              <div className="text-xs text-muted-foreground truncate">{s.subtitle}</div>
            </div>
          </button>
        );
      })}
    </nav>
  );
}

export function StepFooter({
  back,
  next,
  nextLabel,
  blockedReason,
}: {
  back: number;
  next: number;
  nextLabel: string;
  blockedReason?: string | null;
}) {
  const { setStep } = useWizard();
  return (
    <>
      {blockedReason ? (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {blockedReason}
        </div>
      ) : null}
      <div className="flex justify-between pt-2">
        <Button variant="outline" onClick={() => setStep(back)}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <Button onClick={() => setStep(next)} disabled={Boolean(blockedReason)}>
          {nextLabel}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </>
  );
}
