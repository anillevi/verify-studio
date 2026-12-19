"use client";

/** Editor, test user, and the two results: the offline engine and the tenant's own preview. */
import { Loader2, Play, Save, ShieldCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useAttrFn, type TenantResult } from "@/components/attrfn/use-attrfn-state";
import { DATATYPES, type AttrDatatype, type RunResult } from "@/lib/attrfn/run";
import { cn } from "@/lib/utils";

const field = "rounded-md border border-input bg-background px-2 py-1.5 text-sm";

export function AttrFnEditor() {
  const s = useAttrFn();
  return (
    <section aria-labelledby="af-editor-h" className="space-y-3">
      <h2 id="af-editor-h" className="text-lg font-semibold">
        1 · Expression
      </h2>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Attribute</span>
          <select className={field} value={s.attrId ?? ""} onChange={(e) => s.openAttribute(e.target.value || null)} data-testid="af-attribute">
            <option value="">(scratch: not saved)</option>
            {s.attributes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.datatype})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            Datatype <ConceptPopover term="attrfn_datatype" />
          </span>
          <select className={field} value={s.datatype} onChange={(e) => s.setDatatype(e.target.value as AttrDatatype)} data-testid="af-datatype">
            {DATATYPES.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Test user</span>
          <select className={field} value={s.userId} onChange={(e) => s.setUserId(e.target.value)} data-testid="af-user">
            {s.users.length === 0 ? <option value="">(no users)</option> : null}
            {s.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">ctx.currentValue</span>
          <input className={cn(field, "w-36")} value={s.currentValue} onChange={(e) => s.setCurrentValue(e.target.value)} placeholder="(not set)" />
        </label>
      </div>
      {s.attrId ? <p className="text-xs text-muted-foreground">{s.attributes.find((a) => a.id === s.attrId)?.description}</p> : null}
      <label className="block">
        <span className="sr-only">Attribute function expression</span>
        <Textarea
          value={s.expression}
          onChange={(e) => s.setExpression(e.target.value)}
          spellCheck={false}
          rows={4}
          className="font-mono text-[13px]"
          data-testid="af-expression"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void s.runOnTenant()} disabled={s.busy === "preview" || (!s.sandbox && !s.gate.ok)} data-testid="af-run-tenant">
          {s.busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run on {s.tenantLabel}
        </Button>
        {s.attrId && (s.sandbox || s.attributes.find((x) => x.id === s.attrId)?.name.startsWith("vs-learn-")) ? (
          <Button size="sm" variant="outline" onClick={() => void s.saveToAttribute()} disabled={s.busy === "save"} data-testid="af-save">
            <Save className="h-4 w-4" /> Save to attribute
          </Button>
        ) : null}
        {s.saved ? (
          <span role="status" className="text-xs" data-testid="af-saved">
            {s.saved}
          </span>
        ) : null}
        <ConceptPopover term="attrfn_preview" />
      </div>
      {!s.sandbox ? (
        <p className={cn("flex items-start gap-1.5 text-xs", s.gate.ok ? "text-muted-foreground" : "text-amber-800 dark:text-amber-300")} data-testid="af-gate">
          {s.gate.ok ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
          {s.gate.ok
            ? "Pure functions only: this runs on the live tenant's preview without unlocking Safe Mode. Nothing is stored; the attempt is audited."
            : `${s.gate.message}${s.gate.refused ? ` (${s.gate.refused.join(", ")})` : ""}`}
        </p>
      ) : null}
      {s.warnings.map((w) => (
        <p key={w} className="text-xs text-amber-800 dark:text-amber-300">
          {w}
        </p>
      ))}
    </section>
  );
}

function Value({ v }: { v: unknown }) {
  return <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-[13px]">{JSON.stringify(v)}</code>;
}

function LocalResult({ r }: { r: RunResult }) {
  if (r.ok) {
    return (
      <div className="space-y-1" data-testid="af-local-ok">
        <div>
          Stored as {r.datatype}: <Value v={r.value} />
        </div>
        {r.coerced ? (
          <p className="text-xs text-amber-800 dark:text-amber-300">
            The expression gave <code>{r.raw}</code> ({r.rawType}); the tenant converts it when it stores it.
          </p>
        ) : null}
      </div>
    );
  }
  if (r.phase === "needs-tenant") {
    return <p data-testid="af-local-needs">{r.needsTenant} needs the tenant. Run it on the tenant to see the real answer.</p>;
  }
  return (
    <div className="space-y-1" data-testid="af-local-error">
      <div className="font-mono text-xs">{r.errorCode}</div>
      <pre className="whitespace-pre-wrap break-all text-xs">{r.message}</pre>
    </div>
  );
}

function TenantBox({ r, error }: { r: TenantResult | null; error: string | null }) {
  if (error) return <p className="text-destructive" data-testid="af-tenant-refused">{error}</p>;
  if (!r) return <p className="text-muted-foreground">Not run yet.</p>;
  if (r.errorCode) {
    return (
      <div className="space-y-1" data-testid="af-tenant-error">
        <div className="font-mono text-xs">{r.errorCode}</div>
        <pre className="whitespace-pre-wrap break-all text-xs">{r.error}</pre>
      </div>
    );
  }
  return (
    <div data-testid="af-tenant-ok">
      Stored as {r.type}: <Value v={r.value} />
    </div>
  );
}

export function AttrFnResults() {
  const s = useAttrFn();
  const live = !s.sandbox;
  return (
    <section aria-labelledby="af-results-h" className="space-y-3">
      <h2 id="af-results-h" className="text-lg font-semibold">
        2 · Result
      </h2>
      <div className="grid gap-3 md:grid-cols-2 text-sm">
        <div className="rounded-lg border p-3 space-y-1">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Offline engine (as you type)</h3>
          {live ? <p className="text-xs text-muted-foreground">Runs with an empty user: live users stay on the tenant.</p> : null}
          <LocalResult r={s.local} />
          {s.local.logs.length ? <pre className="text-xs text-muted-foreground">{s.local.logs.join("\n")}</pre> : null}
        </div>
        <div className="rounded-lg border p-3 space-y-1" aria-live="polite">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{s.tenantLabel} preview</h3>
          <TenantBox r={s.tenantResult} error={s.tenantError} />
        </div>
      </div>
    </section>
  );
}
