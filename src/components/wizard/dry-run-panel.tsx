"use client";

/**
 * Dry run panel: what the create call would do, before it is made.
 * Lists the API calls, the settings that will be written, schema issues
 * against IBM's documented request body, and teaching findings.
 */
import React from "react";
import { AlertTriangle, Ban, Info, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConceptPopover } from "@/components/learning/concept-popover";
import type { CONCEPTS } from "@/lib/concepts";
import { useWizard } from "@/components/wizard/wizard-context";
import type { DryRunSeverity } from "@/lib/wizard/dry-run";
import { cn } from "@/lib/utils";

type ConceptTerm = keyof typeof CONCEPTS;

const SEVERITY: Record<DryRunSeverity, { label: string; icon: typeof Info; cls: string }> = {
  blocker: { label: "Blocker", icon: Ban, cls: "border-red-500/40 bg-red-500/10" },
  warning: { label: "Warning", icon: AlertTriangle, cls: "border-amber-500/40 bg-amber-500/10" },
  info: { label: "Note", icon: Info, cls: "border-border bg-surface-sunken" },
};

export function DryRunPanel() {
  const { dryRun, provisionedApp } = useWizard();
  if (provisionedApp) return null;
  const order: DryRunSeverity[] = ["blocker", "warning", "info"];
  const findings = [...dryRun.findings].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));

  return (
    <Card data-testid="wizard-dry-run" data-can-create={dryRun.canCreate}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-primary" />
          Dry run: what will happen
        </CardTitle>
        <CardDescription>
          Nothing has been sent yet. Read this before you create the app: it is what an experienced admin checks.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <section aria-label="API calls">
          <h3 className="font-semibold mb-1.5">API calls, in order</h3>
          <ol className="space-y-1 list-decimal pl-5">
            {dryRun.calls.map((c) => (
              <li key={c.path}>
                <code className="font-mono">
                  {c.method} {c.path}
                </code>{" "}
                <span className="text-muted-foreground">— {c.why}</span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-label="Settings to be written">
          <h3 className="font-semibold mb-1.5">Settings that will be written</h3>
          <table className="w-full">
            <tbody>
              {dryRun.changes.map((c) => (
                <tr key={c.field} className="border-t border-border/60">
                  <td className="py-1 pr-2 align-top">
                    <span className="text-emerald-500 font-mono mr-1">+</span>
                    {c.field}
                  </td>
                  <td className="py-1 font-mono break-all">{c.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-label="Findings" className="space-y-2">
          <h3 className="font-semibold">
            Findings{" "}
            {findings.length === 0 ? <span className="text-muted-foreground font-normal">— none, looks good</span> : null}
          </h3>
          {findings.map((f) => {
            const sev = SEVERITY[f.severity];
            const Icon = sev.icon;
            return (
              <div
                key={f.id}
                className={cn("rounded-md border p-2.5 space-y-0.5", sev.cls)}
                data-finding={f.id}
                data-severity={f.severity}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <Badge variant="outline" className="text-[10px]">
                    {sev.label}
                  </Badge>
                  {f.title}
                  {f.conceptId ? <ConceptPopover term={f.conceptId as ConceptTerm} /> : null}
                </div>
                <p className="text-muted-foreground leading-relaxed">{f.detail}</p>
              </div>
            );
          })}
        </section>
      </CardContent>
    </Card>
  );
}
