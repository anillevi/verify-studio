"use client";

/** User inspector: MFA & sessions tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { Fingerprint, KeyRound, LifeBuoy, Loader2, Lock, Mail, Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";

export function UserMfaSessionsTab() {
  const { demoMode, safeMode, selectedUser, grants, grantsAccessible, grantsWarning, factors, factorsAccessible, factorsWarning, revokingId, actionMsg, handleRevokeGrant, openInMfaRescue } = useDirectory();
  if (!selectedUser) return null;
  return (
    <>
                      <TabsContent value="mfa-sessions" className="space-y-4">
                        {/* Enrolled MFA Factors */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              Enrolled MFA authenticators ({factors.length})
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openInMfaRescue(selectedUser)}
                            >
                              <LifeBuoy className="h-3.5 w-3.5" />
                              Manage in MFA Rescue
                            </Button>
                          </div>

                          {!factorsAccessible ? (
                            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                              {factorsWarning ||
                                "Requires Read authenticators entitlement to inspect enrolled factors."}
                            </div>
                          ) : factors.length === 0 ? (
                            <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                              No enrolled MFA authenticators found for this user.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {factors.map((f) => {
                                const Icon =
                                  f.type === "fido2"
                                    ? Fingerprint
                                    : f.type === "emailotp"
                                      ? Mail
                                      : Smartphone;
                                return (
                                  <div
                                    key={f.id}
                                    className="rounded-md border border-border bg-surface-sunken px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <Icon className="h-4 w-4 text-primary shrink-0" />
                                      <div className="min-w-0">
                                        <div className="font-semibold text-foreground truncate">
                                          {f.label}
                                        </div>
                                        <div className="font-mono text-[11px] text-muted-foreground truncate">
                                          {f.type.toUpperCase()}
                                          {f.target ? ` · ${f.target}` : ""}
                                        </div>
                                      </div>
                                    </div>
                                    <span className="rounded px-2 py-0.5 text-[11px] border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 shrink-0">
                                      {f.validated ? "Validated" : "Pending"}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Active OAuth2 Grants */}
                        <div className="space-y-2 pt-2 border-t border-border">
                          <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <KeyRound className="h-3.5 w-3.5 text-primary" />
                            Active OAuth 2.0 grants ({grants.length})
                          </div>

                          {actionMsg ? (
                            <div className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
                              {actionMsg}
                            </div>
                          ) : null}

                          {!grantsAccessible ? (
                            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                              {grantsWarning ||
                                "Grant Read/Manage OIDC Grants entitlement to inspect active sessions."}
                            </div>
                          ) : grants.length === 0 ? (
                            <div className="text-xs text-muted-foreground py-3 text-center">
                              No active OAuth grants found for this user.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {grants.map((g) => (
                                <div
                                  key={g.id}
                                  className="rounded-md border border-border bg-surface-sunken p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="font-semibold text-foreground truncate">
                                      {g.applicationName || g.clientId}
                                    </div>
                                    <div className="font-mono text-muted-foreground truncate">
                                      grantId: {g.id} · clientId: {g.clientId}
                                    </div>
                                    {g.scopes.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {g.scopes.map((sc) => (
                                          <span
                                            key={sc}
                                            className="rounded px-1.5 py-0.5 font-mono text-[11px] bg-card border border-border text-muted-foreground"
                                          >
                                            {sc}
                                          </span>
                                        ))}
                                      </div>
                                    ) : null}
                                  </div>

                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={revokingId === g.id || (!demoMode && safeMode)}
                                    title={
                                      !demoMode && safeMode
                                        ? "Unlock Read-Only Safe Mode in top bar to revoke grants"
                                        : "Revoke this OAuth grant"
                                    }
                                    onClick={() => void handleRevokeGrant(g)}
                                    className="shrink-0"
                                  >
                                    {revokingId === g.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : !demoMode && safeMode ? (
                                      <Lock className="h-3.5 w-3.5" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                    {!demoMode && safeMode ? "Safe Mode" : "Revoke"}
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </TabsContent>
    </>
  );
}
