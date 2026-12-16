"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/providers/studio-provider";
import { ApiClientsPanel } from "@/components/tenants/api-clients-panel";
import { ApplicationsLedger } from "@/components/tenants/applications-ledger";
import { DeleteAppDialog } from "@/components/tenants/delete-app-dialog";
import { EditAppDialog } from "@/components/tenants/edit-app-dialog";
import { HubIntro } from "@/components/tenants/hub-intro";
import { TenantConnections } from "@/components/tenants/tenant-connections";
import { EMPTY_TENANT_FORM, TenantFormDialog, type TenantFormState } from "@/components/tenants/tenant-form-dialog";
import { ToolDirectory } from "@/components/tenants/tool-directory";
import { studioFetch } from "@/lib/studio-fetch";
import type {
  ConnectionTestResult,
  TenantProfilePublic,
  VerifyApplicationSummary,
} from "@/lib/types";

const EMPTY_FORM = EMPTY_TENANT_FORM;

/**
 * Workbench hub: tenants, applications and API clients. This file owns state
 * and server calls; the sections live in sibling components.
 */
export function TenantManager() {
  const router = useRouter();
  const {
    tenants,
    tenantsLoading,
    refreshTenants,
    activeTenant,
    setActiveTenantId,
    demoMode,
    setDemoMode,
    safeMode,
    experienceMode,
    setActivityDrawerOpen,
    dispatchHandoff,
    recordTenantHealth,
  } = useStudio();

  // Tenant CRUD modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TenantFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Connection test state
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ConnectionTestResult>>({});
  const [modalTestResult, setModalTestResult] = useState<ConnectionTestResult | null>(null);
  const [modalTesting, setModalTesting] = useState(false);

  // Applications ledger + deletion state
  const [apps, setApps] = useState<VerifyApplicationSummary[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState<string | null>(null);
  const [appToDelete, setAppToDelete] = useState<VerifyApplicationSummary | null>(null);
  const [deletingApp, setDeletingApp] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [appToEdit, setAppToEdit] = useState<VerifyApplicationSummary | null>(null);

  const loadApps = async () => {
    if (!activeTenant) {
      setApps([]);
      return;
    }
    setAppsLoading(true);
    setAppsError(null);
    try {
      const qs = demoMode
        ? "demoMode=true"
        : `tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(`/api/verify/applications?${qs}`, {
        cache: "no-store",
        verifyLabel: "GET /v1.0/applications",
        demoMode,
        safeMode,
        tenantLabel: activeTenant.label,
      });
      const data = await res.json();
      if (!res.ok) {
        setAppsError(
          `${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription || "Unable to fetch applications"}`
        );
        setApps([]);
      } else {
        setApps(data.applications ?? []);
      }
    } catch (err) {
      setAppsError(err instanceof Error ? err.message : "Failed to contact local proxy");
    } finally {
      setAppsLoading(false);
    }
  };

  useEffect(() => {
    void loadApps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenant?.id, demoMode]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalTestResult(null);
    setDialogOpen(true);
  };

  const openEditModal = (t: TenantProfilePublic) => {
    setForm({
      id: t.id,
      label: t.label,
      environment: t.environment,
      tenantUrl: t.tenantUrl,
      clientId: t.clientId,
      clientSecret: "",
    });
    setFormError(null);
    setModalTestResult(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const url = form.id ? `/api/tenants/${form.id}` : "/api/tenants";
      const method = form.id ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.messageDescription || "Failed to save tenant profile");
        return;
      }
      await refreshTenants();
      if (data.tenant?.id) {
        setActiveTenantId(data.tenant.id);
      }
      setDialogOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unexpected error saving tenant");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTenant = async (id: string) => {
    const res = await fetch(`/api/tenants/${id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshTenants();
    }
  };

  const handleConfirmDeleteApp = async () => {
    if (!appToDelete || !activeTenant) return;
    setDeletingApp(true);
    setDeleteError(null);
    try {
      const qs = demoMode
        ? "demoMode=true"
        : `tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(
        `/api/verify/applications/${encodeURIComponent(appToDelete.id)}?${qs}`,
        {
          method: "DELETE",
          verifyLabel: `DELETE /v1.0/applications/${appToDelete.id}`,
          mutatesTenant: true,
          demoMode,
          safeMode,
          tenantLabel: activeTenant.label,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(
          `${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription || "Failed to delete application"}`
        );
        return;
      }
      setApps((prev) => prev.filter((a) => a.id !== appToDelete.id));
      setAppToDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Network error deleting application");
    } finally {
      setDeletingApp(false);
    }
  };

  const runConnectionTest = async (tenantId: string, isDemo = false, label = "Tenant") => {
    setTestingId(tenantId);
    try {
      const res = await studioFetch("/api/verify/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, demoMode: isDemo }),
        verifyLabel: "POST /v1.0/endpoint/default/token + Discovery",
        demoMode: isDemo,
        safeMode,
        tenantLabel: label,
      });
      const data = (await res.json()) as ConnectionTestResult;
      setTestResults((prev) => ({ ...prev, [tenantId]: data }));
      recordTenantHealth({
        tenantId,
        ok: data.ok,
        latencyMs: data.latencyMs,
        scopes: data.scopes,
        checkedAt: new Date().toISOString(),
        discoveryEndpoint: data.discoveryEndpoint,
      });
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [tenantId]: {
          ok: false,
          latencyMs: 0,
          tokenEndpoint: "",
          scopes: [],
          error: {
            status: 500,
            messageId: "CLIENT_ERROR",
            messageDescription: err instanceof Error ? err.message : "Test request failed",
          },
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const runModalTest = async () => {
    setModalTesting(true);
    setModalTestResult(null);
    try {
      const res = await studioFetch("/api/verify/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: form.id,
          tenantUrl: form.tenantUrl,
          clientId: form.clientId,
          clientSecret: form.clientSecret || undefined,
        }),
        verifyLabel: "POST /v1.0/endpoint/default/token + Discovery",
        demoMode: false,
        safeMode,
        tenantLabel: form.label || form.tenantUrl,
      });
      const data = (await res.json()) as ConnectionTestResult;
      setModalTestResult(data);
    } catch (err) {
      setModalTestResult({
        ok: false,
        latencyMs: 0,
        tokenEndpoint: "",
        scopes: [],
        error: {
          status: 500,
          messageId: "NETWORK_ERROR",
          messageDescription: err instanceof Error ? err.message : "Connection test failed",
        },
      });
    } finally {
      setModalTesting(false);
    }
  };

  const handleInspectAppInXRay = (app: VerifyApplicationSummary) => {
    dispatchHandoff({
      kind: "app-to-xray",
      appName: app.name,
      clientId: app.clientId,
      protocol: app.protocol === "saml" ? "saml" : "oidc",
      scopes: ["openid", "profile", "email"],
      fromModule: "workbench-hub",
    });
    router.push("/xray");
  };

  const activeResult = activeTenant ? testResults[activeTenant.id] : undefined;
  const writeLocked = !demoMode && safeMode;

  return (
    <div className="space-y-10">
      <HubIntro guided={experienceMode === "guided"} onOpenActivityLog={() => setActivityDrawerOpen(true)} />

      <ApplicationsLedger
        activeTenant={activeTenant}
        demoMode={demoMode}
        apps={apps}
        appsLoading={appsLoading}
        appsError={appsError}
        writeLocked={writeLocked}
        loadApps={loadApps}
        onInspect={handleInspectAppInXRay}
        onEdit={setAppToEdit}
        onRequestDelete={(app) => {
          setDeleteError(null);
          setAppToDelete(app);
        }}
      />

      <ApiClientsPanel />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <TenantConnections
          tenants={tenants}
          tenantsLoading={tenantsLoading}
          activeTenant={activeTenant}
          demoMode={demoMode}
          testingId={testingId}
          testResults={testResults}
          activeResult={activeResult}
          runConnectionTest={runConnectionTest}
          setDemoMode={setDemoMode}
          setActiveTenantId={setActiveTenantId}
          openCreateModal={openCreateModal}
          openEditModal={openEditModal}
          handleDeleteTenant={handleDeleteTenant}
        />
        <ToolDirectory />
      </section>

      <EditAppDialog app={appToEdit} onClose={() => setAppToEdit(null)} onSaved={() => void loadApps()} />

      <DeleteAppDialog
        appToDelete={appToDelete}
        setAppToDelete={setAppToDelete}
        deletingApp={deletingApp}
        deleteError={deleteError}
        setDeleteError={setDeleteError}
        activeTenant={activeTenant}
        handleConfirmDeleteApp={handleConfirmDeleteApp}
      />

      <TenantFormDialog
        dialogOpen={dialogOpen}
        setDialogOpen={setDialogOpen}
        form={form}
        setForm={setForm}
        handleSave={handleSave}
        saving={saving}
        formError={formError}
        modalTestResult={modalTestResult}
        modalTesting={modalTesting}
        runModalTest={runModalTest}
      />
    </div>
  );
}
