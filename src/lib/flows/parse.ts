/**
 * Parse Flow designer models: the exported/importable file, or a details response.
 * Never invents structure; unknown keys on tasks are kept.
 */
import { z } from "zod";
import type { FlowEdge, FlowServerError, FlowSource, FlowSummary, FlowTask, ParsedFlow } from "@/lib/flows/types";

const nextSchema = z.object({ node: z.string().optional(), connectionLabel: z.string().optional() }).passthrough().nullable().optional();
const taskSchema = z
  .object({
    id: z.string().min(1),
    taskType: z.string().min(1),
    name: z.string().optional(),
    next: nextSchema,
    branches: z
      .array(z.object({ condition: z.any().optional(), next: nextSchema }).passthrough())
      .optional(),
    input: z.record(z.string(), z.unknown()).optional(),
    output: z.array(z.string()).optional(),
  })
  .passthrough();
const tasksSchema = z.array(taskSchema).min(1, "The model has no tasks.");

export class FlowParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FlowParseError";
  }
}

type Json = Record<string, unknown>;

/**
 * Accepts:
 *  - an export file: { reference, propertiesSchemaVersion, model: TaskType[] }
 *  - a details response: { name, reference, status, model: { model: TaskType[], … }, errors? }
 *  - a bare TaskType[] array
 * BPMN (XML) is refused: IBM marks it for deprecation in favour of JSON.
 */
export function parseFlowModel(input: unknown, source: FlowSource, fallbackName = "Imported flow"): ParsedFlow {
  let raw = input;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (text.startsWith("<")) throw new FlowParseError("This looks like BPMN XML. Export the flow as JSON (IBM is deprecating BPMN import).");
    try {
      raw = JSON.parse(text);
    } catch {
      throw new FlowParseError("The file isn't valid JSON.");
    }
  }
  let meta: Json = {};
  let tasks: unknown;
  let schemaVersion: unknown;
  let modelRef: unknown;
  if (Array.isArray(raw)) {
    tasks = raw;
  } else if (raw && typeof raw === "object") {
    meta = raw as Json;
    const m = meta.model;
    if (Array.isArray(m)) {
      tasks = m;
      schemaVersion = meta.propertiesSchemaVersion;
    } else if (m && typeof m === "object" && Array.isArray((m as Json).model)) {
      tasks = (m as Json).model;
      schemaVersion = (m as Json).propertiesSchemaVersion;
      modelRef = (m as Json).reference;
    }
  }
  if (tasks === undefined) {
    throw new FlowParseError("No task list found. Expected a Flow designer export ({ reference, model: [ … ] }).");
  }
  const parsed = tasksSchema.safeParse(tasks);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new FlowParseError(`Task list is not in Flow designer format: ${first.path.join(".") || "model"} ${first.message}`.trim());
  }
  const reference = String(meta.reference ?? modelRef ?? "").trim() || slug(String(meta.name ?? fallbackName));
  const errors = Array.isArray(meta.errors) ? (meta.errors as FlowServerError[]) : [];
  return {
    reference,
    name: String(meta.name ?? reference),
    description: typeof meta.description === "string" ? meta.description : undefined,
    status: typeof meta.status === "string" ? meta.status : undefined,
    version: typeof meta.version === "number" ? meta.version : undefined,
    propertiesSchemaVersion: typeof schemaVersion === "number" ? schemaVersion : undefined,
    tasks: parsed.data as FlowTask[],
    serverErrors: errors.map((e) => ({
      messageId: e.messageId,
      messageDescription: e.messageDescription,
      nodeId: e.nodeId ?? null,
      nodeName: e.nodeName ?? null,
    })),
    source,
  };
}

/** List response of GET /v1.0/config/models. */
export function parseFlowList(data: unknown): { flows: FlowSummary[]; total: number } {
  const d = (data ?? {}) as Json;
  const rows = Array.isArray(d.flows) ? (d.flows as Json[]) : [];
  const flows = rows
    .filter((r) => typeof r.reference === "string")
    .map((r) => ({
      reference: String(r.reference),
      name: String(r.name ?? r.reference),
      description: typeof r.description === "string" ? r.description : undefined,
      status: typeof r.status === "string" ? r.status : undefined,
      version: typeof r.version === "number" ? r.version : undefined,
      tags: Array.isArray(r.tags) ? (r.tags as string[]) : undefined,
      hasAssociations: typeof r.has_associations === "boolean" ? r.has_associations : undefined,
      updated: typeof r.update_time === "number" ? r.update_time : undefined,
    }));
  return { flows, total: typeof d.total === "number" ? d.total : flows.length };
}

/** Edges from `next.node` and each ConditionPoint branch. A branch with no condition is the default path. */
export function flowEdges(tasks: FlowTask[]): FlowEdge[] {
  const edges: FlowEdge[] = [];
  for (const t of tasks) {
    if (t.next?.node) edges.push({ id: `${t.id}->${t.next.node}`, from: t.id, to: t.next.node, label: t.next.connectionLabel || undefined });
    (t.branches ?? []).forEach((b, i) => {
      if (!b.next?.node) return;
      const isDefault = !hasCondition(b.condition);
      edges.push({
        id: `${t.id}#${i}->${b.next.node}`,
        from: t.id,
        to: b.next.node,
        label: b.next.connectionLabel || (isDefault ? "otherwise" : undefined),
        branchIndex: i,
        isDefault,
        condition: isDefault ? undefined : describeCondition(b.condition),
      });
    });
  }
  return edges;
}

export function hasCondition(c: unknown): boolean {
  if (!c || typeof c !== "object") return false;
  const list = (c as { condition?: unknown }).condition;
  return Array.isArray(list) && list.some((x) => x && typeof x === "object" && Object.keys(x).length > 0);
}

/**
 * "@context@ hasProp loginUrl AND @context.loginUrl@ neq invalid". Comparands inside one
 * group are shown with AND (IBM's samples use them that way); separate groups are joined
 * with "; " because the docs don't say how they combine.
 */
export function describeCondition(c: unknown): string {
  const list = (c as { condition?: Array<Record<string, Array<{ op: string; vl?: string }>>> })?.condition ?? [];
  return list
    .map((group) =>
      Object.entries(group)
        .flatMap(([attr, comps]) => (comps ?? []).map((cp) => `${attr} ${cp.op}${cp.vl ? ` ${cp.vl}` : ""}`))
        .join(" AND ")
    )
    .filter(Boolean)
    .join("; ");
}

export function taskLabel(t: FlowTask): string {
  return t.name?.trim() || t.id;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "flow";
}
