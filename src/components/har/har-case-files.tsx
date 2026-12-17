"use client";

/**
 * HAR case files: support tickets with a customer HAR. Opening one loads its
 * HAR in the browser (only "opened case X" goes to the server); the answer is
 * graded on the server so it can't be read from this bundle.
 */
import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHar } from "@/components/har/har-context";
import { studioFetch } from "@/lib/studio-fetch";
import type { SampleHarId } from "@/lib/har-samples";

interface PublicCase {
  id: string;
  sample: SampleHarId;
  title: string;
  ticket: string;
  question: string;
  options: { id: string; text: string }[];
  source: { label: string; url: string };
}
type Verdict = { correct: boolean; lesson?: string; hint?: string };

export function HarCaseFiles() {
  const { handleLoadSample } = useHar();
  const [cases, setCases] = useState<PublicCase[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [verdict, setVerdict] = useState<Record<string, Verdict>>({});

  useEffect(() => {
    studioFetch("/api/har/cases")
      .then((r) => r.json())
      .then((d: { cases?: PublicCase[] }) => setCases(d.cases ?? []))
      .catch(() => setCases([]));
  }, []);

  const open = async (c: PublicCase) => {
    setActive(c.id);
    handleLoadSample(c.sample);
    await studioFetch(`/api/har/cases?opened=${encodeURIComponent(c.id)}`).catch(() => null);
  };

  const submit = async (c: PublicCase) => {
    const res = await studioFetch("/api/har/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, answer: choice[c.id] }),
    });
    const v = (await res.json()) as Verdict;
    setVerdict((p) => ({ ...p, [c.id]: v }));
  };

  if (!cases.length) return null;
  return (
    <section id="cases" data-testid="har-case-files" className="rounded-lg border border-border bg-card p-4 space-y-3">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <BookOpen className="h-4 w-4" /> Case files: practise on real-looking tickets
      </h2>
      <p className="text-xs text-muted-foreground">
        Open a case to load the customer&apos;s HAR below, read the findings and timeline, then name the root cause.
      </p>
      <ul className="grid gap-2 md:grid-cols-2">
        {cases.map((c) => {
          const v = verdict[c.id];
          return (
            <li key={c.id} data-testid={`har-case-${c.id}`} className="rounded-md border border-border p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium">{c.title}</p>
                  <p className="text-xs text-muted-foreground">{c.ticket}</p>
                </div>
                <Button size="sm" variant={active === c.id ? "default" : "outline"} onClick={() => open(c)} data-testid={`har-case-open-${c.id}`}>
                  {active === c.id ? "Loaded" : "Open"}
                </Button>
              </div>
              {active === c.id ? (
                <fieldset className="space-y-1.5">
                  <legend className="text-xs font-medium">{c.question}</legend>
                  {c.options.map((o) => (
                    <label key={o.id} className="flex items-start gap-2 text-xs">
                      <input
                        type="radio"
                        name={`case-${c.id}`}
                        value={o.id}
                        checked={choice[c.id] === o.id}
                        onChange={() => setChoice((p) => ({ ...p, [c.id]: o.id }))}
                        data-testid={`har-case-${c.id}-opt-${o.id}`}
                      />
                      {o.text}
                    </label>
                  ))}
                  <Button size="sm" disabled={!choice[c.id]} onClick={() => submit(c)} data-testid={`har-case-submit-${c.id}`}>
                    Submit diagnosis
                  </Button>
                  {v ? (
                    <p
                      role="status"
                      data-testid={`har-case-verdict-${c.id}`}
                      data-correct={String(v.correct)}
                      className={v.correct ? "text-xs text-emerald-700 dark:text-emerald-300" : "text-xs text-amber-700 dark:text-amber-300"}
                    >
                      {v.correct ? <CheckCircle2 className="inline h-3.5 w-3.5 mr-1" /> : <XCircle className="inline h-3.5 w-3.5 mr-1" />}
                      {v.correct ? v.lesson : v.hint}
                    </p>
                  ) : null}
                  <a href={c.source.url} target="_blank" rel="noreferrer" className="block text-[11px] underline text-muted-foreground">
                    {c.source.label}
                  </a>
                </fieldset>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
