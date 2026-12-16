"use client";

/** User inspector: Activity tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useDirectory } from "@/components/directory/directory-context";

export function UserActivityTab() {
  const { selectedUser, authActivity, activityAccessible, activityWarning, activityFilter, setActivityFilter, copiedId, copyText } = useDirectory();
  if (!selectedUser) return null;
  return (
    <>
                      <TabsContent value="activity" className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground inline-flex items-center gap-1.5">
                            Last 7 days from <code className="font-mono">GET /v1.0/events</code>
                            <ConceptPopover term="correlation_id" />
                          </span>
                          <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                            {(["all", "failure"] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => setActivityFilter(f)}
                                className={cn(
                                  "px-2 py-0.5 rounded-sm font-medium cursor-pointer",
                                  activityFilter === f
                                    ? "bg-[var(--surface-selected)] text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {f === "all" ? "All" : "Failures"}
                              </button>
                            ))}
                          </div>
                        </div>

                        {!activityAccessible ? (
                          <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                            {activityWarning ||
                              "Grant Read reports (readReports) entitlement to view user authentication activity."}
                          </div>
                        ) : (
                          (() => {
                            const visibleEvents =
                              activityFilter === "failure"
                                ? authActivity.filter((e) => e.result === "failure")
                                : authActivity;
                            if (visibleEvents.length === 0) {
                              return (
                                <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                                  No {activityFilter === "failure" ? "failed " : ""}authentication
                                  or audit events recorded for{" "}
                                  <strong>{selectedUser.displayName}</strong> in the last 7 days.
                                </div>
                              );
                            }
                            return (
                              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                                {visibleEvents.map((ev) => (
                                  <div
                                    key={ev.id}
                                    className="rounded-md border border-border bg-surface-sunken p-3 text-xs space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className={cn(
                                            "rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold border",
                                            ev.result === "failure"
                                              ? "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300"
                                              : ev.result === "success"
                                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                                : "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                          )}
                                        >
                                          {ev.result.toUpperCase()}
                                        </span>
                                        <span className="font-semibold text-foreground">
                                          {ev.type}
                                          {ev.subtype ? ` / ${ev.subtype}` : ""}
                                        </span>
                                      </div>
                                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                        {new Date(ev.timeMs).toLocaleString()}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground font-mono">
                                      {ev.applicationName ? (
                                        <span>App: {ev.applicationName}</span>
                                      ) : null}
                                      {ev.ip ? <span>IP: {ev.ip}</span> : null}
                                      {ev.location ? <span>Loc: {ev.location}</span> : null}
                                      {ev.correlationId ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void copyText(`corr-${ev.id}`, ev.correlationId!)
                                          }
                                          className="text-primary hover:underline cursor-pointer"
                                          title="Copy correlation ID"
                                        >
                                          {copiedId === `corr-${ev.id}`
                                            ? "Copied corrid"
                                            : `corrid: ${ev.correlationId.slice(0, 22)}…`}
                                        </button>
                                      ) : null}
                                    </div>

                                    {ev.cause ? (
                                      <div className="text-[11px] text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded px-2 py-1">
                                        {ev.cause}
                                      </div>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            );
                          })()
                        )}
                      </TabsContent>
    </>
  );
}
