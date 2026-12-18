"use client";

/**
 * Token X-Ray case files: a broken token from a real-looking support ticket.
 * Load it, read what X-Ray reports, then pick a diagnosis. Practice only.
 */
import { afterCommit } from "@/hooks/use-resource";
import React, { useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useXRay } from "@/components/xray/xray-context";

interface CaseOption {
  id: string;
  text: string;
}
interface CaseFile {
  id: string;
  title: string;
  facts: string[];
  question: string;
  options: CaseOption[];
}

export function XRayCaseFiles({ initialCaseId }: { initialCaseId?: string | null }) {
  const { setMode, setPasteInput, inspectValue, inspection } = useXRay();
  const [cases, setCases] = useState<CaseFile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialCaseId ?? null);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<{ correct: boolean; explanation: string } | null>(null);

  useEffect(() => {
    void fetch("/api/xray/cases", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { cases: CaseFile[] }) => setCases(d.cases));
  }, []);

  const open = async (id: string) => {
    setActiveId(id);
    setAnswer(null);
    setVerdict(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/xray/cases?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = (await res.json()) as { token: string };
      setMode("paste");
      setPasteInput(data.token);
      await inspectValue(data.token, { caseId: id });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCaseId && cases.some((c) => c.id === initialCaseId)) return afterCommit(() => open(initialCaseId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCaseId, cases.length]);

  const submit = async () => {
    if (!activeId || !answer) return;
    const res = await fetch("/api/xray/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: activeId, answer }),
    });
    setVerdict(await res.json());
  };

  const active = cases.find((c) => c.id === activeId);

  return (
    <Card data-testid="xray-case-files">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BookOpenCheck className="h-4 w-4" /> Case files
        </CardTitle>
        <CardDescription>
          Broken tokens from typical support tickets. Load one, read what X-Ray reports, then diagnose it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {cases.map((c) => (
            <Button
              key={c.id}
              size="sm"
              variant={c.id === activeId ? "default" : "outline"}
              onClick={() => void open(c.id)}
              data-testid={`xray-case-${c.id}`}
            >
              {c.title}
            </Button>
          ))}
        </div>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading case" /> : null}
        {active && !loading ? (
          <div className="space-y-3 text-sm" data-testid="xray-case-active" data-case={active.id}>
            <ul className="list-disc pl-5 space-y-1 text-[13px] text-muted-foreground">
              {active.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            {inspection ? (
              <fieldset className="space-y-2">
                <legend className="font-medium">{active.question}</legend>
                {active.options.map((o) => (
                  <label key={o.id} className="flex items-start gap-2 text-[13px]">
                    <input
                      type="radio"
                      name={`case-${active.id}`}
                      value={o.id}
                      checked={answer === o.id}
                      onChange={() => {
                        setAnswer(o.id);
                        setVerdict(null);
                      }}
                      data-testid={`xray-answer-${o.id}`}
                    />
                    {o.text}
                  </label>
                ))}
                <Button size="sm" disabled={!answer} onClick={() => void submit()} data-testid="xray-diagnose">
                  Submit diagnosis
                </Button>
              </fieldset>
            ) : null}
            {verdict ? (
              <div
                role="status"
                className={verdict.correct ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}
                data-testid="xray-verdict"
                data-correct={String(verdict.correct)}
              >
                <p className="flex items-center gap-1.5 font-medium">
                  {verdict.correct ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  {verdict.correct ? "Correct" : "Not quite"}
                </p>
                {verdict.correct ? <p className="text-[13px] text-foreground mt-1">{verdict.explanation}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
