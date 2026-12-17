/** Flow Linter engine: run the rule catalogue, score, and diff two versions of a model. */
import { buildGraph } from "@/lib/flows/graph";
import { flowEdges, taskLabel } from "@/lib/flows/parse";
import { FLOW_RULES, type FlowRule, type FlowSeverity } from "@/lib/flows/rules";
import type { FlowServerError, FlowTask, ParsedFlow } from "@/lib/flows/types";

export interface FlowFinding {
  ruleId: string;
  ruleVersion: number;
  severity: FlowSeverity;
  category: FlowRule["category"];
  title: string;
  detail: string;
  taskId?: string;
  taskName?: string;
  blocksPublish: boolean;
  why: string;
  fix: string;
  sources: FlowRule["sources"];
}

export interface FlowLintReport {
  reference: string;
  name: string;
  taskCount: number;
  edgeCount: number;
  findings: FlowFinding[];
  counts: Record<FlowSeverity, number>;
  /** 100 − weighted findings; any critical caps it at 69 (same convention as Posture). */
  score: number;
  /** Nothing found that IBM documents as blocking publish. */
  publishReady: boolean;
  /** Errors the tenant itself returned (showErrors=true). Reported, never re-scored. */
  serverErrors: FlowServerError[];
  /** Task ids with at least one finding, for highlighting in the graph. */
  flagged: Record<string, FlowSeverity>;
}

const WEIGHT: Record<FlowSeverity, number> = { critical: 30, high: 15, medium: 6, low: 2 };
const RANK: Record<FlowSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function lintFlow(flow: ParsedFlow, rules: FlowRule[] = FLOW_RULES): FlowLintReport {
  const g = buildGraph(flow.tasks);
  const findings: FlowFinding[] = [];
  for (const r of rules) {
    for (const hit of r.check(flow, g)) {
      const t = hit.taskId ? g.byId.get(hit.taskId) : undefined;
      findings.push({
        ruleId: r.id,
        ruleVersion: r.version,
        severity: r.severity,
        category: r.category,
        title: r.title,
        detail: hit.detail,
        taskId: hit.taskId,
        taskName: t ? taskLabel(t) : undefined,
        blocksPublish: Boolean(r.blocksPublish),
        why: r.why,
        fix: r.fix,
        sources: r.sources,
      });
    }
  }
  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.ruleId.localeCompare(b.ruleId));
  const counts: Record<FlowSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const flagged: Record<string, FlowSeverity> = {};
  for (const f of findings) {
    counts[f.severity]++;
    if (f.taskId && (!flagged[f.taskId] || RANK[f.severity] < RANK[flagged[f.taskId]])) flagged[f.taskId] = f.severity;
  }
  let score = Math.max(0, 100 - findings.reduce((s, f) => s + WEIGHT[f.severity], 0));
  if (counts.critical > 0) score = Math.min(score, 69);
  return {
    reference: flow.reference,
    name: flow.name,
    taskCount: flow.tasks.length,
    edgeCount: g.edges.length,
    findings,
    counts,
    score,
    publishReady: !findings.some((f) => f.blocksPublish) && flow.serverErrors.length === 0,
    serverErrors: flow.serverErrors,
    flagged,
  };
}

export interface FlowTaskChange {
  taskId: string;
  name: string;
  taskType: string;
  change: "added" | "removed" | "changed";
  fields: string[];
}

export interface FlowDiff {
  tasks: FlowTaskChange[];
  edgesAdded: string[];
  edgesRemoved: string[];
  /** Findings in the new version that the old one didn't have, by rule and task. */
  newFindings: FlowFinding[];
  fixedFindings: FlowFinding[];
}

/** Fields that only move boxes on the canvas. */
const LAYOUT_KEYS = new Set(["position", "metadata"]);

function comparable(t: FlowTask): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) {
    if (LAYOUT_KEYS.has(k) || k === "id") continue;
    out[k] = JSON.stringify(stripWaypoints(v));
  }
  return out;
}

function stripWaypoints(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripWaypoints);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => k !== "connectionWayPoints")
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, stripWaypoints(x)])
    );
  }
  return v;
}

/** Compare by task id (ids are stable across saves; names may change). Layout-only edits are ignored. */
export function diffFlows(before: ParsedFlow, after: ParsedFlow): FlowDiff {
  const a = new Map(before.tasks.map((t) => [t.id, t]));
  const b = new Map(after.tasks.map((t) => [t.id, t]));
  const tasks: FlowTaskChange[] = [];
  for (const [id, t] of b) {
    const old = a.get(id);
    if (!old) {
      tasks.push({ taskId: id, name: taskLabel(t), taskType: t.taskType, change: "added", fields: [] });
      continue;
    }
    const x = comparable(old);
    const y = comparable(t);
    const fields = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).sort();
    if (fields.length) tasks.push({ taskId: id, name: taskLabel(t), taskType: t.taskType, change: "changed", fields });
  }
  for (const [id, t] of a) if (!b.has(id)) tasks.push({ taskId: id, name: taskLabel(t), taskType: t.taskType, change: "removed", fields: [] });
  const ek = (f: ParsedFlow) => new Set(flowEdges(f.tasks).map((e) => `${e.from} → ${e.to}`));
  const ea = ek(before);
  const eb = ek(after);
  const key = (f: FlowFinding) => `${f.ruleId}|${f.taskId ?? ""}`;
  const la = lintFlow(before).findings;
  const lb = lintFlow(after).findings;
  const ka = new Set(la.map(key));
  const kb = new Set(lb.map(key));
  return {
    tasks,
    edgesAdded: [...eb].filter((e) => !ea.has(e)),
    edgesRemoved: [...ea].filter((e) => !eb.has(e)),
    newFindings: lb.filter((f) => !ka.has(key(f))),
    fixedFindings: la.filter((f) => !kb.has(key(f))),
  };
}

export function reportMarkdown(r: FlowLintReport): string {
  const lines = [
    `# Flow lint: ${r.name} (${r.reference})`,
    "",
    `Score ${r.score}/100 · ${r.taskCount} tasks · ${r.publishReady ? "no publish blockers found" : "has publish blockers"}`,
    "",
  ];
  if (!r.findings.length) lines.push("No findings.");
  for (const f of r.findings) {
    lines.push(`- **${f.severity.toUpperCase()} ${f.ruleId}** ${f.title}: ${f.detail}`, `  - Fix: ${f.fix}`);
  }
  if (r.serverErrors.length) {
    lines.push("", "## Tenant validation errors");
    for (const e of r.serverErrors) lines.push(`- ${e.messageId ?? ""} ${e.messageDescription ?? ""}${e.nodeName || e.nodeId ? ` (${e.nodeName ?? e.nodeId})` : ""}`);
  }
  return lines.join("\n");
}
