"use client";

/** Findings, the selected task's details, the model editor, and the version diff. */
import { useState } from "react";
import { CheckCircle2, Download, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useFlows } from "@/components/flows/use-flow-state";
import { functionSource } from "@/lib/flows/graph";
import { reportMarkdown, type FlowFinding } from "@/lib/flows/engine";
import { cn } from "@/lib/utils";

export const FLOW_SEVERITY_CHIP: Record<string, string> = {
  critical: "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300",
  high: "border-orange-500/45 bg-orange-500/15 text-orange-800 dark:text-orange-300",
  medium: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  low: "border-sky-500/45 bg-sky-500/15 text-sky-800 dark:text-sky-300",
};

function FindingRow({ f }: { f: FlowFinding }) {
  const s = useFlows();
  return (
    <li className="rounded-md border p-3 space-y-1.5" data-testid={`flow-finding-${f.ruleId}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("rounded border px-1.5 py-0.5 font-semibold uppercase", FLOW_SEVERITY_CHIP[f.severity])}>{f.severity}</span>
        <span className="font-mono">{f.ruleId}</span>
        {f.blocksPublish ? <span className="rounded bg-red-600 px-1.5 py-0.5 font-semibold text-white">Blocks publish</span> : null}
        <span className="font-semibold text-[13px]">{f.title}</span>
      </div>
      <p className="text-[13px]">
        {f.detail}{" "}
        {f.taskId ? (
          <button type="button" className="text-primary underline underline-offset-2" onClick={() => s.setSelectedTask(f.taskId!)}>
            Show task
          </button>
        ) : null}
      </p>
      <details className="text-[12px] text-muted-foreground">
        <summary className="cursor-pointer">Why it matters and how to fix it</summary>
        <p className="mt-1">{f.why}</p>
        <p className="mt-1">
          <span className="font-semibold text-foreground">Fix:</span> {f.fix}
        </p>
        <p className="mt-1">
          {f.sources.map((src) => (
            <a key={src.url} href={src.url} target="_blank" rel="noreferrer" className="mr-3 text-primary underline underline-offset-2">
              {src.label}
            </a>
          ))}
        </p>
      </details>
    </li>
  );
}

export function FlowFindingsPane() {
  const s = useFlows();
  const [copied, setCopied] = useState(false);
  const r = s.report;
  if (!r) return null;
  return (
    <section aria-labelledby="flow-findings-h" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="flow-findings-h" className="text-base font-semibold">
          Findings <ConceptPopover term="flow_publish_validation" />
        </h2>
        <span className="text-sm" data-testid="flow-score">
          Score <span className="font-bold">{r.score}</span>/100
        </span>
        <span
          className={cn("rounded px-2 py-0.5 text-xs font-semibold", r.publishReady ? "bg-emerald-700 text-white" : "bg-red-600 text-white")}
          data-testid="flow-publish-ready"
          data-ready={r.publishReady}
        >
          {r.publishReady ? "No publish blockers" : "Publish blocked"}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(reportMarkdown(r));
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy report (Markdown)"}
        </Button>
      </div>
      {r.serverErrors.length ? (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-[13px]" data-testid="flow-server-errors">
          <p className="font-semibold">The tenant&apos;s own validation (showErrors=true):</p>
          <ul className="list-disc pl-5">
            {r.serverErrors.map((e, i) => (
              <li key={i}>
                <span className="font-mono">{e.messageId}</span> {e.messageDescription}
                {e.nodeName || e.nodeId ? ` (${e.nodeName ?? e.nodeId})` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.findings.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" /> No findings. Still read the Functions: rules can&apos;t judge business logic.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="flow-findings">
          {r.findings.map((f, i) => (
            <FindingRow key={`${f.ruleId}-${f.taskId ?? i}`} f={f} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function FlowTaskInspector() {
  const s = useFlows();
  const t = s.current?.tasks.find((x) => x.id === s.selectedTask);
  if (!t) return <p className="text-[13px] text-muted-foreground">Select a task in the graph to see its inputs and statements.</p>;
  const findings = (s.report?.findings ?? []).filter((f) => f.taskId === t.id);
  const src = t.taskType === "Function" ? functionSource(t) : "";
  const inputs = Object.entries(t.input ?? {}).filter(([k]) => k !== "inputData");
  return (
    <section aria-label={`Task ${t.name ?? t.id}`} className="space-y-2 text-[13px]" data-testid="flow-task-inspector">
      <h3 className="font-semibold">
        {t.name || t.id} <span className="font-mono text-xs text-muted-foreground">({t.taskType})</span>
      </h3>
      <p className="font-mono text-[11px] text-muted-foreground">id: {t.id}</p>
      {inputs.length ? (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
          {inputs.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-xs text-muted-foreground">{k}</dt>
              <dd className="font-mono text-xs break-all">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {src ? (
        <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-[11px] leading-snug" aria-label="Function statements">
          {src}
        </pre>
      ) : null}
      {t.output?.length ? <p className="text-xs">Outputs: {t.output.join(", ")}</p> : null}
      {findings.length ? (
        <ul className="list-disc pl-5 text-xs">
          {findings.map((f) => (
            <li key={f.ruleId}>
              <span className="font-mono">{f.ruleId}</span> {f.title}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function FlowEditorPane() {
  const s = useFlows();
  if (!s.flow) return null;
  const canPublish = s.sandbox && (s.flow.source === "sandbox" || s.flow.source === "live");
  return (
    <section aria-labelledby="flow-editor-h" className="space-y-2">
      <h2 id="flow-editor-h" className="text-base font-semibold">
        Model JSON <ConceptPopover term="flow_model" />
      </h2>
      <p className="text-[12px] text-muted-foreground">
        Edit the model to try a fix. Findings and the graph update as you type. {s.sandbox ? "On the practice tenant you can publish it." : "On a live tenant, download it and import it in the Flow designer."}
      </p>
      <Textarea
        value={s.draft}
        onChange={(e) => s.setDraft(e.target.value)}
        spellCheck={false}
        className="font-mono text-[11px] h-72"
        aria-label="Model JSON editor"
        data-testid="flow-editor"
      />
      {s.draftError ? (
        <p role="alert" className="text-xs text-destructive">
          {s.draftError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={s.downloadDraft}>
          <Download className="h-4 w-4 mr-1" /> Download .json
        </Button>
        {canPublish ? (
          <Button size="sm" onClick={() => void s.publish()} disabled={Boolean(s.draftError) || s.busy === "publish"} data-testid="flow-publish">
            {s.busy === "publish" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />} Save &amp; publish to practice tenant
          </Button>
        ) : null}
      </div>
      {s.publishResult ? (
        <div
          role="status"
          className={cn("rounded-md border p-2 text-[13px]", s.publishResult.ok ? "border-emerald-500/40 bg-emerald-500/10" : "border-red-500/40 bg-red-500/10")}
          data-testid="flow-publish-result"
          data-ok={s.publishResult.ok}
        >
          {s.publishResult.text}
          {s.publishResult.errors?.length ? (
            <ul className="list-disc pl-5 text-xs">
              {s.publishResult.errors.map((e, i) => (
                <li key={i}>
                  {e.messageId}: {e.messageDescription}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function FlowDiffPane() {
  const s = useFlows();
  const d = s.diff;
  if (!d) return null;
  const title = s.compare ? `Compared with ${s.compare.name}` : "Your edits vs the loaded version";
  return (
    <section aria-label="Version diff" className="space-y-2 text-[13px]" data-testid="flow-diff">
      <h3 className="font-semibold">{title}</h3>
      {d.tasks.length === 0 && d.edgesAdded.length === 0 && d.edgesRemoved.length === 0 ? <p className="text-muted-foreground">No logic changes (layout ignored).</p> : null}
      <ul className="space-y-1">
        {d.tasks.map((c) => (
          <li key={c.taskId} data-change={c.change}>
            <span className={cn("font-semibold", c.change === "added" ? "text-emerald-700" : c.change === "removed" ? "text-red-700" : "text-amber-700")}>{c.change}</span>{" "}
            {c.name} <span className="text-muted-foreground">({c.taskType})</span>
            {c.fields.length ? <span className="text-xs text-muted-foreground"> · {c.fields.join(", ")}</span> : null}
          </li>
        ))}
        {d.edgesAdded.map((e) => (
          <li key={`+${e}`} className="font-mono text-xs text-emerald-700">+ {e}</li>
        ))}
        {d.edgesRemoved.map((e) => (
          <li key={`-${e}`} className="font-mono text-xs text-red-700">− {e}</li>
        ))}
      </ul>
      {d.fixedFindings.length ? <p className="text-emerald-700 text-xs">Fixed: {d.fixedFindings.map((f) => f.ruleId).join(", ")}</p> : null}
      {d.newFindings.length ? <p className="text-red-700 text-xs">New: {d.newFindings.map((f) => f.ruleId).join(", ")}</p> : null}
    </section>
  );
}
