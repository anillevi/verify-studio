"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import { stableStringify, type EnvMapping } from "@/lib/sync/canonical";
import type { PromotionPlan, SnapshotDiff, StepResult } from "@/lib/sync/diff";
import { parseSnapshot, type VerifySnapshot } from "@/lib/sync/types";

export interface SyncAuditRow {
  at: string;
  phase: string;
  stepId?: string;
  call?: string;
  detail?: string;
}

export function useSyncState() {
  const { activeTenant, demoMode, safeMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const target = sandbox ? { label: "Practice Tenant", id: "__demo__" } : { label: activeTenant!.label, id: activeTenant!.id };
  const tenantBody = sandbox ? { demoMode: true } : { tenantId: target.id };
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(target.id)}`;
  const writeLocked = !sandbox && safeMode;

  const [source, setSource] = useState<VerifySnapshot | null>(null);
  const [mappings, setMappings] = useState<EnvMapping[]>([]);
  const [planId, setPlanId] = useState<string | null>(null);
  const [plan, setPlan] = useState<PromotionPlan | null>(null);
  const [diff, setDiff] = useState<SnapshotDiff | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [results, setResults] = useState<StepResult[] | null>(null);
  const [audit, setAudit] = useState<SyncAuditRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setPlan(null);
    setPlanId(null);
    setDiff(null);
    setSelected([]);
    setAccepted([]);
    setResults(null);
  };

  const run = async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(label);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(null);
    }
  };

  const json = async (res: Response) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Request failed"}`);
    return data;
  };

  /** Downloads the active tenant's snapshot as a git-friendly file. */
  const exportTarget = () =>
    run("export", async () => {
      const res = await studioFetch(`/api/verify/sync/snapshot?${tenantQs}`, {
        verifyLabel: "GET applications, apiclients, policyvault/accesspolicy, attributes",
        demoMode: sandbox,
        tenantLabel: target.label,
      });
      const data = (await json(res)) as { snapshot: VerifySnapshot };
      const url = URL.createObjectURL(new Blob([stableStringify(data.snapshot)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `verify-${data.snapshot.meta.environment.toLowerCase()}-${data.snapshot.meta.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.snapshot.json`;
      a.click();
      URL.revokeObjectURL(url);
      return data.snapshot;
    });

  const loadFile = async (file: File) => {
    setError(null);
    try {
      const parsed = parseSnapshot(JSON.parse(await file.text()));
      if (!parsed.snapshot) throw new Error(`Not a Verify Studio snapshot file: ${parsed.error}`);
      setSource(parsed.snapshot);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const loadPractice = () =>
    run("practice", async () => {
      const data = (await json(await fetch("/api/verify/sync/practice", { cache: "no-store" }))) as {
        snapshot: VerifySnapshot;
        suggestedMappings: EnvMapping[];
      };
      setSource(data.snapshot);
      setMappings(data.suggestedMappings);
      reset();
    });

  const refreshAudit = useCallback(async () => {
    const res = await fetch(`/api/verify/sync/audit?${tenantQs}`, { cache: "no-store" });
    if (res.ok) setAudit(((await res.json()) as { entries: SyncAuditRow[] }).entries);
  }, [tenantQs]);

  const buildPlan = () =>
    run("plan", async () => {
      const res = await studioFetch("/api/verify/sync/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tenantBody, source, mappings }),
        verifyLabel: "Dry run: GET target config, diff, plan (no writes)",
        demoMode: sandbox,
        tenantLabel: target.label,
      });
      const data = (await json(res)) as { planId: string; plan: PromotionPlan; diff: SnapshotDiff };
      setPlanId(data.planId);
      setPlan(data.plan);
      setDiff(data.diff);
      setResults(null);
      // Pre-select only steps that don't weaken security.
      setSelected(data.plan.steps.filter((s) => s.action !== "skip" && !s.weakensSecurity).map((s) => s.id));
      setAccepted([]);
      await refreshAudit();
    });

  const apply = (typedTarget: string) =>
    run("apply", async () => {
      const res = await studioFetch("/api/verify/sync/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tenantBody, planId, stepIds: selected, acceptWeaker: accepted, typedTarget }),
        verifyLabel: "Apply plan (POST/PUT applications, apiclients)",
        mutatesTenant: true,
        demoMode: sandbox,
        safeMode,
        tenantLabel: target.label,
      });
      const data = await res.json().catch(() => ({}));
      setResults((data.results as StepResult[]) ?? []);
      // A plan is single use, whatever the outcome.
      setPlanId(null);
      await refreshAudit();
      if (!res.ok) throw new Error(`${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Apply failed"}`);
    });

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return {
    sandbox, target, writeLocked,
    source, mappings, setMappings, plan, planId, diff, results, audit, busy, error,
    selected, accepted,
    toggleStep: (id: string) => toggle(selected, setSelected, id),
    toggleAccept: (id: string) => toggle(accepted, setAccepted, id),
    exportTarget, loadFile, loadPractice, buildPlan, apply, refreshAudit,
  };
}

export type SyncState = ReturnType<typeof useSyncState>;
export const SyncContext = createContext<SyncState | null>(null);
export function useSync(): SyncState {
  const v = useContext(SyncContext);
  if (!v) throw new Error("useSync must be used inside <SyncContext.Provider>");
  return v;
}
