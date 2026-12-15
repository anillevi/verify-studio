"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Fingerprint,
  Info,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { DirectoryUserSummary, MfaFactorRecord } from "@/lib/server/verify-scim";
import { cn } from "@/lib/utils";

function factorIcon(type: MfaFactorRecord["type"]) {
  switch (type) {
    case "fido2":
      return Fingerprint;
    case "emailotp":
      return Mail;
    case "totp":
    case "smsotp":
    case "signature":
      return Smartphone;
    default:
      return KeyRound;
  }
}

export function MfaRescueKiosk() {
  const {
    activeTenant,
    tenantsLoading,
    demoMode,
    safeMode,
    experienceMode,
    handoff,
    clearHandoff,
  } = useStudio();

  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DirectoryUserSummary[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [caller, setCaller] = useState<DirectoryUserSummary | null>(null);
  const [factors, setFactors] = useState<MfaFactorRecord[]>([]);
  const [factorsAccessible, setFactorsAccessible] = useState(true);
  const [factorsWarning, setFactorsWarning] = useState<string | undefined>();
  const [loadingFactors, setLoadingFactors] = useState(false);

  // Helpdesk caller verification checklist
  const [checks, setChecks] = useState({
    identity: false,
    ticket: false,
    consent: false,
  });
  const callerVerified = checks.identity && checks.ticket && checks.consent;

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionLog, setActionLog] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Accept handoff from Directory Console
  useEffect(() => {
    if (handoff?.kind === "user-to-mfa") {
      setQuery(handoff.userName);
      setSelectedUserId(handoff.userId);
      clearHandoff();
    }
  }, [handoff, clearHandoff]);

  const searchCallers = useCallback(
    async (q: string) => {
      setLoadingUsers(true);
      setErrorMsg(null);
      try {
        const isDemo = demoMode || !activeTenant;
        const qs = new URLSearchParams({ resource: "users" });
        if (isDemo) qs.set("demoMode", "true");
        else qs.set("tenantId", activeTenant.id);
        if (q.trim()) qs.set("q", q.trim());

        const res = await studioFetch(`/api/verify/directory/users?${qs.toString()}`, {
          method: "GET",
          verifyLabel: "GET /v2.0/Users (MFA Rescue Lookup)",
          demoMode: isDemo,
          tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
        });
        const json = (await res.json()) as {
          users?: DirectoryUserSummary[];
          messageDescription?: string;
        };
        if (!res.ok) {
          setUsers([]);
          throw new Error(json.messageDescription ?? "Unable to search users.");
        }
        const list = json.users ?? [];
        setUsers(list);
        if (list.length > 0) {
          // Prefer a locked user in demo/initial view if none selected
          setSelectedUserId((prev) => {
            if (prev && list.some((u) => u.id === prev)) return prev;
            const locked = list.find((u) => u.locked);
            return locked ? locked.id : list[0].id;
          });
        } else {
          setSelectedUserId(null);
          setCaller(null);
          setFactors([]);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Search failed.");
      } finally {
        setLoadingUsers(false);
      }
    },
    [activeTenant, demoMode]
  );

  useEffect(() => {
    if (tenantsLoading) return;
    void searchCallers(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantsLoading, activeTenant?.id, demoMode]);

  const loadCallerFactors = useCallback(
    async (userId: string) => {
      setLoadingFactors(true);
      setErrorMsg(null);
      setChecks({ identity: false, ticket: false, consent: false });
      try {
        const isDemo = demoMode || !activeTenant;
        const qs = new URLSearchParams({ userId });
        if (isDemo) qs.set("demoMode", "true");
        else qs.set("tenantId", activeTenant.id);

        const res = await studioFetch(`/api/verify/mfa/factors?${qs.toString()}`, {
          method: "GET",
          verifyLabel: `GET /v2.0/factors?search=userId="${userId}"`,
          demoMode: isDemo,
          tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
        });
        const json = (await res.json()) as {
          user?: DirectoryUserSummary;
          factors?: MfaFactorRecord[];
          factorsAccessible?: boolean;
          factorsWarning?: string;
          messageDescription?: string;
        };
        if (!res.ok || !json.user) {
          throw new Error(json.messageDescription ?? "Unable to load MFA factors.");
        }
        setCaller(json.user);
        setFactors(json.factors ?? []);
        setFactorsAccessible(json.factorsAccessible ?? true);
        setFactorsWarning(json.factorsWarning);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load factors.");
      } finally {
        setLoadingFactors(false);
      }
    },
    [activeTenant, demoMode]
  );

  useEffect(() => {
    if (selectedUserId) {
      void loadCallerFactors(selectedUserId);
    }
  }, [selectedUserId, loadCallerFactors]);

  const executeRescueAction = async (
    action: "unlock_user" | "delete_factor",
    factor?: MfaFactorRecord
  ) => {
    if (!caller) return;
    const key = factor ? factor.id : action;
    setBusyAction(key);
    setErrorMsg(null);
    try {
      const isDemo = demoMode || !activeTenant;
      const res = await studioFetch("/api/verify/mfa/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: isDemo ? "__demo__" : activeTenant.id,
          demoMode: isDemo,
          action,
          userId: caller.id,
          factorId: factor?.id,
          factorType: factor?.rawType ?? factor?.type,
        }),
        verifyLabel:
          action === "unlock_user"
            ? `PATCH /v2.0/Users/${caller.id} (Unlock)`
            : `DELETE /v2.0/factors/${factor?.type}/${factor?.id}`,
        demoMode: isDemo,
        safeMode: !isDemo && safeMode,
        mutatesTenant: true,
        tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        messageDescription?: string;
      };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.messageDescription ?? "Action blocked or failed.");
        return;
      }

      const timestamp = new Date().toLocaleTimeString();
      setActionLog((prev) => [`[${timestamp}] ${json.message}`, ...prev]);

      if (action === "unlock_user") {
        setCaller((prev) => (prev ? { ...prev, locked: false, active: true } : prev));
        setUsers((prev) =>
          prev.map((u) => (u.id === caller.id ? { ...u, locked: false, active: true } : u))
        );
      } else if (action === "delete_factor" && factor) {
        setFactors((prev) => prev.filter((f) => f.id !== factor.id));
      }
    } finally {
      setBusyAction(null);
    }
  };

  const copyTicketSummary = async () => {
    if (!caller) return;
    const summary = [
      `## IBM Security Verify MFA Rescue Summary`,
      `- **Caller:** ${caller.displayName} (\`${caller.userName}\`)`,
      `- **Tenant:** ${demoMode ? "Demo Tenant" : activeTenant?.label ?? "Verify Tenant"}`,
      `- **Account Status:** ${caller.locked ? "Locked" : caller.active ? "Active" : "Disabled"}`,
      `- **Remaining Enrolled Factors:** ${factors.length}`,
      `- **Verification Completed:** ${callerVerified ? "Yes (3/3 checks)" : "Pending"}`,
      ...(actionLog.length > 0
        ? [`- **Actions Taken:**`, ...actionLog.map((l) => `  - ${l}`)]
        : []),
    ].join("\n");
    await navigator.clipboard.writeText(summary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <LifeBuoy className="h-4 w-4" />
            <span>Directory &amp; operations · Tier-1 Helpdesk</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Tier-1 Helpdesk MFA Rescue Kiosk
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Focused, zero-clutter recovery workflow for locked accounts and lost MFA devices.
            Enforces caller verification before enabling factor reset or unlock actions.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={!caller}
          onClick={() => void copyTicketSummary()}
        >
          {copiedSummary ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copiedSummary ? "Copied ticket note" : "Copy helpdesk note"}
        </Button>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Guardrails against social-engineering MFA resets</p>
            <p>
              Helpdesk MFA resets are a top target for account takeover. This kiosk requires
              completing the 3-step caller verification checklist before enabling any destructive
              action — and live tenant mutations remain blocked whenever Read-Only Safe Mode is
              armed.
            </p>
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Step 1: Caller Search */}
        <div className="lg:col-span-4 space-y-3">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. Locate caller</CardTitle>
              <CardDescription>Search Cloud Directory by name or email</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchCallers(query);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Caller name or email..."
                    className="pl-9 bg-background"
                  />
                </div>
                <Button type="submit" size="sm" disabled={loadingUsers}>
                  {loadingUsers ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Find"}
                </Button>
              </form>

              <div className="divide-y divide-border rounded-md border border-border overflow-hidden max-h-[420px] overflow-y-auto">
                {users.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    {loadingUsers ? "Searching..." : "No callers found."}
                  </div>
                ) : (
                  users.map((u) => {
                    const active = u.id === selectedUserId;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className={cn(
                          "w-full text-left px-3 py-2.5 cursor-pointer transition-colors duration-150 flex items-center justify-between gap-2",
                          active
                            ? "bg-[var(--surface-selected)] border-l-2 border-l-[var(--border-selected)]"
                            : "hover:bg-secondary/40"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-foreground truncate">
                            {u.displayName}
                          </div>
                          <div className="text-xs font-mono text-muted-foreground truncate">
                            {u.userName}
                          </div>
                        </div>
                        {u.locked ? (
                          <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium border border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300">
                            Locked
                          </span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Steps 2 & 3: Verification Checklist + Factor Rescue */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {loadingFactors ? (
            <Card>
              <CardContent className="py-16 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Fetching enrolled authenticators from IBM Verify...
              </CardContent>
            </Card>
          ) : caller ? (
            <>
              {/* Account Status + Step 2 Checklist */}
              <Card>
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <ClipboardCheck className="h-4 w-4 text-primary" />
                      2. Verify caller identity — {caller.displayName}
                      <ConceptPopover term="caller_verification_gate" />
                    </CardTitle>
                    <CardDescription className="font-mono text-xs">
                      {caller.userName} · {caller.department || caller.realm}
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {caller.locked ? (
                      <Button
                        size="sm"
                        disabled={
                          !callerVerified ||
                          busyAction === "unlock_user" ||
                          (!demoMode && safeMode)
                        }
                        onClick={() => void executeRescueAction("unlock_user")}
                      >
                        {busyAction === "unlock_user" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5" />
                        )}
                        Unlock account
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Account unlocked
                      </span>
                    )}
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => void loadCallerFactors(caller.id)}
                      title="Refresh factors"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {[
                    {
                      key: "identity" as const,
                      label: "Confirmed caller employee ID / live video or callback verification",
                    },
                    {
                      key: "ticket" as const,
                      label: "Linked verified helpdesk incident / ServiceNow ticket number",
                    },
                    {
                      key: "consent" as const,
                      label: "Caller confirmed which lost or broken MFA device should be reset",
                    },
                  ].map((item) => {
                    const checked = checks[item.key];
                    return (
                      <label
                        key={item.key}
                        className={cn(
                          "flex items-center gap-3 rounded-md border px-3 py-2 text-[13px] cursor-pointer transition-colors duration-150",
                          checked
                            ? "border-[var(--border-selected)] bg-[var(--surface-selected)] text-foreground"
                            : "border-border bg-surface-sunken text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                          }
                          className="h-4 w-4 accent-primary"
                        />
                        <span>{item.label}</span>
                      </label>
                    );
                  })}

                  <div className="text-xs flex items-center gap-1.5 pt-1">
                    {callerVerified ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4" />
                        Caller verified — rescue controls unlocked
                        {!demoMode && safeMode ? " (unlock Safe Mode in top bar to write live)" : "."}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Complete all 3 verification checks to unlock factor reset and account unlock
                        buttons.
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Step 3: Enrolled Factors */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    3. Enrolled MFA authenticators ({factors.length})
                    <ConceptPopover term="mfa_assurance_levels" />
                  </CardTitle>
                  <CardDescription>
                    Live factors from <code className="font-mono">GET /v2.0/factors</code>. Removing
                    a lost authenticator prompts clean re-enrollment on the user&apos;s next sign-in.
                  </CardDescription>
                  <GuidedCallout title="What happens after a factor reset">
                    Deleting a lost TOTP or FIDO2 factor does not disable the user&apos;s password.
                    On their next login, IBM Verify checks if any remaining factor satisfies the
                    app&apos;s access policy—and if not, automatically prompts the user to enroll a
                    new authenticator.
                  </GuidedCallout>
                </CardHeader>
                <CardContent className="space-y-3">
                  {actionLog.length > 0 ? (
                    <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1 text-xs text-emerald-800 dark:text-emerald-300">
                      <div className="font-semibold">Recent rescue actions</div>
                      {actionLog.map((entry, idx) => (
                        <div key={idx} className="font-mono">
                          {entry}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!factorsAccessible ? (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                      {factorsWarning ||
                        "Grant Read/Manage authenticators entitlement on your API client to inspect live factors."}
                    </div>
                  ) : factors.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                      No enrolled MFA factors found for <strong>{caller.displayName}</strong>.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {factors.map((f) => {
                        const Icon = factorIcon(f.type);
                        return (
                          <div
                            key={f.id}
                            className="rounded-lg border border-border bg-surface-sunken p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="h-9 w-9 rounded-md bg-card border border-border flex items-center justify-center shrink-0 text-primary">
                                <Icon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-semibold text-[14px] text-foreground truncate">
                                  {f.label}
                                </div>
                                <div className="text-xs font-mono text-muted-foreground truncate">
                                  {f.type.toUpperCase()}
                                  {f.target ? ` · ${f.target}` : ""} · ID: {f.id}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {f.validated ? "Validated" : "Pending validation"}
                                  {f.lastUsed
                                    ? ` · Last used ${new Date(f.lastUsed).toLocaleDateString()}`
                                    : ""}
                                  {f.attempts && f.attempts > 0
                                    ? ` · ${f.attempts} failed attempts`
                                    : ""}
                                </div>
                              </div>
                            </div>

                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={
                                !callerVerified ||
                                busyAction === f.id ||
                                (!demoMode && safeMode)
                              }
                              title={
                                !callerVerified
                                  ? "Complete caller verification checklist first"
                                  : !demoMode && safeMode
                                    ? "Read-Only Safe Mode is active"
                                    : "Remove this enrolled factor"
                              }
                              onClick={() => void executeRescueAction("delete_factor", f)}
                              className="shrink-0"
                            >
                              {busyAction === f.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : !demoMode && safeMode ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                              {!demoMode && safeMode ? "Safe Mode" : "Reset factor"}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardContent className="py-16 text-center text-sm text-muted-foreground">
                Select a caller on the left to inspect lock state and enrolled MFA factors.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
