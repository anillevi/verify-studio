"use client";

import React, { } from "react";
import {
  GitCompareArrows,
  } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHar } from "@/components/har/har-context";

export function HarLiveDiff() {
  const { compareAppId, liveDiffItems, report, setCompareAppId, tenantApps } = useHar();
  if (!report) return null;
  return (
    <>
              {/* 2. Live Tenant Config Cross-Check (when OIDC/SAML detected) */}
              {tenantApps.length > 0 &&
              (report.scenario.protocol === "oidc" || report.scenario.protocol === "saml") ? (
                <section className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GitCompareArrows className="h-4 w-4 text-primary" />
                      <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                        Compare against live Verify app
                      </h2>
                    </div>
                    <Select value={compareAppId} onValueChange={setCompareAppId}>
                      <SelectTrigger className="h-8 w-full sm:w-[260px] text-xs bg-card">
                        <SelectValue placeholder="Choose Verify app to diff..." />
                      </SelectTrigger>
                      <SelectContent>
                        {tenantApps.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({a.protocol.toUpperCase()})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {liveDiffItems.length > 0 ? (
                    <div className="border-y border-border bg-card/50 overflow-x-auto">
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="border-b border-border bg-surface-sunken text-left text-muted-foreground">
                            <th className="py-2 pl-3 pr-2 font-medium">Setting</th>
                            <th className="py-2 px-2 font-medium">Observed in HAR</th>
                            <th className="py-2 px-2 font-medium">Configured in Verify</th>
                            <th className="py-2 pl-2 pr-3 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {liveDiffItems.map((item) => (
                            <tr key={item.id} className="align-top">
                              <td className="py-2.5 pl-3 pr-2 font-medium text-foreground whitespace-nowrap">
                                {item.field}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs break-all text-foreground">
                                {item.harValue}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs break-all text-muted-foreground">
                                {item.liveValue}
                              </td>
                              <td className="py-2.5 pl-2 pr-3">
                                <Badge
                                  variant={
                                    item.severity === "match"
                                      ? "success"
                                      : item.severity === "mismatch"
                                        ? "destructive"
                                        : "warning"
                                  }
                                >
                                  {item.severity === "match"
                                    ? "Match"
                                    : item.severity === "mismatch"
                                      ? "Mismatch"
                                      : "Check"}
                                </Badge>
                                <div className="text-xs text-muted-foreground mt-1 leading-snug max-w-[220px]">
                                  {item.note}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </section>
              ) : null}
    </>
  );
}
