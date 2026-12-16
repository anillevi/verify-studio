"use client";

/** The server-side helpdesk log for this tenant, plus a copyable ticket note. */
import React, { useState } from "react";
import { Check, Copy, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useRescue } from "@/components/mfa/rescue-context";
import { cn } from "@/lib/utils";

const PHASE_STYLE: Record<string, string> = {
  executed: "text-emerald-700 dark:text-emerald-300",
  previewed: "text-muted-foreground",
  refused: "text-amber-700 dark:text-amber-300",
  failed: "text-red-600 dark:text-red-400",
};

export function HelpdeskAuditLog() {
  const { audit, isDemo, tenantLabel } = useRescue();
  const [copied, setCopied] = useState(false);
  const executed = audit.filter((e) => e.phase === "executed");

  const copy = async () => {
    const lines = [
      `## IBM Verify MFA Rescue — ${tenantLabel}`,
      ...executed.map(
        (e) => `- ${new Date(e.at).toLocaleString()} · ${e.ticket} · ${e.userName ?? e.userId} · ${e.request} · verified by: ${e.verification}`
      ),
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Card data-testid="helpdesk-audit">
      <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-primary" /> Helpdesk log
          </CardTitle>
          <CardDescription>
            Recorded by the server for every preview, refusal and change
            {isDemo ? " (practice tenant: resets with the scenario)" : " — also in .verify-workbench/helpdesk-audit.jsonl"}.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" disabled={!executed.length} onClick={() => void copy()}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy ticket note"}
        </Button>
      </CardHeader>
      <CardContent>
        {audit.length === 0 ? (
          <p className="text-xs text-muted-foreground">No helpdesk actions yet.</p>
        ) : (
          <ol className="space-y-1 text-xs font-mono max-h-64 overflow-y-auto">
            {audit.slice(0, 30).map((e, i) => (
              <li key={`${e.at}-${i}`} data-phase={e.phase} className="flex flex-wrap gap-x-2">
                <span className="text-muted-foreground">{new Date(e.at).toLocaleTimeString()}</span>
                <span className={cn("font-semibold", PHASE_STYLE[e.phase])}>{e.phase}</span>
                <span>{e.ticket ?? "—"}</span>
                <span>{e.userName ?? e.userId}</span>
                <span className="text-muted-foreground">{e.request ?? e.action}</span>
                {e.detail ? <span className="basis-full pl-4 font-sans text-muted-foreground">{e.detail}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
