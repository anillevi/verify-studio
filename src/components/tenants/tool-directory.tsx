"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ModuleIcon } from "@/components/shell/module-icon";
import { getActiveModules, type ModuleCategory } from "@/lib/modules";
import { cn } from "@/lib/utils";

const EXTENSION_FILTERS: Array<{ id: "all" | ModuleCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "config-governance", label: "Config" },
  { id: "directory-ops", label: "Ops" },
  { id: "experience-logic", label: "Logic" },
  { id: "auth-protocols", label: "Auth" },
];

/** Filterable index of every active Workbench module. */
export function ToolDirectory() {
  const [categoryFilter, setCategoryFilter] = useState<"all" | ModuleCategory>("all");
  const activeModules = getActiveModules();
  const visibleModules =
    categoryFilter === "all" ? activeModules : activeModules.filter((m) => m.category === categoryFilter);
  return (
    <>
    {/* Right (5 cols): Recessed Active Workbench Tool Directory */}
    <div className="lg:col-span-5 rounded-lg border border-border bg-surface-sunken p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
          Workbench tool directory ({activeModules.length})
        </h2>
        <p className="text-[13px] text-muted-foreground leading-relaxed">
          All {activeModules.length} IBM Verify SaaS modules wired into Safe Mode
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
    </>
  );
}
