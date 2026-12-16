"use client";

/**
 * SCIM filter tutor: build a /v2.0/Users filter from rows (or type one), see
 * the parsed meaning and the exact request, and run it on the active tenant
 * (read-only). Teaches the operators Verify documents: eq, sw, ew, ge, le.
 */
import React, { useMemo, useState } from "react";
import { Loader2, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import {
  DOCUMENTED_OPERATORS,
  SCIM_OPERATORS,
  buildScimFilter,
  parseScimFilter,
  type ScimCondition,
  type ScimOperator,
} from "@/lib/directory/scim-filter";
import { describeScimFilter } from "@/lib/directory/describe-filter";

export const TUTOR_ATTRIBUTES = [
  { path: "userName", label: "userName" },
  { path: "emails", label: "emails (any address)" },
  { path: "name.givenName", label: "name.givenName" },
  { path: "name.familyName", label: "name.familyName" },
  { path: "displayName", label: "displayName" },
  { path: "active", label: "active (\"true\" / \"false\")" },
  { path: "title", label: "title" },
  { path: "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department", label: "department (enterprise extension)" },
  { path: "memberOf", label: "memberOf (group id, large-group tenants)" },
];

const OP_HELP: Record<ScimOperator, string> = {
  eq: "equals",
  ne: "not equal",
  co: "contains",
  sw: "starts with",
  ew: "ends with",
  gt: "greater than",
  ge: "greater or equal",
  lt: "less than",
  le: "less or equal",
  pr: "has any value",
};

interface RunResult {
  total: number;
  shown: string[];
  requestPath: string;
}

export function ScimFilterTutor({ onUseFilter }: { onUseFilter?: (filter: string) => void }) {
  const { activeTenant, demoMode, safeMode } = useStudio();
  const [rows, setRows] = useState<ScimCondition[]>([{ attr: "emails", op: "ew", value: "@acme-corp.com" }]);
  const [join, setJoin] = useState<"and" | "or">("and");
  const [manual, setManual] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const built = buildScimFilter(rows, join);
  const filter = manual ?? built;
  const parsed = useMemo(() => (filter.trim() ? parseScimFilter(filter) : null), [filter]);
  const sandbox = demoMode || !activeTenant;
  const previewPath = `/v2.0/Users?${new URLSearchParams({ filter, count: "25" }).toString()}`;

  const update = (i: number, patch: Partial<ScimCondition>) => {
    setManual(null);
    setResult(null);
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  };

  const run = async () => {
    setRunning(true);
    setRunError(null);
    setResult(null);
    try {
      const qs = new URLSearchParams({ filter, count: "25" });
      if (sandbox) qs.set("demoMode", "true");
      else qs.set("tenantId", activeTenant!.id);
      const res = await studioFetch(`/api/verify/directory/users?${qs.toString()}`, {
        verifyLabel: "GET /v2.0/Users (filter)",
        demoMode: sandbox,
        safeMode,
        tenantLabel: activeTenant?.label,
      });
      const data = (await res.json()) as {
        users?: { userName: string }[];
        totalResults?: number;
        requestPath?: string;
        messageDescription?: string;
        detail?: string;
      };
      if (!res.ok) {
        setRunError(data.messageDescription ?? data.detail ?? `Verify returned HTTP ${res.status}.`);
        return;
      }
      setResult({
        total: data.totalResults ?? 0,
        shown: (data.users ?? []).slice(0, 5).map((u) => u.userName),
        requestPath: data.requestPath ?? previewPath,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card data-testid="scim-filter-tutor">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">SCIM filter tutor</CardTitle>
        <CardDescription>
          Build a filter for <code className="font-mono">GET /v2.0/Users</code>, see what it means, and run it
          (read-only). Verify documents the operators {DOCUMENTED_OPERATORS.join(", ")}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {rows.map((row, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2" data-testid={`scim-row-${i}`}>
            {i > 0 ? <span className="w-8 text-center font-mono text-muted-foreground">{join}</span> : <span className="w-8" />}
            <select
              aria-label={`Condition ${i + 1} attribute`}
              className="rounded-md border border-input bg-background px-2 py-1.5"
              value={row.attr}
              onChange={(e) => update(i, { attr: e.target.value })}
              data-testid={`scim-attr-${i}`}
            >
              {TUTOR_ATTRIBUTES.map((a) => (
                <option key={a.path} value={a.path}>
                  {a.label}
                </option>
              ))}
            </select>
            <select
              aria-label={`Condition ${i + 1} operator`}
              className="rounded-md border border-input bg-background px-2 py-1.5"
              value={row.op}
              onChange={(e) => update(i, { op: e.target.value as ScimOperator })}
              data-testid={`scim-op-${i}`}
            >
              {SCIM_OPERATORS.map((op) => (
                <option key={op} value={op}>
                  {op} — {OP_HELP[op]}
                  {(DOCUMENTED_OPERATORS as readonly string[]).includes(op) ? "" : " (not in Verify docs)"}
                </option>
              ))}
            </select>
            {row.op !== "pr" ? (
              <Input
                aria-label={`Condition ${i + 1} value`}
                className="h-8 w-48 text-xs"
                value={row.value}
                onChange={(e) => update(i, { value: e.target.value })}
                data-testid={`scim-value-${i}`}
              />
            ) : null}
            {rows.length > 1 ? (
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                aria-label={`Remove condition ${i + 1}`}
                onClick={() => {
                  setManual(null);
                  setRows((r) => r.filter((_, j) => j !== i));
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setManual(null);
              setRows((r) => [...r, { attr: "userName", op: "sw", value: "" }]);
            }}
            data-testid="scim-add-row"
          >
            <Plus className="h-3.5 w-3.5" /> Add condition
          </Button>
          {rows.length > 1 ? (
            <label className="flex items-center gap-1">
              Join with
              <select
                className="rounded-md border border-input bg-background px-2 py-1"
                value={join}
                onChange={(e) => {
                  setManual(null);
                  setJoin(e.target.value as "and" | "or");
                }}
                data-testid="scim-join"
              >
                <option value="and">and (all must match)</option>
                <option value="or">or (any may match)</option>
              </select>
            </label>
          ) : null}
        </div>

        <label className="block space-y-1">
          <span className="font-medium">Filter (edit directly to practise the syntax)</span>
          <Input
            className="font-mono text-xs"
            value={filter}
            onChange={(e) => {
              setManual(e.target.value);
              setResult(null);
            }}
            data-testid="scim-filter-text"
          />
        </label>

        {parsed ? (
          <div className="space-y-1" data-testid="scim-feedback" data-ok={String(parsed.ok)}>
            {parsed.ok && parsed.ast ? (
              <p>
                <span className="font-medium">Means:</span> users where {describeScimFilter(parsed.ast)}.
              </p>
            ) : null}
            {parsed.issues.map((issue) => (
              <p
                key={issue.message}
                className={issue.severity === "error" ? "text-red-500" : "text-muted-foreground"}
                data-severity={issue.severity}
              >
                {issue.message}
              </p>
            ))}
          </div>
        ) : null}

        <div className="rounded-md bg-surface-terminal text-surface-terminal-foreground p-2 font-mono text-[11px] break-all" data-testid="scim-request">
          GET {result?.requestPath ?? previewPath}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!parsed?.ok || running} onClick={() => void run()} data-testid="scim-run">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run on {sandbox ? "practice tenant" : activeTenant?.label}
          </Button>
          {onUseFilter && parsed?.ok ? (
            <Button size="sm" variant="outline" onClick={() => onUseFilter(filter)}>
              Show these users in the list
            </Button>
          ) : null}
        </div>
        {runError ? <p className="text-red-500">{runError}</p> : null}
        {result ? (
          <p role="status" data-testid="scim-result" data-total={result.total}>
            {result.total} user{result.total === 1 ? "" : "s"} matched
            {result.shown.length ? `: ${result.shown.join(", ")}${result.total > result.shown.length ? ", …" : ""}` : "."}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
