"use client";

/** The privacy policy (rules in check order) with practice-tenant reordering and rule edits. */
import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RuleView, RuleDecision } from "@/lib/privacy/model";
import { DECISION_LABEL, LEGAL_CATEGORY, RULE_DECISIONS, ruleLifetime } from "@/lib/privacy/model";

function conditionText(r: RuleView): string {
  if (!r.conditions.length) return "No conditions: always triggers";
  return r.conditions
    .map((c) =>
      [
        c.purposeId && `purpose ${c.purposeId}`,
        c.purposeTag && `tag ${c.purposeTag}`,
        c.attributeId && `attribute ${c.attributeId}`,
        c.accessTypeId && `access ${c.accessTypeId}`,
        c.geography?.continentCode && `continent ${c.geography.continentCode}`,
        c.geography?.countryCode && `country ${c.geography.countryCode}`,
        c.subjectGroup && `group ${c.subjectGroup}`,
        c.isExternalSubject !== undefined && (c.isExternalSubject ? "external users" : "Cloud Directory users"),
      ]
        .filter(Boolean)
        .join(" and ")
    )
    .join("; or ");
}

export function PolicyOrder({ rules, ruleList, editable, busy, onOrder, onRule }: {
  rules: RuleView[];
  ruleList: string[];
  editable: boolean;
  busy: boolean;
  onOrder: (list: string[]) => void;
  onRule: (ruleId: string, change: { decision?: RuleDecision; assentUIDefault?: boolean }) => void;
}) {
  const [order, setOrder] = useState(ruleList);
  // A reload brings a new ruleList: start the draft again from it (adjust state during render).
  const [base, setBase] = useState(ruleList);
  if (base !== ruleList) {
    setBase(ruleList);
    setOrder(ruleList);
  }
  const byId = new Map(rules.map((r) => [r.id, r]));
  const changed = order.join() !== ruleList.join();
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const move = (i: number, d: -1 | 1) => setOrder((o) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const outside = rules.filter((r) => !ruleList.includes(r.id));

  return (
    <section aria-labelledby="priv-policy" className="space-y-3">
      <h2 id="priv-policy" className="text-lg font-semibold">Privacy policy: rules in the order they&apos;re checked</h2>
      {order.length === 0 && <p className="text-sm text-muted-foreground">The policy has no rules.</p>}
      <ol className="space-y-2" data-testid="priv-policy">
        {order.map((id, i) => {
          const r = byId.get(id);
          if (!r) return <li key={id} className="rounded-md border p-3 text-sm">Unknown rule {id}</li>;
          const life = ruleLifetime(r, now);
          return (
            <li key={id} data-rule={id} className="rounded-md border p-3 text-sm space-y-1">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{i + 1}. {r.name}{life !== "active" && <span className="ml-2 text-xs text-amber-800 dark:text-amber-300">({life})</span>}</p>
                {editable && (
                  <span className="flex gap-1">
                    <Button size="sm" variant="outline" aria-label={`Move ${r.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" aria-hidden /></Button>
                    <Button size="sm" variant="outline" aria-label={`Move ${r.name} down`} disabled={busy || i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" aria-hidden /></Button>
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">When: {conditionText(r)}</p>
              <p className="text-xs">
                Consent type: {LEGAL_CATEGORY[r.legalCategory] ?? r.legalCategory} · Decision: <span data-testid="priv-decision">{DECISION_LABEL[r.decision]}</span>
                {r.assentUIDefault && <span data-testid="priv-prechecked"> · Opt-in ticked by default</span>}
                {r.hasScript && " · Decided by a script"}
              </p>
              {editable && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label htmlFor={`priv-dec-${id}`} className="text-xs">Decision</label>
                  <select
                    id={`priv-dec-${id}`}
                    data-testid={`priv-dec-${id}`}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                    value={r.decision}
                    disabled={busy}
                    onChange={(e) => onRule(id, { decision: e.target.value as RuleDecision })}
                  >
                    {RULE_DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
                  </select>
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input type="checkbox" data-testid={`priv-default-${id}`} checked={r.assentUIDefault} disabled={busy} onChange={() => onRule(id, { assentUIDefault: !r.assentUIDefault })} />
                    Opt-in selected by default
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {editable && changed && (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => onOrder(order)} data-testid="priv-save-order">Save order</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setOrder(ruleList)}>Undo</Button>
        </div>
      )}
      {outside.length > 0 && <p className="text-xs text-muted-foreground">Not in the policy (never checked): {outside.map((r) => r.name).join(", ")}</p>}
    </section>
  );
}
