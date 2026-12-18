"use client";

/**
 * Events & Reports Explorer: a guided query builder over GET /v1.0/events that shows the exact
 * API call, an overview by type, and each event explained in plain words. Read-only everywhere;
 * tokens, hashes and session ids are removed on the server.
 */
import { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { EventsExplorerPayload } from "@/app/api/verify/events/explore/route";
import { EVENT_TYPES, MANAGEMENT_RESOURCES } from "@/lib/events/catalog";
import { EventCard } from "@/components/events/event-card";
import { LabAnswer } from "@/components/events/lab-answer";

const HOURS = [1, 24, 48, 168, 720];

export function EventsExplorer() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const [types, setTypes] = useState<string[]>([]);
  const [resource, setResource] = useState("");
  const [failuresOnly, setFailuresOnly] = useState(false);
  const [text, setText] = useState("");
  const [hours, setHours] = useState(24);
  const [data, setData] = useState<EventsExplorerPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [labActive, setLabActive] = useState(false);

  const load = useCallback(
    async (after?: { time: string; id: string }) => {
      setLoading(true);
      setError(null);
      const p = new URLSearchParams({ hours: String(hours), size: "200" });
      if (sandbox) p.set("demoMode", "true");
      else p.set("tenantId", activeTenant!.id);
      if (types.length) p.set("types", types.join(","));
      if (resource) p.set("resources", resource);
      if (after) {
        p.set("afterTime", after.time);
        p.set("afterId", after.id);
      }
      const res = await studioFetch(`/api/verify/events/explore?${p}`);
      const d = (await res.json().catch(() => ({}))) as EventsExplorerPayload & { messageDescription?: string };
      setLoading(false);
      if (!res.ok) return setError(d.messageDescription ?? "Couldn't read events.");
      setData((prev) => (after && prev ? { ...d, events: [...prev.events, ...d.events] } : d));
    },
    [hours, types, resource, sandbox, activeTenant]
  );
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!sandbox) return setLabActive(false);
    void studioFetch("/api/sandbox").then(async (r) => {
      const d = (await r.json().catch(() => ({}))) as { current?: { scenarioId?: string } };
      setLabActive(d.current?.scenarioId === "who-removed-access");
    });
  }, [sandbox]);

  const toggle = (t: string) => setTypes((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  const needle = text.trim().toLowerCase();
  const shown = (data?.events ?? []).filter((e) => (!failuresOnly || e.result === "failure") && (!needle || `${e.summary} ${e.who ?? ""} ${e.app ?? ""}`.toLowerCase().includes(needle)));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-primary text-xs font-medium">
          <Activity className="h-4 w-4" aria-hidden /> Monitoring
        </div>
        <h1 className="text-2xl font-bold tracking-[-0.025em]">Events &amp; Reports</h1>
        <p className="text-[14px] text-muted-foreground max-w-2xl">
          Every sign-in, SSO, token and change leaves an event. Build a query, see the exact API call, and read each event in plain words.
        </p>
      </div>
      <GuidedCallout title="How to read this">
        With no type selected Verify returns management, sso and authentication events only. Start from the symptom (a failed sign-in), then look for the change that caused it (a management event) before that time.
      </GuidedCallout>
      <p className="text-xs text-muted-foreground">Read-only. Tokens, token hashes, session ids and SAML assertions are removed before events reach your browser.</p>

      <section aria-labelledby="ev-query" className="space-y-3 rounded-lg border p-4">
        <h2 id="ev-query" className="text-base font-semibold">Query</h2>
        <fieldset className="flex flex-wrap gap-3 text-sm">
          <legend className="text-xs mb-1">Event types (none = IBM&apos;s default: management, sso, authentication)</legend>
          {EVENT_TYPES.map((t) => (
            <label key={t.id} className="inline-flex items-center gap-1" title={t.what}>
              <input type="checkbox" data-testid={`ev-type-${t.id}`} checked={types.includes(t.id)} onChange={() => toggle(t.id)} /> {t.label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1">
            <label htmlFor="ev-resource" className="text-xs">Management resource</label>
            <select id="ev-resource" data-testid="ev-resource" className="h-8 rounded-md border border-input bg-background px-2 text-sm block" value={resource} onChange={(e) => setResource(e.target.value)}>
              <option value="">Any</option>
              {Object.keys(MANAGEMENT_RESOURCES).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="ev-hours" className="text-xs">Time range</label>
            <select id="ev-hours" data-testid="ev-hours" className="h-8 rounded-md border border-input bg-background px-2 text-sm block" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              {HOURS.map((h) => <option key={h} value={h}>{h < 48 ? `Last ${h} hour${h > 1 ? "s" : ""}` : `Last ${h / 24} days`}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="ev-text" className="text-xs">Find in results</label>
            <input id="ev-text" data-testid="ev-text" className="h-8 rounded-md border border-input bg-background px-2 text-sm block" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" data-testid="ev-failures" checked={failuresOnly} onChange={(e) => setFailuresOnly(e.target.checked)} /> Failures only
          </label>
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Search className="h-3.5 w-3.5" aria-hidden />} Reload
          </Button>
        </div>
        {data && <p className="text-xs font-mono break-all text-muted-foreground" data-testid="ev-call">{data.call}</p>}
        {data?.warnings.map((w) => <p key={w} className="text-xs text-amber-800 dark:text-amber-300">{w}</p>)}
      </section>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {labActive && <LabAnswer />}

      {data && (
        <>
          <section aria-labelledby="ev-overview" className="space-y-2">
            <h2 id="ev-overview" className="text-lg font-semibold">Overview ({data.events.length} of {data.total})</h2>
            <ul className="flex flex-wrap gap-2 text-xs" data-testid="ev-groups">
              {data.groups.slice(0, 12).map((g) => (
                <li key={g.key} className="rounded-full border px-2 py-0.5">
                  {g.label}: {g.count}{g.failures ? <span className="text-red-700 dark:text-red-400"> ({g.failures} failed)</span> : null}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="ev-list" className="space-y-2">
            <h2 id="ev-list" className="text-lg font-semibold">Events ({shown.length})</h2>
            <ul className="space-y-2" data-testid="ev-list">
              {shown.map((e) => <EventCard key={e.id} e={e} />)}
            </ul>
            {data.next && data.events.length < data.total && (
              <Button size="sm" variant="outline" disabled={loading} onClick={() => void load(data.next)}>Load more (search_after)</Button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
