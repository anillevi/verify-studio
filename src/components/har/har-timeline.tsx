"use client";

import React, { } from "react";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  VERIFY_DOMAIN_LABELS,
  } from "@/lib/har-analyzer";
import { cn } from "@/lib/utils";
import { useHar } from "@/components/har/har-context";

export function HarTimeline() {
  const { domainFilter, errorsOnly, filteredHops, report, selectedHop, setDomainFilter, setErrorsOnly, setSelectedHopId } = useHar();
  if (!report) return null;
  return (
    <>
              {/* 3. Domain-Filtered Verify Timeline */}
              <section className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                    Verify API timeline ({filteredHops.length})
                  </h2>

                  <label className="inline-flex items-center gap-2 text-[13px] text-muted-foreground cursor-pointer">
                    <Switch checked={errorsOnly} onCheckedChange={setErrorsOnly} />
                    <span>Errors only</span>
                  </label>
                </div>

                {/* Connected Segmented Domain Filter */}
                {report.scenario.domainsObserved.length > 1 ? (
                  <div
                    role="tablist"
                    aria-label="Filter timeline by Verify API domain"
                    className="inline-flex flex-wrap items-center rounded-md border border-border bg-surface-sunken p-0.5 text-xs gap-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={domainFilter === "all"}
                      onClick={() => setDomainFilter("all")}
                      className={cn(
                        "px-2.5 py-1 rounded-sm font-medium transition-colors duration-150 cursor-pointer",
                        domainFilter === "all"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      All ({report.hops.length})
                    </button>
                    {report.scenario.domainsObserved.map((dom) => {
                      const count = report.hops.filter((h) => h.domain === dom).length;
                      return (
                        <button
                          key={dom}
                          type="button"
                          role="tab"
                          aria-selected={domainFilter === dom}
                          onClick={() => setDomainFilter(dom)}
                          className={cn(
                            "px-2.5 py-1 rounded-sm font-medium transition-colors duration-150 cursor-pointer",
                            domainFilter === dom
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {VERIFY_DOMAIN_LABELS[dom]} ({count})
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="border-y border-border bg-card/50 overflow-x-auto">
                  {filteredHops.length === 0 ? (
                    <div className="py-8 text-center text-[13px] text-muted-foreground">
                      No Verify API hops match the current domain / error filter.
                    </div>
                  ) : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-border bg-surface-sunken text-left text-muted-foreground">
                          <th className="py-2 pl-3 pr-2 font-medium">#</th>
                          <th className="py-2 px-2 font-medium">Endpoint &amp; domain</th>
                          <th className="py-2 px-2 font-medium">Status</th>
                          <th className="py-2 pl-2 pr-3 text-right font-medium">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredHops.map((hop) => {
                          const selected = selectedHop?.id === hop.id;
                          return (
                            <tr
                              key={hop.id}
                              data-testid={`har-hop-${hop.index}`}
                              data-path={hop.path}
                              onClick={() => setSelectedHopId(hop.id)}
                              className={cn(
                                "cursor-pointer transition-colors duration-150",
                                selected
                                  ? "bg-surface-selected border-l-[3px] border-l-border-selected"
                                  : "hover:bg-secondary/50"
                              )}
                            >
                              <td className="py-2.5 pl-3 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                                {hop.index}
                              </td>
                              <td className="py-2.5 px-2 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-foreground truncate max-w-[300px]">
                                    {hop.label}
                                  </span>
                                  <span className="text-xs text-muted-foreground shrink-0">
                                    · {VERIFY_DOMAIN_LABELS[hop.domain]}
                                  </span>
                                </div>
                                <div className="font-mono text-xs text-muted-foreground truncate max-w-[380px]">
                                  <span className="text-primary font-semibold mr-1.5">
                                    {hop.method}
                                  </span>
                                  {hop.host}
                                  {hop.path}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <Badge
                                  variant={
                                    hop.isError
                                      ? "destructive"
                                      : hop.status >= 300 && hop.status < 400
                                        ? "warning"
                                        : "success"
                                  }
                                  className="font-mono tabular-nums"
                                >
                                  {hop.status || "BLOCKED"}
                                </Badge>
                              </td>
                              <td
                                className={cn(
                                  "py-2.5 pl-2 pr-3 text-right font-mono text-xs tabular-nums whitespace-nowrap",
                                  hop.isSlow && !hop.pollCount
                                    ? "text-amber-600 dark:text-amber-400 font-semibold"
                                    : "text-muted-foreground"
                                )}
                              >
                                {hop.durationMs} ms
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
    </>
  );
}
