"use client";

import { createContext, useContext } from "react";
import { useResource } from "@/hooks/use-resource";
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
  const sandbox = demoMode || !activeTenant;
  const query = sandbox ? "?demoMode=true" : `?tenantId=${encodeURIComponent(activeTenant!.id)}`;
  type Scan = { report: PostureReport; diff: PostureDiff | null; history: PostureHistoryPoint[] };
  // Waits for the tenant list so the first scan isn't of the wrong tenant.
  const scan = useResource<Scan>(tenantsLoading ? null : query, async (signal) => {
    const res = await studioFetch(`/api/verify/posture/scan${query}`, {
      method: "GET",
      verifyLabel: "GET /v1.0/applications + /v1.0/apiclients + /v5.0/policyvault/accesspolicy + /v1.0/events",
      demoMode: sandbox,
      tenantLabel: sandbox ? "Sandbox" : activeTenant!.label,
      signal,
    });
    const json = (await res.json()) as Partial<Scan> & { messageDescription?: string };
    if (!res.ok || !json.report) throw new Error(json.messageDescription ?? "Posture scan failed.");
    return { report: json.report, diff: json.diff ?? null, history: json.history ?? [] };
  });
  const report = scan.data?.report ?? null;
  const diff = scan.data?.diff ?? null;
  const history = scan.data?.history ?? [];
  const loading = scan.loading;
  const error = scan.error ?? null;
  const runScan = scan.reload;

  return { report, diff, history, loading, error, runScan, sandbox };
}

export type PostureState = ReturnType<typeof usePostureState>;
export const PostureContext = createContext<PostureState | null>(null);

export function usePosture(): PostureState {
  const ctx = useContext(PostureContext);
  if (!ctx) throw new Error("usePosture must be used inside <PostureContext.Provider>");
  return ctx;
}
