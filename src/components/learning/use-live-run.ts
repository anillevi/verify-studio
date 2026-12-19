"use client";

/** Client side of a live learning run: calls /api/learning with mode "live". */
import { useCallback, useState } from "react";

export interface SeededResource {
  kind: string;
  id: string;
  name: string;
  role?: string;
  learnerCreated?: boolean;
}

export interface LivePreflight {
  itemId: string;
  liveReady: boolean;
  reason?: string;
  tenantLabel: string;
  environment: string;
  needsTypedConfirm: boolean;
  writes: boolean;
  writable: boolean;
  creates: string[];
  entitlements: { endpoint: string; method: string; path: string; ok: boolean; anyOf: string[] }[];
  entitlementsUnknown?: string;
  checks: { id: string; label: string }[];
  ticket?: string;
  steps: { text: string; href?: string }[];
  openSession?: { id: string; startedAt: string; seeded: SeededResource[] };
}

export interface LiveCheckRun {
  passed: boolean;
  scenarioMatches: boolean;
  results: { id: string; label: string; passed: boolean; detail?: string }[];
  tenantLabel?: string;
  seeded?: SeededResource[];
}

export interface FinishResult {
  ok: boolean;
  removed: SeededResource[];
  kept: SeededResource[];
  failed: { resource: SeededResource; error: string }[];
}

async function postLive<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/learning", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, mode: "live" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.messageDescription || `Request failed (${res.status})`);
  return data as T;
}

export function useLiveRun(itemId: string, tenantId: string | null) {
  const [preflight, setPreflight] = useState<LivePreflight | null>(null);
  const [seeded, setSeeded] = useState<SeededResource[]>([]);
  const [running, setRunning] = useState(false);

  const loadPreflight = useCallback(async () => {
    if (!tenantId) return null;
    const p = await postLive<LivePreflight>({ action: "preflight", itemId, tenantId });
    setPreflight(p);
    setRunning(Boolean(p.openSession));
    setSeeded(p.openSession?.seeded ?? []);
    return p;
  }, [itemId, tenantId]);

  const start = useCallback(
    async (confirm?: string) => {
      const r = await postLive<{ seeded: SeededResource[] }>({ action: "start", itemId, tenantId, confirm });
      setSeeded(r.seeded);
      setRunning(true);
      return r;
    },
    [itemId, tenantId]
  );

  const check = useCallback(async () => {
    const r = await postLive<LiveCheckRun>({ action: "check", itemId, tenantId });
    // Checks can adopt what the learner created, so Finish offers to delete it.
    if (r.seeded) setSeeded(r.seeded);
    return r;
  }, [itemId, tenantId]);

  const finish = useCallback(
    async (remove: string[]) => {
      const r = await postLive<FinishResult>({ action: "finish", itemId, tenantId, remove });
      setRunning(false);
      setSeeded([]);
      return r;
    },
    [itemId, tenantId]
  );

  return { preflight, loadPreflight, seeded, running, start, check, finish };
}
