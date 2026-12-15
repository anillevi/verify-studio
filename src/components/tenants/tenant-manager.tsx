"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileSearch,
  FlaskConical,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Trash2,
  Wand2,
  Zap,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { ModuleIcon } from "@/components/shell/module-icon";
import {
  getActiveModules,
  getVerifyAdminUrl,
  type ModuleCategory,
} from "@/lib/modules";
import { studioFetch } from "@/lib/studio-fetch";
import type {
  ConnectionTestResult,
  EnvironmentTag,
  TenantProfilePublic,
  VerifyApplicationSummary,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface TenantFormState {
  id?: string;
  label: string;
  environment: EnvironmentTag;
  tenantUrl: string;
  clientId: string;
  clientSecret: string;
}

const EMPTY_FORM: TenantFormState = {
  label: "",
  environment: "Dev",
  tenantUrl: "https://mytenant.verify.ibm.com",
  clientId: "",
  clientSecret: "",
};

const EXTENSION_FILTERS: Array<{ id: "all" | ModuleCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "config-governance", label: "Config" },
  { id: "directory-ops", label: "Ops" },
  { id: "experience-logic", label: "Logic" },
  { id: "auth-protocols", label: "Auth" },
];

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

  // Planned extensions index filter
  const [categoryFilter, setCategoryFilter] = useState<"all" | ModuleCategory>("all");

  const activeModules = getActiveModules();
  const visibleModules =
    categoryFilter === "all"
      ? activeModules
      : activeModules.filter((m) => m.category === categoryFilter);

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
      {/* ZONE 1: Borderless Architectural Workspace Masthead */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border">
        <div className="space-y-1.5">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Verify Studio Workbench
          </h1>
          <p className="text-sm text-muted-foreground max-w-[62ch] leading-relaxed">
            Local-first engineering tools for IBM Security Verify (SaaS). Provision applications,
            inspect tokens, and manage tenants without leaving your keyboard.
          </p>
        </div>

        <Button size="default" asChild className="self-start sm:self-auto shrink-0">
          <Link href="/wizard">
            <Wand2 className="h-4 w-4" />
            New OIDC / SAML app
          </Link>
        </Button>
      </section>

      {/* Guided Mode: Role-Based Learning Tracks */}
      {experienceMode === "guided" ? (
        <section className="rounded-lg border border-indigo-500/35 bg-guided-bg p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">
                Guided learning tracks — pick your role
              </h2>
              <p className="text-xs text-guided-text">
                Follow a connected path across Verify Studio modules, or press{" "}
                <kbd className="font-mono rounded border border-border bg-card px-1 py-0.5 text-[11px] text-foreground">
                  ⌘/
                </kbd>{" "}
                on any page for its tailored field guide.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                role: "App Developer",
                summary: "Provision secure OIDC/SAML apps, trace live PKCE & JWKS, and test OAuth 2.1.",
                steps: [
                  { label: "App Wizard", href: "/wizard" },
                  { label: "Token X-Ray", href: "/xray" },
                  { label: "OAuth 2.1 & Passkey", href: "/passkey" },
                ],
              },
              {
                role: "IAM Security Engineer",
                summary: "Audit NHI blast radius, catch Dev -> Prod drift, and lint Verify Flows.",
                steps: [
                  { label: "Posture Auditor", href: "/posture" },
                  { label: "Verify Sync", href: "/sync" },
                  { label: "Flow Linter", href: "/flows" },
                ],
              },
              {
                role: "Support & Ops",
                summary: "Stitch customer HARs with audit events, inspect User 360°, and rescue MFA.",
                steps: [
                  { label: "HAR Autopsy", href: "/har" },
                  { label: "Directory Console", href: "/directory" },
                  { label: "MFA Rescue", href: "/mfa-rescue" },
                ],
              },
            ].map((track) => (
              <div
                key={track.role}
                className="rounded-md border border-border bg-card/90 p-3.5 space-y-2.5"
              >
                <div className="space-y-0.5">
                  <div className="text-[13px] font-semibold text-foreground">{track.role}</div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{track.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {track.steps.map((s, idx) => (
                    <React.Fragment key={s.href}>
                      <Link
                        href={s.href}
                        className="rounded border border-border-selected/50 bg-surface-selected px-2 py-0.5 font-medium text-foreground hover:border-primary transition-colors duration-150"
                      >
                        {idx + 1}. {s.label}
                      </Link>
                      {idx < track.steps.length - 1 ? (
                        <span className="text-muted-foreground">→</span>
                      ) : null}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* ZONE 2: Two Visually Distinct Tool Stages */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Stage (7 cols): Elevated Architectural Cobalt Launchpad */}
        <div className="lg:col-span-7 rounded-lg border border-border border-l-[3px] border-l-primary bg-card p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  OIDC &amp; SAML App Onboarding Wizard
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-[54ch]">
                  Skip multi-tab admin forms. Start from a stack preset, map Cloud Directory
                  attributes, preview live JSON and cURL, and generate starter code in one flow.
                </p>
              </div>
              <Wand2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            </div>

            {/* Distinct visual schematic: 4-step pipeline strip */}
            <div className="grid grid-cols-4 gap-2 pt-2">
              {["1. Preset", "2. Sign-on", "3. Claims", "4. Starter kit"].map((stepLabel, idx) => (
                <div
                  key={stepLabel}
                  className={cn(
                    "rounded px-2.5 py-2 text-[13px] font-medium border",
                    idx === 0
                      ? "border-border-selected bg-surface-selected text-foreground"
                      : "border-border bg-surface-sunken text-muted-foreground"
                  )}
                >
                  {stepLabel}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-border text-[13px]">
            <Link
              href="/wizard"
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              Launch onboarding wizard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="text-muted-foreground">
              Requires <code className="font-mono text-foreground">Manage applications</code>
            </span>
          </div>
        </div>

        {/* Right Stage (5 cols): Recessed Obsidian Cryptographic Instrument Bench */}
        <div className="lg:col-span-5 rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-white">
                  Token X-Ray Debugger
                </h2>
                <p className="text-sm text-[#a6b6d4] leading-relaxed">
                  Run live OIDC PKCE flows, verify JWT signatures against live JWKS, and decode
                  SAML 2.0 assertions with Verify diagnostics.
                </p>
              </div>
              <Radio className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            </div>

            {/* Bespoke JWT segment telemetry bar */}
            <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-2">
              <div className="flex items-center justify-between text-[#8ea0c2]">
                <span>eyJhbGciOiJSUzI1NiIsImtpZCI6…</span>
                <span className="text-emerald-400">RS256</span>
              </div>
              <div className="grid grid-cols-12 gap-1 h-1.5">
                <div className="col-span-3 rounded-full bg-blue-400" />
                <div className="col-span-6 rounded-full bg-emerald-400" />
                <div className="col-span-3 rounded-full bg-amber-400" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#8ea0c2]">
                <span className="text-blue-300">Header</span>
                <span className="text-emerald-300">Claims &amp; scopes</span>
                <span className="text-amber-300">JWKS signature</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#1e2a42] text-[13px]">
            <Link
              href="/xray"
              className="inline-flex items-center gap-1.5 font-semibold text-blue-400 hover:text-blue-300 hover:underline"
            >
              Open Token X-Ray
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => setActivityDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 text-[#9fb0cc] hover:text-white cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              API log (⌘J)
            </button>
          </div>
        </div>

        {/* Full-Width Compact Forensic Utility Strip: HAR Auth Autopsy */}
        <div className="lg:col-span-12 rounded-lg border border-border bg-surface-sunken px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <FileSearch className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-[15px] font-semibold text-foreground">
                Verify HAR Autopsy &amp; Scenario Replayer
              </h2>
              <p className="text-[13px] text-muted-foreground leading-relaxed">
                Drop any customer <code className="font-mono text-foreground">.har</code> file
                locally to inspect all Verify SaaS API domains (SSO, MFA, SCIM, Apps, Flows,
                Branding), collapse polling loops, extract correlation IDs, and export sanitized
                triage briefs.
              </p>
            </div>
          </div>
          <Link
            href="/har"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline shrink-0"
          >
            Open HAR Autopsy
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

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
                              onClick={() => handleInspectAppInXRay(app)}
                            >
                              <Radio className="h-3.5 w-3.5" />
                              X-Ray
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
                            onClick={() => {
                              setDeleteError(null);
                              setAppToDelete(app);
                            }}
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

      {/* ZONE 4: Asymmetric Lower Split — Tenant Connections (7 cols) + Planned Extensions Index (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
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

        {/* Right (5 cols): Recessed Active Workbench Tool Directory */}
        <div className="lg:col-span-5 rounded-lg border border-border bg-surface-sunken p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
              Workbench tool directory ({activeModules.length})
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              All {activeModules.length} IBM Security Verify SaaS modules wired into Safe Mode
              guardrails and the <code className="font-mono text-foreground">Cmd+K</code> bus.
            </p>
          </div>

          {/* Connected Segmented Category Filter */}
          <div
            role="tablist"
            aria-label="Filter workbench tools"
            className="grid grid-cols-5 rounded-md border border-border bg-background p-0.5 text-xs"
          >
            {EXTENSION_FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={categoryFilter === f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={cn(
                  "py-1.5 rounded-sm font-medium transition-colors duration-150 cursor-pointer truncate px-1",
                  categoryFilter === f.id
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Flat Typographic Index Rows */}
          <div className="divide-y divide-border border-t border-border max-h-[380px] overflow-y-auto">
            {visibleModules.map((mod) => (
              <Link
                key={mod.id}
                href={mod.href}
                className="w-full py-2.5 flex items-start justify-between gap-3 text-left hover:bg-card/60 px-2 -mx-2 rounded transition-colors duration-150"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <ModuleIcon
                    name={mod.iconName}
                    className="h-4 w-4 text-primary shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[13px] font-semibold text-foreground truncate">
                      {mod.shortName}
                    </div>
                    <div className="text-xs text-muted-foreground line-clamp-1">
                      {mod.tagline}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono text-muted-foreground shrink-0 pt-0.5">
                  {mod.href}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Delete Application Confirmation Dialog (Cancel focused by default) */}
      <Dialog
        open={Boolean(appToDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingApp) {
            setAppToDelete(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete application?</DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed pt-1">
              This will permanently call{" "}
              <code className="font-mono text-foreground">
                DELETE /v1.0/applications/{appToDelete?.id}
              </code>{" "}
              on <strong className="text-foreground">{activeTenant?.label}</strong>.
            </DialogDescription>
          </DialogHeader>

          {appToDelete ? (
            <div className="rounded-md border border-border bg-surface-sunken p-3 text-[13px] space-y-1">
              <div className="font-semibold text-foreground">{appToDelete.name}</div>
              <div className="text-xs font-mono text-muted-foreground break-all">
                App ID: {appToDelete.id}
              </div>
              {appToDelete.clientId ? (
                <div className="text-xs font-mono text-muted-foreground break-all">
                  Client ID: {appToDelete.clientId}
                </div>
              ) : null}
            </div>
          ) : null}

          {deleteError ? (
            <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{deleteError}</span>
            </div>
          ) : null}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={deletingApp}
              onClick={() => setAppToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingApp}
              onClick={() => void handleConfirmDeleteApp()}
            >
              {deletingApp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete application
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Tenant Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit Verify tenant" : "Connect IBM Verify tenant"}</DialogTitle>
            <DialogDescription className="text-[13px]">
              Create an API Client in IBM Security Verify Admin Console (Security → API Access) with{" "}
              <code className="font-mono">Manage applications</code> and{" "}
              <code className="font-mono">Read attributes</code>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="tenant-label">Label</Label>
                <Input
                  id="tenant-label"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="e.g., Acme Dev Tenant"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tenant-env">Environment</Label>
                <Select
                  value={form.environment}
                  onValueChange={(val) =>
                    setForm({ ...form, environment: val as EnvironmentTag })
                  }
                >
                  <SelectTrigger id="tenant-env">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Dev">Dev</SelectItem>
                    <SelectItem value="Stage">Stage</SelectItem>
                    <SelectItem value="Prod">Prod</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tenant-url">Tenant base URL</Label>
              <Input
                id="tenant-url"
                value={form.tenantUrl}
                onChange={(e) => setForm({ ...form, tenantUrl: e.target.value })}
                placeholder="https://mytenant.verify.ibm.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tenant-client-id">API client ID</Label>
              <Input
                id="tenant-client-id"
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="font-mono text-[13px]"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tenant-client-secret">
                API client secret {form.id ? "(leave blank to keep existing)" : ""}
              </Label>
              <Input
                id="tenant-client-secret"
                type="password"
                value={form.clientSecret}
                onChange={(e) => setForm({ ...form, clientSecret: e.target.value })}
                placeholder={form.id ? "••••••••••••" : "Enter API Client Secret"}
                className="font-mono text-[13px]"
                required={!form.id}
              />
            </div>

            {formError ? (
              <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {formError}
              </div>
            ) : null}

            {modalTestResult ? <ConnectionResultBanner result={modalTestResult} /> : null}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void runModalTest()}
                disabled={modalTesting}
              >
                {modalTesting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Zap className="h-3.5 w-3.5" />
                )}
                Test connection
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {form.id ? "Save changes" : "Encrypt & save tenant"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ConnectionResultBanner({ result }: { result: ConnectionTestResult }) {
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
          Connected to IBM Security Verify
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
