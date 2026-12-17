/** Graph helpers over a Flow designer task list: reachability, cycles, context assignments. */
import { flowEdges } from "@/lib/flows/parse";
import type { FlowEdge, FlowTask } from "@/lib/flows/types";

export interface FlowGraph {
  byId: Map<string, FlowTask>;
  edges: FlowEdge[];
  out: Map<string, string[]>;
  starts: FlowTask[];
  reachable: Set<string>;
}

export function buildGraph(tasks: FlowTask[]): FlowGraph {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const edges = flowEdges(tasks);
  const out = new Map<string, string[]>(tasks.map((t) => [t.id, []]));
  for (const e of edges) out.get(e.from)?.push(e.to);
  const starts = tasks.filter((t) => t.taskType === "Start");
  const reachable = new Set<string>();
  const queue = starts.map((s) => s.id);
  while (queue.length) {
    const id = queue.shift()!;
    if (reachable.has(id) || !byId.has(id)) continue;
    reachable.add(id);
    queue.push(...(out.get(id) ?? []));
  }
  return { byId, edges, out, starts, reachable };
}

/** Each cycle once, as the list of task ids on it (Tarjan's strongly connected components). */
export function findCycles(g: FlowGraph): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const sccs: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index);
    low.set(v, index++);
    stack.push(v);
    onStack.add(v);
    for (const w of g.out.get(v) ?? []) {
      if (!g.byId.has(w)) continue;
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      const selfLoop = (g.out.get(v) ?? []).includes(v);
      if (comp.length > 1 || selfLoop) sccs.push(comp.reverse());
    }
  };
  for (const id of g.byId.keys()) if (!idx.has(id)) visit(id);
  return sccs;
}

/** Function task source (the `inputData` statements). */
export function functionSource(t: FlowTask): string {
  const v = t.input?.inputData;
  return typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
}

/**
 * Context properties a Function task sets: `name := …` statements and keys of a returned JSON
 * object. Conservative by design: anything that looks assigned counts as assigned.
 */
export function assignedContextKeys(tasks: FlowTask[]): Set<string> {
  const keys = new Set<string>();
  for (const t of tasks) {
    if (t.taskType !== "Function") continue;
    const src = functionSource(t);
    for (const m of src.matchAll(/(?:^|[\s>-])([A-Za-z_][\w]*)\s*:=/g)) keys.add(m[1]);
    for (const m of src.matchAll(/["']([A-Za-z_][\w]*)["']\s*:/g)) keys.add(m[1]);
    for (const o of t.output ?? []) keys.add(o);
  }
  return keys;
}

/** A user-facing task that pauses for input: Page/UserForm/Redirect with actionRequired, or IdentityProofing. */
export function waitsForUser(t: FlowTask): boolean {
  if (t.taskType === "IdentityProofing") return true;
  const ar = t.input?.actionRequired;
  return (t.taskType === "Page" || t.taskType === "UserForm" || t.taskType === "Redirect") && (ar === true || ar === "true");
}
