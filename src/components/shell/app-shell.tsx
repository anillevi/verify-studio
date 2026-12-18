"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FlaskConical,
  GraduationCap,
  Home,
  Layers,
  Lock,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Shield,
  Sun,
  Unlock,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProtocolReferenceDrawer } from "@/components/learning/protocol-reference-drawer";
import { CommandPalette } from "@/components/shell/command-palette";
import { ApiActivityDrawer } from "@/components/shell/api-activity-drawer";
import { ModuleBlueprintDialog } from "@/components/shell/module-blueprint-dialog";
import { SafeModeUnlockDialog } from "@/components/shell/safe-mode-unlock-dialog";
import { ModuleIcon } from "@/components/shell/module-icon";
import {
  getActiveModules,
  getPlannedModules,
  getVerifyAdminUrl,
} from "@/lib/modules";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    tenants,
    activeTenant,
    setActiveTenantId,
    demoMode,
    setDemoMode,
    safeMode,
    setSafeMode,
    safeModeUnlock,
    experienceMode,
    setExperienceMode,
    theme,
    toggleTheme,
    referenceDrawerOpen,
    setReferenceDrawerOpen,
    setCommandPaletteOpen,
    activityDrawerOpen,
    setActivityDrawerOpen,
    apiActivity,
    setPreviewModule,
  } = useStudio();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [plannedExpanded, setPlannedExpanded] = useState(false);

  const activeModules = getActiveModules();
  const plannedModules = getPlannedModules();
  const isLiveProd = !demoMode && activeTenant?.environment === "Prod";

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Crisp Single-Row Top Bar with stronger wordmark presence */}
      <header className="sticky top-0 z-30 h-13 border-b border-border bg-surface-sunken/95 backdrop-blur-md px-3 sm:px-4 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="h-7 w-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
              <Shield className="h-4 w-4" />
            </div>
            <span className="hidden lg:inline text-[15px] font-bold tracking-[-0.025em] text-foreground">
              Verify Studio
            </span>
          </Link>

          <div className="h-4 w-[1px] bg-border-strong hidden sm:block" />

          {/* Active Tenant Switcher */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1 max-w-[260px]">
            <Select
              value={demoMode ? "__demo__" : activeTenant?.id ?? "__none__"}
              onValueChange={(val) => {
                if (val === "__demo__") {
                  setDemoMode(true);
                } else if (val !== "__none__") {
                  setActiveTenantId(val);
                }
              }}
            >
              <SelectTrigger aria-label="Active tenant" className="h-8 w-full min-w-[125px] max-w-[225px] text-[13px] bg-card border-border-strong">
                <SelectValue placeholder="Select Verify tenant..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__demo__">
                  <span className="flex items-center gap-1.5">
                    <FlaskConical className="h-3.5 w-3.5 text-amber-500" />
                    Demo tenant (demo.verify.ibm.com)
                  </span>
                </SelectItem>
                {tenants.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    <span className="flex items-center gap-1.5">
                      <span className="font-medium">{t.label}</span>
                      <span className="text-muted-foreground">({t.environment})</span>
                    </span>
                  </SelectItem>
                ))}
                {tenants.length === 0 ? (
                  <SelectItem value="__none__" disabled>
                    No live tenants saved yet
                  </SelectItem>
                ) : null}
              </SelectContent>
            </Select>

            {activeTenant && !demoMode ? (
              <a
                href={getVerifyAdminUrl(activeTenant.tenantUrl)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open IBM Verify Admin Console (${activeTenant.tenantUrl}/ui/admin)`}
                aria-label="Open IBM Verify Admin Console in new tab"
                className="hidden sm:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-strong bg-card text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors duration-150"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </div>

          {/* Cmd+K Search Trigger */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Command Palette (Cmd+K)"
            className="hidden md:inline-flex h-8 items-center justify-between gap-3 rounded-md border border-border-strong bg-card hover:bg-secondary px-3 text-[13px] text-muted-foreground transition-colors duration-150 cursor-pointer min-w-[175px] lg:min-w-[215px]"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Search tools...</span>
            </span>
            <kbd className="rounded bg-surface-sunken border border-border px-1.5 py-0.2 font-mono text-[11px] text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open Command Palette"
          >
            <Search className="h-4 w-4" />
          </Button>

          {/* Read-Only Safe Mode Guardrail */}
          {!demoMode ? (
            <button
              type="button"
              onClick={() => setSafeMode(!safeMode)}
              title={
                safeMode
                  ? "Read-Only Safe Mode armed. Mutating API calls are blocked. Click to unlock."
                  : safeModeUnlock?.persistent
                    ? "Writes unlocked on the server until you lock them again (survives restarts). Click to re-arm Read-Only Safe Mode."
                    : "Writes unlocked on the server (time-boxed). Click to re-arm Read-Only Safe Mode."
              }
              className={cn(
                "h-8 px-2.5 rounded-md border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer",
                safeMode
                  ? isLiveProd
                    ? "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300"
                    : "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-border-strong bg-card text-foreground hover:bg-secondary"
              )}
            >
              {safeMode ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline" data-testid="safe-mode-label">
                {safeMode
                  ? "Read-only"
                  : safeModeUnlock?.persistent
                    ? "Write OK · until locked"
                    : `Write OK${safeModeUnlock?.expiresAt ? ` · until ${new Date(safeModeUnlock.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}`}
              </span>
            </button>
          ) : null}

          {/* Demo Mode Toggle */}
          <button
            type="button"
            onClick={() => setDemoMode(!demoMode)}
            title="Toggle built-in Demo Mode (demo.verify.ibm.com)"
            className={cn(
              "h-8 px-2.5 rounded-md border text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer",
              demoMode
                ? "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                : "border-border-strong bg-card text-muted-foreground hover:text-foreground hover:bg-secondary"
            )}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Demo</span>
          </button>

          {/* Standard vs Guided Segmented Control (hidden on narrow mobile; available via Cmd+K) */}
          <div
            role="group"
            aria-label="Experience mode"
            className="hidden sm:inline-flex items-center rounded-md border border-border-strong bg-background p-0.5 h-8"
          >
            <button
              type="button"
              onClick={() => setExperienceMode("standard")}
              className={cn(
                "px-2.5 h-full rounded-sm text-[13px] font-medium transition-colors duration-150 cursor-pointer",
                experienceMode === "standard"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => setExperienceMode("guided")}
              className={cn(
                "px-2.5 h-full rounded-sm text-[13px] font-medium inline-flex items-center gap-1 transition-colors duration-150 cursor-pointer",
                experienceMode === "guided"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Guided</span>
            </button>
          </div>

          {/* API Activity Inspector (Cmd+J) */}
          <Button
            variant={activityDrawerOpen ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setActivityDrawerOpen(!activityDrawerOpen)}
            className="hidden sm:inline-flex h-8 px-2 text-[13px] gap-1 tabular-nums"
            title="Toggle Verify API Activity Log (Cmd+J)"
            aria-label={`Toggle Verify API Activity Log${apiActivity.length > 0 ? ` ${apiActivity.length}` : ""}`}
          >
            <Activity className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
            {apiActivity.length > 0 ? <span>{apiActivity.length}</span> : null}
          </Button>

          {/* Protocol Reference Drawer (Cmd+/) */}
          <Button
            variant={referenceDrawerOpen ? "secondary" : "ghost"}
            size="icon"
            className="hidden sm:inline-flex"
            onClick={() => setReferenceDrawerOpen(!referenceDrawerOpen)}
            title="Open Module Guide & Reference (Cmd+/)"
            aria-label="Open Module Guide and Reference"
          >
            <BookOpen className="h-4 w-4" />
          </Button>

          {/* Theme Toggle */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {/* Safe Mode Status Strip */}
      {!demoMode && safeMode ? (
        <div className="border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-[13px] flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Read-only Safe Mode</strong> is active on{" "}
              <code className="font-mono">{activeTenant?.label}</code>. Read requests work normally;
              all write and delete calls are blocked on the server until you unlock with a reason.
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSafeMode(false)}
            className="text-[13px] font-medium underline text-foreground hover:text-primary cursor-pointer shrink-0"
          >
            Unlock writes
          </button>
        </div>
      ) : null}

      <div className="flex flex-1 min-h-0">
        {/* Recessed Left Navigation Rail */}
        <aside
          className={cn(
            "shrink-0 border-r border-border bg-surface-sunken hidden md:flex flex-col justify-between transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            sidebarCollapsed ? "w-16 p-2" : "w-60 p-3"
          )}
        >
          <div className="space-y-5 overflow-y-auto">
            {/* Primary Navigation */}
            <nav aria-label="Primary navigation" className="space-y-1">
              <div
                className={cn(
                  "flex items-center pb-1.5",
                  sidebarCollapsed ? "justify-center" : "justify-between px-2.5"
                )}
              >
                {!sidebarCollapsed ? (
                  <span className="text-[13px] font-semibold text-muted-foreground">
                    Workspace
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((v) => !v)}
                  title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-secondary transition-colors duration-150 cursor-pointer"
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen className="h-4 w-4" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                </button>
              </div>

              <Link
                href="/"
                title="Workbench hub"
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors duration-150",
                  sidebarCollapsed && "justify-center px-0",
                  pathname === "/"
                    ? "bg-card text-foreground shadow-xs border-l-2 border-l-primary"
                    : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                )}
              >
                <Home className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed ? <span className="truncate">Workbench hub</span> : null}
              </Link>

              <Link
                href="/learn"
                title="Learn IBM Verify"
                data-testid="nav-learn"
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors duration-150",
                  sidebarCollapsed && "justify-center px-0",
                  pathname === "/learn"
                    ? "bg-card text-foreground shadow-xs border-l-2 border-l-primary"
                    : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                )}
              >
                <GraduationCap className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed ? <span className="truncate">Learn</span> : null}
              </Link>

              {activeModules.map((mod) => {
                const active =
                  pathname === mod.href || pathname.startsWith(`${mod.href}/`);
                return (
                  <Link
                    key={mod.id}
                    href={mod.href}
                    title={mod.name}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors duration-150",
                      sidebarCollapsed && "justify-center px-0",
                      active
                        ? "bg-card text-foreground shadow-xs border-l-2 border-l-primary"
                        : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                    )}
                  >
                    <ModuleIcon name={mod.iconName} className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed ? <span className="truncate">{mod.shortName}</span> : null}
                  </Link>
                );
              })}
            </nav>

            {/* Collapsible Planned Tool Index */}
            {!sidebarCollapsed && plannedModules.length > 0 ? (
              <div className="space-y-1 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setPlannedExpanded((v) => !v)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5" />
                    Planned tools ({plannedModules.length})
                  </span>
                  {plannedExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>

                {plannedExpanded ? (
                  <div className="space-y-0.5 pl-1">
                    {plannedModules.map((mod) => (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => setPreviewModule(mod)}
                        className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors duration-150 cursor-pointer text-left"
                      >
                        <ModuleIcon name={mod.iconName} className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{mod.shortName}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Clean Borderless Target Footer */}
          {!sidebarCollapsed ? (
            <div className="pt-3 border-t border-border space-y-1 mt-4 px-2">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-foreground truncate">
                  {activeTenant ? activeTenant.label : "No tenant"}
                </span>
                <span
                  className={cn(
                    "h-2 w-2 rounded-full shrink-0",
                    demoMode
                      ? "bg-amber-500"
                      : activeTenant
                        ? "bg-emerald-500"
                        : "bg-muted-foreground/40"
                  )}
                />
              </div>
              <div className="text-xs font-mono text-muted-foreground truncate">
                {activeTenant
                  ? activeTenant.tenantUrl.replace(/^https?:\/\//, "")
                  : "Add a tenant to begin"}
              </div>
              <div className="text-xs text-muted-foreground">
                {demoMode
                  ? "Simulated environment"
                  : `${activeTenant?.environment ?? "Dev"} · ${safeMode ? "Read-only" : "Write enabled"}`}
              </div>
            </div>
          ) : (
            <div className="flex justify-center pt-2">
              <span
                title={activeTenant ? `Active: ${activeTenant.label}` : "No tenant selected"}
                className={cn(
                  "h-2.5 w-2.5 rounded-full",
                  demoMode
                    ? "bg-amber-500"
                    : activeTenant
                      ? "bg-emerald-500"
                      : "bg-muted-foreground/40"
                )}
              />
            </div>
          )}
        </aside>

        {/* Mobile Bottom Nav */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-surface-sunken/95 backdrop-blur-md flex items-center gap-1 overflow-x-auto py-1.5 px-2">
          <Link
            href="/"
            className={cn(
              "shrink-0 flex flex-col items-center gap-0.5 px-3 py-1 rounded-md text-xs font-medium",
              pathname === "/" ? "text-primary bg-card" : "text-muted-foreground"
            )}
          >
            <Home className="h-4 w-4" />
            Hub
          </Link>
          {activeModules.map((mod) => {
            const active =
              pathname === mod.href || pathname.startsWith(`${mod.href}/`);
            return (
              <Link
                key={mod.id}
                href={mod.href}
                className={cn(
                  "shrink-0 flex flex-col items-center gap-0.5 px-3 py-1 rounded-md text-xs font-medium",
                  active ? "text-primary bg-card" : "text-muted-foreground"
                )}
              >
                <ModuleIcon name={mod.iconName} className="h-4 w-4" />
                {mod.shortName.split(" ")[0]}
              </Link>
            );
          })}
        </div>

        {/* Main Workspace Canvas */}
        <main
          className={cn(
            "flex-1 min-w-0 overflow-y-auto px-4 pt-6 sm:px-8 sm:pt-7 pb-28 md:pb-12 transition-[margin] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            referenceDrawerOpen ? "lg:mr-[460px]" : "",
            activityDrawerOpen ? "pb-[340px] md:pb-[340px]" : ""
          )}
        >
          <div className="mx-auto max-w-[1160px]">{children}</div>
        </main>
      </div>

      <CommandPalette />
      <ProtocolReferenceDrawer />
      <ApiActivityDrawer />
      <ModuleBlueprintDialog />
      <SafeModeUnlockDialog />
    </div>
  );
}
