"use client";

import React from "react";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TenantProfilePublic, VerifyApplicationSummary } from "@/lib/types";

/** Confirm deleting an application (Cancel is focused by default). */
export function DeleteAppDialog({
  appToDelete,
  setAppToDelete,
  deletingApp,
  deleteError,
  setDeleteError,
  activeTenant,
  handleConfirmDeleteApp,
}: {
  appToDelete: VerifyApplicationSummary | null;
  setAppToDelete: (a: VerifyApplicationSummary | null) => void;
  deletingApp: boolean;
  deleteError: string | null;
  setDeleteError: (e: string | null) => void;
  activeTenant: TenantProfilePublic | null;
  handleConfirmDeleteApp: () => void | Promise<void>;
}) {
  return (
    <>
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
    </>
  );
}
