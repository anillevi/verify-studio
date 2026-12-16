"use client";

/** Users tab: the user 360° inspector (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { Activity, Check, Code2, Copy, ExternalLink, LifeBuoy, Loader2, Shield, User, Users } from "lucide-react";
import { getVerifyAdminUrl } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";
import { UserProfileTab } from "@/components/directory/user-tab-profile";
import { UserGroupsTab } from "@/components/directory/user-tab-groups";
import { UserActivityTab } from "@/components/directory/user-tab-activity";
import { UserMfaSessionsTab } from "@/components/directory/user-tab-mfa";
import { UserRawTab } from "@/components/directory/user-tab-raw";

export function UserInspector() {
  const { activeTenant, demoMode, selectedUser, grants, grantsAccessible, factors, factorsAccessible, authActivity, activityAccessible, loadingDetail, copiedId, copyText, openInMfaRescue } = useDirectory();
  return (
    <>
            {/* Right User 360° Inspector */}
            <div className="lg:col-span-7 min-w-0 space-y-4">
              {loadingDetail ? (
                <Card>
                  <CardContent className="py-16 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading full SCIM profile, groups, MFA factors &amp; 7d auth activity...
                  </CardContent>
                </Card>
              ) : selectedUser ? (
                <Card>
                  <CardHeader className="pb-3 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <CardTitle className="text-lg truncate">
                            {selectedUser.displayName}
                          </CardTitle>
                          {selectedUser.locked ? (
                            <span className="rounded px-2 py-0.5 text-[11px] font-medium border border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300">
                              Locked
                            </span>
                          ) : selectedUser.active ? (
                            <span className="rounded px-2 py-0.5 text-[11px] font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          ) : (
                            <span className="rounded px-2 py-0.5 text-[11px] font-medium border border-border bg-surface-sunken text-muted-foreground">
                              Disabled
                            </span>
                          )}
                        </div>
                        <CardDescription className="font-mono text-xs break-all">
                          {selectedUser.userName} · ID: {selectedUser.id}
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openInMfaRescue(selectedUser)}
                        >
                          <LifeBuoy className="h-3.5 w-3.5" />
                          MFA Rescue
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void copyText(
                              "scim-json",
                              JSON.stringify(selectedUser.raw ?? selectedUser, null, 2)
                            )
                          }
                        >
                          {copiedId === "scim-json" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy SCIM
                        </Button>
                        {!demoMode && activeTenant ? (
                          <a
                            href={getVerifyAdminUrl(
                              activeTenant.tenantUrl,
                              "/ui/admin/users-and-groups"
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline px-1.5"
                          >
                            Admin
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>

                    {/* 4-KPI User Snapshot Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="rounded-md bg-surface-sunken border border-border px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">Groups</div>
                        <div className="text-base font-bold tabular-nums text-foreground">
                          {selectedUser.groups.length}
                        </div>
                      </div>
                      <div className="rounded-md bg-surface-sunken border border-border px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">MFA factors</div>
                        <div className="text-base font-bold tabular-nums text-foreground">
                          {factorsAccessible ? factors.length : "—"}
                        </div>
                      </div>
                      <div className="rounded-md bg-surface-sunken border border-border px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">7d auth events</div>
                        <div className="text-base font-bold tabular-nums text-foreground">
                          {activityAccessible ? authActivity.length : "—"}
                          {activityAccessible &&
                          authActivity.some((e) => e.result === "failure") ? (
                            <span className="ml-1 text-xs font-normal text-red-500">
                              ({authActivity.filter((e) => e.result === "failure").length} fail)
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="rounded-md bg-surface-sunken border border-border px-2.5 py-2">
                        <div className="text-[11px] text-muted-foreground">OAuth grants</div>
                        <div className="text-base font-bold tabular-nums text-foreground">
                          {grantsAccessible ? grants.length : "—"}
                        </div>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <Tabs defaultValue="profile" className="space-y-4">
                      <TabsList className="flex flex-wrap h-auto">
                        <TabsTrigger value="profile" className="gap-1.5 text-xs">
                          <User className="h-3.5 w-3.5" />
                          Full profile
                        </TabsTrigger>
                        <TabsTrigger value="groups" className="gap-1.5 text-xs">
                          <Users className="h-3.5 w-3.5" />
                          Groups ({selectedUser.groups.length})
                        </TabsTrigger>
                        <TabsTrigger value="activity" className="gap-1.5 text-xs">
                          <Activity className="h-3.5 w-3.5" />
                          Auth activity ({authActivity.length})
                        </TabsTrigger>
                        <TabsTrigger value="mfa-sessions" className="gap-1.5 text-xs">
                          <Shield className="h-3.5 w-3.5" />
                          MFA &amp; sessions ({factors.length + grants.length})
                        </TabsTrigger>
                        <TabsTrigger value="raw" className="gap-1.5 text-xs">
                          <Code2 className="h-3.5 w-3.5" />
                          Raw SCIM
                        </TabsTrigger>
                      </TabsList>

                      {/* SUB-TAB 1: FULL PROFILE */}
                      <UserProfileTab />

                      {/* SUB-TAB 2: GROUPS */}
                      <UserGroupsTab />

                      {/* SUB-TAB 3: AUTHENTICATION ACTIVITY */}
                      <UserActivityTab />

                      {/* SUB-TAB 4: MFA FACTORS & ACTIVE OAUTH GRANTS */}
                      <UserMfaSessionsTab />

                      {/* SUB-TAB 5: RAW SCIM JSON */}
                      <UserRawTab />
                    </Tabs>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="py-16 text-center text-sm text-muted-foreground">
                    Select a user from the Cloud Directory list to inspect their full SCIM profile,
                    groups, authentication activity, MFA factors, and OAuth grants.
                  </CardContent>
                </Card>
              )}
            </div>
    </>
  );
}
