"use client";

/**
 * Leftovers: live runs that finished but kept lab resources on a tenant.
 * Hidden when there are none. Deleting needs that tenant's writes unlocked.
 */
import { useState } from "react";
import { Loader2, PackageOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { jsonOrThrow, useResource } from "@/hooks/use-resource";
import { findLearningItem } from "@/lib/learning/content";
import type { SeededResource } from "@/components/learning/use-live-run";

interface Leftover {
  sessionId: string;
  itemId: string;
  tenantLabel: string;
  endedAt?: string;
  seeded: SeededResource[];
}

export function LiveLeftovers() {
  const { data, reload } = useResource<{ leftovers: Leftover[] }>("leftovers", (signal) =>
    fetch("/api/learning/leftovers", { signal }).then((r) => jsonOrThrow<{ leftovers: Leftover[] }>(r, "Could not load leftovers."))
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leftovers = data?.leftovers ?? [];
  if (!leftovers.length) return null;

  const removeAll = async (l: Leftover) => {
    setBusy(l.sessionId);
    setError(null);
    try {
      const res = await fetch("/api/learning/leftovers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: l.sessionId, remove: l.seeded.map((r) => r.id) }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.messageDescription || `Request failed (${res.status})`);
      if (out.failed?.length) setError(`${out.failed.length} resource(s) could not be removed. They stay listed.`);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-label="Leftovers from live runs"
      className="rounded-md border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-[14px] space-y-2"
      data-testid="live-leftovers"
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <PackageOpen className="h-4 w-4" aria-hidden /> Leftovers on your tenants
      </h2>
      <ul className="space-y-2">
        {leftovers.map((l) => {
          const found = findLearningItem(l.itemId);
          return (
            <li key={l.sessionId} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{l.tenantLabel}</strong>: {l.seeded.length} resource(s) kept from &ldquo;{found?.item.title ?? l.itemId}&rdquo;
                <span className="block text-xs text-muted-foreground font-mono">{l.seeded.map((r) => r.name).join(", ")}</span>
              </span>
              <Button size="sm" variant="outline" onClick={() => removeAll(l)} disabled={busy !== null} data-testid={`leftover-remove-${l.sessionId}`}>
                {busy === l.sessionId ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                Delete all
              </Button>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </section>
  );
}
