/**
 * Layered layout for the graph view: BFS depth from Start sets the row, order within
 * the row the column. Tasks the BFS can't reach go in a final "unreachable" row.
 * Deterministic and dependency-free (IBM's own `position` values are often negative
 * or overlapping after hand edits, so they are not used).
 */
import { buildGraph } from "@/lib/flows/graph";
import type { FlowEdge, FlowTask } from "@/lib/flows/types";

export interface LaidOutNode {
  id: string;
  x: number;
  y: number;
  row: number;
  unreachable: boolean;
}

export interface FlowLayout {
  nodes: LaidOutNode[];
  edges: (FlowEdge & { dangling: boolean; back: boolean })[];
  width: number;
  height: number;
}

export const NODE_W = 180;
export const NODE_H = 52;
const GAP_X = 36;
const GAP_Y = 46;
const PAD = 16;

export function layoutFlow(tasks: FlowTask[]): FlowLayout {
  const g = buildGraph(tasks);
  const depth = new Map<string, number>();
  const queue = g.starts.map((s) => s.id);
  for (const s of queue) depth.set(s, 0);
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of g.out.get(id) ?? []) {
      if (!g.byId.has(n) || depth.has(n)) continue;
      depth.set(n, depth.get(id)! + 1);
      queue.push(n);
    }
  }
  const maxDepth = Math.max(0, ...depth.values());
  const rows: string[][] = [];
  for (const t of tasks) {
    const r = depth.has(t.id) ? depth.get(t.id)! : maxDepth + 1;
    (rows[r] ??= []).push(t.id);
  }
  const widest = Math.max(1, ...rows.filter(Boolean).map((r) => r.length));
  const width = PAD * 2 + widest * NODE_W + (widest - 1) * GAP_X;
  const nodes: LaidOutNode[] = [];
  rows.forEach((ids, r) => {
    if (!ids) return;
    const rowW = ids.length * NODE_W + (ids.length - 1) * GAP_X;
    ids.forEach((id, i) =>
      nodes.push({
        id,
        row: r,
        x: (width - rowW) / 2 + i * (NODE_W + GAP_X),
        y: PAD + r * (NODE_H + GAP_Y),
        unreachable: !depth.has(id),
      })
    );
  });
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const edges = g.edges.map((e) => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    return { ...e, dangling: !b, back: Boolean(a && b && b.row <= a.row) };
  });
  const rowCount = rows.length || 1;
  return { nodes, edges, width, height: PAD * 2 + rowCount * NODE_H + (rowCount - 1) * GAP_Y };
}
