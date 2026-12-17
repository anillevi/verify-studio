"use client";

/** Recipes, graded exercises (test-case runner) and IBM's function catalogue. */
import { useMemo, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAttrFn } from "@/components/attrfn/use-attrfn-state";
import { EXERCISES, RECIPES } from "@/lib/attrfn/recipes";
import { runCases, type CaseResult } from "@/lib/attrfn/grade";
import { FUNCTIONS } from "@/lib/attrfn/catalog";
import { cn } from "@/lib/utils";

const EFFECT_NOTE: Record<string, string> = {
  pure: "pure",
  read: "reads other data",
  network: "calls out",
  state: "session / cache",
  secret: "reads secrets",
  write: "changes users",
  sign: "signs tokens",
};

function Cases({ results }: { results: CaseResult[] }) {
  return (
    <ul className="space-y-1 text-xs">
      {results.map((c) => (
        <li key={c.user} className="flex items-start gap-1.5">
          {c.passed ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />}
          <span>
            <span className="sr-only">{c.passed ? "Passed: " : "Failed: "}</span>
            {c.user} user: got <code>{c.got}</code>
            {c.passed ? null : (
              <>
                , expected <code>{c.expected}</code>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AttrFnRecipes() {
  const s = useAttrFn();
  return (
    <section aria-labelledby="af-recipes-h" className="space-y-3">
      <h2 id="af-recipes-h" className="text-lg font-semibold">
        Claim-mapping recipes
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        {RECIPES.map((r) => (
          <article key={r.id} className="rounded-lg border p-3 space-y-1.5 text-sm" data-testid={`af-recipe-${r.id}`}>
            <h3 className="font-medium">{r.title}</h3>
            <p className="text-xs text-muted-foreground">{r.useCase}</p>
            <pre className="whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono text-xs">{r.expression}</pre>
            <p className="text-xs">{r.explain}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                s.openAttribute(null);
                s.setExpression(r.expression);
                s.setDatatype(r.datatype);
              }}
            >
              Try “{r.title}”
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}

function ExerciseCard({ id }: { id: string }) {
  const e = EXERCISES.find((x) => x.id === id)!;
  const [code, setCode] = useState(e.starter);
  const [results, setResults] = useState<CaseResult[] | null>(null);
  const [showHint, setShowHint] = useState(false);
  const passed = results?.every((r) => r.passed);
  return (
    <article className="rounded-lg border p-3 space-y-2 text-sm" data-testid={`af-exercise-${e.id}`}>
      <h3 className="font-medium">
        {e.title} <span className="text-xs text-muted-foreground">({e.datatype})</span>
      </h3>
      <p className="text-xs">{e.task}</p>
      <label className="block">
        <span className="sr-only">{e.title} answer</span>
        <Textarea value={code} onChange={(ev) => setCode(ev.target.value)} rows={3} spellCheck={false} className="font-mono text-xs" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setResults(runCases(code, e.datatype, e.cases))}>
          Check {e.title}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowHint((v) => !v)} aria-expanded={showHint}>
          Hint
        </Button>
      </div>
      {showHint ? <p className="text-xs text-muted-foreground">{e.hint}</p> : null}
      {results ? (
        <div role="status" className="space-y-1">
          <p className={cn("text-xs font-medium", passed ? "text-emerald-700" : "text-destructive")}>{passed ? "All cases pass." : "Not yet."}</p>
          <Cases results={results} />
        </div>
      ) : null}
    </article>
  );
}

export function AttrFnExercises() {
  return (
    <section aria-labelledby="af-ex-h" className="space-y-3">
      <h2 id="af-ex-h" className="text-lg font-semibold">
        Exercises
      </h2>
      <p className="text-xs text-muted-foreground">Each answer is checked against a full user and a sparse one (missing family name, emails and groups).</p>
      <div className="grid gap-3 md:grid-cols-3">
        {EXERCISES.map((e) => (
          <ExerciseCard key={e.id} id={e.id} />
        ))}
      </div>
    </section>
  );
}

export function AttrFnCatalog() {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return FUNCTIONS.filter((f) => !t || `${f.ns ?? ""}.${f.name} ${f.summary} ${f.group}`.toLowerCase().includes(t));
  }, [q]);
  return (
    <section aria-labelledby="af-cat-h" className="space-y-3">
      <h2 id="af-cat-h" className="text-lg font-semibold">
        Function catalogue
      </h2>
      <p className="text-xs text-muted-foreground">
        From IBM&apos;s Attribute functions page. Notes marked “Observed” come from a live tenant&apos;s preview.
      </p>
      <label className="block max-w-sm">
        <span className="sr-only">Search functions</span>
        <input className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" placeholder="Search functions" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="max-h-[28rem] overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label="Function list">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-muted text-left">
            <tr>
              <th className="p-2">Function</th>
              <th className="p-2">What it does</th>
              <th className="p-2">Example</th>
              <th className="p-2">Effect</th>
            </tr>
          </thead>
          <tbody>
            {list.map((f, i) => (
              <tr key={`${f.ns ?? ""}${f.name}${i}`} className="border-t align-top">
                <td className="p-2 font-mono">{f.ns ? `${f.ns}.${f.name}` : f.name}</td>
                <td className="p-2">
                  {f.summary}
                  {f.observed ? <div className="text-muted-foreground">Observed: {f.observed}</div> : null}
                </td>
                <td className="p-2 font-mono break-all">
                  {f.example}
                  {f.result ? <div className="text-muted-foreground">→ {f.result}</div> : null}
                </td>
                <td className="p-2">{EFFECT_NOTE[f.effect]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
