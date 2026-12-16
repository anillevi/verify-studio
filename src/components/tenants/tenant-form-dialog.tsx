"use client";

import React from "react";
import { AlertCircle, Loader2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConnectionResultBanner } from "@/components/tenants/tenant-connections";
import type { ConnectionTestResult, EnvironmentTag } from "@/lib/types";

export interface TenantFormState {
  id?: string;
  label: string;
  environment: EnvironmentTag;
  tenantUrl: string;
  clientId: string;
  clientSecret: string;
}

export const EMPTY_TENANT_FORM: TenantFormState = {
  label: "",
  environment: "Dev",
  tenantUrl: "https://mytenant.verify.ibm.com",
  clientId: "",
  clientSecret: "",
};

/** Add or edit a saved live tenant. */
export function TenantFormDialog({
  dialogOpen,
  setDialogOpen,
  form,
  setForm,
  handleSave,
  saving,
  formError,
  modalTestResult,
  modalTesting,
  runModalTest,
}: {
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  form: TenantFormState;
  setForm: (f: TenantFormState) => void;
  handleSave: (e: React.FormEvent) => void | Promise<void>;
  saving: boolean;
  formError: string | null;
  modalTestResult: ConnectionTestResult | null;
  modalTesting: boolean;
  runModalTest: () => void | Promise<void>;
}) {
  return (
    <>
    {/* Add / Edit Tenant Dialog */}
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.id ? "Edit Verify tenant" : "Connect IBM Verify tenant"}</DialogTitle>
          <DialogDescription className="text-[13px]">
            Create an API Client in IBM Verify Admin Console (Security → API Access) with{" "}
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
    </>
  );
}
