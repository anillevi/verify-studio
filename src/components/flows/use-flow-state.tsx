"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { useResource } from "@/hooks/use-resource";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import { diffFlows, lintFlow, type FlowDiff, type FlowLintReport } from "@/lib/flows/engine";
import { parseFlowModel } from "@/lib/flows/parse";
import type { FlowServerError, FlowSummary, ParsedFlow } from "@/lib/flows/types";

/** Gallery: IBM's published samples are linked, not bundled; this tiny file shows the format offline. */
export const FORMAT_EXAMPLE = {
  reference: "hello_flow",
  propertiesSchemaVersion: 1,
  model: [
    { id: "Event_start", name: "Start", taskType: "Start", next: { node: "isv_page_hello" } },
    { id: "isv_page_hello", name: "Hello page", taskType: "Page", input: { themeId: "default", templateName: "custom_page1", actionRequired: false }, next: { node: "Event_end" } },
    { id: "Event_end", name: "End", taskType: "End" },
  ],
};

export function useFlowState() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const tenantLabel = sandbox ? "Practice Tenant" : activeTenant!.label;
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;

  const [flow, setFlow] = useState<ParsedFlow | null>(null);
  const [compare, setCompare] = useState<ParsedFlow | null>(null);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [draft, setDraft] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<{ ok: boolean; text: string; errors?: FlowServerError[] } | null>(null);

  const json = async (res: Response) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(`${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Request failed"}`) as Error & { body?: unknown };
      e.body = data;
      throw e;
    }
    return data;
  };

  // A tenant without Flow designer answers 403 with a hint; that's a note, not a failure.
  const listRes = useResource(tenantQs, async (signal) => {
    const res = await studioFetch(`/api/verify/flows?${tenantQs}`, { verifyLabel: "GET /v1.0/config/models", demoMode: sandbox, tenantLabel, signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { flows: [] as FlowSummary[], note: (data.hint ?? data.messageDescription ?? "Could not list flows.") as string };
    return { flows: (data as { flows: FlowSummary[] }).flows, note: null };
  });
  const list = useMemo(() => listRes.data?.flows ?? [], [listRes.data]);
  const listNote = listRes.data?.note ?? listRes.error ?? null;
  const loadList = listRes.reload;

  const open = (f: ParsedFlow) => {
    setFlow(f);
    setSelectedTask(null);
    setPublishResult(null);
    setDraft(JSON.stringify({ reference: f.reference, propertiesSchemaVersion: f.propertiesSchemaVersion ?? 1, model: f.tasks }, null, 2));
  };

  const openReference = async (reference: string, as: "main" | "compare" = "main") => {
    setBusy(`open:${reference}`);
    setError(null);
    try {
      const res = await studioFetch(`/api/verify/flows?${tenantQs}&reference=${encodeURIComponent(reference)}`, {
        verifyLabel: `GET /v1.0/config/models/${reference}?includeModelData=true&showErrors=true`,
        demoMode: sandbox,
        tenantLabel,
      });
      const { flow: f } = (await json(res)) as { flow: ParsedFlow };
      if (as === "compare") setCompare(f);
      else open(f);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const openText = (text: string, name: string, as: "main" | "compare" = "main") => {
    setError(null);
    try {
      const f = parseFlowModel(text, "file", name.replace(/\.json$/i, ""));
      if (as === "compare") setCompare(f);
      else open(f);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Lint the editor's text live, so a fix shows up before it is saved. */
  const edited = useMemo(() => {
    if (!flow || !draft) return { flow: null, error: null as string | null };
    try {
      const f = parseFlowModel(draft, flow.source, flow.name);
      return { flow: { ...f, name: flow.name, status: flow.status, serverErrors: [] }, error: null };
    } catch (e) {
      return { flow: null, error: (e as Error).message };
    }
  }, [draft, flow]);

  const dirty = Boolean(flow && edited.flow && JSON.stringify(edited.flow.tasks) !== JSON.stringify(flow.tasks));
  const current = (dirty && edited.flow) || flow;
  const report: FlowLintReport | null = useMemo(() => (current ? lintFlow(current) : null), [current]);
  const diff: FlowDiff | null = useMemo(() => {
    if (compare && current) return diffFlows(compare, current);
    if (dirty && flow && edited.flow) return diffFlows(flow, edited.flow);
    return null;
  }, [compare, current, dirty, flow, edited.flow]);

  const publish = async () => {
    if (!flow || !edited.flow) return;
    setBusy("publish");
    setPublishResult(null);
    try {
      const res = await studioFetch("/api/verify/flows/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoMode: true, reference: flow.reference, model: edited.flow.tasks }),
        verifyLabel: `PUT + POST /v1.0/config/models/${flow.reference}/publish`,
        demoMode: true,
        tenantLabel,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPublishResult({ ok: false, text: data.messageDescription ?? "Publish failed.", errors: data.errors });
        return;
      }
      setPublishResult({ ok: true, text: "Saved and published on the practice tenant." });
      await loadList();
      await openReference(flow.reference);
      setPublishResult({ ok: true, text: "Saved and published on the practice tenant." });
    } finally {
      setBusy(null);
    }
  };

  const downloadDraft = () => {
    if (!flow) return;
    const url = URL.createObjectURL(new Blob([draft], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${flow.reference}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return {
    sandbox,
    tenantLabel,
    list,
    listNote,
    loadList,
    flow,
    current,
    report,
    compare,
    setCompare,
    diff,
    dirty,
    draft,
    setDraft,
    draftError: edited.error,
    selectedTask,
    setSelectedTask,
    openReference,
    openText,
    publish,
    publishResult,
    downloadDraft,
    busy: busy ?? (listRes.loading ? "list" : null),
    error,
  };
}

export type FlowState = ReturnType<typeof useFlowState>;
export const FlowContext = createContext<FlowState | null>(null);
export function useFlows(): FlowState {
  const v = useContext(FlowContext);
  if (!v) throw new Error("useFlows must be used inside FlowContext");
  return v;
}
