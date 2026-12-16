"use client";

import React from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { cn } from "@/lib/utils";
import { useWizard } from "@/components/wizard/wizard-context";
import { GroupPicker } from "@/components/wizard/group-picker";

export function StepClaimsEntitlements() {
  const { config, setConfig } = useWizard();
  return (
    <>
          {/* Entitlements (Crucial Verify Gotcha) */}
          <Card className="border-amber-500/30">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-400" />
                Application Entitlements
                <ConceptPopover term="entitlements" />
              </CardTitle>
              <CardDescription>
                Control who in your Verify Cloud Directory is allowed to sign in to this application.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({ ...config, entitlementMode: "all_users_and_groups" })
                  }
                  className={cn(
                    "rounded-lg p-4 text-left transition-colors duration-150 cursor-pointer",
                    config.entitlementMode === "all_users_and_groups"
                      ? "border-2 border-emerald-500 bg-emerald-500/15"
                      : "border border-border bg-card hover:border-border-strong"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      Allow access to all users and groups
                    </span>
                    <Badge variant="success" className="text-[10px]">
                      Fastest Dev Test
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Sends <code className="font-mono">birthRightAccess: true</code> so any Cloud
                    Directory user can immediately sign in and test SSO.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setConfig({ ...config, entitlementMode: "assigned_only" })}
                  className={cn(
                    "rounded-lg p-4 text-left transition-colors duration-150 cursor-pointer",
                    config.entitlementMode === "assigned_only"
                      ? "border-2 border-amber-500 bg-amber-500/15"
                      : "border border-border bg-card hover:border-border-strong"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      Assign specific users/groups
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      Least Privilege
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Only members of the groups you pick below can sign in. Users outside them are
                    refused.
                  </p>
                </button>
              </div>

              {config.entitlementMode === "assigned_only" ? <GroupPicker /> : null}

              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-muted-foreground leading-relaxed">
                  <strong className="text-foreground">IBM Verify Gotcha:</strong> Any user who is
                  not entitled to this application will fail sign-in with{" "}
                  <span className="italic text-foreground">
                    &ldquo;Only entitled users can single sign-on to the application.&rdquo;
                  </span>{" "}
                  For development and Token X-Ray testing, choose{" "}
                  <strong className="text-foreground">Allow access to all users and groups</strong>.
                </div>
              </div>
            </CardContent>
          </Card>
    </>
  );
}
