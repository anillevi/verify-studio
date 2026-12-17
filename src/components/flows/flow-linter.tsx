"use client";

/**
 * Flow Linter: read a Flow designer model as a graph, check it against a sourced rule
 * catalogue, compare versions, and (practice tenant only) fix and publish it.
 */
import { AlertTriangle, Workflow } from "lucide-react";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { FlowContext, useFlowState } from "@/components/flows/use-flow-state";
import { FlowSourcePane } from "@/components/flows/flow-source";
import { FlowGraph } from "@/components/flows/flow-graph";
import { FlowDiffPane, FlowEditorPane, FlowFindingsPane, FlowTaskInspector } from "@/components/flows/flow-panes";

export function FlowLinterWorkbench() {
  const state = useFlowState();
  const f = state.current;
  return (
    <FlowContext.Provider value={state}>
      <div className="space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Workflow className="h-4 w-4" /> Identity orchestration
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Flow Linter</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Read a Flow designer model as a graph and check it before you publish: what the tenant will refuse, what an attacker can control, and what breaks when a call
            fails. Read-only on live tenants.
          </p>
        </div>
        <GuidedCallout title="How to read a flow">
          Start at <b>Start</b> and follow <code>next</code>. Pages and forms wait for the user; Functions run CELx on the server and add values to the{" "}
          <ConceptPopover term="flow_context" /> context; a <b>ConditionPoint</b> <ConceptPopover term="flow_condition_point" /> picks a branch. Anything the
          browser sent is in the context too, so check it before a Redirect uses it <ConceptPopover term="flow_open_redirect" />.
        </GuidedCallout>
        {state.error ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2" data-testid="flow-error">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {state.error}
          </div>
        ) : null}
        <FlowSourcePane />
        {f ? (
          <>
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-semibold" data-testid="flow-title">
                2 · {f.name}
              </h2>
              <span className="font-mono text-xs text-muted-foreground">{f.reference}</span>
              {f.status ? <span className="text-xs text-muted-foreground">({f.status})</span> : null}
              {state.dirty ? <span className="rounded bg-amber-500/20 px-1.5 text-xs">edited, not saved</span> : null}
              <ConceptPopover term="flow_trace" />
            </div>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="space-y-4 min-w-0">
                <FlowGraph />
                <FlowTaskInspector />
              </div>
              <div className="space-y-5 min-w-0">
                <FlowFindingsPane />
                <FlowDiffPane />
              </div>
            </div>
            <FlowEditorPane />
          </>
        ) : null}
      </div>
    </FlowContext.Provider>
  );
}
