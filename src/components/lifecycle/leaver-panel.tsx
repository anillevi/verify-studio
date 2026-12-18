"use client";

/** Leaver simulator and lifecycle findings for Lifecycle & Access Reviews. */
import { ShieldAlert } from "lucide-react";
import type { LifecycleView } from "@/lib/lifecycle/model";
import { leaverOutcome, type LeaverEvent, type LifecycleFinding } from "@/lib/lifecycle/leaver";

const OUTCOME_STYLE: Record<string, string> = {
  removed: "text-emerald-800 dark:text-emerald-300",
  suspended: "text-emerald-800 dark:text-emerald-300",
  kept: "text-red-700 dark:text-red-400",
  unknown: "text-amber-800 dark:text-amber-300",
};
const OUTCOME_LABEL: Record<string, string> = { removed: "Removed", suspended: "Suspended", kept: "Account stays", unknown: "Not documented" };

export function LeaverSimulator({ apps, event, setEvent }: { apps: LifecycleView[]; event: LeaverEvent; setEvent: (e: LeaverEvent) => void }) {
  return (
    <section aria-labelledby="lc-leaver" className="space-y-3">
      <h2 id="lc-leaver" className="text-lg font-semibold">What happens when someone leaves?</h2>
      <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Leaver event">
        {(
          [
            ["entitlement-removed", "Their access to the app is removed"],
            ["user-disabled", "They're disabled in Verify"],
          ] as const
        ).map(([v, label]) => (
          <label key={v} className="inline-flex items-center gap-2">
            <input type="radio" name="lc-event" data-testid={`lc-event-${v}`} checked={event === v} onChange={() => setEvent(v)} />
            {label}
          </label>
        ))}
      </div>
      <ul className="space-y-2" data-testid="lc-outcomes">
        {apps.map((a) => {
          const r = leaverOutcome(a, event);
          return (
            <li key={a.appId} data-app={a.appId} data-outcome={r.outcome} className="rounded-md border p-3 text-sm">
              <p className="flex justify-between gap-2">
                <span className="font-medium">{a.name}</span>
                <span className={`font-medium ${OUTCOME_STYLE[r.outcome]}`}>{OUTCOME_LABEL[r.outcome]}</span>
              </p>
              <p className="mt-1">{r.text}</p>
              {r.ibm && <p className="mt-1 text-xs text-muted-foreground">IBM: {r.ibm}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SEV: Record<LifecycleFinding["severity"], string> = {
  high: "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200",
  medium: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  low: "border-slate-300 bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-200",
  info: "border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
};

export function LifecycleFindings({ findings }: { findings: LifecycleFinding[] }) {
  if (!findings.length) return <p className="text-sm text-emerald-800 dark:text-emerald-300" data-testid="lc-findings">No findings.</p>;
  return (
    <ul className="space-y-2" data-testid="lc-findings">
      {findings.map((f, i) => (
        <li key={`${f.id}-${f.appId ?? i}`} data-finding={f.id} className={`rounded-md border p-3 text-sm ${SEV[f.severity]}`}>
          <p className="font-medium flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="h-4 w-4" aria-hidden />
              <span className="uppercase text-[11px] tracking-wide">{f.severity}</span>
            </span>
            {f.title}
          </p>
          <p className="mt-1">{f.detail}</p>
          <p className="mt-1 text-xs">Fix: {f.fix}</p>
        </li>
      ))}
    </ul>
  );
}
