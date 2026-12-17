"use client";

/** SVG graph of a Flow designer model. Keyboard: Tab to a task, Enter/Space selects it. */
import { useMemo } from "react";
import { layoutFlow, NODE_H, NODE_W } from "@/lib/flows/layout";
import { taskLabel } from "@/lib/flows/parse";
import { cn } from "@/lib/utils";
import { useFlows } from "@/components/flows/use-flow-state";

const TYPE_STYLE: Record<string, string> = {
  Start: "fill-emerald-500/15 stroke-emerald-600",
  End: "fill-slate-500/15 stroke-slate-500",
  ConditionPoint: "fill-violet-500/15 stroke-violet-600",
  Page: "fill-sky-500/15 stroke-sky-600",
  UserForm: "fill-sky-500/15 stroke-sky-600",
  Redirect: "fill-amber-500/15 stroke-amber-600",
  Function: "fill-indigo-500/15 stroke-indigo-600",
};
const SEV_STROKE: Record<string, string> = { critical: "#dc2626", high: "#ea580c", medium: "#d97706", low: "#0284c7" };

export function FlowGraph() {
  const s = useFlows();
  const current = s.current;
  const tasks = useMemo(() => current?.tasks ?? [], [current]);
  const layout = useMemo(() => layoutFlow(tasks), [tasks]);
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const pos = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const flagged = s.report?.flagged ?? {};
  if (!s.current) return null;

  return (
    <div className="rounded-lg border bg-card overflow-auto max-h-[560px]" data-testid="flow-graph">
      <svg
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="group"
        aria-label={`Graph of ${s.current.name}: ${tasks.length} tasks`}
        className="text-foreground"
      >
        <defs>
          <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="fill-muted-foreground" />
          </marker>
        </defs>
        {layout.edges.map((e) => {
          const a = pos.get(e.from);
          if (!a) return null;
          const b = pos.get(e.to);
          const x1 = a.x + NODE_W / 2;
          const y1 = a.y + NODE_H;
          if (!b) {
            return (
              <g key={e.id} data-testid="flow-edge-dangling">
                <line x1={x1} y1={y1} x2={x1 + 30} y2={y1 + 28} stroke="#dc2626" strokeDasharray="4 3" markerEnd="url(#flow-arrow)" />
                <text x={x1 + 34} y={y1 + 32} className="fill-red-600 text-[10px]">
                  missing: {e.to}
                </text>
              </g>
            );
          }
          const x2 = b.x + NODE_W / 2;
          const y2 = e.back ? b.y + NODE_H / 2 : b.y;
          const d = e.back
            ? `M${a.x + NODE_W},${a.y + NODE_H / 2} C${a.x + NODE_W + 60},${a.y} ${b.x + NODE_W + 60},${b.y + NODE_H} ${b.x + NODE_W},${y2}`
            : `M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`;
          return (
            <g key={e.id}>
              <path d={d} fill="none" className="stroke-muted-foreground/70" strokeDasharray={e.isDefault ? "5 3" : undefined} markerEnd="url(#flow-arrow)" />
              {e.label ? (
                <text x={(x1 + x2) / 2 + 4} y={(y1 + y2) / 2} className="fill-muted-foreground text-[10px]">
                  {e.label.length > 24 ? `${e.label.slice(0, 23)}…` : e.label}
                </text>
              ) : null}
            </g>
          );
        })}
        {layout.nodes.map((n) => {
          const t = byId.get(n.id)!;
          const sev = flagged[n.id];
          const selected = s.selectedTask === n.id;
          const label = taskLabel(t);
          const shown = label.length > 22 ? `${label.slice(0, 21)}…` : label;
          return (
            <g
              key={n.id}
              tabIndex={0}
              role="button"
              aria-pressed={selected}
              data-testid={`flow-node-${n.id}`}
              data-severity={sev ?? ""}
              onClick={() => s.setSelectedTask(selected ? null : n.id)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  s.setSelectedTask(selected ? null : n.id);
                }
              }}
              className="cursor-pointer focus:outline-none [&:focus-visible>rect]:stroke-[3px]"
            >
              <rect
                x={n.x}
                y={n.y}
                width={NODE_W}
                height={NODE_H}
                rx={t.taskType === "ConditionPoint" ? 22 : 8}
                className={cn(TYPE_STYLE[t.taskType] ?? "fill-muted stroke-muted-foreground")}
                strokeWidth={selected ? 3 : sev ? 2.5 : 1.2}
                stroke={sev ? SEV_STROKE[sev] : undefined}
                strokeDasharray={n.unreachable ? "5 4" : undefined}
              />
              <text x={n.x + 10} y={n.y + 19} className="fill-muted-foreground text-[10px] font-medium uppercase tracking-wide">
                {t.taskType}
              </text>
              <text x={n.x + 10} y={n.y + 37} className="fill-foreground text-[12px] font-semibold">
                {shown}
              </text>
              {sev || n.unreachable ? (
                <text className="sr-only">{[sev ? `, ${sev} finding` : "", n.unreachable ? ", unreachable" : ""].join("")}</text>
              ) : null}
              {sev ? <circle cx={n.x + NODE_W - 12} cy={n.y + 12} r={5} fill={SEV_STROKE[sev]} /> : null}
            </g>
          );
        })}
      </svg>
      <p className="px-3 py-2 text-[11px] text-muted-foreground border-t">
        Rows follow the path from Start. Dashed arrow = default branch; dashed box = unreachable; coloured border = finding. Tab to a task and press Enter.
      </p>
    </div>
  );
}
