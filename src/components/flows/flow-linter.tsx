"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  GitCompareArrows,
  Info,
  Loader2,
  RefreshCw,
  Upload,
  Workflow,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  diffFlows,
  lintVerifyFlow,
  normalizeRawFlowJson,
  SAMPLE_VERIFY_FLOWS,
  type FlowLintSeverity,
  type VerifyFlowDocument,
} from "@/lib/flow-linter";
import { cn } from "@/lib/utils";

const SEV_CHIP: Record<FlowLintSeverity, string> = {
  critical: "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300",
  high: "border-orange-500/45 bg-orange-500/15 text-orange-800 dark:text-orange-300",
  medium: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  low: "border-blue-500/45 bg-blue-500/15 text-blue-800 dark:text-blue-300",
  pass: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
};

export function FlowLinterWorkbench() {
  const { activeTenant, tenantsLoading, demoMode, experienceMode } = useStudio();

  const [liveFlows, setLiveFlows] = useState<VerifyFlowDocument[]>([]);
  const [uploadedFlows, setUploadedFlows] = useState<VerifyFlowDocument[]>([]);
  const [liveWarning, setLiveWarning] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const [selectedFlowId, setSelectedFlowId] = useState<string>(SAMPLE_VERIFY_FLOWS[0].id);
  const [diffTargetId, setDiffTargetId] = useState<string>(SAMPLE_VERIFY_FLOWS[1].id);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const allFlows = useMemo(
    () => [...liveFlows, ...uploadedFlows, ...SAMPLE_VERIFY_FLOWS],
    [liveFlows, uploadedFlows]
  );

  const fetchLiveFlows = useCallback(async () => {
    setLoading(true);
    try {
      const isDemo = demoMode || !activeTenant;
      const qs = isDemo
        ? "?demoMode=true"
        : `?tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(`/api/verify/flows${qs}`, {
        method: "GET",
        verifyLabel: "GET /v1.0/flows",
        demoMode: isDemo,
        tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
      });
      const json = (await res.json()) as {
        liveFlows?: VerifyFlowDocument[];
        liveWarning?: string;
      };
      if (res.ok) {
        const list = json.liveFlows ?? [];
        setLiveFlows(list);
        setLiveWarning(json.liveWarning);
        if (list.length > 0) {
          setSelectedFlowId(list[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [activeTenant, demoMode]);

  useEffect(() => {
    if (tenantsLoading) return;
    void fetchLiveFlows();
  }, [tenantsLoading, fetchLiveFlows]);

  const activeFlow = useMemo(
    () => allFlows.find((f) => f.id === selectedFlowId) ?? SAMPLE_VERIFY_FLOWS[0],
    [allFlows, selectedFlowId]
  );

  const targetFlow = useMemo(
    () => allFlows.find((f) => f.id === diffTargetId) ?? SAMPLE_VERIFY_FLOWS[1],
    [allFlows, diffTargetId]
  );

  const lintReport = useMemo(() => lintVerifyFlow(activeFlow), [activeFlow]);
  const flowDiff = useMemo(() => diffFlows(activeFlow, targetFlow), [activeFlow, targetFlow]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    try {
      const parsed = JSON.parse(await file.text());
      const normalized = normalizeRawFlowJson(parsed, "uploaded");
      setUploadedFlows((prev) => [normalized, ...prev]);
      setSelectedFlowId(normalized.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Invalid Flow JSON file.");
    }
  };

  const copyMarkdown = async () => {
    const lines = [
      `# IBM Security Verify Flow Lint Report — ${lintReport.flowName}`,
      `- **Score:** ${lintReport.score}/100 | **Nodes:** ${lintReport.nodeCount} | **Edges:** ${lintReport.edgeCount}`,
      ``,
      ...lintReport.findings.map(
        (f) =>
          `- **[${f.severity.toUpperCase()}] ${f.ruleId}** ${f.title}: ${f.summary} *(Fix: ${f.remediation})*`
      ),
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1800);
  };

  // Compute simple clean row layout for topology diagram
  const nodePositions = useMemo(() => {
    const cols = 3;
    const map = new Map<string, { x: number; y: number }>();
    activeFlow.nodes.forEach((n, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      map.set(n.id, { x: 24 + col * 240, y: 24 + row * 104 });
    });
    return map;
  }, [activeFlow.nodes]);

  const svgHeight = Math.max(180, Math.ceil(activeFlow.nodes.length / 3) * 104 + 32);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Workflow className="h-4 w-4" />
            <span>Config &amp; governance · Identity Orchestration</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Flow Designer Visual Diff &amp; Static Linter
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Statically analyze IBM Security Verify Identity Orchestration flows for hardcoded
            secrets, plaintext HTTP connectors, missing error branches, orphan nodes, and Dev vs
            Prod drift.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Import Flow JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
          <Button variant="outline" size="sm" onClick={() => void copyMarkdown()}>
            {copiedReport ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedReport ? "Copied review" : "Copy lint report"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchLiveFlows()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Refresh live flows
          </Button>
        </div>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Catch broken orchestration flows before publishing</p>
            <p>
              Verify Flow Designer runs critical sign-in and registration journeys. Static linting
              catches leaked connector API keys (<code className="font-mono">FLOW-001</code>),
              unhandled HTTP failures (<code className="font-mono">FLOW-002</code>), plaintext URLs
              (<code className="font-mono">FLOW-003</code>), and orphaned nodes (
              <code className="font-mono">FLOW-004</code>) offline — and works with both live flows
              and exported Flow JSON files.
            </p>
          </div>
        </div>
      ) : null}

      {/* Flow selector + live status */}
      <Card>
        <CardContent className="pt-5 space-y-3">
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto] gap-4 items-end">
            <div className="space-y-1.5 min-w-0">
              <label className="text-xs font-semibold text-foreground">
                Active flow under inspection
              </label>
              <Select value={selectedFlowId} onValueChange={setSelectedFlowId}>
                <SelectTrigger className="bg-background border-border-strong">
                  <SelectValue placeholder="Choose Verify flow..." />
                </SelectTrigger>
                <SelectContent>
                  {allFlows.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      [{f.source.toUpperCase()}] {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-md bg-surface-sunken border border-border px-3 py-2 min-w-[92px]">
                <div className="text-muted-foreground">Score</div>
                <div
                  className={cn(
                    "text-base font-bold tabular-nums whitespace-nowrap",
                    lintReport.score >= 85
                      ? "text-emerald-500"
                      : lintReport.score >= 60
                        ? "text-amber-500"
                        : "text-red-500"
                  )}
                >
                  {lintReport.score}/100
                </div>
              </div>
              <div className="rounded-md bg-surface-sunken border border-border px-3 py-2 min-w-[78px]">
                <div className="text-muted-foreground">Nodes</div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {lintReport.nodeCount}
                </div>
              </div>
              <div className="rounded-md bg-surface-sunken border border-border px-3 py-2 min-w-[78px]">
                <div className="text-muted-foreground">Edges</div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {lintReport.edgeCount}
                </div>
              </div>
              <div className="rounded-md bg-surface-sunken border border-border px-3 py-2 min-w-[78px]">
                <div className="text-muted-foreground">Issues</div>
                <div className="text-base font-bold tabular-nums text-amber-500">
                  {lintReport.counts.critical + lintReport.counts.high + lintReport.counts.medium}
                </div>
              </div>
            </div>
          </div>

          {liveWarning && !demoMode ? (
            <div className="text-xs text-muted-foreground">
              Live <code className="font-mono">/v1.0/flows</code> note: {liveWarning} — built-in
              sample flows and local JSON import are ready to inspect below.
            </div>
          ) : null}

          {uploadError ? (
            <div className="text-xs text-destructive">{uploadError}</div>
          ) : null}
        </CardContent>
      </Card>

      <Tabs defaultValue="lint" className="space-y-4">
        <TabsList>
          <TabsTrigger value="lint" className="gap-1.5">
            <Workflow className="h-3.5 w-3.5" />
            Topology &amp; Static Lint ({lintReport.findings.length})
          </TabsTrigger>
          <TabsTrigger value="diff" className="gap-1.5">
            <GitCompareArrows className="h-3.5 w-3.5" />
            Visual Flow Diff
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: TOPOLOGY + LINT FINDINGS */}
        <TabsContent value="lint" className="space-y-4">
          {/* SVG Flow Topology Graph */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                <span>{activeFlow.name}</span>
                <ConceptPopover term="flow_secret_ref" />
                <ConceptPopover term="flow_error_branch" />
              </CardTitle>
              <CardDescription>
                Red border = lint finding on node · Dashed border = unreachable orphan node
              </CardDescription>
              <GuidedCallout title="Reading the flow topology">
                Green nodes mark journey start/end states, blue nodes are active tasks,{" "}
                <strong>solid red borders</strong> highlight nodes with security or reliability
                issues, <strong>dashed red borders</strong> flag unreachable orphan nodes, and{" "}
                <strong>amber dashed arrows</strong> denote explicit error/timeout fallback paths.
              </GuidedCallout>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <svg
                viewBox={`0 0 740 ${svgHeight}`}
                className="w-full min-w-[640px] h-auto rounded-lg bg-[#0b1120] border border-border"
              >
                <defs>
                  <marker
                    id="flow-arrow"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                  </marker>
                </defs>

                {/* Edges */}
                {activeFlow.edges.map((e) => {
                  const p1 = nodePositions.get(e.from);
                  const p2 = nodePositions.get(e.to);
                  if (!p1 || !p2) return null;
                  const x1 = p1.x + 100;
                  const y1 = p1.y + 32;
                  const x2 = p2.x + 100;
                  const y2 = p2.y + 32;
                  return (
                    <g key={e.id}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={e.isErrorBranch ? "#f59e0b" : "#64748b"}
                        strokeWidth={1.75}
                        strokeDasharray={e.isErrorBranch ? "5 4" : undefined}
                        markerEnd="url(#flow-arrow)"
                      />
                      {e.label ? (
                        <text
                          x={(x1 + x2) / 2}
                          y={(y1 + y2) / 2 - 6}
                          textAnchor="middle"
                          fontSize="10"
                          fill={e.isErrorBranch ? "#fbbf24" : "#94a3b8"}
                          fontFamily="monospace"
                        >
                          {e.label}
                        </text>
                      ) : null}
                    </g>
                  );
                })}

                {/* Nodes */}
                {activeFlow.nodes.map((n) => {
                  const pos = nodePositions.get(n.id);
                  if (!pos) return null;
                  const isOrphan = lintReport.unreachableNodeIds.includes(n.id);
                  const hasLint = lintReport.lintedNodeIds.includes(n.id);
                  const stroke = hasLint
                    ? "#ef4444"
                    : n.kind === "start" || n.kind === "end"
                      ? "#10b981"
                      : "#3b82f6";
                  return (
                    <g key={n.id} transform={`translate(${pos.x}, ${pos.y})`}>
                      <rect
                        width="200"
                        height="64"
                        rx="8"
                        fill="#0f172a"
                        stroke={stroke}
                        strokeWidth={hasLint ? 2 : 1.5}
                        strokeDasharray={isOrphan ? "5 4" : undefined}
                      />
                      <text
                        x="12"
                        y="22"
                        fontSize="10"
                        fill="#94a3b8"
                        fontFamily="monospace"
                      >
                        {n.kind.toUpperCase()} {isOrphan ? "· ORPHAN" : ""}
                      </text>
                      <text
                        x="12"
                        y="42"
                        fontSize="12"
                        fontWeight="600"
                        fill="#f8fafc"
                      >
                        {n.label.length > 24 ? `${n.label.slice(0, 23)}…` : n.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </CardContent>
          </Card>

          {/* Findings List */}
          <div className="space-y-2.5">
            {lintReport.findings.map((f) => (
              <div
                key={f.id}
                className="rounded-lg border border-border bg-card p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-muted-foreground">{f.ruleId}</span>
                      <span className="font-semibold text-[14px] text-foreground">{f.title}</span>
                    </div>
                    <p className="text-[13px] text-muted-foreground mt-0.5">{f.summary}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium border",
                      SEV_CHIP[f.severity]
                    )}
                  >
                    {f.severity === "critical" ? (
                      <AlertOctagon className="h-3 w-3" />
                    ) : f.severity === "pass" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    {f.severity[0].toUpperCase() + f.severity.slice(1)}
                  </span>
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-surface-sunken border border-border rounded px-3 py-2">
                  <strong>Fix:</strong> {f.remediation}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* TAB 2: FLOW DIFF */}
        <TabsContent value="diff" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Compare Two Flow Versions</CardTitle>
              <CardDescription>
                Comparing <strong>{activeFlow.name}</strong> (Baseline) → Target Flow below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-md space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Target flow</label>
                <Select value={diffTargetId} onValueChange={setDiffTargetId}>
                  <SelectTrigger className="bg-background border-border-strong">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allFlows.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        [{f.source.toUpperCase()}] {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1.5">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Added nodes ({flowDiff.addedNodes.length})
                  </div>
                  {flowDiff.addedNodes.length === 0 ? (
                    <div className="text-muted-foreground">None</div>
                  ) : (
                    flowDiff.addedNodes.map((n) => (
                      <div key={n.id} className="font-mono text-foreground">
                        + {n.label} ({n.kind})
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 space-y-1.5">
                  <div className="font-semibold text-red-700 dark:text-red-300">
                    Removed nodes ({flowDiff.removedNodes.length})
                  </div>
                  {flowDiff.removedNodes.length === 0 ? (
                    <div className="text-muted-foreground">None</div>
                  ) : (
                    flowDiff.removedNodes.map((n) => (
                      <div key={n.id} className="font-mono text-foreground">
                        - {n.label} ({n.kind})
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 space-y-1.5">
                  <div className="font-semibold text-amber-800 dark:text-amber-300">
                    Modified nodes ({flowDiff.modifiedNodes.length})
                  </div>
                  {flowDiff.modifiedNodes.length === 0 ? (
                    <div className="text-muted-foreground">None</div>
                  ) : (
                    flowDiff.modifiedNodes.map((m) => (
                      <div key={m.id} className="font-mono text-foreground">
                        ~ {m.label}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {flowDiff.addedEdges.length > 0 || flowDiff.removedEdges.length > 0 ? (
                <div className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono space-y-1">
                  <div className="font-sans font-semibold text-foreground mb-1">
                    Transition changes
                  </div>
                  {flowDiff.addedEdges.map((e) => (
                    <div key={`add-${e.id}`} className="text-emerald-600 dark:text-emerald-400">
                      + {e.from} → {e.to} {e.label ? `(${e.label})` : ""}
                    </div>
                  ))}
                  {flowDiff.removedEdges.map((e) => (
                    <div key={`rem-${e.id}`} className="text-red-600 dark:text-red-400">
                      - {e.from} → {e.to} {e.label ? `(${e.label})` : ""}
                    </div>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
