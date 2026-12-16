"use client";

/**
 * Token X-Ray: run a real OIDC + PKCE flow (or paste a token / SAML response)
 * and see every claim explained. State lives in useXRayState and is shared
 * with the panes through XRayContext.
 */
import React from "react";
import { ProtocolSequenceDiagram } from "@/components/xray/protocol-sequence-diagram";
import { XRayContext } from "@/components/xray/xray-context";
import { useXRayState } from "@/components/xray/use-xray-state";
import { XRayLiveRunner } from "@/components/xray/xray-live-runner";
import { XRayPasteInspector } from "@/components/xray/xray-paste-inspector";
import { XRayResultState } from "@/components/xray/xray-result-state";
import { XRayInspectionView } from "@/components/xray/xray-inspection-view";
import { XRayCaseFiles } from "@/components/xray/xray-case-files";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export function TokenXRay() {
  const xray = useXRayState();
  const caseId = useSearchParams().get("case");
  const { mode, setMode, liveRun, liveRunKey, selectedArtifact, inspecting, inspectError, inspection } = xray;
  const showResultState =
    (mode === "live" && selectedArtifact === "userinfo" && Boolean(liveRun?.userinfo)) ||
    inspecting ||
    Boolean(inspectError) ||
    !inspection;

  return (
    <XRayContext.Provider value={xray}>
    <div className="space-y-6">
      {/* Borderless Architectural Masthead + Connected Segmented Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Token X-Ray Debugger
          </h1>
          <p className="text-sm text-muted-foreground max-w-[62ch]">
            Run live OIDC Authorization Code + PKCE flows, verify JWT signatures against live JWKS,
            and inspect SAML 2.0 assertions.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Token X-Ray mode"
          className="inline-flex items-center rounded-md border border-border-strong bg-surface-sunken p-0.5 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "live"}
            onClick={() => setMode("live")}
            className={cn(
              "px-3.5 py-1.5 rounded-sm text-[13px] font-medium transition-colors duration-150 cursor-pointer",
              mode === "live"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Live OIDC flow runner
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paste"}
            onClick={() => setMode("paste")}
            className={cn(
              "px-3.5 py-1.5 rounded-sm text-[13px] font-medium transition-colors duration-150 cursor-pointer",
              mode === "paste"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Manual paste inspector
          </button>
        </div>
      </div>

      {/* Collapsible Interactive Protocol Sequence Diagram */}
      <ProtocolSequenceDiagram steps={liveRun?.trace ?? []} runKey={liveRunKey} />

      {/* Split-Screen Debugger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Live Flow Runner OR Manual Paste */}
        <div className="xl:col-span-5 space-y-4">
          {mode === "live" ? <XRayLiveRunner /> : <XRayPasteInspector />}
          <XRayCaseFiles initialCaseId={caseId} />
        </div>

        {/* RIGHT PANE: X-Ray Visual Breakdown Panel */}
        <div className="xl:col-span-7 space-y-4">
          {showResultState ? <XRayResultState /> : <XRayInspectionView />}
        </div>
      </div>
    </div>
    </XRayContext.Provider>
  );
}
