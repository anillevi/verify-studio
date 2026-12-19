"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  FlaskConical,
  Globe,
  Lightbulb,
  Loader2,
  Play,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStudio } from "@/components/providers/studio-provider";
import { LiveItemPanel } from "@/components/learning/live-item-panel";
import type { MissionOrLab } from "@/lib/learning/content";
import { markCompleted, markStarted, recordHint, type ItemProgress, type LearningProgress } from "@/lib/learning/progress";

interface CheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
}

interface CheckRun {
  passed: boolean;
  scenarioMatches: boolean;
  results: CheckResult[];
}

const HINT_LABELS = ["Show a nudge", "Show a pointer", "Show the solution"];

async function postLearning(action: "start" | "check", itemId: string) {
  const res = await fetch("/api/learning", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, itemId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.messageDescription || `Request failed (${res.status})`);
  return data;
}

export function PracticeItemRunner({
  item,
  itemProgress,
  update,
}: {
  item: MissionOrLab;
  itemProgress?: ItemProgress;
  update: (fn: (p: LearningProgress) => LearningProgress) => void;
}) {
  const { demoMode, setDemoMode, tenants, activeTenantId } = useStudio();
  const liveTenants = tenants.filter((t) => !t.isDemo);
  const [mode, setMode] = useState<"practice" | "live">("practice");
  const [liveTenantId, setLiveTenantId] = useState<string | null>(null);
  const [liveText, setLiveText] = useState<{ ticket?: string; steps?: { text: string; href?: string }[] }>({});
  const onTicket = useCallback((t: { ticket?: string; steps?: { text: string; href?: string }[] }) => setLiveText(t), []);
  const chosenLive =
    liveTenants.find((t) => t.id === liveTenantId) ?? liveTenants.find((t) => t.id === activeTenantId) ?? liveTenants[0] ?? null;
  const ticket = mode === "live" ? (liveText.ticket ?? item.ticket) : item.ticket;
  const steps = mode === "live" && liveText.steps ? liveText.steps : item.steps;
  const [busy, setBusy] = useState<"start" | "check" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<CheckRun | null>(null);
  const hintsShown = itemProgress?.hintsUsed ?? 0;
  const started = Boolean(itemProgress);
  const completed = itemProgress?.status === "completed";

  const start = async () => {
    setBusy("start");
    setError(null);
    setRun(null);
    try {
      await postLearning("start", item.id);
      // Practice happens on the practice tenant, never on a live one.
      if (!demoMode) setDemoMode(true);
      update((p) => markStarted(p, item.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("check");
    setError(null);
    try {
      const data = (await postLearning("check", item.id)) as CheckRun;
      setRun(data);
      if (data.passed) update((p) => markCompleted(p, item.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const hints = [item.hints.nudge, item.hints.pointer, item.hints.solution];

  return (
    <article className="space-y-4" data-testid={`learning-item-${item.id}`} aria-labelledby={`title-${item.id}`}>
      <header className="space-y-1">
        <div className="flex items-center gap-2 text-xs">
          <Badge variant={item.kind === "lab" ? "warning" : "info"}>
            {item.kind === "lab" ? <FlaskConical className="h-3 w-3" /> : null}
            {item.kind === "lab" ? "Break/fix lab" : "Mission"}
          </Badge>
          <span className="text-muted-foreground">~{item.minutes} min</span>
          {completed ? <Badge variant="success">Completed</Badge> : null}
          {itemProgress?.liveCompletedAt ? (
            <Badge variant="info" data-testid="live-done-badge" title={`Passed on ${itemProgress.liveTenantLabel ?? "a live tenant"}`}>
              <Globe className="h-3 w-3" aria-hidden /> Done on a real tenant
            </Badge>
          ) : null}
        </div>
        <h2 id={`title-${item.id}`} className="text-xl font-semibold tracking-tight">
          {item.title}
        </h2>
        <p className="text-[14px] text-muted-foreground">{item.why}</p>
      </header>

      {ticket ? (
        <blockquote className="rounded-md border-l-4 border-amber-500 bg-amber-500/10 px-4 py-3 text-[14px]">
          {ticket}
        </blockquote>
      ) : null}

      <fieldset className="flex flex-wrap items-center gap-3 text-[14px]" data-testid="learning-mode">
        <legend className="sr-only">Where to run</legend>
        <label className="flex items-center gap-1.5">
          <input type="radio" name={`mode-${item.id}`} checked={mode === "practice"} onChange={() => setMode("practice")} data-testid="mode-practice" />
          Practice tenant (safe, instant)
        </label>
        <label className={`flex items-center gap-1.5 ${liveTenants.length ? "" : "opacity-60"}`}>
          <input
            type="radio"
            name={`mode-${item.id}`}
            checked={mode === "live"}
            onChange={() => setMode("live")}
            disabled={liveTenants.length === 0}
            data-testid="mode-live"
          />
          My tenant
        </label>
        {mode === "live" && liveTenants.length > 1 ? (
          <select
            className="rounded border border-border bg-background px-2 py-1 text-[14px]"
            value={chosenLive?.id ?? ""}
            onChange={(e) => setLiveTenantId(e.target.value)}
            aria-label="Live tenant"
            data-testid="live-tenant-select"
          >
            {liveTenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.environment})
              </option>
            ))}
          </select>
        ) : null}
        {liveTenants.length === 0 ? <span className="text-xs text-muted-foreground">Add a tenant on the Tenants page to run labs on it.</span> : null}
      </fieldset>

      {mode === "live" && chosenLive ? (
        <LiveItemPanel key={`${item.id}:${chosenLive.id}`} item={item} tenantId={chosenLive.id} update={update} onTicket={onTicket} />
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={start} disabled={busy !== null} data-testid="learning-start">
          {busy === "start" ? <Loader2 className="animate-spin" /> : started ? <RefreshCw /> : <Play />}
          {started ? "Restart (reset practice tenant)" : `Start ${item.kind}`}
        </Button>
        <Button variant="outline" onClick={check} disabled={busy !== null || !started} data-testid="learning-check">
          {busy === "check" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
          Check my work
        </Button>
        <span className="text-xs text-muted-foreground">
          Runs on the practice tenant (scenario <code className="font-mono">{item.scenario}</code>). Nothing touches a live tenant.
        </span>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <section aria-label="Steps">
        <h3 className="text-sm font-semibold mb-2">Steps</h3>
        <ol className="list-decimal pl-5 space-y-1.5 text-[14px]">
          {steps.map((s, i) => (
            <li key={i}>
              {s.text}{" "}
              {s.href ? (
                <Link href={s.href} className="text-primary underline underline-offset-4">
                  Open →
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Checks" aria-live="polite">
        <h3 className="text-sm font-semibold mb-2">Auto-checks</h3>
        <ul className="space-y-1.5 text-[14px]" data-testid="learning-check-results">
          {item.checks.map((c) => {
            const r = run?.results.find((x) => x.id === c.id);
            return (
              <li key={c.id} className="flex items-start gap-2" data-check-id={c.id} data-passed={r ? String(r.passed) : "unknown"}>
                {r ? (
                  r.passed ? (
                    <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" aria-label="Passed" />
                  ) : (
                    <XCircle className="h-4 w-4 mt-0.5 text-red-500 shrink-0" aria-label="Not yet" />
                  )
                ) : (
                  <Circle className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" aria-label="Not checked" />
                )}
                <span>
                  {c.label}
                  {r?.detail ? <span className="block text-xs text-muted-foreground">{r.detail}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        {run?.passed ? (
          <div className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-[14px]" data-testid="learning-passed">
            <strong>Done.</strong> {item.takeaway}
            <p className="mt-1 text-xs text-muted-foreground">In the real Admin Console: {item.adminConsolePath}</p>
          </div>
        ) : null}
      </section>
      </>
      )}

      <section aria-label="Hints">
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
          <Lightbulb className="h-4 w-4" /> Hints
        </h3>
        <ol className="space-y-1.5 text-[14px]">
          {hints.slice(0, hintsShown).map((h, i) => (
            <li key={i} className="rounded border border-border bg-surface-sunken px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground mr-1">{["Nudge", "Pointer", "Solution"][i]}:</span>
              {h}
            </li>
          ))}
        </ol>
        {hintsShown < 3 ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-1"
            onClick={() => update((p) => recordHint(p, item.id, hintsShown + 1))}
            data-testid="learning-hint"
          >
            {HINT_LABELS[hintsShown]}
          </Button>
        ) : null}
      </section>

      <footer className="text-xs text-muted-foreground space-y-0.5">
        <div>Admin Console location: {item.adminConsolePath}</div>
        <div className="flex flex-wrap gap-x-3">
          Sources:
          {item.sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">
              {s.label} <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      </footer>
    </article>
  );
}
