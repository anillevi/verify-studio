"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Loader2, RefreshCw, Save } from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LeastPrivilegeBuilder, type NewApiClientRequest } from "@/components/tenants/least-privilege-builder";
import { PermissionGapChecker } from "@/components/tenants/permission-gap-checker";
import { allKnownEntitlementIds, describeEntitlement } from "@/lib/verify-api/entitlements";
import { studioFetch } from "@/lib/studio-fetch";
import type { ApiClientSummary } from "@/app/api/verify/apiclients/route";

/** API clients on the active tenant: inventory, permission gaps, least-privilege builder. */
export function ApiClientsPanel() {
  const { activeTenant, demoMode, safeMode } = useStudio();
  const [clients, setClients] = useState<ApiClientSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ name: string; secret?: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string; ips: string } | null>(null);
  const writeLocked = !demoMode && safeMode;
  const tenantQs = demoMode || !activeTenant ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant.id)}`;
  const tenantBody = demoMode || !activeTenant ? { demoMode: true } : { tenantId: activeTenant.id };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await studioFetch(`/api/verify/apiclients?${tenantQs}`, {
        cache: "no-store",
        verifyLabel: "GET /v1.0/apiclients",
        demoMode,
        safeMode,
        tenantLabel: activeTenant?.label,
      });
      const data = await res.json();
      if (!res.ok) {
        setClients([]);
        setError(
          res.status === 403
            ? "403: this tenant's API client can't list API clients. It needs readAPIClients (or manageAPIClients)."
            : `${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Failed to load API clients"}`
        );
      } else setClients(data.apiClients ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to contact local proxy");
    } finally {
      setLoading(false);
    }
  }, [tenantQs, demoMode, safeMode, activeTenant?.label]);

  useEffect(() => {
    void load();
  }, [load]);

  const write = async (payload: Record<string, unknown>, label: string) => {
    const res = await studioFetch("/api/verify/apiclients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...tenantBody, ...payload }),
      verifyLabel: label,
      mutatesTenant: true,
      demoMode,
      safeMode,
      tenantLabel: activeTenant?.label,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Request failed"}`);
    return data as { clientSecret?: string };
  };

  const handleCreate = async (req: NewApiClientRequest) => {
    setCreating(true);
    setError(null);
    try {
      const data = await write({ ...req }, "POST /v1.0/apiclients");
      setCreated({ name: req.clientName, secret: data.clientSecret });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  };

  const saveEntitlements = async (c: ApiClientSummary, text: string, ipText: string) => {
    setError(null);
    const entitlements = [...new Set(text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];
    // Documented: ipFilterOp "allow" | "deny" | null (null = filter off). An allow list is the safe choice.
    const ipFilters = [...new Set(ipText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];
    try {
      await write(
        {
          clientId: c.id,
          clientName: c.clientName,
          description: c.description,
          enabled: c.enabled,
          entitlements,
          ipFilterOp: ipFilters.length ? (c.ipFilterOp === "deny" && ipFilters.join() === c.ipFilters.join() ? "deny" : "allow") : null,
          ipFilters,
        },
        `PUT /v1.0/apiclients/${c.id}`
      );
      setEditing(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="space-y-3" data-testid="api-clients-panel">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em]">API clients &amp; permissions</h2>
          <p className="text-[13px] text-muted-foreground mt-0.5">
            Machine identities that call the Verify API. Each holds <em>entitlements</em>; a call without the right one
            fails with 403.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
          Refresh
        </Button>
      </div>

      {error ? (
        <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300 flex items-start gap-2" data-testid="api-clients-error">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      ) : null}
      {created ? (
        <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 text-[13px] space-y-1" data-testid="api-client-created">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> Created {created.name}
          </div>
          {created.secret ? (
            <p className="text-xs">
              Client secret (shown once, copy it now): <code className="font-mono break-all">{created.secret}</code>
            </p>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <Tabs defaultValue="inventory" className="rounded-lg border border-border bg-card p-4">
        <TabsList>
          <TabsTrigger value="inventory">Inventory ({clients.length})</TabsTrigger>
          <TabsTrigger value="gaps" data-testid="tab-gaps">Why 403?</TabsTrigger>
          <TabsTrigger value="builder" data-testid="tab-builder">Least-privilege builder</TabsTrigger>
        </TabsList>

        <TabsContent value="inventory" className="pt-3">
          {loading ? (
            <div className="py-6 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading API clients…
            </div>
          ) : (
            <ul className="divide-y divide-border text-[13px]">
              {clients.map((c) => (
                <li key={c.id} className="py-2.5 space-y-1.5" data-api-client={c.clientName}>
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-primary" />
                    <span className="font-medium">{c.clientName}</span>
                    {!c.enabled ? <Badge variant="secondary">Disabled</Badge> : null}
                    <Badge variant={c.ipFilters.length ? "success" : "warning"}>
                      {c.ipFilters.length ? `IP ${c.ipFilterOp ?? "allow"}: ${c.ipFilters.length}` : "No IP filter"}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto h-7"
                      disabled={writeLocked}
                      title={writeLocked ? "Unlock Read-only Safe Mode to edit" : "Edit entitlements and IP allow list"}
                      onClick={() => setEditing({ id: c.id, text: c.entitlements.join(", "), ips: c.ipFilters.join(", ") })}
                      aria-label={`Edit entitlements of ${c.clientName}`}
                    >
                      Edit entitlements
                    </Button>
                  </div>
                  {editing?.id === c.id ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        list="known-entitlements"
                        className="flex-1 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs"
                        value={editing.text}
                        onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                        aria-label="Entitlements (comma separated)"
                        data-testid="edit-entitlements-input"
                      />
                      <input
                        className="w-48 rounded-md border border-border bg-background px-2 py-1 font-mono text-xs"
                        value={editing.ips}
                        placeholder="IP allow list, e.g. 10.20.0.0/16"
                        onChange={(e) => setEditing({ ...editing, ips: e.target.value })}
                        aria-label="IP allow list (comma separated; empty turns the filter off)"
                        data-testid="edit-ip-allow-input"
                      />
                      <Button size="sm" onClick={() => void saveEntitlements(c, editing.text, editing.ips)} data-testid="edit-entitlements-save">
                        <Save className="h-3.5 w-3.5" /> Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {c.entitlements.map((e) => {
                        const info = describeEntitlement(e);
                        return (
                          <code
                            key={e}
                            title={info.label}
                            className={
                              "rounded px-1.5 py-0.5 text-[11px] font-mono " +
                              (info.highRisk ? "bg-red-500/10 text-red-700 dark:text-red-300" : info.access === "read" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-secondary")
                            }
                          >
                            {e}
                          </code>
                        );
                      })}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <datalist id="known-entitlements">
            {allKnownEntitlementIds().map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </TabsContent>

        <TabsContent value="gaps" className="pt-3">
          <PermissionGapChecker clients={clients} />
        </TabsContent>

        <TabsContent value="builder" className="pt-3">
          <LeastPrivilegeBuilder onCreate={(r) => void handleCreate(r)} creating={creating} writeLocked={writeLocked} />
        </TabsContent>
      </Tabs>
    </section>
  );
}
