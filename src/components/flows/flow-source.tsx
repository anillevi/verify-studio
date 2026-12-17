"use client";

/** Where a model comes from: the tenant's list, an exported file, or the format example. */
import { useRef } from "react";
import { FileJson, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FORMAT_EXAMPLE, useFlows } from "@/components/flows/use-flow-state";
import { IBM_FLOW_SAMPLES } from "@/lib/flows/types";
import { cn } from "@/lib/utils";

function FilePicker({ as, label, testId }: { as: "main" | "compare"; label: string; testId: string }) {
  const s = useFlows();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        aria-label={label}
        data-testid={testId}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) s.openText(await f.text(), f.name, as);
          e.target.value = "";
        }}
      />
      <Button variant="outline" size="sm" onClick={() => ref.current?.click()}>
        <FileJson className="h-4 w-4 mr-1" /> {label}
      </Button>
    </>
  );
}

export function FlowSourcePane() {
  const s = useFlows();
  return (
    <section aria-labelledby="flow-source-h" className="rounded-lg border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="flow-source-h" className="text-base font-semibold mr-2">
          1 · Pick a flow on {s.tenantLabel}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => void s.loadList()} aria-label="Reload flow list">
          {s.busy === "list" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </div>
      {s.listNote ? (
        <p className="text-[13px] rounded-md border border-amber-500/40 bg-amber-500/10 p-2" data-testid="flow-list-note">
          {s.listNote}
        </p>
      ) : null}
      {s.list.length ? (
        <ul className="flex flex-wrap gap-2" data-testid="flow-list">
          {s.list.map((f) => (
            <li key={f.reference}>
              <button
                type="button"
                onClick={() => void s.openReference(f.reference)}
                data-testid={`flow-open-${f.reference}`}
                aria-pressed={s.flow?.reference === f.reference}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-[13px] hover:bg-muted",
                  s.flow?.reference === f.reference && "border-primary bg-primary/5"
                )}
              >
                <span className="font-semibold">{f.name}</span>
                <span className={cn("ml-2 rounded px-1.5 text-[11px]", f.status === "published" ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-300" : "bg-amber-500/15 text-amber-800 dark:text-amber-300")}>
                  {f.status ?? "?"}
                </span>
                {f.version ? <span className="ml-1 text-[11px] text-muted-foreground">v{f.version}</span> : null}
                {s.busy === `open:${f.reference}` ? <Loader2 className="inline h-3 w-3 ml-1 animate-spin" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : !s.listNote && s.busy !== "list" ? (
        <p className="text-[13px] text-muted-foreground">No flows on this tenant.</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <FilePicker as="main" label="Open exported .json" testId="flow-file-input" />
        <Button variant="ghost" size="sm" onClick={() => s.openText(JSON.stringify(FORMAT_EXAMPLE), "hello_flow")}>
          Show the file format
        </Button>
        <a href={IBM_FLOW_SAMPLES} target="_blank" rel="noreferrer" className="text-[12px] text-primary underline underline-offset-2">
          IBM&apos;s sample flows (MIT) to try
        </a>
      </div>
      {s.flow ? (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-[13px]">
          <span className="font-medium">Compare with:</span>
          <FilePicker as="compare" label="another version (.json)" testId="flow-compare-input" />
          {s.list
            .filter((f) => f.reference !== s.flow?.reference)
            .map((f) => (
              <Button key={f.reference} variant="ghost" size="sm" onClick={() => void s.openReference(f.reference, "compare")}>
                {f.name}
              </Button>
            ))}
          {s.compare ? (
            <Button variant="ghost" size="sm" onClick={() => s.setCompare(null)}>
              Clear comparison
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
