"use client";

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { XRayDiagnostic } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AutopsyFindingRow({ diagnostic }: { diagnostic: XRayDiagnostic }) {
  const accent = {
    error: "border-l-red-500",
    warning: "border-l-amber-500",
    info: "border-l-blue-500",
    pass: "border-l-emerald-500",
  }[diagnostic.severity];

  const icon = {
    error: <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />,
    info: <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />,
    pass: <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />,
  }[diagnostic.severity];

  return (
    <div data-diag-id={diagnostic.id} className={cn("p-4 border-l-[3px] space-y-1.5 text-[13px]", accent)}>
      <div className="flex items-start gap-2.5">
        {icon}
        <div className="space-y-1 min-w-0">
          <div className="font-semibold text-foreground">{diagnostic.title}</div>
          <p className="text-foreground/90 leading-relaxed">{diagnostic.explanation}</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Why it matters:</strong> {diagnostic.whyItMatters}
          </p>
          {diagnostic.fix ? (
            <p className="text-xs text-foreground leading-relaxed pt-0.5">
              <strong className="text-primary">How to fix:</strong> {diagnostic.fix}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
