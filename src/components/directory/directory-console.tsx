"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Fingerprint,
  Info,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Terminal,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { getVerifyAdminUrl } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  DirectoryGroupSummary,
  DirectoryOAuthGrant,
  DirectoryUserSummary,
  MfaFactorRecord,
  UserAuthActivityRecord,
} from "@/lib/server/verify-scim";
import { cn } from "@/lib/utils";

export function DirectoryConsoleWorkbench() {
  const router = useRouter();
  const {
    activeTenant,
    tenantsLoading,
    demoMode,
    safeMode,
    experienceMode,
    handoff,
    clearHandoff,
    dispatchHandoff,
    registerCommandProvider,
  } = useStudio();

  const [tab, setTab] = useState<"users" | "groups">("users");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "locked" | "inactive">("all");
  const [users, setUsers] = useState<DirectoryUserSummary[]>([]);
  const [groups, setGroups] = useState<DirectoryGroupSummary[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalGroups, setTotalGroups] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<DirectoryUserSummary | null>(null);
  const [grants, setGrants] = useState<DirectoryOAuthGrant[]>([]);
  const [grantsAccessible, setGrantsAccessible] = useState(true);
  const [grantsWarning, setGrantsWarning] = useState<string | undefined>();
  const [factors, setFactors] = useState<MfaFactorRecord[]>([]);
  const [factorsAccessible, setFactorsAccessible] = useState(true);
  const [factorsWarning, setFactorsWarning] = useState<string | undefined>();
  const [authActivity, setAuthActivity] = useState<UserAuthActivityRecord[]>([]);
  const [activityAccessible, setActivityAccessible] = useState(true);
  const [activityWarning, setActivityWarning] = useState<string | undefined>();
  const [activityFilter, setActivityFilter] = useState<"all" | "failure">("all");
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: "/" focuses directory search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Consume incoming user-to-directory handoff
  useEffect(() => {
    if (handoff?.kind === "user-to-directory") {
      setQuery(handoff.identifier);
      clearHandoff();
    }
  }, [handoff, clearHandoff]);

  const fetchList = useCallback(
    async (searchText: string, mode: "users" | "groups") => {
      setLoadingList(true);
      setListError(null);
      try {
        const isDemo = demoMode || !activeTenant;
        const qs = new URLSearchParams();
        if (isDemo) qs.set("demoMode", "true");
        else qs.set("tenantId", activeTenant.id);
        if (searchText.trim()) qs.set("q", searchText.trim());
        qs.set("resource", mode);

        const res = await studioFetch(`/api/verify/directory/users?${qs.toString()}`, {
          method: "GET",
          verifyLabel: mode === "groups" ? "GET /v2.0/Groups" : "GET /v2.0/Users",
          demoMode: isDemo,
          tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
        });
        const json = (await res.json()) as {
          users?: DirectoryUserSummary[];
          groups?: DirectoryGroupSummary[];
          totalResults?: number;
          messageDescription?: string;
        };
        if (!res.ok) {
          throw new Error(json.messageDescription ?? "Failed to query Cloud Directory.");
        }
        if (mode === "groups") {
          setGroups(json.groups ?? []);
          setTotalGroups(json.totalResults ?? (json.groups?.length ?? 0));
        } else {
          const list = json.users ?? [];
          setUsers(list);
          setTotalUsers(json.totalResults ?? list.length);
          if (list.length > 0) {
            setSelectedUserId((prev) =>
              prev && list.some((u) => u.id === prev) ? prev : list[0].id
            );
          } else {
            setSelectedUserId(null);
            setSelectedUser(null);
            setGrants([]);
          }
        }
      } catch (err) {
        if (mode === "groups") {
          setGroups([]);
          setTotalGroups(0);
        } else {
          setUsers([]);
          setTotalUsers(0);
          setSelectedUserId(null);
          setSelectedUser(null);
          setGrants([]);
        }
        setListError(err instanceof Error ? err.message : "Unable to load Cloud Directory.");
      } finally {
        setLoadingList(false);
      }
    },
    [activeTenant, demoMode]
  );

  useEffect(() => {
    if (tenantsLoading) return;
    void fetchList(query, tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantsLoading, activeTenant?.id, demoMode, tab]);

  const loadUserDetail = useCallback(
    async (userId: string) => {
      setLoadingDetail(true);
      setActionMsg(null);
      try {
        const isDemo = demoMode || !activeTenant;
        const qs = isDemo
          ? "?demoMode=true"
          : `?tenantId=${encodeURIComponent(activeTenant.id)}`;
        const res = await studioFetch(
          `/api/verify/directory/users/${encodeURIComponent(userId)}${qs}`,
          {
            method: "GET",
            verifyLabel: `GET /v2.0/Users/${userId} + /factors + /events + /grants`,
            demoMode: isDemo,
            tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
          }
        );
        const json = (await res.json()) as {
          user?: DirectoryUserSummary;
          grants?: DirectoryOAuthGrant[];
          grantsAccessible?: boolean;
          grantsWarning?: string;
          factors?: MfaFactorRecord[];
          factorsAccessible?: boolean;
          factorsWarning?: string;
          authActivity?: UserAuthActivityRecord[];
          activityAccessible?: boolean;
          activityWarning?: string;
        };
        if (res.ok && json.user) {
          setSelectedUser(json.user);
          setGrants(json.grants ?? []);
          setGrantsAccessible(json.grantsAccessible ?? true);
          setGrantsWarning(json.grantsWarning);
          setFactors(json.factors ?? []);
          setFactorsAccessible(json.factorsAccessible ?? true);
          setFactorsWarning(json.factorsWarning);
          setAuthActivity(json.authActivity ?? []);
          setActivityAccessible(json.activityAccessible ?? true);
          setActivityWarning(json.activityWarning);
          setActivityFilter("all");
        }
      } finally {
        setLoadingDetail(false);
      }
    },
    [activeTenant, demoMode]
  );

  useEffect(() => {
    if (selectedUserId && tab === "users") {
      void loadUserDetail(selectedUserId);
    }
  }, [selectedUserId, tab, loadUserDetail]);

  // Register live Cmd+K provider for quick user jumps
  useEffect(() => {
    const unregister = registerCommandProvider("directory-users", (q) => {
      const needle = q.trim().toLowerCase();
      return users
        .filter(
          (u) =>
            !needle ||
            u.displayName.toLowerCase().includes(needle) ||
            u.userName.toLowerCase().includes(needle) ||
            (u.email ?? "").toLowerCase().includes(needle)
        )
        .slice(0, 5)
        .map((u) => ({
          id: `dir-user-${u.id}`,
          label: `${u.displayName} (${u.userName})`,
          description: `${u.realm} · ${u.groups.length} groups${u.locked ? " · LOCKED" : ""}`,
          group: "Dynamic" as const,
          badge: "Directory User",
          onSelect: () => {
            setTab("users");
            setSelectedUserId(u.id);
            router.push("/directory");
          },
        }));
    });
    return unregister;
  }, [registerCommandProvider, users, router]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (statusFilter === "active") return u.active && !u.locked;
      if (statusFilter === "locked") return u.locked;
      if (statusFilter === "inactive") return !u.active;
      return true;
    });
  }, [users, statusFilter]);

  const handleRevokeGrant = async (grant: DirectoryOAuthGrant) => {
    if (!selectedUser) return;
    setRevokingId(grant.id);
    setActionMsg(null);
    try {
      const isDemo = demoMode || !activeTenant;
      const qs = new URLSearchParams({ userId: selectedUser.id });
      if (isDemo) qs.set("demoMode", "true");
      else qs.set("tenantId", activeTenant.id);

      const res = await studioFetch(
        `/api/verify/directory/grants/${encodeURIComponent(grant.id)}?${qs.toString()}`,
        {
          method: "DELETE",
          verifyLabel: `DELETE /v1.0/endpoint/default/grants/${grant.id}`,
          demoMode: isDemo,
          safeMode: !isDemo && safeMode,
          mutatesTenant: true,
          tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
        }
      );
      const json = (await res.json()) as { revoked?: boolean; messageDescription?: string };
      if (!res.ok) {
        setActionMsg(json.messageDescription ?? "Unable to revoke grant.");
      } else {
        setGrants((prev) => prev.filter((g) => g.id !== grant.id));
        setActionMsg(`Revoked OAuth grant ${grant.id} for ${selectedUser.userName}.`);
      }
    } finally {
      setRevokingId(null);
    }
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
  };

  const openInMfaRescue = (u: DirectoryUserSummary) => {
    dispatchHandoff({
      kind: "user-to-mfa",
      userId: u.id,
      userName: u.userName,
      displayName: u.displayName,
      fromModule: "directory-console",
    });
    router.push("/mfa-rescue");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Terminal className="h-4 w-4" />
            <span>Directory &amp; operations · SCIM 2.0</span>
            <ConceptPopover term="scim_media_type" />
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Cloud Directory &amp; Session Super-Console
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Keyboard-first Cloud Directory search across SCIM 2.0 users &amp; groups, IBM SCIM
            extensions, and active OAuth2 grant inspection with Safe Mode-guarded revocation.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void fetchList(query, tab)}
          disabled={loadingList}
        >
          {loadingList ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Refresh
        </Button>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Instant SCIM 2.0 + OAuth grant debugging</p>
            <p>
              Press <kbd className="rounded bg-card px-1.5 py-0.5 font-mono text-xs border border-border">/</kbd>{" "}
              anytime to search Cloud Directory by username, email, or display name. Loaded users
              are also automatically indexed inside <kbd className="rounded bg-card px-1.5 py-0.5 font-mono text-xs border border-border">⌘K</kbd>{" "}
              for instant cross-module jumps, and you can hand off any user directly to{" "}
              <strong>MFA Rescue</strong>.
            </p>
          </div>
        </div>
      ) : null}

      {/* Search & Mode Tabs */}
      <Tabs
        value={tab}
        onValueChange={(v) => {
          setQuery("");
          setTab(v as "users" | "groups");
        }}
        className="space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="users" className="gap-1.5">
              <User className="h-3.5 w-3.5" />
              Users ({totalUsers})
            </TabsTrigger>
            <TabsTrigger value="groups" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Groups ({totalGroups})
            </TabsTrigger>
          </TabsList>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchList(query, tab);
            }}
            className="flex items-center gap-2 flex-1 md:max-w-md"
          >
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === "users"
                    ? "Search userName, email, or name (press /)..."
                    : "Search SCIM group displayName..."
                }
                className="pl-9 bg-card"
              />
            </div>
            <Button type="submit" size="sm" disabled={loadingList}>
              Search
            </Button>
          </form>
        </div>

        {listError ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{listError}</span>
          </div>
        ) : null}

        {/* USERS SPLIT VIEW */}
        <TabsContent value="users" className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(["all", "active", "locked", "inactive"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  "px-2.5 py-1 rounded-md border font-medium cursor-pointer",
                  statusFilter === st
                    ? "bg-[var(--surface-selected)] border-[var(--border-selected)] text-foreground"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left User List */}
            <div className="lg:col-span-5 rounded-lg border border-border bg-card overflow-hidden">
              <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
                {filteredUsers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    {loadingList ? "Searching Cloud Directory..." : "No matching users found."}
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const selected = u.id === selectedUserId;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className={cn(
                          "w-full text-left px-4 py-3 transition-colors duration-150 cursor-pointer flex items-start justify-between gap-2",
                          selected
                            ? "bg-[var(--surface-selected)] border-l-2 border-l-[var(--border-selected)]"
                            : "hover:bg-secondary/40"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[14px] text-foreground truncate">
                            {u.displayName}
                          </div>
                          <div className="text-xs font-mono text-muted-foreground truncate">
                            {u.userName}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {u.realm} · {u.groups.length} group(s)
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {u.locked ? (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300">
                              Locked
                            </span>
                          ) : u.active ? (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          ) : (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-border bg-surface-sunken text-muted-foreground">
                              Disabled
                            </span>
                          )}
                          {selected ? <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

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
                      <TabsContent value="profile" className="space-y-4">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground">
                            Identity &amp; contact
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {[
                              { label: "Username", value: selectedUser.userName },
                              {
                                label: "Unqualified username",
                                value: selectedUser.unqualifiedUserName || "—",
                              },
                              {
                                label: "Given / Family name",
                                value:
                                  [
                                    selectedUser.givenName,
                                    selectedUser.middleName,
                                    selectedUser.familyName,
                                  ]
                                    .filter(Boolean)
                                    .join(" ") || "—",
                              },
                              { label: "Primary email", value: selectedUser.email || "—" },
                              { label: "Phone", value: selectedUser.phoneNumber || "—" },
                              { label: "External ID", value: selectedUser.externalId || "—" },
                              {
                                label: "Language / Timezone",
                                value:
                                  [selectedUser.preferredLanguage, selectedUser.timezone]
                                    .filter(Boolean)
                                    .join(" · ") || "—",
                              },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground break-all">
                                  {kv.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground">
                            Organization &amp; enterprise extension
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            {[
                              { label: "Title", value: selectedUser.title || "—" },
                              { label: "Department", value: selectedUser.department || "—" },
                              { label: "Organization", value: selectedUser.organization || "—" },
                              { label: "Division", value: selectedUser.division || "—" },
                              {
                                label: "Employee #",
                                value: selectedUser.employeeNumber || "—",
                              },
                              { label: "Manager", value: selectedUser.manager || "—" },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground truncate">{kv.value}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            IBM Verify security &amp; lifecycle
                            <ConceptPopover term="identity_realm" />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            {[
                              { label: "Identity realm", value: selectedUser.realm },
                              {
                                label: "User category",
                                value: selectedUser.userCategory || "regular",
                              },
                              {
                                label: "2FA enabled flag",
                                value:
                                  selectedUser.twoFactorAuthentication === undefined
                                    ? "—"
                                    : selectedUser.twoFactorAuthentication
                                      ? "Yes"
                                      : "No",
                              },
                              {
                                label: "Password changed",
                                value: selectedUser.pwdChangedTime
                                  ? new Date(selectedUser.pwdChangedTime).toLocaleString()
                                  : "—",
                              },
                              {
                                label: "Account locked at",
                                value: selectedUser.pwdAccountLockedTime
                                  ? new Date(selectedUser.pwdAccountLockedTime).toLocaleString()
                                  : "Not locked",
                              },
                              {
                                label: "Created / Modified",
                                value: selectedUser.metaCreated
                                  ? new Date(selectedUser.metaCreated).toLocaleDateString()
                                  : "—",
                              },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground truncate" title={kv.value}>
                                  {kv.value}
                                </div>
                              </div>
                            ))}
                          </div>

                          <GuidedCallout
                            title={
                              selectedUser.userCategory === "federated"
                                ? `Federated user (${selectedUser.realm})`
                                : `Cloud Directory user (${selectedUser.realm})`
                            }
                          >
                            {selectedUser.userCategory === "federated"
                              ? "This account is federated from an external identity provider. Password resets and lockouts must be handled at the upstream IdP, while group entitlements and MFA step-up policies are still enforced by IBM Verify."
                              : "This account is mastered directly in IBM Verify Cloud Directory. Password expiration, SCIM account unlocks, and MFA factor resets take effect immediately inside Verify."}
                          </GuidedCallout>
                        </div>

                        {selectedUser.customAttributes &&
                        selectedUser.customAttributes.length > 0 ? (
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-foreground">
                              Custom Cloud Directory attributes (
                              {selectedUser.customAttributes.length})
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              {selectedUser.customAttributes.map((ca) => (
                                <div
                                  key={ca.name}
                                  className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                                >
                                  <div className="text-[11px] font-mono text-muted-foreground">
                                    {ca.name}
                                  </div>
                                  <div className="font-mono text-foreground break-all">
                                    {ca.values.join(", ") || "—"}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </TabsContent>

                      {/* SUB-TAB 2: GROUPS */}
                      <TabsContent value="groups" className="space-y-3">
                        {selectedUser.groups.length === 0 ? (
                          <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                            This user does not belong to any Cloud Directory groups.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {selectedUser.groups.map((g) => (
                              <div
                                key={g.id}
                                className="rounded-md border border-border bg-surface-sunken px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-foreground truncate">
                                    {g.displayName}
                                  </div>
                                  <div className="font-mono text-[11px] text-muted-foreground">
                                    Group ID: {g.id}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setQuery(g.displayName);
                                    setTab("groups");
                                    void fetchList(g.displayName, "groups");
                                  }}
                                >
                                  View group
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>

                      {/* SUB-TAB 3: AUTHENTICATION ACTIVITY */}
                      <TabsContent value="activity" className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground inline-flex items-center gap-1.5">
                            Last 7 days from <code className="font-mono">GET /v1.0/events</code>
                            <ConceptPopover term="correlation_id" />
                          </span>
                          <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                            {(["all", "failure"] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => setActivityFilter(f)}
                                className={cn(
                                  "px-2 py-0.5 rounded-sm font-medium cursor-pointer",
                                  activityFilter === f
                                    ? "bg-[var(--surface-selected)] text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {f === "all" ? "All" : "Failures"}
                              </button>
                            ))}
                          </div>
                        </div>

                        {!activityAccessible ? (
                          <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                            {activityWarning ||
                              "Grant Read reports (readReports) entitlement to view user authentication activity."}
                          </div>
                        ) : (
                          (() => {
                            const visibleEvents =
                              activityFilter === "failure"
                                ? authActivity.filter((e) => e.result === "failure")
                                : authActivity;
                            if (visibleEvents.length === 0) {
                              return (
                                <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                                  No {activityFilter === "failure" ? "failed " : ""}authentication
                                  or audit events recorded for{" "}
                                  <strong>{selectedUser.displayName}</strong> in the last 7 days.
                                </div>
                              );
                            }
                            return (
                              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                                {visibleEvents.map((ev) => (
                                  <div
                                    key={ev.id}
                                    className="rounded-md border border-border bg-surface-sunken p-3 text-xs space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className={cn(
                                            "rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold border",
                                            ev.result === "failure"
                                              ? "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300"
                                              : ev.result === "success"
                                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                                : "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                          )}
                                        >
                                          {ev.result.toUpperCase()}
                                        </span>
                                        <span className="font-semibold text-foreground">
                                          {ev.type}
                                          {ev.subtype ? ` / ${ev.subtype}` : ""}
                                        </span>
                                      </div>
                                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                        {new Date(ev.timeMs).toLocaleString()}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground font-mono">
                                      {ev.applicationName ? (
                                        <span>App: {ev.applicationName}</span>
                                      ) : null}
                                      {ev.ip ? <span>IP: {ev.ip}</span> : null}
                                      {ev.location ? <span>Loc: {ev.location}</span> : null}
                                      {ev.correlationId ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void copyText(`corr-${ev.id}`, ev.correlationId!)
                                          }
                                          className="text-primary hover:underline cursor-pointer"
                                          title="Copy correlation ID"
                                        >
                                          {copiedId === `corr-${ev.id}`
                                            ? "Copied corrid"
                                            : `corrid: ${ev.correlationId.slice(0, 22)}…`}
                                        </button>
                                      ) : null}
                                    </div>

                                    {ev.cause ? (
                                      <div className="text-[11px] text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded px-2 py-1">
                                        {ev.cause}
                                      </div>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            );
                          })()
                        )}
                      </TabsContent>

                      {/* SUB-TAB 4: MFA FACTORS & ACTIVE OAUTH GRANTS */}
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

                      {/* SUB-TAB 5: RAW SCIM JSON */}
                      <TabsContent value="raw" className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            Complete SCIM 2.0 payload returned by{" "}
                            <code className="font-mono">GET /v2.0/Users/{selectedUser.id}</code>
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void copyText(
                                "raw-scim",
                                JSON.stringify(selectedUser.raw ?? selectedUser, null, 2)
                              )
                            }
                          >
                            {copiedId === "raw-scim" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === "raw-scim" ? "Copied" : "Copy JSON"}
                          </Button>
                        </div>
                        <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto max-h-[420px]">
                          {JSON.stringify(selectedUser.raw ?? selectedUser, null, 2)}
                        </pre>
                      </TabsContent>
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
          </div>
        </TabsContent>

        {/* GROUPS TAB */}
        <TabsContent value="groups" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              Direct group members hydrated from <code className="font-mono">GET /v2.0/Groups/&#123;id&#125;</code>
              <ConceptPopover term="group_member_hydration" />
            </span>
          </div>
          <GuidedCallout title="Reading group memberships">
            Click any hydrated member pill below to jump straight to that user&apos;s 360° profile.
            In IBM Verify OIDC/SAML apps, group names are commonly emitted via the{" "}
            <code className="font-mono">groupIds</code> claim or filtered in CELx Playground.
          </GuidedCallout>
          {groups.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {loadingList ? "Loading SCIM groups..." : "No groups found."}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groups.map((g) => (
                <Card key={g.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base truncate">{g.displayName}</CardTitle>
                      <span className="font-mono text-xs text-muted-foreground shrink-0">
                        {g.memberCount} member(s)
                      </span>
                    </div>
                    {g.description ? (
                      <CardDescription className="text-xs">{g.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    {g.members.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {g.members.slice(0, 16).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            title={[m.displayName, m.userName, m.email, m.realm]
                              .filter(Boolean)
                              .join(" · ")}
                            onClick={() => {
                              if (m.type?.toLowerCase() !== "group") {
                                setTab("users");
                                setSelectedUserId(m.id);
                              }
                            }}
                            className="rounded px-2 py-0.5 text-xs bg-surface-sunken border border-border hover:border-[var(--border-selected)] hover:bg-[var(--surface-selected)] text-foreground cursor-pointer transition-colors duration-150"
                          >
                            {m.displayName}
                          </button>
                        ))}
                        {g.members.length > 16 ? (
                          <span className="text-xs text-muted-foreground self-center">
                            +{g.members.length - 16} more
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">No direct members listed.</p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
