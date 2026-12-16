"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Loader2, Radio, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getVerifyAdminUrl } from "@/lib/modules";
import type { TenantProfilePublic, VerifyApplicationSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ApplicationsLedgerProps {
  activeTenant: TenantProfilePublic | null;
  demoMode: boolean;
  apps: VerifyApplicationSummary[];
  appsLoading: boolean;
  appsError: string | null;
  writeLocked: boolean;
  loadApps: () => void | Promise<void>;
  onInspect: (app: VerifyApplicationSummary) => void;
  onRequestDelete: (app: VerifyApplicationSummary) => void;
  onEdit: (app: VerifyApplicationSummary) => void;
}

/** Applications on the active tenant, with X-Ray hand-off and delete. */
export function ApplicationsLedger({
  activeTenant,
  demoMode,
  apps,
  appsLoading,
  appsError,
  writeLocked,
  loadApps,
  onInspect,
  onRequestDelete,
  onEdit,
}: ApplicationsLedgerProps) {
  return (
    <>
    {/* ZONE 3: Full-Width Open Applications Ledger with Delete Action */}
    <section className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            Applications on {activeTenant ? activeTenant.label : "active tenant"}
          </h2>
          <p className="text-[13px] text-muted-foreground mt-0.5">
            Live ledger from <code className="font-mono text-foreground">GET /v1.0/applications</code>.
            Inspect any OIDC app in Token X-Ray or remove unused test apps.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTenant && !demoMode ? (
            <a
              href={getVerifyAdminUrl(activeTenant.tenantUrl, "/ui/admin/applications")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground px-2 py-1"
            >
              Verify Admin
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadApps()}
            disabled={appsLoading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", appsLoading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="border-y border-border bg-card/50">
        {appsError ? (
          <div className="p-4 text-[13px] text-red-700 dark:text-red-300 flex items-start gap-2.5 bg-red-500/10">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{appsError}</span>
          </div>
        ) : appsLoading ? (
          <div className="py-10 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading applications from {activeTenant?.label}...
          </div>
        ) : apps.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No OIDC or SAML applications found on this tenant.{" "}
            <Link href="/wizard" className="text-primary font-medium hover:underline">
              Create one with the Onboarding Wizard
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-sunken/80 text-left text-muted-foreground">
                  <th className="py-2.5 pl-4 pr-3 font-medium">Application</th>
                  <th className="py-2.5 px-3 font-medium">Protocol</th>
                  <th className="py-2.5 px-3 font-medium">Client ID / Entity ID</th>
                  <th className="py-2.5 px-3 font-medium">Entitlements</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {apps.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-secondary/50 transition-colors duration-150"
                  >
                    <td className="py-3 pl-4 pr-3">
                      <div className="font-medium text-foreground">{app.name}</div>
                      <div className="text-xs font-mono text-muted-foreground tabular-nums">
                        ID: {app.id}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <Badge
                        variant={
                          app.protocol === "oidc"
                            ? "info"
                            : app.protocol === "saml"
                              ? "warning"
                              : "secondary"
                        }
                        className="uppercase"
                      >
                        {app.protocol}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-foreground/90 max-w-[260px] truncate">
                      {app.clientId || app.providerId || app.id}
                    </td>
                    <td className="py-3 px-3">
                      <Badge
                        variant={
                          app.entitlementType === "default_entitlement_all"
                            ? "success"
                            : "secondary"
                        }
                      >
                        {app.entitlementType === "default_entitlement_all"
                          ? "All users"
                          : "Assigned only"}
                      </Badge>
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {app.protocol === "oidc" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2.5 text-[13px] text-primary hover:text-primary"
                            onClick={() => onInspect(app)}
                          >
                            <Radio className="h-3.5 w-3.5" />
                            X-Ray
                          </Button>
                        ) : null}
                        {app.protocol !== "other" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2.5 text-[13px]"
                            onClick={() => onEdit(app)}
                            aria-label={`Edit ${app.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={writeLocked}
                          title={
                            writeLocked
                              ? "Unlock Read-only Safe Mode to delete applications"
                              : `Delete ${app.name}`
                          }
                          aria-label={`Delete ${app.name}`}
                          onClick={() => onRequestDelete(app)}
                          className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
    </>
  );
}
