"use client";

import React, { } from "react";
import {
  Check,
  Copy,
  } from "lucide-react";
import { useHar } from "@/components/har/har-context";

export function HarCorrelationIds() {
  const { copiedKey, copyText, handleCopyIncidentBrief, report } = useHar();
  if (!report) return null;
  return (
    <>
              {/* Support Escalation Correlation IDs Index */}
              {report.scenario.correlationIds.length > 0 ? (
                <div className="rounded-lg border border-border bg-surface-sunken p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      Captured correlation IDs ({report.scenario.correlationIds.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleCopyIncidentBrief}
                      className="text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      Copy all in brief
                    </button>
                  </div>
                  <div className="divide-y divide-border text-xs font-mono">
                    {report.scenario.correlationIds.slice(0, 8).map((c) => (
                      <div
                        key={`${c.hopIndex}-${c.id}`}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-foreground truncate">{c.id}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            Hop #{c.hopIndex} · {c.endpoint} (HTTP {c.status})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyText(`c-${c.hopIndex}`, c.id)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0 p-1"
                          aria-label={`Copy ${c.id}`}
                        >
                          {copiedKey === `c-${c.hopIndex}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
    </>
  );
}
