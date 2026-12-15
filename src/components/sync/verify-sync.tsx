"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  GitCompareArrows,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  buildPromotionCurlPlan,
  computeTenantDiff,
  generateDiffMarkdownReport,
  type DiffStatus,
  type ResourceDiffItem,
  type SyncResourceKind,
  type TenantConfigSnapshot,
  type TenantDiffSummary,
} from "@/lib/verify-sync";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<SyncResourceKind, string> = {
  applications: "Applications",
  attributes: "Attributes",
  accessPolicies: "Access policies",
  apiClients: "API clients",
};

function formatVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "(empty)";
  if (Array.isArray(val)) return val.length === 0 ? "[]" : val.join(", ");
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function statusMeta(status: DiffStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case "modified":
      return {
        label: "Modified",
        badgeClass:
          "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300",
      };
    case "only_in_source":
      return {
        label: "Missing in target",
        badgeClass:
          "border-blue-500/45 bg-blue-500/15 text-blue-800 dark:text-blue-300",
      };
    case "only_in_target":
      return {
        label: "Extra in target",
        badgeClass:
          "border-purple-500/45 bg-purple-500/15 text-purple-800 dark:text-purple-300",
      };
    case "identical":
      return {
        label: "In sync",
        badgeClass:
          "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
      };
  }
}

export function VerifySyncWorkbench() {
  const {
    tenants,
    activeTenant,
    tenantsLoading,
    demoMode,
    experienceMode,
  } = useStudio();

  const defaultSource = demoMode
    ? "__demo__"
    : activeTenant?.id ?? "__demo__";
  const defaultTarget = useMemo(() => {
    if (demoMode) return "__demo_prod__";
    const otherTenant = tenants.find((t) => t.id !== activeTenant?.id);
    return otherTenant ? otherTenant.id : "__demo_prod__";
  }, [demoMode, tenants, activeTenant?.id]);

  const [sourceChoice, setSourceChoice] = useState<string>(defaultSource);
  const [targetChoice, setTargetChoice] = useState<string>(defaultTarget);

  const [sourceSnapshot, setSourceSnapshot] = useState<TenantConfigSnapshot | null>(null);
  const [targetSnapshot, setTargetSnapshot] = useState<TenantConfigSnapshot | null>(null);
  const [uploadedSourceSnap, setUploadedSourceSnap] = useState<TenantConfigSnapshot | null>(null);
  const [uploadedTargetSnap, setUploadedTargetSnap] = useState<TenantConfigSnapshot | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SyncResourceKind>("applications");
  const [filterMode, setFilterMode] = useState<"diff" | "all" | "security">("diff");
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [showPlanDrawer, setShowPlanDrawer] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sourceFileRef = useRef<HTMLInputElement>(null);
  const targetFileRef = useRef<HTMLInputElement>(null);

  const hasInitializedRef = useRef(false);

  // Initialize source/target once tenants finish loading, and update source only when top-bar active tenant or demoMode changes
  useEffect(() => {
    if (tenantsLoading) return;
    const nextSource = demoMode ? "__demo__" : activeTenant?.id ?? "__demo__";
    const otherTenant = tenants.find((t) => t.id !== activeTenant?.id);
    const nextTarget = demoMode
      ? "__demo_prod__"
      : otherTenant
        ? otherTenant.id
        : "__demo_prod__";

    setSourceChoice(nextSource);
    if (!hasInitializedRef.current) {
      setTargetChoice(nextTarget);
      hasInitializedRef.current = true;
    }
  }, [tenantsLoading, activeTenant?.id, demoMode, tenants]);

  const fetchSnapshotForChoice = useCallback(
    async (
      choice: string,
      uploaded: TenantConfigSnapshot | null
    ): Promise<TenantConfigSnapshot> => {
      if (choice === "__uploaded__") {
        if (!uploaded) {
          throw new Error("Please upload a Verify snapshot JSON file first.");
        }
        return uploaded;
      }

      const isDemoChoice = choice === "__demo__" || choice === "__demo_prod__";
      const query =
        choice === "__demo_prod__"
          ? "?tenantId=__demo_prod__&demoVariant=demo-prod"
          : choice === "__demo__"
            ? "?tenantId=__demo__&demoVariant=demo-dev"
            : `?tenantId=${encodeURIComponent(choice)}`;

      const tenantObj = tenants.find((t) => t.id === choice);
      const res = await studioFetch(`/api/verify/sync/snapshot${query}`, {
        method: "GET",
        verifyLabel: "GET /v1.0/applications + /attributes + /policy + /apiclients",
        demoMode: isDemoChoice,
        tenantLabel: isDemoChoice
          ? choice === "__demo_prod__"
            ? "Demo Prod"
            : "Demo Dev"
          : tenantObj?.label ?? "Verify Tenant",
      });

      const json = (await res.json()) as {
        snapshot?: TenantConfigSnapshot;
        messageDescription?: string;
      };
      if (!res.ok || !json.snapshot) {
        throw new Error(json.messageDescription ?? "Failed to capture Verify snapshot.");
      }
      return json.snapshot;
    },
    [tenants]
  );

  const runComparison = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [src, tgt] = await Promise.all([
        fetchSnapshotForChoice(sourceChoice, uploadedSourceSnap),
        fetchSnapshotForChoice(targetChoice, uploadedTargetSnap),
      ]);
      setSourceSnapshot(src);
      setTargetSnapshot(tgt);
      // Auto-expand first 3 modified items for instant visibility
      const diffPreview = computeTenantDiff(src, tgt);
      const nextExpanded: Record<string, boolean> = {};
      for (const item of diffPreview.byKind.applications.slice(0, 3)) {
        if (item.status !== "identical") nextExpanded[item.key] = true;
      }
      setExpandedKeys(nextExpanded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to compare tenants.");
    } finally {
      setLoading(false);
    }
  }, [
    fetchSnapshotForChoice,
    sourceChoice,
    targetChoice,
    uploadedSourceSnap,
    uploadedTargetSnap,
  ]);

  // Run initial comparison once tenants finish loading and sourceChoice settles
  const initialCompareRanRef = useRef(false);
  useEffect(() => {
    if (tenantsLoading || !hasInitializedRef.current || initialCompareRanRef.current) return;
    initialCompareRanRef.current = true;
    void runComparison();
  }, [tenantsLoading, sourceChoice, targetChoice, runComparison]);

  const diff: TenantDiffSummary | null = useMemo(() => {
    if (!sourceSnapshot || !targetSnapshot) return null;
    return computeTenantDiff(sourceSnapshot, targetSnapshot);
  }, [sourceSnapshot, targetSnapshot]);

  const handleUploadSnapshot = async (
    side: "source" | "target",
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as TenantConfigSnapshot;
      if (!parsed || !Array.isArray(parsed.applications)) {
        throw new Error("Invalid snapshot JSON: missing applications array.");
      }
      const normalized: TenantConfigSnapshot = {
        ...parsed,
        sourceLabel: parsed.sourceLabel || file.name,
      };
      if (side === "source") {
        setUploadedSourceSnap(normalized);
        setSourceChoice("__uploaded__");
        setSourceSnapshot(normalized);
      } else {
        setUploadedTargetSnap(normalized);
        setTargetChoice("__uploaded__");
        setTargetSnapshot(normalized);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not parse uploaded snapshot JSON."
      );
    }
  };

  const downloadSnapshot = (snap: TenantConfigSnapshot | null, prefix: string) => {
    if (!snap) return;
    const blob = new Blob([JSON.stringify(snap, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = snap.sourceLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    a.href = url;
    a.download = `verify-snapshot-${prefix}-${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const swapSides = () => {
    const prevSrcChoice = sourceChoice;
    const prevTgtChoice = targetChoice;
    const prevSrcSnap = sourceSnapshot;
    const prevTgtSnap = targetSnapshot;
    const prevUpSrc = uploadedSourceSnap;
    const prevUpTgt = uploadedTargetSnap;

    setSourceChoice(prevTgtChoice);
    setTargetChoice(prevSrcChoice);
    setSourceSnapshot(prevTgtSnap);
    setTargetSnapshot(prevSrcSnap);
    setUploadedSourceSnap(prevUpTgt);
    setUploadedTargetSnap(prevUpSrc);
  };

  const filterItems = (items: ResourceDiffItem[]) => {
    if (filterMode === "diff") return items.filter((i) => i.status !== "identical");
    if (filterMode === "security") return items.filter((i) => i.securityDrift);
    return items;
  };

  const promotionScript = useMemo(() => {
    if (!diff || !targetSnapshot) return "";
    return buildPromotionCurlPlan(diff, targetSnapshot.tenantUrl);
  }, [diff, targetSnapshot]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <GitCompareArrows className="h-4 w-4" />
            <span>Config &amp; governance</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Verify Sync — Tenant Diff &amp; Drift Detection
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Compare IBM Security Verify SaaS applications, directory attributes, access policies,
            and API client entitlements across tenants or against a saved GitOps snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!sourceSnapshot}
            onClick={() => downloadSnapshot(sourceSnapshot, "source")}
          >
            <Download className="h-3.5 w-3.5" />
            Export snapshot JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!diff || !sourceSnapshot || !targetSnapshot}
            onClick={() => {
              if (!diff || !sourceSnapshot || !targetSnapshot) return;
              void copyText(
                "markdown",
                generateDiffMarkdownReport(diff, sourceSnapshot, targetSnapshot)
              );
            }}
          >
            {copiedId === "markdown" ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {copiedId === "markdown" ? "Copied report" : "Copy drift report"}
          </Button>
          <Button
            size="sm"
            disabled={!diff}
            onClick={() => setShowPlanDrawer((v) => !v)}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            {showPlanDrawer ? "Hide promotion plan" : "Dry-run promotion plan"}
          </Button>
        </div>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">How Verify Sync catches silent production drift</p>
            <p>
              IBM Security Verify Admin Console only inspects one tenant at a time. Verify Sync
              fetches read-only snapshots from two environments (or one live tenant + an exported
              JSON baseline), strips volatile tenant IDs and secrets, and highlights semantic
              configuration drift — flagging security-sensitive mismatches like missing PKCE or
              expanded API client entitlements.
            </p>
          </div>
        </div>
      ) : null}

      {/* Source & Target Selector Card */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto] gap-3 items-end">
            {/* Source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                  Source (desired baseline)
                  <ConceptPopover term="semantic_config_drift" />
                </label>
                <button
                  type="button"
                  onClick={() => sourceFileRef.current?.click()}
                  className="text-xs text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  Load JSON
                </button>
                <input
                  ref={sourceFileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleUploadSnapshot("source", e.target.files?.[0])}
                />
              </div>
              <Select value={sourceChoice} onValueChange={setSourceChoice}>
                <SelectTrigger className="bg-background border-border-strong">
                  <SelectValue placeholder="Choose source tenant..." />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label} ({t.environment}) — Live
                    </SelectItem>
                  ))}
                  <SelectItem value="__demo__">Demo Dev Tenant (demo.verify.ibm.com)</SelectItem>
                  <SelectItem value="__demo_prod__">Demo Prod Tenant (Simulated Drift)</SelectItem>
                  {uploadedSourceSnap ? (
                    <SelectItem value="__uploaded__">
                      Uploaded Snapshot: {uploadedSourceSnap.sourceLabel}
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            {/* Swap */}
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="icon"
                onClick={swapSides}
                title="Swap source and target"
                aria-label="Swap source and target"
              >
                <ArrowRightLeft className="h-4 w-4" />
              </Button>
            </div>

            {/* Target */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  Target (compared environment)
                </label>
                <button
                  type="button"
                  onClick={() => targetFileRef.current?.click()}
                  className="text-xs text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  Load JSON
                </button>
                <input
                  ref={targetFileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleUploadSnapshot("target", e.target.files?.[0])}
                />
              </div>
              <Select value={targetChoice} onValueChange={setTargetChoice}>
                <SelectTrigger className="bg-background border-border-strong">
                  <SelectValue placeholder="Choose target tenant..." />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label} ({t.environment}) — Live
                    </SelectItem>
                  ))}
                  <SelectItem value="__demo__">Demo Dev Tenant (demo.verify.ibm.com)</SelectItem>
                  <SelectItem value="__demo_prod__">Demo Prod Tenant (Simulated Drift)</SelectItem>
                  {uploadedTargetSnap ? (
                    <SelectItem value="__uploaded__">
                      Uploaded Snapshot: {uploadedTargetSnap.sourceLabel}
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            {/* Run button */}
            <Button onClick={() => void runComparison()} disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {loading ? "Comparing..." : "Compare"}
            </Button>
          </div>

          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] text-destructive flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* Per-resource fetch status indicators */}
          {sourceSnapshot && targetSnapshot ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border text-xs">
              {[
                { label: "Source", snap: sourceSnapshot },
                { label: "Target", snap: targetSnapshot },
              ].map(({ label, snap }) => (
                <div
                  key={label}
                  className="rounded-md bg-surface-sunken border border-border px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground truncate">
                      {label}: {snap.sourceLabel}
                    </span>
                    <span className="font-mono text-muted-foreground truncate">
                      {snap.tenantUrl.replace(/^https?:\/\//, "")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(KIND_LABELS) as SyncResourceKind[]).map((k) => {
                      const st = snap.resourceStatus[k];
                      return (
                        <span
                          key={k}
                          title={st.warning || `${st.count} ${KIND_LABELS[k]}`}
                          className={cn(
                            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] border",
                            st.ok
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                          )}
                        >
                          {st.ok ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {KIND_LABELS[k]}: {st.ok ? st.count : "scope needed"}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Dry-Run Promotion Plan Drawer */}
      {showPlanDrawer && diff ? (
        <Card className="border-primary/40">
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Dry-Run Promotion Plan (IBM Verify REST API)
              </CardTitle>
              <CardDescription>
                Review environment-specific redirect URIs before executing against target. Read-only
                dry-run — nothing has been modified on any tenant.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyText("curl-plan", promotionScript)}
            >
              {copiedId === "curl-plan" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedId === "curl-plan" ? "Copied" : "Copy cURL plan"}
            </Button>
          </CardHeader>
          <CardContent>
            <pre className="rounded-lg bg-surface-sunken border border-border p-4 text-xs font-mono text-foreground overflow-x-auto max-h-80">
              {promotionScript}
            </pre>
            <GuidedCallout title="Before running promotion cURLs against Prod">
              Always review <code className="font-mono">redirectUris</code> and{" "}
              <code className="font-mono">acsUrl</code> in the dry-run payload to ensure Dev
              hostnames (like <code className="font-mono">localhost</code>) are replaced with
              Production HTTPS URLs.
            </GuidedCallout>
          </CardContent>
        </Card>
      ) : null}

      {/* Summary KPI Strip */}
      {diff ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            {
              label: "Modified",
              value: diff.totals.modified,
              tone: "text-amber-600 dark:text-amber-400",
            },
            {
              label: "Missing in target",
              value: diff.totals.onlyInSource,
              tone: "text-blue-600 dark:text-blue-400",
            },
            {
              label: "Extra in target",
              value: diff.totals.onlyInTarget,
              tone: "text-purple-600 dark:text-purple-400",
            },
            {
              label: "In sync",
              value: diff.totals.identical,
              tone: "text-emerald-600 dark:text-emerald-400",
            },
            {
              label: "Security drift",
              value: diff.totals.securityDrifts,
              tone:
                diff.totals.securityDrifts > 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-600 dark:text-emerald-400",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-border bg-card px-4 py-3"
            >
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                {stat.label}
                {stat.label === "Security drift" ? <ConceptPopover term="security_drift" /> : null}
              </div>
              <div className={cn("text-2xl font-bold tabular-nums mt-0.5", stat.tone)}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Resource Diff Tabs */}
      {diff ? (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as SyncResourceKind)}
          className="space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <TabsList>
              {(Object.keys(KIND_LABELS) as SyncResourceKind[]).map((kind) => {
                const countDiff = diff.byKind[kind].filter(
                  (i) => i.status !== "identical"
                ).length;
                return (
                  <TabsTrigger key={kind} value={kind} className="gap-1.5">
                    <span>{KIND_LABELS[kind]}</span>
                    <span className="font-mono text-xs opacity-75">
                      ({countDiff}/{diff.byKind[kind].length})
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>

            <div className="inline-flex items-center rounded-md border border-border-strong bg-background p-0.5 text-xs">
              {[
                { id: "diff", label: "Differences" },
                { id: "security", label: "Security drift" },
                { id: "all", label: "All items" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMode(opt.id as "diff" | "all" | "security")}
                  className={cn(
                    "px-2.5 py-1 rounded-sm font-medium cursor-pointer transition-colors duration-150",
                    filterMode === opt.id
                      ? "bg-[var(--surface-selected)] text-foreground border border-[var(--border-selected)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {(Object.keys(KIND_LABELS) as SyncResourceKind[]).map((kind) => {
            const visible = filterItems(diff.byKind[kind]);
            return (
              <TabsContent key={kind} value={kind} className="space-y-2.5">
                {visible.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center text-sm text-muted-foreground">
                      <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-2" />
                      No matching items for this filter. Everything in{" "}
                      <strong>{KIND_LABELS[kind]}</strong> is clean.
                    </CardContent>
                  </Card>
                ) : (
                  visible.map((item) => {
                    const meta = statusMeta(item.status);
                    const expanded = Boolean(expandedKeys[item.key]);
                    return (
                      <div
                        key={item.key}
                        className={cn(
                          "rounded-lg border bg-card transition-colors duration-150",
                          item.securityDrift
                            ? "border-amber-500/45"
                            : "border-border"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedKeys((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-secondary/40 rounded-lg"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {expanded ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-[14px] text-foreground truncate">
                                {item.name}
                              </div>
                              {item.subtitle ? (
                                <div className="text-xs font-mono text-muted-foreground truncate">
                                  {item.subtitle}
                                </div>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.securityDrift ? (
                              <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium border border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Security drift
                              </span>
                            ) : null}
                            <span
                              className={cn(
                                "inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border",
                                meta.badgeClass
                              )}
                            >
                              {meta.label}
                              {item.fieldDiffs.length > 0
                                ? ` (${item.fieldDiffs.length})`
                                : ""}
                            </span>
                          </div>
                        </button>

                        {expanded ? (
                          <div className="px-4 pb-4 pt-2 border-t border-border space-y-3">
                            {item.status === "modified" ? (
                              <div className="space-y-2">
                                {item.fieldDiffs.map((fd) => (
                                  <div
                                    key={fd.field}
                                    className="rounded-md border border-border bg-surface-sunken p-3 text-xs space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-foreground">
                                        {fd.label}
                                      </span>
                                      {fd.securitySensitive ? (
                                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                                          Security-sensitive field
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono">
                                      <div className="rounded bg-blue-500/10 border border-blue-500/30 px-2.5 py-1.5 break-all">
                                        <span className="text-[11px] font-sans font-semibold text-blue-700 dark:text-blue-300 block mb-0.5">
                                          Source
                                        </span>
                                        {formatVal(fd.sourceValue)}
                                      </div>
                                      <div className="rounded bg-amber-500/10 border border-amber-500/30 px-2.5 py-1.5 break-all">
                                        <span className="text-[11px] font-sans font-semibold text-amber-700 dark:text-amber-300 block mb-0.5">
                                          Target
                                        </span>
                                        {formatVal(fd.targetValue)}
                                      </div>
                                    </div>
                                    {fd.note ? (
                                      <p className="text-muted-foreground font-sans">{fd.note}</p>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <pre className="rounded-md bg-surface-sunken border border-border p-3 text-xs font-mono text-foreground overflow-x-auto max-h-64">
                                {JSON.stringify(
                                  item.sourceItem ?? item.targetItem,
                                  null,
                                  2
                                )}
                              </pre>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      ) : null}
    </div>
  );
}
