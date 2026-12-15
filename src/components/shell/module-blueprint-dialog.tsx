"use client";

import React from "react";
import {
  ExternalLink,
  GitCompareArrows,
  KeyRound,
  Layers,
  Lock,
  Server,
  Sparkles,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStudio } from "@/components/providers/studio-provider";
import { getVerifyAdminUrl, MODULE_CATEGORIES } from "@/lib/modules";

/**
 * Architectural Blueprint preview modal for planned Swiss-Army Knife modules.
 * Shows how each future tool plugs into Verify Studio's shared tenant store,
 * Safe Mode guardrail, API proxy, and IBM Verify SaaS permissions.
 */
export function ModuleBlueprintDialog() {
  const { previewModule, setPreviewModule, activeTenant, demoMode } = useStudio();

  if (!previewModule) return null;

  const category = MODULE_CATEGORIES[previewModule.category];
  const verifyAdminLink =
    activeTenant && !demoMode
      ? getVerifyAdminUrl(activeTenant.tenantUrl, previewModule.verifyAdminPath)
      : null;

  return (
    <Dialog
      open={Boolean(previewModule)}
      onOpenChange={(open) => {
        if (!open) setPreviewModule(null);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="info" className="text-[10px]">
              <Sparkles className="h-3 w-3" />
              Planned Module Slot
            </Badge>
            <Badge variant="secondary" className="text-[10px]">
              {category.label}
            </Badge>
            {previewModule.supportsMultiTenant ? (
              <Badge variant="warning" className="text-[10px]">
                <GitCompareArrows className="h-3 w-3" />
                Multi-Tenant
              </Badge>
            ) : null}
          </div>
          <DialogTitle className="text-base">{previewModule.name}</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {previewModule.tagline}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 text-xs">
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-1">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-primary" />
              Why this complements IBM Verify GUI (not a clone)
            </div>
            <p className="text-muted-foreground leading-relaxed">
              {previewModule.complementValue}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-border bg-background/60 p-3 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-blue-400" />
                IBM Verify SaaS APIs
              </div>
              <ul className="space-y-1 font-mono text-[11px] text-muted-foreground">
                {previewModule.verifyApis.map((api) => (
                  <li key={api} className="break-all">
                    {api}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-background/60 p-3 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                API Client Permissions
              </div>
              <div className="flex flex-wrap gap-1">
                {previewModule.requiredPermissions.map((perm) => (
                  <Badge key={perm} variant="secondary" className="text-[10px]">
                    {perm}
                  </Badge>
                ))}
              </div>
              {previewModule.mutatesTenant ? (
                <div className="pt-1.5 flex items-center gap-1 text-[10px] text-amber-400">
                  <Lock className="h-3 w-3 shrink-0" />
                  Protected by Read-Only Safe Mode
                </div>
              ) : null}
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground border-t border-border pt-2.5">
            Ready to implement as a drop-in Next.js route at{" "}
            <code className="font-mono text-foreground">src/app{previewModule.href}/page.tsx</code>{" "}
            using the shared encrypted tenant store, <code className="font-mono">studioFetch</code>{" "}
            proxy, and <code className="font-mono">STUDIO_MODULES</code> registry.
          </div>
        </div>

        <DialogFooter className="gap-2">
          {verifyAdminLink ? (
            <Button variant="outline" size="sm" asChild>
              <a href={verifyAdminLink} target="_blank" rel="noopener noreferrer">
                Open in Verify Admin
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          ) : null}
          <Button size="sm" onClick={() => setPreviewModule(null)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
