"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookOpen,
  ExternalLink,
  FlaskConical,
  GraduationCap,
  Home,
  Lock,
  Moon,
  Search,
  Server,
  Sparkles,
  Sun,
  Unlock,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useStudio } from "@/components/providers/studio-provider";
import {
  getActiveModules,
  getPlannedModules,
  getVerifyAdminUrl,
} from "@/lib/modules";
import type { CommandPaletteAction } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Global Cmd+K Command Palette — core hub of the Verify Studio Swiss-Army Knife.
 * Extensible via StudioProvider.registerCommandProvider so future modules
 * (e.g., Cloud Directory & Session Super-Console) plug right into live search.
 */
export function CommandPalette() {
  const router = useRouter();
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    tenants,
    activeTenant,
    setActiveTenantId,
    demoMode,
    setDemoMode,
    safeMode,
    setSafeMode,
    experienceMode,
    setExperienceMode,
    theme,
    toggleTheme,
    setReferenceDrawerOpen,
    setActivityDrawerOpen,
    setPreviewModule,
    getCommandProviders,
  } = useStudio();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Each opening starts empty (adjust state during render); focus is a DOM effect.
  const [wasOpen, setWasOpen] = useState(commandPaletteOpen);
  if (wasOpen !== commandPaletteOpen) {
    setWasOpen(commandPaletteOpen);
    if (commandPaletteOpen) {
      setQuery("");
      setSelectedIndex(0);
    }
  }
  useEffect(() => {
    if (!commandPaletteOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [commandPaletteOpen]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setCommandPaletteOpen(false);
      fn();
    };

    const list: CommandPaletteAction[] = [
      {
        id: "nav-home",
        label: "Workbench & Tenants Hub",
        description: "Connections, tool launcher, and tenant applications",
        group: "Tools",
        keywords: ["home", "dashboard", "tenants", "connections", "overview"],
        onSelect: closeAnd(() => router.push("/")),
      },
      ...getActiveModules().map((mod) => ({
        id: `mod-${mod.id}`,
        label: mod.name,
        description: mod.tagline,
        group: "Tools" as const,
        keywords: mod.keywords,
        badge: "Active",
        onSelect: closeAnd(() => router.push(mod.href)),
      })),
      // Tenant switching
      {
        id: "tenant-demo",
        label: "Switch to Built-in Demo Tenant",
        description: "demo.verify.ibm.com (mock apps, RS256 JWKS & sample tokens)",
        group: "Tenants",
        keywords: ["demo", "mock", "sandbox", "tenant"],
        badge: demoMode ? "Active" : "DEMO",
        onSelect: closeAnd(() => setDemoMode(true)),
      },
      ...tenants.map((t) => ({
        id: `tenant-${t.id}`,
        label: `Switch to ${t.label}`,
        description: `${t.tenantUrl} (${t.environment})`,
        group: "Tenants" as const,
        keywords: [t.label, t.tenantUrl, t.environment, "tenant", "switch"],
        badge: !demoMode && activeTenant?.id === t.id ? "Active" : t.environment,
        onSelect: closeAnd(() => setActiveTenantId(t.id)),
      })),
      // Quick actions
      {
        id: "act-safe-mode",
        label: safeMode ? "Unlock Read-Only Safe Mode" : "Arm Read-Only Safe Mode",
        description: safeMode
          ? "Allow write API operations (e.g., provisioning) on live tenants"
          : "Block all mutating Verify API calls while inspecting live tenants",
        group: "Quick Actions",
        keywords: ["safe", "read-only", "lock", "prod", "guardrail", "protect"],
        badge: safeMode ? "ARMED" : "OFF",
        onSelect: closeAnd(() => setSafeMode(!safeMode)),
      },
      {
        id: "act-activity",
        label: "Toggle API Activity Inspector",
        description: "Inspect live proxied IBM Verify REST calls, status codes & timings",
        group: "Quick Actions",
        shortcut: "⌘J",
        keywords: ["api", "http", "logs", "activity", "network", "inspector"],
        onSelect: closeAnd(() => setActivityDrawerOpen(true)),
      },
      {
        id: "act-reference",
        label: "Open Protocol Reference Drawer",
        description: "OIDC vs SAML comparison, JWT/SAML claims & Verify SaaS gotchas",
        group: "Quick Actions",
        shortcut: "⌘/",
        keywords: ["docs", "reference", "oidc", "saml", "claims", "gotchas", "help"],
        onSelect: closeAnd(() => setReferenceDrawerOpen(true)),
      },
      {
        id: "act-guided",
        label:
          experienceMode === "guided"
            ? "Switch to Standard Mode (High-Density)"
            : "Switch to Guided Learning Mode",
        description: "Toggle inline 'Why this matters' protocol explanations",
        group: "Quick Actions",
        keywords: ["guided", "standard", "learn", "education", "mode"],
        onSelect: closeAnd(() =>
          setExperienceMode(experienceMode === "guided" ? "standard" : "guided")
        ),
      },
      {
        id: "act-theme",
        label: theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        description: "Toggle color scheme",
        group: "Quick Actions",
        keywords: ["theme", "dark", "light", "appearance"],
        onSelect: closeAnd(() => toggleTheme()),
      },
      ...(activeTenant && !demoMode
        ? [
            {
              id: "act-verify-admin",
              label: "Open IBM Verify Admin Console ↗",
              description: getVerifyAdminUrl(activeTenant.tenantUrl),
              group: "Quick Actions" as const,
              keywords: ["admin", "console", "verify", "gui", "external", "open"],
              onSelect: closeAnd(() => {
                window.open(
                  getVerifyAdminUrl(activeTenant.tenantUrl),
                  "_blank",
                  "noopener,noreferrer"
                );
              }),
            },
          ]
        : []),
      // Planned Swiss-Army Knife Modules (opens architectural blueprint dialog)
      ...getPlannedModules().map((mod) => ({
        id: `planned-${mod.id}`,
        label: mod.name,
        description: mod.tagline,
        group: "Upcoming Tools" as const,
        keywords: [...mod.keywords, "planned", "roadmap", "blueprint"],
        badge: "Blueprint",
        onSelect: closeAnd(() => setPreviewModule(mod)),
      })),
    ];

    // Append any dynamic module command providers (e.g., future Directory Search)
    for (const provider of getCommandProviders()) {
      try {
        list.push(...provider(query));
      } catch {}
    }

    return list;
  }, [
    router,
    tenants,
    activeTenant,
    demoMode,
    safeMode,
    experienceMode,
    theme,
    query,
    setCommandPaletteOpen,
    setDemoMode,
    setActiveTenantId,
    setSafeMode,
    setActivityDrawerOpen,
    setReferenceDrawerOpen,
    setExperienceMode,
    toggleTheme,
    setPreviewModule,
    getCommandProviders,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.description && a.description.toLowerCase().includes(q)) ||
        (a.keywords && a.keywords.some((k) => k.toLowerCase().includes(q)))
    );
  }, [actions, query]);

  // A new query selects the first result again.
  const [indexFor, setIndexFor] = useState(query);
  if (indexFor !== query) {
    setIndexFor(query);
    setSelectedIndex(0);
  }

  const grouped = useMemo(() => {
    const order: CommandPaletteAction["group"][] = [
      "Dynamic",
      "Tools",
      "Quick Actions",
      "Tenants",
      "Upcoming Tools",
    ];
    return order
      .map((group) => ({
        group,
        items: filtered.filter((a) => a.group === group),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const flatVisible = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (flatVisible.length ? (i + 1) % flatVisible.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) =>
        flatVisible.length ? (i - 1 + flatVisible.length) % flatVisible.length : 0
      );
    } else if (e.key === "Enter" && flatVisible[selectedIndex]) {
      e.preventDefault();
      flatVisible[selectedIndex].onSelect();
    }
  };

  const renderIcon = (action: CommandPaletteAction) => {
    if (action.id === "nav-home") return <Home className="h-3.5 w-3.5 text-primary" />;
    if (action.id === "tenant-demo") return <FlaskConical className="h-3.5 w-3.5 text-amber-400" />;
    if (action.group === "Tenants") return <Server className="h-3.5 w-3.5 text-blue-400" />;
    if (action.id === "act-safe-mode") {
      return safeMode ? (
        <Unlock className="h-3.5 w-3.5 text-amber-400" />
      ) : (
        <Lock className="h-3.5 w-3.5 text-emerald-400" />
      );
    }
    if (action.id === "act-activity") return <Activity className="h-3.5 w-3.5 text-emerald-400" />;
    if (action.id === "act-reference") return <BookOpen className="h-3.5 w-3.5 text-primary" />;
    if (action.id === "act-guided") return <GraduationCap className="h-3.5 w-3.5 text-primary" />;
    if (action.id === "act-theme") {
      return theme === "dark" ? (
        <Sun className="h-3.5 w-3.5 text-amber-400" />
      ) : (
        <Moon className="h-3.5 w-3.5 text-blue-400" />
      );
    }
    if (action.id === "act-verify-admin") {
      return <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />;
    }
    if (action.group === "Upcoming Tools") {
      return <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />;
    }
    return <ArrowRight className="h-3.5 w-3.5 text-primary" />;
  };

  return (
    <Dialog open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen}>
      <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden">
        <DialogTitle className="sr-only">Verify Studio Command Palette</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to Verify Studio tools, switch tenants, toggle safety controls, or inspect planned
          modules.
        </DialogDescription>

        {/* Search Input */}
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to tool, switch tenant, or run action… (Directory user search plugs in here)"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground pr-6"
          />
        </div>

        {/* Results */}
        <div className="max-h-[420px] overflow-y-auto p-2 space-y-3">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No matching tools, tenants, or actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group} className="space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </div>
                {items.map((item) => {
                  const flatIdx = flatVisible.indexOf(item);
                  const active = flatIdx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => item.onSelect()}
                      className={cn(
                        "w-full flex items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors duration-150 cursor-pointer",
                        active
                          ? "bg-surface-selected text-foreground ring-1 ring-border-selected/50"
                          : "hover:bg-secondary/70"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0">{renderIcon(item)}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{item.label}</div>
                          {item.description ? (
                            <div className="text-[11px] text-muted-foreground truncate">
                              {item.description}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.badge ? (
                          <Badge
                            variant={
                              item.badge === "Active" || item.badge === "ARMED"
                                ? "success"
                                : item.badge === "DEMO"
                                  ? "warning"
                                  : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {item.badge}
                          </Badge>
                        ) : null}
                        {item.shortcut ? (
                          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {item.shortcut}
                          </kbd>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="border-t border-border bg-muted/40 px-3.5 py-2 flex items-center justify-between text-[10px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>↑↓ navigate</span>
            <span>↵ select</span>
            <span>esc close</span>
          </div>
          <span className="font-mono">Extensible Cmd+K Bus</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
