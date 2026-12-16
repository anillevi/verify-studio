"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Edit3, ExternalLink, FlaskConical, Loader2, Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import type { ConnectionTestResult, TenantProfilePublic } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface TenantConnectionsProps {
  tenants: TenantProfilePublic[];
  tenantsLoading: boolean;
  activeTenant: TenantProfilePublic | null;
  demoMode: boolean;
  testingId: string | null;
  testResults: Record<string, ConnectionTestResult>;
  activeResult?: ConnectionTestResult;
  runConnectionTest: (tenantId: string, isDemo?: boolean, label?: string) => void | Promise<void>;
  setDemoMode: (on: boolean) => void;
  setActiveTenantId: (id: string | null) => void;
  openCreateModal: () => void;
  openEditModal: (t: TenantProfilePublic) => void;
  handleDeleteTenant: (id: string) => void | Promise<void>;
}

/** Practice tenant + saved live tenants, with connection tests. */
export function TenantConnections({
  tenants,
  tenantsLoading,
  activeTenant,
  demoMode,
  testingId,
  testResults,
  activeResult,
  runConnectionTest,
  setDemoMode,
  setActiveTenantId,
  openCreateModal,
  openEditModal,
  handleDeleteTenant,
}: TenantConnectionsProps) {
  return (
    <>
    {/* Left (7 cols): Tenant Connection Ledger */}
    <div className="lg:col-span-7 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] flex items-center gap-2">
            Tenant connections
            <ConceptPopover term="client_credentials" />
          </h2>
          <p className="text-[13px] text-muted-foreground mt-0.5">
            Encrypted locally in{" "}
            <code className="font-mono text-foreground">.verify-workbench/tenants.json</code>.
            Prod tenants arm Read-only Safe Mode automatically.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={openCreateModal}>
          <Plus className="h-3.5 w-3.5" />
          Add tenant
        </Button>
      </div>

      <GuidedCallout title="How Verify Studio authenticates">
        Your API Client authenticates over the back-channel using OAuth2{" "}
        <code className="font-mono">client_credentials</code> against{" "}
        <code className="font-mono">/v1.0/endpoint/default/token</code>. Tokens are cached on
        your local server and refreshed 60 seconds before expiry.
      </GuidedCallout>

      <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
        {/* Built-in Demo Tenant Row */}
        <div
          className={cn(
            "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-[3px]",
            demoMode ? "border-l-amber-500 bg-amber-500/5" : "border-l-transparent"
          )}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="font-semibold text-sm text-foreground">
                Demo tenant (built-in mock)
              </span>
              {demoMode ? (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  · Active
                </span>
              ) : null}
            </div>
            <div className="text-xs font-mono text-muted-foreground truncate">
              demo.verify.ibm.com · Pre-loaded apps, attributes &amp; RS256 JWKS
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void runConnectionTest("__demo__", true, "Demo Tenant")}
              disabled={testingId === "__demo__"}
            >
              {testingId === "__demo__" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              Test
            </Button>
            {!demoMode ? (
              <Button size="sm" onClick={() => setDemoMode(true)}>
                Use demo
              </Button>
            ) : null}
          </div>
        </div>

        {activeTenant?.id === "__demo__" && activeResult ? (
          <div className="p-3 bg-surface-sunken">
            <ConnectionResultBanner result={activeResult} />
          </div>
        ) : null}

        {/* Saved Live Tenants */}
        {tenantsLoading ? (
          <div className="p-6 text-center text-[13px] text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading encrypted tenant profiles...
          </div>
        ) : tenants.length === 0 ? (
          <div className="p-6 text-center space-y-2.5">
            <p className="text-[13px] text-muted-foreground">
              No live Verify tenants saved yet. Add a Dev, Stage, or Prod tenant using an API
              Client.
            </p>
            <Button variant="outline" size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Connect live Verify tenant
            </Button>
          </div>
        ) : (
          tenants.map((t) => {
            const isSelected = !demoMode && activeTenant?.id === t.id;
            const result = testResults[t.id];
            return (
              <div
                key={t.id}
                className={cn(
                  "p-4 space-y-3 border-l-[3px]",
                  isSelected
                    ? "border-l-border-selected bg-surface-selected/75"
                    : "border-l-transparent"
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-foreground">{t.label}</span>
                      <span
                        className={cn(
                          "text-xs font-medium",
                          t.environment === "Prod"
                            ? "text-red-600 dark:text-red-400"
                            : t.environment === "Stage"
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-blue-700 dark:text-blue-400"
                        )}
                      >
                        {t.environment}
                      </span>
                      {isSelected ? (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          · Active
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs font-mono text-muted-foreground truncate">
                      {t.tenantUrl.replace(/^https?:\/\//, "")} · {t.clientId}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void runConnectionTest(t.id, false, t.label)}
                      disabled={testingId === t.id}
                    >
                      {testingId === t.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" />
                      )}
                      Test
                    </Button>
                    {!isSelected ? (
                      <Button size="sm" onClick={() => setActiveTenantId(t.id)}>
                        Use
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditModal(t)}
                      aria-label={`Edit ${t.label}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleDeleteTenant(t.id)}
                      aria-label={`Delete ${t.label}`}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {result ? <ConnectionResultBanner result={result} /> : null}
              </div>
            );
          })
        )}
      </div>
    </div>
    </>
  );
}

export function ConnectionResultBanner({ result }: { result: ConnectionTestResult }) {
  if (!result.ok) {
    return (
      <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] space-y-1">
        <div className="flex items-center justify-between gap-2 text-red-700 dark:text-red-300 font-semibold">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4" />
            Connection failed ({result.error?.status ?? "Error"})
          </span>
          <span className="font-mono text-xs tabular-nums">{result.latencyMs} ms</span>
        </div>
        {result.error?.messageId ? (
          <div className="font-mono text-xs text-red-700/90 dark:text-red-300">
            messageId: {result.error.messageId}
          </div>
        ) : null}
        <p className="text-muted-foreground">{result.error?.messageDescription}</p>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 text-[13px] space-y-2">
      <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="h-4 w-4" />
          Connected to IBM Verify
        </span>
        <span className="font-mono text-xs tabular-nums">{result.latencyMs} ms</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground">
        <div className="truncate">
          <span className="text-foreground font-medium">Token:</span>{" "}
          <code className="font-mono">{result.tokenEndpoint}</code>
        </div>
        {result.discoveryEndpoint ? (
          <div className="truncate flex items-center gap-1">
            <span className="text-foreground font-medium">Discovery:</span>{" "}
            <code className="font-mono truncate">{result.discoveryEndpoint}</code>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
          </div>
        ) : null}
      </div>

      {result.scopes.length > 0 ? (
        <div className="text-xs text-muted-foreground">
          <span className="text-foreground font-medium mr-1">Scopes:</span>
          <code className="font-mono">{result.scopes.join(" · ")}</code>
        </div>
      ) : null}
    </div>
  );
}
