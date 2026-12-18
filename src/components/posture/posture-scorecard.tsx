"use client";

import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { usePosture } from "@/components/posture/use-posture-state";
import { cn } from "@/lib/utils";
import type { PosturePillar } from "@/lib/posture/types";

const PILLARS: { id: PosturePillar; label: string; hint: string }[] = [
  { id: "nhi", label: "API clients", hint: "Machine credentials and their entitlements" },
  { id: "apps", label: "Applications", hint: "OIDC and SAML sign-in settings" },
  { id: "policies", label: "Access policies", hint: "When MFA is asked for" },
  { id: "telemetry", label: "Recent events", hint: "Failures in the last 24 hours" },
  { id: "governance", label: "Identity & governance", hint: "Identity sources, account lifecycle and data privacy" },
];

const gradeTone = (g: string) =>
  g === "A" || g === "B"
    ? "border-emerald-500/50 text-emerald-700 dark:text-emerald-300"
    : g === "C"
      ? "border-amber-500/50 text-amber-700 dark:text-amber-300"
      : "border-red-500/50 text-red-700 dark:text-red-300";

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 160;
  const h = 36;
  const step = w / (points.length - 1);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(h - (p / 100) * h).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Score trend: ${points.join(", ")}`} className="text-primary">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function PostureScorecard() {
  const { report, diff, history } = usePosture();
  if (!report) return null;
  const delta = diff?.scoreDelta ?? 0;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4" data-testid="posture-scorecard">
      <Card>
        <CardContent className="pt-5 flex flex-col items-center text-center gap-3">
          <div className="text-xs text-muted-foreground truncate max-w-full">{report.tenantLabel}</div>
          <div className={cn("h-24 w-24 rounded-2xl border-2 flex flex-col items-center justify-center", gradeTone(report.grade))}>
            <span className="text-4xl font-bold leading-none" data-testid="posture-grade">{report.grade}</span>
            <span className="text-xs font-mono mt-1" data-testid="posture-score">{report.score}/100</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {report.counts.critical} critical · {report.counts.high} high · {report.counts.medium} medium · {report.counts.low} low
          </p>
          {report.counts.critical ? (
            <p className="text-[11px] text-red-700 dark:text-red-300">A critical finding caps the score below 70.</p>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {PILLARS.map((p) => {
              const v = report.pillarScores[p.id];
              return (
                <div key={p.id} className="rounded-md border border-border bg-surface-sunken px-3 py-2" title={p.hint}>
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    {p.label}
                    {p.id === "nhi" ? <ConceptPopover term="nhi_blast_radius" /> : null}
                  </div>
                  <div className="text-xl font-bold tabular-nums" data-testid={`pillar-${p.id}`}>
                    {v === null ? <span className="text-sm font-normal text-muted-foreground">not checked</span> : v}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs" data-testid="posture-trend">
            <Sparkline points={history.map((h) => h.score)} />
            {diff ? (
              <span className="flex items-center gap-1">
                {delta > 0 ? <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600" /> : delta < 0 ? <ArrowDownRight className="h-3.5 w-3.5 text-red-600" /> : <Minus className="h-3.5 w-3.5" />}
                <span data-testid="posture-delta">
                  {delta > 0 ? "+" : ""}
                  {delta} since {new Date(diff.previousScannedAt).toLocaleTimeString()}: {diff.fixed.length} fixed, {diff.added.length} new
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">First scan of this tenant. Rescan after a fix to see the change.</span>
            )}
            {diff?.rulesChanged.length ? (
              <span className="text-amber-700 dark:text-amber-300">Rules updated since then: {diff.rulesChanged.join(", ")}</span>
            ) : null}
          </div>
          {diff?.fixed.length ? (
            <ul className="text-xs text-emerald-700 dark:text-emerald-300" data-testid="posture-fixed">
              {diff.fixed.map((f) => (
                <li key={f.key}>✓ Fixed: {f.key.split(":")[0]} on {f.name}</li>
              ))}
            </ul>
          ) : null}
          <p className="text-[11px] text-muted-foreground">
            Rules checked against IBM&apos;s documentation on {report.rulesVerifiedAt}. {report.counts.passedRules} rules passed
            {report.counts.skippedRules ? `, ${report.counts.skippedRules} couldn't run (see Rules)` : ""}.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
