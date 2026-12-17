"use client";

import React, { } from "react";
import {
  AlertCircle,
  Globe,
  Loader2,
  Server,
  } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { cn } from "@/lib/utils";
import { useHar } from "@/components/har/har-context";

export function HarEventCorrelatorPanel() {
  const { activeTenant, correlation, eventWindowMode, eventsError, eventsSourceDemo, fetchingEvents, handleCorrelateEvents, report, setEventWindowMode, setSelectedHopId } = useHar();
  if (!report) return null;
  return (
    <>
              {/* 1B. HAR + IBM Verify Server Audit Event Correlator (GET /v1.0/events) */}
              <section className="rounded-lg border border-border bg-surface-sunken p-4 sm:p-5 space-y-4">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
                      <Server className="h-4 w-4 text-emerald-500" />
                      Verify server audit event correlator
                      <ConceptPopover term="server_event_stitching" />
                    </h2>
                    <p className="text-[13px] text-muted-foreground leading-relaxed">
                      Query <code className="font-mono text-foreground">GET /v1.0/events</code> on{" "}
                      <strong className="text-foreground">
                        {activeTenant?.label ?? "Demo tenant"}
                      </strong>{" "}
                      to stitch server-side IdP decisions directly onto these browser HAR hops.
                    </p>
                    <GuidedCallout title="Why stitch browser HARs with server events">
                      Browser HAR captures only show the HTTP status returned to the user (often a
                      generic 400 or 403). Pulling Verify&apos;s server audit log reveals the exact
                      backend policy or entitlement denial—and repetitive MFA polling calls are
                      collapsed automatically{" "}
                      <ConceptPopover term="mfa_polling_collapse" />.
                    </GuidedCallout>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Select
                      value={eventWindowMode}
                      onValueChange={(v) =>
                        setEventWindowMode(v as "har-2m" | "har-15m" | "last-24h")
                      }
                    >
                      <SelectTrigger className="h-8 w-[165px] text-xs bg-card">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="har-2m">HAR window (±2 min)</SelectItem>
                        <SelectItem value="har-15m">HAR window (±15 min)</SelectItem>
                        <SelectItem value="last-24h">Last 24h on tenant</SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      size="sm"
                      onClick={() => void handleCorrelateEvents()}
                      disabled={fetchingEvents}
                    >
                      {fetchingEvents ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Server className="h-3.5 w-3.5" />
                      )}
                      Fetch &amp; correlate events
                    </Button>
                  </div>
                </div>

                {eventsError ? (
                  <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{eventsError}</span>
                  </div>
                ) : null}

                {correlation ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Fetched <strong className="text-foreground tabular-nums">{correlation.fetchedCount}</strong>{" "}
                        {eventsSourceDemo ? "demo" : "live"} Verify events ·{" "}
                        <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {correlation.correlated.filter((c) => c.confidence === "exact" || c.confidence === "strong").length}
                        </strong>{" "}
                        exact/strong matches
                      </span>
                    </div>

                    <Tabs defaultValue="matched">
                      <TabsList>
                        <TabsTrigger value="matched">
                          Matched server events ({correlation.correlated.length})
                        </TabsTrigger>
                        <TabsTrigger value="stitched">
                          Stitched client ↔ server timeline ({correlation.stitched.length})
                        </TabsTrigger>
                      </TabsList>

                      <TabsContent value="matched">
                        {correlation.correlated.length === 0 ? (
                          <div className="rounded-md border border-border bg-card p-6 text-center text-[13px] text-muted-foreground">
                            No Verify audit events were returned for this time window. Try switching
                            to <strong className="text-foreground">Last 24h on tenant</strong>.
                          </div>
                        ) : (
                          <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden max-h-[420px] overflow-y-auto">
                            {correlation.correlated.slice(0, 20).map((item) => (
                              <div
                                key={item.event.id}
                                className={cn(
                                  "p-3.5 border-l-[3px] space-y-1.5 text-[13px]",
                                  item.confidence === "exact"
                                    ? "border-l-emerald-500"
                                    : item.confidence === "strong"
                                      ? "border-l-primary"
                                      : item.event.result === "failure"
                                        ? "border-l-red-500"
                                        : "border-l-transparent"
                                )}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Badge
                                      variant={
                                        item.confidence === "exact"
                                          ? "success"
                                          : item.confidence === "strong"
                                            ? "info"
                                            : "secondary"
                                      }
                                      className="capitalize"
                                    >
                                      {item.confidence} match
                                    </Badge>
                                    <span className="font-mono text-xs font-semibold text-foreground">
                                      {item.event.type}
                                      {item.event.subtype ? ` / ${item.event.subtype}` : ""}
                                    </span>
                                    <Badge
                                      variant={
                                        item.event.result === "failure"
                                          ? "destructive"
                                          : item.event.result === "success"
                                            ? "success"
                                            : "secondary"
                                      }
                                    >
                                      {item.event.result}
                                    </Badge>
                                  </div>
                                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                    {new Date(item.event.timeMs).toLocaleTimeString()}
                                  </span>
                                </div>

                                {item.event.cause ? (
                                  <p className="text-foreground/90 leading-relaxed text-xs break-words">
                                    {item.event.cause}
                                  </p>
                                ) : null}

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                  <span>
                                    <strong className="text-foreground">Signals:</strong>{" "}
                                    {item.reasons.join(" · ")}
                                  </span>
                                  {item.event.username ? (
                                    <span>
                                      User: <code className="font-mono text-foreground">{item.event.username}</code>
                                    </span>
                                  ) : null}
                                  {item.event.location || item.event.ip ? (
                                    <span>
                                      Origin: {item.event.location ? `${item.event.location} ` : ""}
                                      {item.event.ip ? `(${item.event.ip})` : ""}
                                    </span>
                                  ) : null}
                                </div>

                                <details className="text-xs pt-0.5">
                                  <summary className="cursor-pointer text-primary font-medium">
                                    Inspect raw Verify event payload
                                  </summary>
                                  <pre className="mt-2 rounded bg-surface-terminal text-surface-terminal-foreground border border-[#24324d] p-2.5 text-[11px] font-mono overflow-x-auto max-h-[180px]">
                                    <code>{JSON.stringify(item.event, null, 2)}</code>
                                  </pre>
                                </details>
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>

                      <TabsContent value="stitched">
                        <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden max-h-[420px] overflow-y-auto">
                          {correlation.stitched.map((row) =>
                            row.kind === "har-hop" ? (
                              <div
                                key={row.id}
                                onClick={() => setSelectedHopId(row.hop.id)}
                                className="p-3 border-l-[3px] border-l-primary flex items-start justify-between gap-3 hover:bg-secondary/40 cursor-pointer text-xs"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <Globe className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-foreground">
                                      Browser HAR · Hop #{row.hop.index}: {row.hop.label}
                                    </div>
                                    <div className="font-mono text-muted-foreground truncate">
                                      {row.hop.method} {row.hop.path} → HTTP {row.hop.status}
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono text-muted-foreground shrink-0 tabular-nums">
                                  {new Date(row.timeMs).toLocaleTimeString()}
                                </span>
                              </div>
                            ) : (
                              <div
                                key={row.id}
                                className={cn(
                                  "p-3 border-l-[3px] flex items-start justify-between gap-3 bg-surface-sunken/70 text-xs",
                                  row.correlated.event.result === "failure"
                                    ? "border-l-red-500"
                                    : "border-l-emerald-500"
                                )}
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <Server className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-semibold text-foreground">
                                      Verify Server · {row.correlated.event.type}
                                      {row.correlated.event.subtype
                                        ? ` / ${row.correlated.event.subtype}`
                                        : ""}{" "}
                                      ({row.correlated.event.result})
                                    </div>
                                    {row.correlated.event.cause ? (
                                      <div className="text-muted-foreground">
                                        {row.correlated.event.cause}
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                                <span className="font-mono text-muted-foreground shrink-0 tabular-nums">
                                  {new Date(row.timeMs).toLocaleTimeString()}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </TabsContent>
                    </Tabs>
                  </div>
                ) : null}
              </section>
    </>
  );
}
