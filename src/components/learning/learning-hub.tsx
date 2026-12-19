"use client";

import { useMemo, useState } from "react";
import { BookOpenCheck, CheckCircle2, Circle, Download, Globe, GraduationCap, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LiveLeftovers } from "@/components/learning/live-leftovers";
import { PracticeItemRunner } from "@/components/learning/practice-item-runner";
import { QuizRunner } from "@/components/learning/quiz-runner";
import { useLearningProgress } from "@/components/learning/use-learning-progress";
import { CONCEPTS } from "@/lib/concepts";
import { LEARNING_PATHS, isPracticeItem } from "@/lib/learning/content";
import { dueReviews, exportProgressReport, reviewConcept } from "@/lib/learning/progress";
import { cn } from "@/lib/utils";

const AVAILABLE_PATHS = LEARNING_PATHS.filter((p) => p.status === "available");

export function LearningHub({ initialPathId }: { initialPathId?: string }) {
  const { progress, loaded, update, reset } = useLearningProgress();
  const [pathId, setPathId] = useState(
    AVAILABLE_PATHS.some((p) => p.id === initialPathId) ? initialPathId! : AVAILABLE_PATHS[0].id
  );
  const path = AVAILABLE_PATHS.find((p) => p.id === pathId) ?? AVAILABLE_PATHS[0];
  const choosePath = (id: string) => {
    setPathId(id);
    setSelectedId(null);
    const url = new URL(window.location.href);
    url.searchParams.set("path", id);
    window.history.replaceState(null, "", url);
  };
  const firstOpen = path.items.find((i) => progress.items[i.id]?.status !== "completed") ?? path.items[0];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = path.items.find((i) => i.id === (selectedId ?? firstOpen.id)) ?? path.items[0];
  const completed = path.items.filter((i) => progress.items[i.id]?.status === "completed").length;
  const liveDone = path.items.filter((i) => progress.items[i.id]?.liveCompletedAt).length;
  const due = useMemo(() => dueReviews(progress), [progress]);

  const download = () => {
    const report = exportProgressReport(progress, LEARNING_PATHS);
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verify-studio-learning-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <GraduationCap className="h-4 w-4" />
            <span>Learn IBM Verify by doing</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">{path.title}</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            {path.summary} Progress is saved only in this browser.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={download} data-testid="learning-export">
            <Download /> Export progress
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (window.confirm("Reset all learning progress in this browser?")) reset();
            }}
          >
            <RotateCcw /> Reset
          </Button>
        </div>
      </div>

      <div role="tablist" aria-label="Learning paths" className="flex flex-wrap gap-1.5">
        {AVAILABLE_PATHS.map((p) => {
          const done = p.items.filter((i) => progress.items[i.id]?.status === "completed").length;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === path.id}
              onClick={() => choosePath(p.id)}
              data-testid={`learning-path-${p.id}`}
              className={cn(
                "rounded-md border px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-colors",
                p.id === path.id ? "border-primary bg-card" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {p.title}{" "}
              <span className="text-xs text-muted-foreground">
                {done}/{p.items.length}
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-1.5" aria-label="Path progress">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span data-testid="learning-progress-label">
            {loaded ? `${completed} of ${path.items.length} complete` : "Loading progress…"}
            {loaded && liveDone ? (
              <span className="ml-2" data-testid="learning-live-count">
                · {liveDone} done on a real tenant
              </span>
            ) : null}
          </span>
          <span>{path.audience}</span>
        </div>
        <div
          className="h-2 rounded-full bg-secondary overflow-hidden"
          role="progressbar"
          aria-label={`${path.title} progress`}
          aria-valuemin={0}
          aria-valuemax={path.items.length}
          aria-valuenow={completed}
        >
          <div className="h-full bg-primary transition-[width]" style={{ width: `${(completed / path.items.length) * 100}%` }} />
        </div>
      </div>

      <LiveLeftovers />

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <nav aria-label="Path items" className="space-y-1">
          {path.items.map((item, idx) => {
            const st = progress.items[item.id]?.status;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                aria-current={item.id === selected.id ? "step" : undefined}
                data-testid={`learning-nav-${item.id}`}
                className={cn(
                  "w-full flex items-start gap-2 rounded-md px-3 py-2 text-left text-[13px] transition-colors cursor-pointer",
                  item.id === selected.id ? "bg-card shadow-xs border-l-2 border-l-primary" : "hover:bg-secondary/70"
                )}
              >
                {st === "completed" ? (
                  <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" aria-label="Completed" />
                ) : (
                  <Circle className={cn("h-4 w-4 mt-0.5 shrink-0", st ? "text-primary" : "text-muted-foreground")} aria-label={st ? "In progress" : "Not started"} />
                )}
                <span>
                  <span className="block font-medium">
                    {idx + 1}. {item.title}
                  </span>
                  <span className="text-xs text-muted-foreground capitalize">
                    {item.kind} · {item.minutes} min
                  </span>
                  {progress.items[item.id]?.liveCompletedAt ? (
                    <span className="flex items-center gap-1 text-xs text-blue-700 dark:text-blue-300">
                      <Globe className="h-3 w-3" aria-hidden /> Done on a real tenant
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}

          <div className="pt-4 space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <BookOpenCheck className="h-3.5 w-3.5" /> Review queue ({due.length} due)
            </h2>
            {due.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing due. Concepts from quizzes come back here on a spaced schedule.</p>
            ) : (
              <ul className="space-y-2" data-testid="review-queue">
                {due.slice(0, 5).map((c) => {
                  const concept = CONCEPTS[c.conceptId];
                  return (
                    <li key={c.conceptId} className="rounded border border-border p-2 text-xs space-y-1.5">
                      <div className="font-medium">{concept?.term ?? c.conceptId}</div>
                      {concept ? <p className="text-muted-foreground">{concept.whatItIs}</p> : null}
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => update((p) => reviewConcept(p, c.conceptId, 2))}>
                          Still fuzzy
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => update((p) => reviewConcept(p, c.conceptId, 5))}>
                          Got it
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="pt-4 space-y-1">
            <h2 className="text-xs font-semibold text-muted-foreground">More paths</h2>
            {LEARNING_PATHS.filter((p) => p.status === "planned").map((p) => (
              <div key={p.id} className="flex items-center justify-between text-xs px-1 py-0.5">
                <span>{p.title}</span>
                <Badge variant="secondary">Planned</Badge>
              </div>
            ))}
          </div>
        </nav>

        <Card>
          <CardContent className="p-5">
            {isPracticeItem(selected) ? (
              <PracticeItemRunner key={selected.id} item={selected} itemProgress={progress.items[selected.id]} update={update} />
            ) : (
              <QuizRunner key={selected.id} quiz={selected} itemProgress={progress.items[selected.id]} update={update} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
