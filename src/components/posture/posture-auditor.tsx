"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { getVerifyAdminUrl } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  generatePostureMarkdownReport,
  type PosturePillar,
  type PostureScanReport,
  type PostureSeverity,
} from "@/lib/posture-auditor";
import { cn } from "@/lib/utils";

const SEVERITY_STYLE: Record<
  PostureSeverity,
  { label: string; chip: string; bar: string }
> = {
  critical: {
    label: "Critical",
    chip: "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300",
    bar: "bg-red-500",
  },
  high: {
    label: "High",
    chip: "border-orange-500/45 bg-orange-500/15 text-orange-800 dark:text-orange-300",
    bar: "bg-orange-500",
  },
  medium: {
    label: "Medium",
    chip: "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
    bar: "bg-amber-500",
  },
  low: {
    label: "Low",
    chip: "border-blue-500/45 bg-blue-500/15 text-blue-800 dark:text-blue-300",
    bar: "bg-blue-500",
  },
  pass: {
    label: "Pass",
    chip: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    bar: "bg-emerald-500",
  },
};

const PILLAR_LABELS: Record<PosturePillar, string> = {
  nhi: "NHI & API clients",
  apps: "OIDC & SAML apps",
  policies: "Access policies",
  telemetry: "24h auth telemetry",
};

export function PostureAuditorWorkbench() {
  const { activeTenant, tenantsLoading, demoMode, experienceMode } = useStudio();

  const [report, setReport] = useState<PostureScanReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"all" | PostureSeverity>("all");
  const [pillarFilter, setPillarFilter] = useState<"all" | PosturePillar>("all");
  const [expandedFindings, setExpandedFindings] = useState<Record<string, boolean>>({});
  const [nhiQuery, setNhiQuery] = useState("");
  const [nhiRiskFilter, setNhiRiskFilter] = useState<"all" | "critical" | "high" | "medium" | "low">("all");
  const [expandedNhi, setExpandedNhi] = useState<Record<string, boolean>>({});
  const [copiedReport, setCopiedReport] = useState(false);

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const isDemo = demoMode || !activeTenant;
      const query = isDemo
        ? "?demoMode=true"
        : `?tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(`/api/verify/posture/scan${query}`, {
        method: "GET",
        verifyLabel: "GET /v1.0/applications + /apiclients + /policy + /events",
        demoMode: isDemo,
        tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
      });
      const json = (await res.json()) as {
        report?: PostureScanReport;
        messageDescription?: string;
      };
      if (!res.ok || !json.report) {
        throw new Error(json.messageDescription ?? "Posture scan failed.");
      }
      setReport(json.report);
      // Auto-expand top 2 critical/high findings
      const initialExp: Record<string, boolean> = {};
      for (const f of json.report.findings.slice(0, 2)) {
        if (f.severity !== "pass") initialExp[f.id] = true;
      }
      setExpandedFindings(initialExp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run posture scan.");
    } finally {
      setLoading(false);
    }
  }, [activeTenant, demoMode]);

  useEffect(() => {
    if (tenantsLoading) return;
    void runScan();
  }, [tenantsLoading, runScan]);

  const filteredFindings = useMemo(() => {
    if (!report) return [];
    return report.findings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (pillarFilter !== "all" && f.pillar !== pillarFilter) return false;
      return true;
    });
  }, [report, severityFilter, pillarFilter]);

  const filteredNhi = useMemo(() => {
    if (!report) return [];
    const q = nhiQuery.trim().toLowerCase();
    return report.nhiInventory.filter((c) => {
      if (nhiRiskFilter !== "all" && c.riskLevel !== nhiRiskFilter) return false;
      if (!q) return true;
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.entitlements.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [report, nhiQuery, nhiRiskFilter]);

  const copyMarkdown = async () => {
    if (!report) return;
    await navigator.clipboard.writeText(generatePostureMarkdownReport(report));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1800);
  };

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verify-posture-audit-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gradeTone = (grade: PostureScanReport["grade"]) => {
    switch (grade) {
      case "A":
        return "text-emerald-500 border-emerald-500/40 bg-emerald-500/10";
      case "B":
        return "text-blue-500 border-blue-500/40 bg-blue-500/10";
      case "C":
        return "text-amber-500 border-amber-500/40 bg-amber-500/10";
      default:
        return "text-red-500 border-red-500/40 bg-red-500/10";
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <ShieldCheck className="h-4 w-4" />
            <span>Security posture &amp; NHI governance</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Tenant Security Posture &amp; NHI Auditor
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Read-only security audit of your IBM Security Verify SaaS tenant: Non-Human Identity
            (API client) blast radius, OAuth 2.1 / SAML hygiene, access policies, and 24h failure
            telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={!report} onClick={() => void copyMarkdown()}>
            {copiedReport ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {copiedReport ? "Copied audit report" : "Copy Markdown report"}
          </Button>
          <Button variant="outline" size="sm" disabled={!report} onClick={downloadJson}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
          <Button size="sm" onClick={() => void runScan()} disabled={loading}>
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {loading ? "Scanning..." : "Rescan tenant"}
          </Button>
        </div>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Why Non-Human Identity (NHI) auditing matters in Verify</p>
            <p>
              Modern SaaS identity breaches frequently exploit over-privileged machine credentials
              (Verify API clients) or legacy OAuth grants (ROPC / Implicit / missing PKCE). This
              scanner evaluates your live Verify configuration completely read-only and generates
              prioritized remediation links into the Verify Admin Console.
            </p>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Score & Pillar Breakdown */}
      {report ? (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
          <Card>
            <CardContent className="pt-5 flex flex-col items-center justify-center text-center space-y-3 h-full">
              <div className="text-xs font-medium text-muted-foreground truncate max-w-full">
                {report.tenantLabel}
              </div>
              <div
                className={cn(
                  "h-24 w-24 rounded-2xl border-2 flex flex-col items-center justify-center",
                  gradeTone(report.grade)
                )}
              >
                <span className="text-4xl font-bold leading-none">{report.grade}</span>
                <span className="text-xs font-mono mt-1">{report.score}/100</span>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 text-xs">
                <span className="rounded px-2 py-0.5 border border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300 font-mono">
                  {report.counts.critical} Crit
                </span>
                <span className="rounded px-2 py-0.5 border border-orange-500/40 bg-orange-500/15 text-orange-800 dark:text-orange-300 font-mono">
                  {report.counts.high} High
                </span>
                <span className="rounded px-2 py-0.5 border border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono">
                  {report.counts.medium} Med
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-md bg-surface-sunken border border-border px-3 py-2">
                  <div className="text-muted-foreground">Applications</div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {report.inventory.appsCount}
                  </div>
                </div>
                <div className="rounded-md bg-surface-sunken border border-border px-3 py-2">
                  <div className="text-muted-foreground">API clients (NHI)</div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {report.inventory.apiClientsCount}
                  </div>
                </div>
                <div className="rounded-md bg-surface-sunken border border-border px-3 py-2">
                  <div className="text-muted-foreground flex items-center gap-1">
                    High-risk NHIs
                    <ConceptPopover term="nhi_blast_radius" />
                  </div>
                  <div
                    className={cn(
                      "text-xl font-bold tabular-nums",
                      report.inventory.highPrivApiClientsCount > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {report.inventory.highPrivApiClientsCount}
                  </div>
                </div>
                <div className="rounded-md bg-surface-sunken border border-border px-3 py-2">
                  <div className="text-muted-foreground">24h audit events</div>
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {report.inventory.recentEventsTotal}
                    <span className="text-xs font-normal text-muted-foreground ml-1">
                      ({report.inventory.recentEventsFailures} fail)
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {(Object.keys(PILLAR_LABELS) as PosturePillar[]).map((pillar) => {
                  const val = report.pillarScores[pillar];
                  const barColor =
                    val >= 85
                      ? "bg-emerald-500"
                      : val >= 65
                        ? "bg-amber-500"
                        : "bg-red-500";
                  return (
                    <div key={pillar} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">
                          {PILLAR_LABELS[pillar]}
                        </span>
                        <span className="font-mono text-muted-foreground">{val}/100</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-sunken border border-border overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", barColor)}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <GuidedCallout title="How the 0–100 Posture Score is weighted">
                NHI &amp; API clients (<strong>35%</strong>) and OIDC &amp; SAML apps (
                <strong>35%</strong>) carry the largest weight because leaked admin API secrets or
                deprecated grants (<ConceptPopover term="oauth21_deprecated_grants" />) create the
                widest tenant blast radius. Access policies (<strong>15%</strong>) and 24h auth
                telemetry (<strong>15%</strong>) complete the score.
              </GuidedCallout>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Main Tabs: Findings vs NHI Inventory */}
      {report ? (
        <Tabs defaultValue="findings" className="space-y-4">
          <TabsList>
            <TabsTrigger value="findings" className="gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" />
              Security findings ({report.findings.length})
            </TabsTrigger>
            <TabsTrigger value="nhi" className="gap-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              NHI / API client inventory ({report.nhiInventory.length})
            </TabsTrigger>
          </TabsList>

          {/* Findings Tab */}
          <TabsContent value="findings" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(["all", "critical", "high", "medium", "low", "pass"] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={cn(
                      "px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors duration-150",
                      severityFilter === sev
                        ? "bg-[var(--surface-selected)] border-[var(--border-selected)] text-foreground"
                        : "bg-card border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {sev === "all" ? "All severities" : SEVERITY_STYLE[sev].label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(["all", "nhi", "apps", "policies", "telemetry"] as const).map((pil) => (
                  <button
                    key={pil}
                    type="button"
                    onClick={() => setPillarFilter(pil)}
                    className={cn(
                      "px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors duration-150",
                      pillarFilter === pil
                        ? "bg-[var(--surface-selected)] border-[var(--border-selected)] text-foreground"
                        : "bg-card border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {pil === "all" ? "All pillars" : PILLAR_LABELS[pil]}
                  </button>
                ))}
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-2" />
                  No findings match the current filter.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {filteredFindings.map((f) => {
                  const style = SEVERITY_STYLE[f.severity];
                  const expanded = Boolean(expandedFindings[f.id]);
                  return (
                    <div
                      key={f.id}
                      className="rounded-lg border border-border bg-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedFindings((prev) => ({
                            ...prev,
                            [f.id]: !prev[f.id],
                          }))
                        }
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-secondary/40"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {expanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs text-muted-foreground">
                                {f.ruleId}
                              </span>
                              <span className="font-semibold text-[14px] text-foreground">
                                {f.title}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5 truncate">
                              <span className="font-mono text-foreground/90">{f.resourceName}</span>{" "}
                              · {f.summary}
                            </div>
                          </div>
                        </div>

                        <span
                          className={cn(
                            "shrink-0 inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium border",
                            style.chip
                          )}
                        >
                          {f.severity === "critical" ? (
                            <AlertOctagon className="h-3 w-3" />
                          ) : f.severity === "pass" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {style.label}
                        </span>
                      </button>

                      {expanded ? (
                        <div className="px-4 pb-4 pt-3 border-t border-border bg-surface-sunken/50 space-y-3 text-[13px]">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="rounded-md border border-border bg-card p-3 space-y-1">
                              <div className="text-xs font-semibold text-foreground">
                                Why it matters
                              </div>
                              <p className="text-muted-foreground leading-relaxed">
                                {f.whyItMatters}
                              </p>
                            </div>
                            <div className="rounded-md border border-border bg-card p-3 space-y-1">
                              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                Recommended remediation
                              </div>
                              <p className="text-foreground/90 leading-relaxed">
                                {f.remediation}
                              </p>
                            </div>
                          </div>

                          {f.evidence ? (
                            <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                              {JSON.stringify(f.evidence, null, 2)}
                            </pre>
                          ) : null}

                          {!report.isDemo ? (
                            <div className="flex justify-end">
                              <a
                                href={getVerifyAdminUrl(report.tenantUrl, f.verifyAdminPath)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                              >
                                Open in IBM Verify Admin Console
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* NHI / API Client Inventory Tab */}
          <TabsContent value="nhi" className="space-y-3">
            <GuidedCallout title="Auditing Non-Human Identities (API Clients)">
              Look for clients with dozens of <code className="font-mono">manage*</code> scopes
              and <strong>No IP filter</strong>{" "}
              <ConceptPopover term="api_client_ip_filter" />. Splitting broad automation clients
              into least-privilege scopes is the single fastest way to raise your tenant grade.
            </GuidedCallout>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={nhiQuery}
                  onChange={(e) => setNhiQuery(e.target.value)}
                  placeholder="Search API clients or entitlements (e.g. manageAPIClients)..."
                  className="pl-9 bg-card"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(["all", "critical", "high", "medium", "low"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setNhiRiskFilter(r)}
                    className={cn(
                      "px-2.5 py-1 rounded-md border font-medium cursor-pointer",
                      nhiRiskFilter === r
                        ? "bg-[var(--surface-selected)] border-[var(--border-selected)] text-foreground"
                        : "bg-card border-border text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {r === "all" ? "All risk levels" : r[0].toUpperCase() + r.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="divide-y divide-border max-h-[540px] overflow-y-auto">
                {filteredNhi.slice(0, 100).map((client) => {
                  const open = Boolean(expandedNhi[client.id]);
                  const sevStyle = SEVERITY_STYLE[client.riskLevel];
                  return (
                    <div key={client.id} className="text-[13px]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedNhi((prev) => ({
                            ...prev,
                            [client.id]: !prev[client.id],
                          }))
                        }
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-secondary/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {open ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">
                              {client.clientName}
                              {!client.enabled ? (
                                <span className="ml-2 text-xs text-muted-foreground font-normal">
                                  (Disabled)
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {client.entitlements.length} entitlements ·{" "}
                              {client.highPrivEntitlements.length} write/admin ·{" "}
                              {client.hasIpFilter ? "IP allowlisted" : "No IP filter"}
                            </div>
                          </div>
                        </div>

                        <span
                          className={cn(
                            "shrink-0 rounded px-2 py-0.5 text-xs font-medium border",
                            sevStyle.chip
                          )}
                        >
                          {sevStyle.label}
                        </span>
                      </button>

                      {open ? (
                        <div className="px-10 pb-3 pt-1 bg-surface-sunken/60 space-y-2">
                          {client.description ? (
                            <p className="text-xs text-muted-foreground">{client.description}</p>
                          ) : null}
                          <div className="flex flex-wrap gap-1.5">
                            {client.entitlements.map((ent) => {
                              const high = client.highPrivEntitlements.includes(ent);
                              return (
                                <span
                                  key={ent}
                                  className={cn(
                                    "rounded px-1.5 py-0.5 font-mono text-[11px] border",
                                    high
                                      ? "border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300"
                                      : "border-border bg-card text-muted-foreground"
                                  )}
                                >
                                  {ent}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {filteredNhi.length > 100 ? (
                  <div className="px-4 py-2.5 text-xs text-muted-foreground text-center bg-surface-sunken">
                    Showing first 100 of {filteredNhi.length} matching API clients. Use search to
                    narrow further.
                  </div>
                ) : null}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      ) : null}
    </div>
  );
}
