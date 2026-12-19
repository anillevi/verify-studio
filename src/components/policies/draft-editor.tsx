"use client";

/**
 * Draft editor: reorder rules and change operators, then simulate the draft before saving.
 * Saving is practice-tenant only; live tenants get the console path instead.
 */
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { actionLabel } from "@/components/policies/sim-trace";
import type { PolicyRule } from "@/lib/policy/types";

const SET_OPS = ["IN", "EQ", "NEQ"];
const IP_OPS = ["MATCH", "NOMATCH"];
const sel = "h-7 rounded border border-input bg-background px-1 text-xs";

export function DraftEditor(props: {
  rules: PolicyRule[];
  setRules: (r: PolicyRule[]) => void;
  editable: boolean;
  /** Button text; defaults to the practice wording. */
  saveLabel?: string;
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onReset: () => void;
  unreachable: string[];
}) {
  const { rules, setRules, editable } = props;
  const move = (i: number, d: -1 | 1) => {
    const n = [...rules];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    setRules(n);
  };
  const setOp = (ri: number, ci: number, ai: number | null, op: string) => {
    const n = structuredClone(rules);
    const c = n[ri].conditions[ci];
    if (ai === null) c.opCode = op;
    else c.attributes[ai].opCode = op;
    setRules(n);
  };

  return (
    <div className="space-y-2" data-testid="ps-draft">
      <div className="flex items-center gap-1 text-sm font-medium">
        Rules, top to bottom <ConceptPopover term="policy_operators" />
      </div>
      {props.unreachable.length > 0 && (
        <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="ps-unreachable">
          Never reached (below a rule with no conditions): {props.unreachable.join(", ")}
        </p>
      )}
      <ol className="space-y-1.5">
        {rules.map((r, i) => (
          <li key={`${r.id}-${r.name}`} className="rounded-md border px-2 py-1.5" data-draft-rule={r.name}>
            <div className="flex items-center gap-2 text-sm">
              <span className="font-mono">{r.name}</span>
              <span className="text-xs text-muted-foreground">→ {actionLabel(String(r.action))}</span>
              {editable && (
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Move ${r.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Move ${r.name} down`} disabled={i === rules.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </span>
              )}
            </div>
            {r.conditions.length === 0 && <p className="text-xs text-muted-foreground">No conditions (catch-all)</p>}
            <ul className="mt-1 space-y-1">
              {r.conditions.map((c, ci) =>
                c.type === "ipAddress" ? (
                  <li key={ci} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span>IP</span>
                    <select
                      aria-label={`IP operator in ${r.name}`}
                      className={sel}
                      disabled={!editable}
                      value={c.opCode ?? "MATCH"}
                      onChange={(e) => setOp(i, ci, null, e.target.value)}
                    >
                      {IP_OPS.map((o) => <option key={o}>{o}</option>)}
                    </select>
                    <span className="font-mono">{(c.values ?? []).join(", ")}</span>
                  </li>
                ) : c.attributes.length ? (
                  c.attributes.map((a, ai) => (
                    <li key={`${ci}-${ai}`} className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-mono">{a.name}</span>
                      <select
                        aria-label={`Operator for ${a.name} in ${r.name}`}
                        className={sel}
                        disabled={!editable || !SET_OPS.includes(a.opCode.toUpperCase())}
                        value={a.opCode}
                        onChange={(e) => setOp(i, ci, ai, e.target.value)}
                      >
                        {(SET_OPS.includes(a.opCode.toUpperCase()) ? SET_OPS : [a.opCode]).map((o) => <option key={o}>{o}</option>)}
                      </select>
                      <span className="font-mono">{a.values.join(", ")}</span>
                    </li>
                  ))
                ) : (
                  <li key={ci} className="text-xs font-mono">{c.type}{c.enabled !== undefined ? `: ${c.enabled}` : ""}</li>
                ),
              )}
            </ul>
          </li>
        ))}
      </ol>
      {editable ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={props.onSave} disabled={!props.dirty || props.busy} data-testid="ps-save">
            {props.saveLabel ?? "Save draft to the practice tenant"}
          </Button>
          <Button size="sm" variant="outline" onClick={props.onReset} disabled={!props.dirty || props.busy}>
            Discard changes
          </Button>
        </div>
      ) : null}
    </div>
  );
}
