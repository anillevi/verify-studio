"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { PostureReport } from "@/lib/posture/types";
import type { PostureDiff } from "@/lib/server/posture-history";

export interface PostureHistoryPoint {
  scannedAt: string;
  score: number;
  grade: PostureReport["grade"];
}

export function usePostureState() {
  const { activeTenant, demoMode, tenantsLoading } = useStudio();
  const [report, setReport] = useState<PostureReport | null>(null);
  const [diff, setDiff] = useState<PostureDiff | null>(null);
  const [history, setHistory] = useState<PostureHistoryPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sandbox = demoMode || !activeTenant;

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = sandbox ? "?demoMode=true" : `?tenantId=${encodeURIComponent(activeTenant!.id)}`;
      const res = await studioFetch(`/api/verify/posture/scan${query}`, {
        method: "GET",
        verifyLabel: "GET /v1.0/applications + /v1.0/apiclients + /v5.0/policyvault/accesspolicy + /v1.0/events",
        demoMode: sandbox,
        tenantLabel: sandbox ? "Sandbox" : activeTenant!.label,
      });
      const json = (await res.json()) as { report?: PostureReport; diff?: PostureDiff | null; history?: PostureHistoryPoint[]; messageDescription?: string };
      if (!res.ok || !json.report) throw new Error(json.messageDescription ?? "Posture scan failed.");
      setReport(json.report);
      setDiff(json.diff ?? null);
      setHistory(json.history ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Posture scan failed.");
    } finally {
      setLoading(false);
    }
  }, [activeTenant, sandbox]);

  useEffect(() => {
    if (!tenantsLoading) void runScan();
  }, [tenantsLoading, runScan]);

  return { report, diff, history, loading, error, runScan, sandbox };
}

export type PostureState = ReturnType<typeof usePostureState>;
export const PostureContext = createContext<PostureState | null>(null);

export function usePosture(): PostureState {
  const ctx = useContext(PostureContext);
  if (!ctx) throw new Error("usePosture must be used inside <PostureContext.Provider>");
  return ctx;
}
