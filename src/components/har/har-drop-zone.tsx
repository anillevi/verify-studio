"use client";

import React, { } from "react";
import {
  AlertCircle,
  Check,
  ClipboardList,
  Download,
  FileCode2,
  FileSearch,
  ShieldCheck,
  Upload,
  } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import {
  VERIFY_DOMAIN_LABELS,
  } from "@/lib/har-analyzer";
import { cn } from "@/lib/utils";
import { useHar } from "@/components/har/har-context";

export function HarDropZone() {
  const { copiedKey, dragging, fileInputRef, handleCopyIncidentBrief, handleExportSanitized, handleFile, parseError, redactionCounts, report, sanitizedExported, setDragging } = useHar();
  return (
    <>
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".har,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = "";
        }}
      />

      {/* Drop Zone OR Loaded Telemetry Strip */}
      {!report ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
          className={cn(
            "rounded-lg border-2 border-dashed p-10 text-center space-y-4 transition-colors duration-150",
            dragging
              ? "border-primary bg-primary/10"
              : "border-border-strong bg-surface-sunken"
          )}
        >
          <FileSearch className="h-9 w-9 text-primary mx-auto" />
          <div className="space-y-1.5 max-w-xl mx-auto">
            <h2 className="text-[17px] font-semibold text-foreground">
              Drop a customer .har trace here
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Parsed 100% locally in your browser across all 6 IBM Verify SaaS API domains. Static
              browser assets and noisy MFA/QR polling loops are collapsed automatically.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              Select .har file
            </Button>
          </div>
          <GuidedCallout title="Tip for collecting customer HARs" className="max-w-xl mx-auto text-left">
            Ask customers to open DevTools → Network, check{" "}
            <strong className="text-foreground">Preserve log</strong>, reproduce the issue across
            SSO, MFA, or the Verify Admin Console, and click{" "}
            <strong className="text-foreground">Export HAR</strong>.
          </GuidedCallout>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-surface-sunken px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <FileCode2 className="h-4 w-4 text-primary shrink-0" />
              <span className="font-semibold text-foreground truncate">{report.filename}</span>
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {report.totalEntries} requests → {report.hops.length} Verify hops (
                {report.filteredNoiseCount} static filtered
                {report.scenario.collapsedPollsCount > 0
                  ? `, ${report.scenario.collapsedPollsCount} polls collapsed`
                  : ""}
                )
              </span>
            </div>
            <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
              <span>
                Domains:{" "}
                <strong className="text-foreground">
                  {report.scenario.domainsObserved
                    .map((d) => VERIFY_DOMAIN_LABELS[d])
                    .join(", ") || "None"}
                </strong>
              </span>
              {report.scenario.verifyHost ? (
                <span>
                  Tenant:{" "}
                  <code className="font-mono text-foreground">{report.scenario.verifyHost}</code>
                </span>
              ) : null}
              {report.scenario.correlationIds.length > 0 ? (
                <span className="tabular-nums inline-flex items-center gap-1">
                  Correlation IDs:{" "}
                  <strong className="text-foreground">
                    {report.scenario.correlationIds.length}
                  </strong>
                  <ConceptPopover term="correlation_id" />
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Button variant="outline" size="sm" onClick={handleCopyIncidentBrief}>
              {copiedKey === "brief" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <ClipboardList className="h-3.5 w-3.5" />
              )}
              {copiedKey === "brief" ? "Brief copied" : "Copy incident brief"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportSanitized} data-testid="har-export-redacted">
              {sanitizedExported ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {sanitizedExported ? "Redacted HAR saved" : "Export redacted HAR"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Load another
            </Button>
          </div>
        </div>
      )}

      {redactionCounts ? (
        <div role="status" data-testid="har-redaction-summary" className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          Redacted in your browser before saving:{" "}
          {Object.entries(redactionCounts)
            .map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`)
            .join(", ") || "nothing sensitive found"}
          . Error codes, client_id, redirect_uri and correlation IDs are kept so support can still diagnose it.
        </div>
      ) : null}

      {parseError ? (
        <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3.5 text-[13px] text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {parseError}
        </div>
      ) : null}
    </>
  );
}
