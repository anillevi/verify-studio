"use client";

import { useRef } from "react";
import { Download, FileUp, FlaskConical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSync } from "@/components/sync/use-sync-state";
import { SYNC_KINDS } from "@/lib/sync/types";

const KIND_LABEL = { applications: "Applications", apiClients: "API clients", accessPolicies: "Access policies", attributes: "Attributes" } as const;

export function SyncSourcePane() {
  const s = useSync();
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="rounded-lg border border-border bg-card p-4 space-y-3" data-testid="sync-source">
      <h2 className="text-sm font-semibold">1 · Source: the snapshot file to promote</h2>
      <p className="text-xs text-muted-foreground">
        A snapshot is one JSON file per environment, meant for git: sorted keys, resources by name, no ids, secrets or timestamps inside.
        Export it from Dev, review the change in a pull request, then promote it here.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => void s.exportTarget()} disabled={!!s.busy} data-testid="sync-export">
          <Download className="h-3.5 w-3.5" /> Export {s.target.label} snapshot
        </Button>
        <Button size="sm" variant="outline" onClick={() => file.current?.click()} data-testid="sync-load-file">
          <FileUp className="h-3.5 w-3.5" /> Load a snapshot file
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Snapshot file"
          data-testid="sync-file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void s.loadFile(f);
            e.target.value = "";
          }}
        />
        {s.sandbox ? (
          <Button size="sm" variant="outline" onClick={() => void s.loadPractice()} disabled={!!s.busy} data-testid="sync-load-practice">
            <FlaskConical className="h-3.5 w-3.5" /> Use the practice Dev file
          </Button>
        ) : null}
      </div>
      {s.source ? (
        <div className="rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs" data-testid="sync-source-loaded">
          <span className="font-medium">{s.source.meta.label}</span> ({s.source.meta.environment}) · captured {new Date(s.source.meta.capturedAt).toLocaleString()} ·{" "}
          {SYNC_KINDS.map((k) => `${s.source!.status[k].ok ? s.source!.status[k].count : "—"} ${KIND_LABEL[k].toLowerCase()}`).join(" · ")}
        </div>
      ) : null}
    </section>
  );
}

export function SyncMappingsPane() {
  const s = useSync();
  const update = (i: number, key: "from" | "to", v: string) => s.setMappings(s.mappings.map((m, j) => (j === i ? { ...m, [key]: v } : m)));
  return (
    <section className="rounded-lg border border-border bg-card p-4 space-y-3" data-testid="sync-mappings">
      <h2 className="text-sm font-semibold">2 · What differs per environment</h2>
      <p className="text-xs text-muted-foreground">
        Hosts in redirect URIs and ACS URLs are meant to differ between Dev and Prod. Map them here so they aren&apos;t reported as drift, and
        so promoted apps get the Prod values.
      </p>
      {s.mappings.map((m, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input className="w-72 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs" value={m.from} aria-label={`Mapping ${i + 1} source value`} onChange={(e) => update(i, "from", e.target.value)} />
          <span className="text-xs">→</span>
          <input className="w-72 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs" value={m.to} aria-label={`Mapping ${i + 1} target value`} onChange={(e) => update(i, "to", e.target.value)} />
          <Button size="sm" variant="ghost" aria-label={`Remove mapping ${i + 1}`} onClick={() => s.setMappings(s.mappings.filter((_, j) => j !== i))}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => s.setMappings([...s.mappings, { from: "", to: "" }])}>
        <Plus className="h-3.5 w-3.5" /> Add mapping
      </Button>
    </section>
  );
}
