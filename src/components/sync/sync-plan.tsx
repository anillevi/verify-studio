"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Play, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useSync } from "@/components/sync/use-sync-state";
import { cn } from "@/lib/utils";
import type { PlanStep } from "@/lib/sync/diff";

const fmt = (v: unknown) => (v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));

const ACTION_TONE = {
  create: "border-emerald-500/50 text-emerald-700 dark:text-emerald-300",
  update: "border-sky-500/50 text-sky-700 dark:text-sky-300",
  skip: "border-border text-muted-foreground",
} as const;

function StepRow({ step }: { step: PlanStep }) {
  const s = useSync();
  const checked = s.selected.includes(step.id);
  const result = s.results?.find((r) => r.stepId === step.id);
  return (
    <li className="px-4 py-3 border-b border-border last:border-0 space-y-2" data-testid={`sync-step-${step.id}`} data-action={step.action} data-weaker={step.weakensSecurity}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {step.action !== "skip" ? (
          <input type="checkbox" checked={checked} onChange={() => s.toggleStep(step.id)} aria-label={`Include ${step.name}`} data-testid={`sync-select-${step.id}`} />
        ) : null}
        <span className={cn("rounded border px-1.5 py-0.5 text-[10px] uppercase", ACTION_TONE[step.action])}>{step.action}</span>
        <span className="font-medium">{step.name}</span>
        <span className="text-xs text-muted-foreground">{step.kind}</span>
        {step.call ? <code className="text-[11px] text-muted-foreground">{step.call}</code> : null}
        {step.weakensSecurity ? (
          <span className="inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-300">
            <ShieldAlert className="h-3.5 w-3.5" /> weakens security
          </span>
        ) : null}
        {result ? (
          <span className={cn("text-xs", result.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300")} data-testid={`sync-result-${step.id}`}>
            {result.ok ? "✓ applied" : `✗ ${result.detail}`}
          </span>
        ) : null}
      </div>
      {step.reason ? <p className="text-xs text-muted-foreground">{step.reason}</p> : null}
      {step.fields.length ? (
        <table className="w-full text-[11px] font-mono">
          <thead className="text-muted-foreground">
            <tr className="text-left">
              <th className="font-normal pr-2">Field</th>
              <th className="font-normal pr-2">Now in target</th>
              <th className="font-normal">After promotion</th>
            </tr>
          </thead>
          <tbody>
            {step.fields.map((f) => (
              <tr key={f.path} className={cn(f.security?.direction === "weaker" && "bg-red-500/10")}>
                <td className="pr-2 align-top">{f.path}</td>
                <td className="pr-2 align-top break-all">{fmt(f.from)}</td>
                <td className="align-top break-all">
                  {fmt(f.to)}
                  {f.security ? <div className="font-sans text-[11px] text-muted-foreground">{f.security.note}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {step.weakensSecurity && checked ? (
        <label className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
          <input type="checkbox" checked={s.accepted.includes(step.id)} onChange={() => s.toggleAccept(step.id)} data-testid={`sync-accept-${step.id}`} />
          I&apos;ve reviewed this and accept the weaker setting in {s.target.label}
        </label>
      ) : null}
    </li>
  );
}

export function SyncPlanPane() {
  const s = useSync();
  const [typed, setTyped] = useState("");
  if (!s.source) return null;
  const weakerPending = s.plan?.steps.some((st) => s.selected.includes(st.id) && st.weakensSecurity && !s.accepted.includes(st.id));
  return (
    <section className="rounded-lg border border-border bg-card" data-testid="sync-plan">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border">
        <h2 className="text-sm font-semibold flex items-center gap-1">
          3 · Plan (dry run) against {s.target.label} <ConceptPopover term="semantic_config_drift" />
        </h2>
        <Button size="sm" onClick={() => void s.buildPlan()} disabled={!!s.busy} data-testid="sync-build-plan">
          {s.busy === "plan" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Build plan
        </Button>
      </div>
      {s.plan && s.diff ? (
        <>
          <p className="px-4 py-2 text-xs text-muted-foreground border-b border-border" data-testid="sync-summary">
            {s.plan.steps.filter((x) => x.action === "create").length} to create · {s.plan.steps.filter((x) => x.action === "update").length} to update ·{" "}
            {s.plan.steps.filter((x) => x.action === "skip").length} not promoted · {Object.values(s.diff.identical).reduce((a, b) => a + b, 0)} identical
            {s.diff.notCompared.length ? ` · not compared (couldn't read): ${s.diff.notCompared.join(", ")}` : ""}
          </p>
          {s.plan.steps.length ? (
            <ul>{s.plan.steps.map((st) => <StepRow key={st.id} step={st} />)}</ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted-foreground" data-testid="sync-in-sync">The target already matches the source.</p>
          )}
          <div className="px-4 py-3 border-t border-border space-y-2" data-testid="sync-apply">
            <h3 className="text-sm font-semibold">4 · Apply</h3>
            {s.writeLocked ? (
              <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> {s.target.label} is in read-only Safe Mode. The plan above is a dry run; unlock writes to apply.
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              The plan is checked again before anything is sent: if {s.target.label} changed since you built it, apply is refused. Nothing is deleted.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="w-64 rounded-md border border-border bg-background px-2 py-1 text-xs"
                placeholder={`Type ${s.target.label} to confirm`}
                aria-label="Type the target tenant name to confirm"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                data-testid="sync-confirm-target"
              />
              <Button
                size="sm"
                variant="destructive"
                disabled={!s.planId || !s.selected.length || s.writeLocked || weakerPending || typed.trim() !== s.target.label || !!s.busy}
                onClick={() => void s.apply(typed.trim()).then(() => setTyped(""))}
                data-testid="sync-apply-button"
              >
                {s.busy === "apply" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Apply {s.selected.length} step(s)
              </Button>
              {!s.planId && s.results ? <span className="text-xs text-muted-foreground">Plans are single use: build a new plan to apply more.</span> : null}
            </div>
            {s.results?.filter((r) => r.clientSecret).map((r) => (
              <div key={r.stepId} className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs space-y-1" data-testid="sync-new-secret">
                <p>New client secret for {r.stepId.replace(/^apiClients:/, "")}. It&apos;s shown once and not stored: copy it into your secret manager now.</p>
                <code className="block break-all select-all">{r.clientSecret}</code>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function SyncAuditPane() {
  const s = useSync();
  if (!s.audit.length) return null;
  return (
    <section className="rounded-lg border border-border bg-card" data-testid="sync-audit">
      <h2 className="text-sm font-semibold px-4 py-3 border-b border-border">5 · Promotion log ({s.target.label})</h2>
      <ul className="text-xs">
        {s.audit.slice(0, 20).map((e, i) => (
          <li key={i} className="px-4 py-1.5 border-b border-border last:border-0 flex flex-wrap gap-2" data-phase={e.phase}>
            <span className="text-muted-foreground">{new Date(e.at).toLocaleTimeString()}</span>
            <span className="font-medium">{e.phase}</span>
            {e.call ? <code>{e.call}</code> : null}
            {e.detail ? <span className="text-muted-foreground">{e.detail}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
