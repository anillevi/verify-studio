"use client";

/** Vishing drills: read a helpdesk call, decide, and get graded by the server. */
import React, { useEffect, useState } from "react";
import { PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Drill {
  id: string;
  title: string;
  transcript: { who: "caller" | "you"; text: string }[];
  options: { id: string; text: string }[];
}
type Verdict = { correct: boolean; redFlags?: string[]; explanation?: string; hint?: string };

export function VishingDrills() {
  const [drills, setDrills] = useState<Drill[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [verdict, setVerdict] = useState<Record<string, Verdict>>({});

  useEffect(() => {
    void fetch("/api/mfa/drills")
      .then((r) => r.json())
      .then((d: { drills: Drill[] }) => setDrills(d.drills));
  }, []);

  const submit = async (id: string) => {
    const res = await fetch("/api/mfa/drills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, decision: choice[id] }),
    });
    if (!res.ok) return;
    const graded = (await res.json()) as Verdict;
    setVerdict((v) => ({ ...v, [id]: graded }));
  };

  return (
    <Card id="drills" data-testid="vishing-drills">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-primary" /> Vishing drills
        </CardTitle>
        <CardDescription>
          Attackers phone helpdesks to get MFA reset (CISA advisory AA23-320A). Read each call and decide what to do.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {drills.map((d) => {
          const v = verdict[d.id];
          return (
            <section key={d.id} className="rounded-lg border border-border p-3 space-y-2" data-testid={`drill-${d.id}`} aria-label={d.title}>
              <h3 className="text-sm font-semibold">{d.title}</h3>
              <div className="space-y-1 text-[13px]">
                {d.transcript.map((line, i) => (
                  <p key={i} className={cn(line.who === "you" ? "pl-6 text-muted-foreground" : "")}>
                    <span className="font-semibold">{line.who === "caller" ? "Caller: " : "You: "}</span>
                    {line.text}
                  </p>
                ))}
              </div>
              <fieldset className="space-y-1 text-[13px]">
                <legend className="sr-only">Your decision for {d.title}</legend>
                {d.options.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name={`drill-${d.id}`}
                      value={o.id}
                      checked={choice[d.id] === o.id}
                      onChange={() => {
                        setChoice((c) => ({ ...c, [d.id]: o.id }));
                        setVerdict((x) => {
                          const next = { ...x };
                          delete next[d.id];
                          return next;
                        });
                      }}
                      className="h-4 w-4 accent-primary"
                    />
                    {o.text}
                  </label>
                ))}
              </fieldset>
              <Button size="sm" variant="outline" disabled={!choice[d.id]} onClick={() => void submit(d.id)} data-testid={`drill-submit-${d.id}`}>
                Decide
              </Button>
              {v ? (
                <div
                  role="status"
                  data-testid={`drill-verdict-${d.id}`}
                  data-correct={String(v.correct)}
                  className={cn(
                    "rounded-md border p-2 text-xs space-y-1",
                    v.correct ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10"
                  )}
                >
                  <p className="font-semibold">{v.correct ? "Safe decision." : v.hint}</p>
                  {v.redFlags?.length ? (
                    <ul className="list-disc pl-5">
                      {v.redFlags.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  ) : null}
                  {v.explanation ? <p>{v.explanation}</p> : null}
                </div>
              ) : null}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
