"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { evaluateCelx, VERIFY_CELX_RECIPES } from "@/lib/celx-evaluator";
import type { CelxPersonaFixture } from "@/app/api/verify/celx/context/route";
import type { VerifyDirectoryAttribute } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CelxPlaygroundWorkbench() {
  const { activeTenant, tenantsLoading, demoMode, experienceMode } = useStudio();

  const [attributes, setAttributes] = useState<VerifyDirectoryAttribute[]>([]);
  const [personas, setPersonas] = useState<CelxPersonaFixture[]>([]);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>("");
  const [loadingContext, setLoadingContext] = useState(false);

  const [expression, setExpression] = useState<string>(VERIFY_CELX_RECIPES[0].expression);
  const [contextJson, setContextJson] = useState<string>("{}");
  const [attrFilter, setAttrFilter] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    setLoadingContext(true);
    try {
      const isDemo = demoMode || !activeTenant;
      const qs = isDemo
        ? "?demoMode=true"
        : `?tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(`/api/verify/celx/context${qs}`, {
        method: "GET",
        verifyLabel: "GET /v1.0/attributes + /v2.0/Users?count=5 (CELx Context)",
        demoMode: isDemo,
        tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
      });
      const json = (await res.json()) as {
        attributes?: VerifyDirectoryAttribute[];
        personas?: CelxPersonaFixture[];
      };
      if (res.ok) {
        setAttributes(json.attributes ?? []);
        const list = json.personas ?? [];
        setPersonas(list);
        if (list.length > 0) {
          setSelectedPersonaId(list[0].id);
          setContextJson(JSON.stringify(list[0].context, null, 2));
        }
      }
    } finally {
      setLoadingContext(false);
    }
  }, [activeTenant, demoMode]);

  useEffect(() => {
    if (tenantsLoading) return;
    void loadContext();
  }, [tenantsLoading, loadContext]);

  const parsedContext = useMemo<{ ok: boolean; value?: Record<string, unknown>; error?: string }>(
    () => {
      try {
        const obj = JSON.parse(contextJson) as Record<string, unknown>;
        return { ok: true, value: obj };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Invalid JSON context.",
        };
      }
    },
    [contextJson]
  );

  const evalResult = useMemo(() => {
    if (!parsedContext.ok || !parsedContext.value) {
      return {
        ok: false,
        error: `Context JSON error: ${parsedContext.error}`,
        durationMs: 0,
      };
    }
    return evaluateCelx(expression, parsedContext.value);
  }, [expression, parsedContext]);

  // Multi-persona batch evaluation matrix
  const batchResults = useMemo(() => {
    return personas.map((p) => ({
      persona: p,
      res: evaluateCelx(expression, p.context),
    }));
  }, [personas, expression]);

  const filteredAttributes = useMemo(() => {
    const q = attrFilter.trim().toLowerCase();
    if (!q) return attributes.slice(0, 30);
    return attributes
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.schemaAttributeName.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [attributes, attrFilter]);

  const insertAttribute = (attrName: string) => {
    setExpression((prev) =>
      prev.trim() ? `${prev} && has(user.${attrName})` : `idsuser.get("${attrName}")`
    );
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Braces className="h-4 w-4" />
            <span>Experience &amp; logic · Safe AST evaluator</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            CELx &amp; Attribute Function Live Playground
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Write and unit-test IBM Security Verify CELx claim transformations and policy rules
            against real Cloud Directory attributes and live user personas — zero{" "}
            <code className="font-mono">eval()</code>.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadContext()}
          disabled={loadingContext}
        >
          {loadingContext ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Reload attributes &amp; users
        </Button>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Test Verify CELx expressions before touching production apps</p>
            <p>
              IBM Security Verify uses CELx expressions inside OIDC custom claims, SAML attribute
              mappings, attribute functions, and adaptive access rules. Click any recipe below or
              pick a live user persona from your connected tenant to validate edge cases (null
              fields, empty groups, external users) instantaneously.
            </p>
          </div>
        </div>
      ) : null}

      {/* Recipe Picker Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {VERIFY_CELX_RECIPES.map((rec) => {
          const active = expression.trim() === rec.expression.trim();
          return (
            <button
              key={rec.id}
              type="button"
              onClick={() => setExpression(rec.expression)}
              className={cn(
                "text-left rounded-lg border p-3 transition-colors duration-150 cursor-pointer space-y-1",
                active
                  ? "border-2 border-[var(--border-selected)] bg-[var(--surface-selected)]"
                  : "border-border bg-card hover:bg-secondary/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-foreground">{rec.title}</span>
                {active ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                ) : (
                  <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                    {rec.category}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{rec.description}</p>
            </button>
          );
        })}
      </div>

      {/* Main Editor & Context Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Expression + Output + Batch Matrix */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  CELx Expression
                  <ConceptPopover term="celx_idsuser" />
                  <ConceptPopover term="celx_list_macros" />
                </CardTitle>
                <CardDescription>
                  Supports <code className="font-mono">idsuser.get()</code>,{" "}
                  <code className="font-mono">has()</code>,{" "}
                  <code className="font-mono">.filter()</code>,{" "}
                  <code className="font-mono">.map()</code>,{" "}
                  <code className="font-mono">.exists()</code>, ternaries &amp; string methods.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copyText("celx-expr", expression)}
              >
                {copiedKey === "celx-expr" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                rows={4}
                className="font-mono text-[13px] bg-surface-sunken"
                placeholder='e.g. groupIds.filter(g, g.startsWith("APP_"))'
              />

              {/* Live Result Banner */}
              <div
                className={cn(
                  "rounded-lg border p-3.5 space-y-1.5",
                  evalResult.ok
                    ? "border-emerald-500/40 bg-emerald-500/10"
                    : "border-destructive/45 bg-destructive/10"
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={cn(
                      "font-semibold inline-flex items-center gap-1.5",
                      evalResult.ok
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-destructive"
                    )}
                  >
                    {evalResult.ok ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                    {evalResult.ok
                      ? `Evaluated result (${evalResult.valueType})`
                      : "Syntax or evaluation error"}
                  </span>
                  <span suppressHydrationWarning className="font-mono text-muted-foreground">
                    {evalResult.durationMs} ms
                  </span>
                </div>

                <pre className="font-mono text-xs text-foreground overflow-x-auto whitespace-pre-wrap break-all">
                  {evalResult.ok
                    ? JSON.stringify(evalResult.value, null, 2)
                    : evalResult.error}
                </pre>
              </div>
            </CardContent>
          </Card>

          {/* Multi-Persona Unit Test Matrix */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Play className="h-4 w-4 text-primary" />
                Multi-Persona Test Matrix ({batchResults.length} users)
              </CardTitle>
              <CardDescription>
                Live evaluation of your expression across every loaded user persona. Click a row to
                inspect its full JSON context.
              </CardDescription>
              <GuidedCallout title="Why test across multiple personas">
                Real Verify tenants mix Cloud Directory users, federated users, and accounts with
                empty <code className="font-mono">groupIds</code> or missing{" "}
                <code className="font-mono">givenName</code>. Running one expression against all 5
                live personas catches null-field crashes before you save an Attribute Function.
              </GuidedCallout>
            </CardHeader>
            <CardContent className="divide-y divide-border rounded-md border border-border overflow-hidden p-0">
              {batchResults.map(({ persona, res }) => {
                const isSelected = persona.id === selectedPersonaId;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => {
                      setSelectedPersonaId(persona.id);
                      setContextJson(JSON.stringify(persona.context, null, 2));
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors duration-150",
                      isSelected
                        ? "bg-[var(--surface-selected)]"
                        : "hover:bg-secondary/40"
                    )}
                  >
                    <span className="font-medium text-foreground truncate">{persona.label}</span>
                    <span
                      className={cn(
                        "font-mono px-2 py-0.5 rounded border max-w-[55%] truncate",
                        res.ok
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-destructive/40 bg-destructive/10 text-destructive"
                      )}
                    >
                      {res.ok ? JSON.stringify(res.value) : res.error}
                    </span>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </div>

        {/* Right: User JSON Context + Live Directory Attribute Palette */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">User &amp; Request Context JSON</CardTitle>
              <CardDescription>Edit directly to simulate edge cases</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                value={contextJson}
                onChange={(e) => setContextJson(e.target.value)}
                rows={13}
                className="font-mono text-xs bg-surface-sunken"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Tenant Cloud Directory Attributes ({attributes.length})
              </CardTitle>
              <CardDescription>Click any attribute to append into expression</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={attrFilter}
                  onChange={(e) => setAttrFilter(e.target.value)}
                  placeholder="Filter attributes..."
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
                {filteredAttributes.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    title={a.description || a.schemaAttributeName}
                    onClick={() => insertAttribute(a.name)}
                    className="rounded px-2 py-1 text-[11px] font-mono border border-border bg-surface-sunken hover:bg-[var(--surface-selected)] hover:border-[var(--border-selected)] text-foreground cursor-pointer"
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
