"use client";

/**
 * Posture Auditor: a read-only scan of the tenant against a versioned rule
 * catalogue (src/lib/posture/rules.ts). Each finding explains why it matters,
 * how to fix it and where in the console, with sources.
 */
import { useState } from "react";
import { AlertTriangle, Check, Download, FileText, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { PostureContext, usePostureState } from "@/components/posture/use-posture-state";
import { PostureScorecard } from "@/components/posture/posture-scorecard";
import { PostureFindings } from "@/components/posture/posture-findings";
import { PostureApiClients, PostureRuleCatalog } from "@/components/posture/posture-catalog";
import { postureMarkdown } from "@/lib/posture/engine";

export function PostureAuditorWorkbench() {
  const state = usePostureState();
  const { report, loading, error, runScan } = state;
  const [copied, setCopied] = useState(false);

  const copyMarkdown = async () => {
    if (!report) return;
    await navigator.clipboard.writeText(postureMarkdown(report));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const downloadJson = () => {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `verify-posture-${report.scannedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PostureContext.Provider value={state}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-primary text-xs font-medium">
              <ShieldCheck className="h-4 w-4" /> Security posture
            </div>
            <h1 className="text-2xl font-bold tracking-[-0.025em]">Tenant Security Posture &amp; NHI Auditor</h1>
            <p className="text-[14px] text-muted-foreground max-w-2xl">
              A read-only check of API clients, application sign-in settings, access policies and recent failures. Every finding says why it matters and where to fix it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" disabled={!report} onClick={() => void copyMarkdown()}>
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <FileText className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy Markdown report"}
            </Button>
            <Button variant="outline" size="sm" disabled={!report} onClick={downloadJson}>
              <Download className="h-3.5 w-3.5" /> Export JSON
            </Button>
            <Button size="sm" onClick={() => void runScan()} disabled={loading} data-testid="posture-rescan">
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {loading ? "Scanning…" : "Rescan tenant"}
            </Button>
          </div>
        </div>

        <GuidedCallout title="How to read this">
          Start with critical findings: one of them is enough for someone with a leaked secret to take over the tenant. Machine credentials
          (API clients) are often the weakest point because nobody signs in with them, so nobody notices when they&apos;re misused.
        </GuidedCallout>

        {error ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </div>
        ) : null}

        <PostureScorecard />

        {report ? (
          <Tabs defaultValue="findings">
            <TabsList>
              <TabsTrigger value="findings">Findings</TabsTrigger>
              <TabsTrigger value="clients">API clients</TabsTrigger>
              <TabsTrigger value="rules">Rules</TabsTrigger>
            </TabsList>
            <TabsContent value="findings"><PostureFindings /></TabsContent>
            <TabsContent value="clients"><PostureApiClients /></TabsContent>
            <TabsContent value="rules"><PostureRuleCatalog /></TabsContent>
          </Tabs>
        ) : null}
      </div>
    </PostureContext.Provider>
  );
}
