"use client";

/** Lab answer panel for "who-removed-access" (practice tenant only). */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { studioFetch } from "@/lib/studio-fetch";

const ACTORS = [
  ["admin-elena", "An admin in the console (Elena)"],
  ["api-hr-sync", "An API client (hr-sync-job)"],
  ["system", "Verify itself (system)"],
  ["self", "Marcus himself"],
] as const;
const CHANGES = [
  ["entitlement-revoked", "His entitlement to the app was revoked"],
  ["user-disabled", "His account was disabled"],
  ["group-removed", "He was removed from a group"],
  ["password-reset", "His password was reset"],
] as const;

export function LabAnswer() {
  const [actor, setActor] = useState("");
  const [change, setChange] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    const res = await studioFetch("/api/verify/events/explore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ demoMode: true, actor, change }) });
    const d = (await res.json().catch(() => ({}))) as { messageDescription?: string };
    setMsg(res.ok ? { ok: true, text: "Answer recorded. Run Check in the lab." } : { ok: false, text: d.messageDescription ?? "Couldn't save." });
  };
  const sel = "h-8 rounded-md border border-input bg-background px-2 text-sm block";
  return (
    <section aria-labelledby="ev-lab" className="rounded-lg border p-4 space-y-3" data-testid="ev-lab">
      <h2 id="ev-lab" className="text-base font-semibold">Lab answer: who took away Marcus&apos;s CRM access?</h2>
      <div className="flex flex-wrap gap-3 items-end">
        <div className="space-y-1">
          <label htmlFor="ev-ans-actor" className="text-xs">Who made the change</label>
          <select id="ev-ans-actor" data-testid="ev-ans-actor" className={sel} value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Choose…</option>
            {ACTORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="ev-ans-change" className="text-xs">What changed</label>
          <select id="ev-ans-change" data-testid="ev-ans-change" className={sel} value={change} onChange={(e) => setChange(e.target.value)}>
            <option value="">Choose…</option>
            {CHANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <Button size="sm" disabled={!actor || !change} onClick={() => void save()} data-testid="ev-ans-save">Record answer</Button>
      </div>
      {msg && <p role="status" data-testid="ev-ans-msg" className={msg.ok ? "text-sm text-emerald-800 dark:text-emerald-300" : "text-sm text-red-700 dark:text-red-400"}>{msg.text}</p>}
    </section>
  );
}
