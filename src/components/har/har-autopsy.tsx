"use client";

/**
 * HAR Autopsy: load a browser capture, see the Verify hops, diagnoses and
 * correlation ids. Parsing, analysis and redaction run in the browser.
 * State: use-har-state.ts. Panes: har-*.tsx.
 */
import React from "react";
import { ProtocolSequenceDiagram } from "@/components/xray/protocol-sequence-diagram";
import { HarContext } from "@/components/har/har-context";
import { useHarState } from "@/components/har/use-har-state";
import { HarCaseFiles } from "@/components/har/har-case-files";
import { HarMasthead } from "@/components/har/har-masthead";
import { HarDropZone } from "@/components/har/har-drop-zone";
import { HarFindings } from "@/components/har/har-findings";
import { HarEventCorrelatorPanel } from "@/components/har/har-event-correlator-panel";
import { HarLiveDiff } from "@/components/har/har-live-diff";
import { HarTimeline } from "@/components/har/har-timeline";
import { HarActions } from "@/components/har/har-actions";
import { HarHopInspector } from "@/components/har/har-hop-inspector";
import { HarCorrelationIds } from "@/components/har/har-correlation-ids";

export function HarAutopsy() {
  const har = useHarState();
  const { report, runKey } = har;
  return (
    <HarContext.Provider value={har}>
      <div className="space-y-6">
        <HarMasthead />
        <HarDropZone />
        <HarCaseFiles />
        {report ? (
          <>
            <p className="sr-only" data-testid="har-zero-upload">
              This HAR was parsed and analysed in your browser; it was not uploaded.
            </p>
            <ProtocolSequenceDiagram steps={report.traceSteps} runKey={runKey} />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-7 space-y-6 min-w-0">
                <HarFindings />
                <HarEventCorrelatorPanel />
                <HarLiveDiff />
                <HarTimeline />
              </div>
              <div className="xl:col-span-5 space-y-5 min-w-0">
                <HarActions />
                <HarHopInspector />
                <HarCorrelationIds />
              </div>
            </div>
          </>
        ) : null}
      </div>
    </HarContext.Provider>
  );
}
