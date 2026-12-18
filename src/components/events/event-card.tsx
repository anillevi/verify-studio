"use client";

/** One explained event, expandable to its (redacted) data. */
import { useState } from "react";
import type { ExplainedEvent } from "@/lib/events/explain";

export function EventCard({ e }: { e: ExplainedEvent }) {
  const [open, setOpen] = useState(false);
  const fail = e.result === "failure";
  return (
    <li data-event={e.id} data-type={e.type} data-resource={e.resource ?? ""} className={`rounded-md border p-3 text-sm ${fail ? "border-red-300" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{e.summary}</p>
        <span className="text-xs text-muted-foreground">{e.time ? new Date(e.time).toLocaleString() : ""}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {e.type}{e.subtype ? ` · ${e.subtype}` : ""}{e.resource ? ` · ${e.resource}` : ""}{e.action ? ` · ${e.action}` : ""}
        {fail && <span className="text-red-700 dark:text-red-400"> · failure</span>}
        {e.messageId && ` · ${e.messageId}`}
        {e.country && ` · ${e.country}`}
      </p>
      <button type="button" className="mt-1 text-xs underline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide details" : "What this means"}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-xs">{e.meaning}</p>
          {e.actor && (
            <p className="text-xs" data-testid="ev-actor">
              performedby_type: <code>{e.actor.type}</code>{e.actor.name ? <> · performed by: <code>{e.actor.name}</code></> : null}
            </p>
          )}
          {e.report && <p className="text-xs text-muted-foreground">Console report: Monitor → Reports → {e.report}</p>}
          {e.correlationId && <p className="text-xs text-muted-foreground">correlationid {e.correlationId}: use it to find related events.</p>}
          <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-[11px]" tabIndex={0} role="region" aria-label="Event data">{JSON.stringify(e.data, null, 2)}</pre>
          {e.hidden.length > 0 && <p className="text-xs text-muted-foreground">Hidden by Verify Studio (tokens, hashes and session ids): {e.hidden.join(", ")}</p>}
        </div>
      )}
    </li>
  );
}
