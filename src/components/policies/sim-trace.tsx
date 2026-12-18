"use client";

/** The decision and the rule-by-rule trace. */
import { CheckCircle2, CircleDashed, CircleHelp, MinusCircle, XCircle } from "lucide-react";
import { ConceptPopover } from "@/components/learning/concept-popover";
import type { SimResult } from "@/lib/policy/types";
import { cn } from "@/lib/utils";

export const ACTION_LABEL: Record<string, string> = {
  ACTION_ALLOW: "Allow",
  ACTION_DENY: "Block",
  ACTION_MFA_ALWAYS: "MFA always",
  ACTION_MFA_PER_SESSION: "MFA per session",
  ACTION_ALLOW_OVERRIDE: "Allow (override)",
  ACTION_MFA_OVERRIDE: "MFA (override)",
  ACTION_DENY_OVERRIDE: "Block (override)",
  UNDETERMINED: "Can't tell",
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a;

const TONE: Record<string, string> = {
  ACTION_ALLOW: "bg-emerald-700 text-white",
  ACTION_DENY: "bg-red-700 text-white",
  ACTION_DENY_OVERRIDE: "bg-red-700 text-white",
};

const STATUS = {
  matched: { icon: CheckCircle2, text: "matched", cls: "text-emerald-800 dark:text-emerald-300" },
  "not-matched": { icon: XCircle, text: "didn't match", cls: "text-muted-foreground" },
  unknown: { icon: CircleHelp, text: "can't simulate", cls: "text-amber-800 dark:text-amber-300" },
  skipped: { icon: MinusCircle, text: "not reached", cls: "text-muted-foreground" },
} as const;

export function SimTrace({ result }: { result: SimResult }) {
  const d = String(result.decision);
  return (
    <div className="space-y-3" data-testid="ps-result" data-decision={d}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Decision</span>
        <span className={cn("rounded-md px-2 py-0.5 text-sm font-semibold", TONE[d] ?? "bg-amber-200 text-amber-950")} data-testid="ps-decision">
          {actionLabel(d)}
        </span>
        {result.firstMatch && (
          <span className="text-sm">
            by <span className="font-mono">{result.firstMatch}</span> <ConceptPopover term="policy_first_match" />
          </span>
        )}
        {result.alwaysRunMatches.length > 0 && (
          <span className="text-xs text-muted-foreground">
            plus alwaysRun: {result.alwaysRunMatches.join(", ")} <ConceptPopover term="policy_always_run" />
          </span>
        )}
      </div>
      {result.notes.map((n) => (
        <p key={n} className="text-xs text-amber-900 dark:text-amber-200">{n}</p>
      ))}
      <ol className="space-y-1.5" data-testid="ps-trace">
        {result.rules.map((r, i) => {
          const s = STATUS[r.status];
          const Icon = s.icon;
          return (
            <li key={`${r.ruleId}-${i}`} className="rounded-md border px-3 py-2" data-rule={r.ruleName} data-status={r.status}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-xs text-muted-foreground w-5">{i + 1}.</span>
                <span className="font-mono">{r.ruleName}</span>
                {r.alwaysRun && <span className="rounded bg-muted px-1.5 text-[11px]">alwaysRun</span>}
                <span className="text-xs">→ {actionLabel(String(r.action))}</span>
                <span className={cn("ml-auto inline-flex items-center gap-1 text-xs", s.cls)}>
                  <Icon className="h-3.5 w-3.5" aria-hidden /> {s.text}
                </span>
              </div>
              {r.attributes.length === 0 && r.status !== "skipped" && (
                <p className="pl-7 text-xs text-muted-foreground">No conditions: matches everyone.</p>
              )}
              {r.attributes.length > 0 && (
                <ul className="pl-7 mt-1 space-y-0.5">
                  {r.attributes.map((a, j) => (
                    <li key={j} className="text-xs flex gap-1.5">
                      <span className="shrink-0">
                        {a.outcome === "match" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
                        ) : a.outcome === "no-match" ? (
                          <XCircle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        ) : (
                          <CircleDashed className="h-3.5 w-3.5 text-amber-700" aria-hidden />
                        )}
                        <span className="sr-only">{a.outcome === "match" ? "true:" : a.outcome === "no-match" ? "false:" : "unknown:"}</span>
                      </span>
                      <span>
                        {a.label} <span className="text-muted-foreground">({a.why})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
