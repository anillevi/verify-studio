"use client";

/** All Directory Console state and handlers (extracted from directory-console.tsx, unchanged). */
import { afterCommit } from "@/hooks/use-resource";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { DirectoryGroupSummary, DirectoryOAuthGrant, DirectoryUserSummary, MfaFactorRecord, UserAuthActivityRecord } from "@/lib/server/verify-scim";

export function useDirectoryState() {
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
    if (handoff?.kind !== "user-to-directory") return;
    return afterCommit(() => {
      setQuery(handoff.identifier);
      clearHandoff();
    });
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
    return afterCommit(() => fetchList(query, tab));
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
    if (selectedUserId && tab === "users") return afterCommit(() => loadUserDetail(selectedUserId));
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
          verifyLabel: `DELETE /v1.0/appgrants/${grant.id}`,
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


  return {
    activeTenant,
    tenantsLoading,
    demoMode,
    safeMode,
    experienceMode,
    handoff,
    clearHandoff,
    dispatchHandoff,
    registerCommandProvider,
    router,
    tab,
    setTab,
    query,
    setQuery,
    statusFilter,
    setStatusFilter,
    users,
    setUsers,
    groups,
    setGroups,
    totalUsers,
    setTotalUsers,
    totalGroups,
    setTotalGroups,
    loadingList,
    setLoadingList,
    listError,
    setListError,
    selectedUserId,
    setSelectedUserId,
    selectedUser,
    setSelectedUser,
    grants,
    setGrants,
    grantsAccessible,
    setGrantsAccessible,
    grantsWarning,
    setGrantsWarning,
    factors,
    setFactors,
    factorsAccessible,
    setFactorsAccessible,
    factorsWarning,
    setFactorsWarning,
    authActivity,
    setAuthActivity,
    activityAccessible,
    setActivityAccessible,
    activityWarning,
    setActivityWarning,
    activityFilter,
    setActivityFilter,
    loadingDetail,
    setLoadingDetail,
    revokingId,
    setRevokingId,
    actionMsg,
    setActionMsg,
    copiedId,
    setCopiedId,
    searchInputRef,
    fetchList,
    loadUserDetail,
    filteredUsers,
    handleRevokeGrant,
    copyText,
    openInMfaRescue,
  };
}
