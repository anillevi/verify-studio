"use client";

import { Badge } from "@/components/ui/badge";
import type { ThemeFinding } from "@/lib/themes/engine";
import { cn } from "@/lib/utils";

const SEV: Record<ThemeFinding["severity"], string> = {
  critical: "bg-red-700 text-white",
  high: "bg-orange-700 text-white",
  medium: "bg-amber-200 text-amber-950",
  low: "bg-slate-200 text-slate-900",
};

export function ThemeFindings({ findings, title, testId, empty }: { findings: ThemeFinding[]; title: string; testId: string; empty?: string }) {
  return (
    <div className="space-y-1.5" data-testid={testId}>
      <p className="text-sm font-medium">{title}</p>
      {findings.length === 0 && empty && <p className="text-sm text-emerald-800 dark:text-emerald-300">{empty}</p>}
      <ul className="space-y-1.5">
        {findings.map((f, i) => (
          <li key={`${f.ruleId}-${i}`} className="rounded-md border p-2 text-sm" data-rule={f.ruleId}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={cn("uppercase text-[10px]", SEV[f.severity])}>{f.severity}</Badge>
              <span className="font-mono text-xs text-muted-foreground">{f.ruleId}</span>
              <span className="font-medium">{f.title}</span>
            </div>
            {f.path && <p className="font-mono text-xs text-muted-foreground break-all mt-1">{f.path}</p>}
            <p className="mt-1">{f.detail}</p>
            <p className="mt-1 text-muted-foreground">
              <span className="font-medium text-foreground">Fix:</span> {f.fix}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
