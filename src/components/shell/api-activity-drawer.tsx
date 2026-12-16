"use client";

import React, { useState } from "react";
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ApiActivityEntry } from "@/lib/types";
import { explainCall } from "@/lib/verify-api/manifest";
import { cn } from "@/lib/utils";

/**
 * Non-blocking API Activity Inspector (Cmd+J).
 * Click any row to expand an inline Request & Response inspector with headers and bodies.
 */
export function ApiActivityDrawer() {
  const { activityDrawerOpen, setActivityDrawerOpen, apiActivity, clearApiActivity } =
    useStudio();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [maximizedEntry, setMaximizedEntry] = useState<ApiActivityEntry | null>(null);
  const [tall, setTall] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!activityDrawerOpen) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {}
  };

  const toggleRow = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <aside
      aria-label="Verify API Activity Inspector"
      className={cn(
        "fixed bottom-0 left-0 md:left-16 right-0 z-40 border-t border-border-strong bg-card shadow-2xl flex flex-col transition-[height] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
        tall ? "h-[78vh]" : expandedId ? "h-[460px]" : "h-[300px]"
      )}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2 bg-surface-sunken">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4 text-emerald-500 shrink-0" />
          <span className="text-[13px] font-semibold text-foreground shrink-0">
            Verify API Activity Log
          </span>
          <Badge variant="secondary" className="font-mono tabular-nums shrink-0">
            {apiActivity.length} calls
          </Badge>
          <span className="hidden md:inline text-xs text-muted-foreground truncate">
            Click any row to inspect request &amp; response headers and payloads (secrets redacted)
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <kbd className="hidden sm:inline-flex rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
            ⌘J
          </kbd>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setTall((v) => !v)}
            title={tall ? "Compact height" : "Expand height"}
            aria-label={tall ? "Compact drawer height" : "Expand drawer height"}
          >
            {tall ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setExpandedId(null);
              clearApiActivity();
            }}
            disabled={apiActivity.length === 0}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setActivityDrawerOpen(false)}
            aria-label="Close API Activity Inspector"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        {apiActivity.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-[13px] text-muted-foreground gap-1">
            <Activity className="h-5 w-5 opacity-40" />
            <p>No proxied IBM Verify API calls captured yet in this session.</p>
            <p className="text-xs">
              Run a connection test, load apps, fetch events, or run Token X-Ray to inspect live
              requests here.
            </p>
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-1.5 pl-1 pr-2 w-6" aria-label="Expand" />
                <th className="py-1.5 pr-3 font-medium">Time</th>
                <th className="py-1.5 pr-3 font-medium">Method</th>
                <th className="py-1.5 pr-3 font-medium">Verify API / Proxy route</th>
                <th className="py-1.5 pr-3 font-medium">Target</th>
                <th className="py-1.5 pr-3 font-medium">Status</th>
                <th className="py-1.5 text-right font-medium">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono text-xs">
              {apiActivity.map((entry) => {
                const isExpanded = expandedId === entry.id;
                return (
                  <React.Fragment key={entry.id}>
                    <tr
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleRow(entry.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleRow(entry.id);
                        }
                      }}
                      className={cn(
                        "cursor-pointer transition-colors duration-150 select-none",
                        isExpanded
                          ? "bg-surface-selected text-foreground"
                          : "hover:bg-secondary/50"
                      )}
                    >
                      <td className="py-2 pl-1 pr-2 text-muted-foreground">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground whitespace-nowrap tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={cn(
                            "font-semibold",
                            entry.method === "GET"
                              ? "text-blue-500 dark:text-blue-400"
                              : entry.method === "POST"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : entry.method === "DELETE"
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-amber-600 dark:text-amber-400"
                          )}
                        >
                          {entry.method}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-foreground break-all">
                        {entry.endpoint}
                        {entry.status === 403 && entry.mutatesTenant ? (
                          <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-sans text-amber-600 dark:text-amber-400">
                            <ShieldAlert className="h-3 w-3" />
                            Blocked by Safe Mode
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 font-sans">
                        <Badge variant={entry.isDemo ? "warning" : "secondary"}>
                          {entry.isDemo ? "Demo" : entry.tenantLabel}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3">
                        <Badge
                          variant={
                            entry.ok
                              ? "success"
                              : entry.status === 403
                                ? "warning"
                                : "destructive"
                          }
                          className="font-mono tabular-nums"
                        >
                          {entry.status || "ERR"}
                        </Badge>
                      </td>
                      <td className="py-2 text-right text-muted-foreground whitespace-nowrap tabular-nums">
                        {entry.durationMs} ms
                      </td>
                    </tr>

                    {isExpanded ? (
                      <tr>
                        <td colSpan={7} className="p-0 bg-surface-terminal text-surface-terminal-foreground">
                          <InlineHttpDetail
                            entry={entry}
                            copiedKey={copiedKey}
                            onCopy={copyText}
                            onMaximize={() => setMaximizedEntry(entry)}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Maximized Full-View HTTP Inspector Dialog */}
      <Dialog
        open={Boolean(maximizedEntry)}
        onOpenChange={(open) => {
          if (!open) setMaximizedEntry(null);
        }}
      >
        <DialogContent className="max-w-[94vw] sm:max-w-[92vw] w-[1280px] max-h-[88vh] p-0 overflow-hidden flex flex-col bg-surface-terminal border-[#24324d] text-surface-terminal-foreground">
          {maximizedEntry ? (
            <>
              <DialogHeader className="px-5 py-3.5 border-b border-[#24324d] bg-[#0c1220] shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        "font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#141e33] border border-[#24324d]",
                        maximizedEntry.method === "GET"
                          ? "text-blue-400"
                          : maximizedEntry.method === "POST"
                            ? "text-emerald-400"
                            : maximizedEntry.method === "DELETE"
                              ? "text-red-400"
                              : "text-amber-400"
                      )}
                    >
                      {maximizedEntry.method}
                    </span>
                    <DialogTitle className="text-sm font-mono text-foreground truncate">
                      {maximizedEntry.endpoint}
                    </DialogTitle>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={maximizedEntry.isDemo ? "warning" : "secondary"}>
                      {maximizedEntry.isDemo ? "Demo" : maximizedEntry.tenantLabel}
                    </Badge>
                    <Badge
                      variant={
                        maximizedEntry.ok
                          ? "success"
                          : maximizedEntry.status === 403
                            ? "warning"
                            : "destructive"
                      }
                      className="font-mono tabular-nums"
                    >
                      HTTP {maximizedEntry.status || "ERR"}
                    </Badge>
                    <span className="font-mono text-xs text-[#9fb0cc] tabular-nums">
                      {maximizedEntry.durationMs} ms
                    </span>
                  </div>
                </div>
                <DialogDescription className="font-mono text-[11px] text-[#8ea0c2] truncate pt-0.5">
                  {maximizedEntry.requestUrl || maximizedEntry.localRoute} ·{" "}
                  {new Date(maximizedEntry.timestamp).toLocaleString()}
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto">
                <InlineHttpDetail
                  entry={maximizedEntry}
                  copiedKey={copiedKey}
                  onCopy={copyText}
                  maximized
                />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </aside>
  );
}

/** Plain-language "what is this call?" panel, sourced from the Verify API manifest. */
function ExplainCallPanel({ endpoint }: { endpoint: string }) {
  const info = explainCall(endpoint.replace(/\s*\(.*$|\s*\[.*$/, ""));
  if (!info) return null;
  return (
    <div
      className="mb-3 rounded border border-[#2a3b5c] bg-[#101a2e] px-3 py-2 text-[12px] text-[#dce6f7] space-y-1"
      data-testid="explain-call"
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold text-blue-300">What this call does</span>
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[10px]",
            info.status === "verified" ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
          )}
          title={info.status === "verified" ? `Checked against IBM docs on ${info.verifiedAt}` : "Not yet checked against IBM docs"}
        >
          {info.status === "verified" ? `verified ${info.verifiedAt}` : "unverified"}
        </span>
      </div>
      <p>{info.summary}</p>
      {info.entitlements.length ? (
        <p className="text-[#9fb0cc]">
          API client needs: <code className="font-mono">{info.entitlements.join(" or ")}</code>
        </p>
      ) : null}
      {info.notes ? <p className="text-[#9fb0cc]">{info.notes}</p> : null}
      <a href={info.docUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
        IBM Verify API reference →
      </a>
    </div>
  );
}

function InlineHttpDetail({
  entry,
  copiedKey,
  onCopy,
  onMaximize,
  maximized = false,
}: {
  entry: ApiActivityEntry;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
  onMaximize?: () => void;
  maximized?: boolean;
}) {
  const reqHeaderList = Object.entries(entry.requestHeaders ?? {});
  const respHeaderList = Object.entries(entry.responseHeaders ?? {}).sort(([a], [b]) => {
    // Bubble corrid & correlation headers right to the top for instant visibility
    const isCorr = (k: string) => /^(corrid|x-correlation-id|x-global-transaction-id|x-request-id)$/i.test(k);
    if (isCorr(a) && !isCorr(b)) return -1;
    if (!isCorr(a) && isCorr(b)) return 1;
    return a.localeCompare(b);
  });
  const corrHeader = respHeaderList.find(([k]) =>
    /^(corrid|x-correlation-id|x-global-transaction-id|x-request-id)$/i.test(k)
  );

  return (
    <div className={cn("font-sans", maximized ? "p-5" : "p-4 border-y border-[#24324d]")}>
      {!maximized && onMaximize ? (
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#1f2c46]">
          <span className="text-[11px] font-mono text-[#8ea0c2] truncate">
            {entry.method} {entry.requestUrl || entry.localRoute}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMaximize();
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#2a3b5c] bg-[#131d33] hover:bg-[#1a2744] px-2.5 py-1 text-[11px] font-medium text-[#dce6f7] cursor-pointer transition-colors duration-150 shrink-0"
            title="Maximize detail view"
          >
            <Maximize2 className="h-3 w-3 text-blue-400" />
            Maximize
          </button>
        </div>
      ) : null}

      <ExplainCallPanel endpoint={entry.endpoint} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* LEFT: Request Details */}
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1f2c46]">
          <span className="text-xs font-semibold text-blue-300">Request</span>
          <code className="font-mono text-[11px] text-[#9fb0cc] truncate">
            {entry.method} {entry.requestUrl || entry.localRoute}
          </code>
        </div>

        {/* Request Headers */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#8ea0c2]">Request headers</div>
          {reqHeaderList.length === 0 ? (
            <div className="text-[11px] font-mono text-[#7a8cad]">(default browser headers)</div>
          ) : (
            <div
              className={cn(
                "rounded bg-[#0b101c] border border-[#22304c] p-2.5 font-mono text-[11px] space-y-1 overflow-y-auto",
                maximized ? "max-h-[240px]" : "max-h-[120px]"
              )}
            >
              {reqHeaderList.map(([k, v]) => (
                <div key={k} className="break-all">
                  <span className="text-blue-400">{k}: </span>
                  <span className="text-[#dce6f7]">{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Request Body */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8ea0c2]">Request payload</span>
            {entry.requestBody ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(`req-${entry.id}`, entry.requestBody!);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#9fb0cc] hover:text-white cursor-pointer"
              >
                {copiedKey === `req-${entry.id}` ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedKey === `req-${entry.id}` ? "Copied" : "Copy"}
              </button>
            ) : null}
          </div>
          {entry.requestBody ? (
            <pre
              className={cn(
                "rounded bg-[#0b101c] border border-[#22304c] p-2.5 font-mono text-[11px] text-[#dce6f7] overflow-x-auto leading-relaxed",
                maximized ? "max-h-[48vh]" : "max-h-[170px]"
              )}
            >
              <code>{entry.requestBody}</code>
            </pre>
          ) : (
            <div className="rounded bg-[#0b101c] border border-[#22304c] px-2.5 py-2 font-mono text-[11px] text-[#7a8cad]">
              (no request body)
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Response Details */}
      <div className="space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1f2c46]">
          <span className="text-xs font-semibold text-emerald-300">Response</span>
          <span className="font-mono text-[11px] text-[#9fb0cc] tabular-nums">
            HTTP {entry.status} {entry.statusText || ""} · {entry.durationMs} ms
          </span>
        </div>

        {/* Response Headers */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#8ea0c2]">
              Upstream Verify response headers ({respHeaderList.length})
            </span>
            {corrHeader ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(`corr-${entry.id}`, corrHeader[1]);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-300 hover:text-white cursor-pointer"
                title={`Copy ${corrHeader[0]}`}
              >
                {copiedKey === `corr-${entry.id}` ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedKey === `corr-${entry.id}` ? "Copied corrid" : `Copy ${corrHeader[0]}`}
              </button>
            ) : null}
          </div>
          {respHeaderList.length === 0 ? (
            <div className="text-[11px] font-mono text-[#7a8cad]">(no response headers)</div>
          ) : (
            <div
              className={cn(
                "rounded bg-[#0b101c] border border-[#22304c] p-2.5 font-mono text-[11px] space-y-1 overflow-y-auto",
                maximized ? "max-h-[240px]" : "max-h-[140px]"
              )}
            >
              {respHeaderList.map(([k, v]) => {
                const highlight = /^(corrid|x-correlation-id|x-global-transaction-id|x-request-id)$/i.test(k);
                return (
                  <div
                    key={k}
                    className={cn(
                      "break-all",
                      highlight && "bg-emerald-500/12 -mx-1 px-1 py-0.5 rounded"
                    )}
                  >
                    <span className={highlight ? "text-amber-300 font-semibold" : "text-emerald-400"}>
                      {k}:{" "}
                    </span>
                    <span className="text-[#dce6f7]">{v}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Response Body */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8ea0c2]">Response body</span>
            {entry.responseBody ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(`res-${entry.id}`, entry.responseBody!);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#9fb0cc] hover:text-white cursor-pointer"
              >
                {copiedKey === `res-${entry.id}` ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedKey === `res-${entry.id}` ? "Copied" : "Copy"}
              </button>
            ) : null}
          </div>
          {entry.errorSummary ? (
            <div className="rounded bg-red-500/15 border border-red-500/35 p-2.5 font-mono text-[11px] text-red-300">
              {entry.errorSummary}
            </div>
          ) : entry.responseBody ? (
            <pre
              className={cn(
                "rounded bg-[#0b101c] border border-[#22304c] p-2.5 font-mono text-[11px] text-[#dce6f7] overflow-x-auto leading-relaxed",
                maximized ? "max-h-[48vh]" : "max-h-[170px]"
              )}
            >
              <code>{entry.responseBody}</code>
            </pre>
          ) : (
            <div className="rounded bg-[#0b101c] border border-[#22304c] px-2.5 py-2 font-mono text-[11px] text-[#7a8cad]">
              (empty response body)
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
