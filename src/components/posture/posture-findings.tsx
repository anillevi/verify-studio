"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { usePosture } from "@/components/posture/use-posture-state";
import { getVerifyAdminUrl } from "@/lib/modules";
import { cn } from "@/lib/utils";
import type { PostureFinding, PostureSeverity } from "@/lib/posture/types";

const PAGE = 50;

export const SEVERITY_CHIP: Record<PostureSeverity, string> = {
  critical: "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300",
  high: "border-orange-500/45 bg-orange-500/15 text-orange-800 dark:text-orange-300",
  medium: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  low: "border-sky-500/45 bg-sky-500/15 text-sky-800 dark:text-sky-300",
};

function FindingRow({ f, tenantUrl, open, toggle }: { f: PostureFinding; tenantUrl: string; open: boolean; toggle: () => void }) {
  return (
    <li className="border-b border-border last:border-0" data-testid={`finding-${f.key}`} data-rule={f.ruleId}>
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-muted/40">
        {open ? <ChevronDown className="h-4 w-4 mt-0.5 shrink-0" /> : <ChevronRight className="h-4 w-4 mt-0.5 shrink-0" />}
        <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase shrink-0", SEVERITY_CHIP[f.severity])}>{f.severity}</span>
        <span className="min-w-0">
          <span className="block text-[13px] font-medium">{f.title}</span>
          <span className="block text-xs text-muted-foreground">
            {f.resourceName} · {f.resourceType} · <code>{f.ruleId}</code> v{f.ruleVersion}
          </span>
        </span>
      </button>
      {open ? (
        <div className="px-11 pb-4 space-y-2 text-[13px]" data-testid={`finding-detail-${f.key}`}>
          <p><span className="font-medium">Found: </span>{f.detail}</p>
          <p><span className="font-medium">Why it matters: </span>{f.rationale}</p>
          <p><span className="font-medium">Fix: </span>{f.fix}</p>
          <p>
            <span className="font-medium">Where: </span>
            <span data-testid="finding-console-path">{f.consolePath}</span>{" "}
            <a href={getVerifyAdminUrl(tenantUrl, f.adminPath)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary underline">
              open console <ExternalLink className="h-3 w-3" />
            </a>
          </p>
          {f.studioHref ? (
            <p>
              <Link href={f.studioHref} className="text-primary underline" data-testid="finding-studio-link">
                Learn and fix it in Verify Studio
              </Link>
            </p>
          ) : null}
          {f.limits ? <p className="text-xs text-muted-foreground">Limits: {f.limits}</p> : null}
          <ul className="text-xs space-y-0.5">
            {f.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer" className="underline text-muted-foreground">{s.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

export function PostureFindings() {
  const { report } = usePosture();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [severity, setSeverity] = useState<"all" | PostureSeverity>("all");
  const [shown, setShown] = useState(PAGE);
  if (!report) return null;
  const all = report.findings.filter((f) => severity === "all" || f.severity === severity);
  const list = all.slice(0, shown);
  return (
    <section className="rounded-lg border border-border bg-card" data-testid="posture-findings">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border">
        <h2 className="text-sm font-semibold">Findings ({report.findings.length})</h2>
        <label className="text-xs flex items-center gap-2">
          Severity
          <select value={severity} onChange={(e) => { setSeverity(e.target.value as typeof severity); setShown(PAGE); }} className="rounded border border-border bg-background px-2 py-1 text-xs">
            <option value="all">All</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>
      {list.length ? (
        <ul>
          {list.map((f) => (
            <FindingRow key={f.key} f={f} tenantUrl={report.tenantUrl} open={Boolean(open[f.key])} toggle={() => setOpen((p) => ({ ...p, [f.key]: !p[f.key] }))} />
          ))}
        </ul>
      ) : null}
      {all.length > shown ? (
        <div className="px-4 py-3 border-t border-border">
          <button type="button" className="text-xs text-primary underline" onClick={() => setShown((n) => n + PAGE)} data-testid="posture-show-more">
            Show {Math.min(PAGE, all.length - shown)} more of {all.length - shown} remaining
          </button>
        </div>
      ) : null}
      {!all.length ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">No findings at this severity.</p>
      ) : null}
    </section>
  );
}
