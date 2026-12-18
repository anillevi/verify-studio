"use client";

/** All state and handlers for MFA Rescue; panes read them through RescueContext. */
import { afterCommit } from "@/hooks/use-resource";
import { useCallback, useEffect, useState } from "react";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { DirectoryUserSummary, MfaFactorRecord } from "@/lib/server/verify-scim";
import { checkCallerVerification, type CallerVerification, type RescueRisk } from "@/lib/mfa/rescue-policy";
import type { AuditEntry, RescueAction } from "@/lib/server/helpdesk-audit";

export interface PendingPreview {
  action: RescueAction;
  factor?: MfaFactorRecord;
  request: string;
  requestBody?: unknown;
  risk: RescueRisk;
  notes: string[];
  confirmationId: string;
  requiresTypedUserName: boolean;
  safeModeBlocked: boolean;
}

const EMPTY_VERIFICATION: CallerVerification = { method: "", ticket: "", deviceConfirmed: false };

export function useRescueState() {
  const { activeTenant, tenantsLoading, demoMode, safeMode, handoff, clearHandoff } = useStudio();
  const isDemo = demoMode || !activeTenant;
  const tenantArgs = isDemo ? { tenantId: "__demo__", demoMode: true } : { tenantId: activeTenant!.id, demoMode: false };
  const tenantLabel = isDemo ? "Practice tenant" : activeTenant!.label;

  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DirectoryUserSummary[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [caller, setCaller] = useState<DirectoryUserSummary | null>(null);
  const [factors, setFactors] = useState<MfaFactorRecord[]>([]);
  const [factorsAccessible, setFactorsAccessible] = useState(true);
  const [factorsWarning, setFactorsWarning] = useState<string | undefined>();
  const [loadingFactors, setLoadingFactors] = useState(false);
  const [verification, setVerification] = useState<CallerVerification>(EMPTY_VERIFICATION);
  const problems = checkCallerVerification(verification);
  const callerVerified = problems.length === 0;
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [preview, setPreview] = useState<PendingPreview | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (handoff?.kind !== "user-to-mfa") return;
    return afterCommit(() => {
      setQuery(handoff.userName);
      setSelectedUserId(handoff.userId);
      clearHandoff();
    });
  }, [handoff, clearHandoff]);

  const auditTenantId = isDemo ? null : activeTenant!.id;
  const loadAudit = useCallback(async () => {
    const qs = new URLSearchParams(auditTenantId === null ? { demoMode: "true" } : { tenantId: auditTenantId });
    const res = await fetch(`/api/verify/mfa/audit?${qs.toString()}`);
    if (res.ok) setAudit(((await res.json()) as { entries: AuditEntry[] }).entries);
  }, [auditTenantId]);

  const searchCallers = useCallback(
    async (q: string) => {
      setLoadingUsers(true);
      setErrorMsg(null);
      try {
        const qs = new URLSearchParams({ resource: "users" });
        if (isDemo) qs.set("demoMode", "true");
        else qs.set("tenantId", activeTenant!.id);
        if (q.trim()) qs.set("q", q.trim());
        const res = await studioFetch(`/api/verify/directory/users?${qs.toString()}`, {
          verifyLabel: "GET /v2.0/Users (MFA Rescue lookup)",
          demoMode: isDemo,
          tenantLabel,
        });
        const json = (await res.json()) as { users?: DirectoryUserSummary[]; messageDescription?: string };
        if (!res.ok) throw new Error(json.messageDescription ?? "Unable to search users.");
        const list = json.users ?? [];
        setUsers(list);
        setSelectedUserId((prev) => {
          if (prev && list.some((u) => u.id === prev)) return prev;
          return list.find((u) => u.locked)?.id ?? list[0]?.id ?? null;
        });
        if (!list.length) {
          setCaller(null);
          setFactors([]);
        }
      } catch (err) {
        setUsers([]);
        setErrorMsg(err instanceof Error ? err.message : "Search failed.");
      } finally {
        setLoadingUsers(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDemo, activeTenant?.id]
  );

  useEffect(() => {
    if (tenantsLoading) return;
    return afterCommit(() => Promise.all([searchCallers(query), loadAudit()]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantsLoading, activeTenant?.id, demoMode]);

  const loadCallerFactors = useCallback(
    async (userId: string, keepVerification = false) => {
      setLoadingFactors(true);
      setErrorMsg(null);
      if (!keepVerification) setVerification(EMPTY_VERIFICATION);
      try {
        const qs = new URLSearchParams({ userId });
        if (isDemo) qs.set("demoMode", "true");
        else qs.set("tenantId", activeTenant!.id);
        const res = await studioFetch(`/api/verify/mfa/factors?${qs.toString()}`, {
          verifyLabel: `GET /v2.0/factors?search=userId="${userId}"`,
          demoMode: isDemo,
          tenantLabel,
        });
        const json = (await res.json()) as {
          user?: DirectoryUserSummary;
          factors?: MfaFactorRecord[];
          factorsAccessible?: boolean;
          factorsWarning?: string;
          messageDescription?: string;
        };
        if (!res.ok || !json.user) throw new Error(json.messageDescription ?? "Unable to load MFA factors.");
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDemo, activeTenant?.id]
  );

  useEffect(() => {
    if (selectedUserId) return afterCommit(() => loadCallerFactors(selectedUserId));
  }, [selectedUserId, loadCallerFactors]);

  const post = async (payload: Record<string, unknown>, label: string, mutates: boolean) => {
    const res = await studioFetch("/api/verify/mfa/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...tenantArgs, userId: caller!.id, verification, ...payload }),
      verifyLabel: label,
      demoMode: isDemo,
      safeMode: !isDemo && safeMode,
      mutatesTenant: mutates,
      tenantLabel,
    });
    return { res, json: (await res.json()) as Record<string, unknown> & { messageDescription?: string } };
  };

  /** Step 1 of 2: ask the server what would happen. Nothing changes yet. */
  const requestPreview = async (action: RescueAction, factor?: MfaFactorRecord) => {
    if (!caller) return;
    setBusyAction(factor?.id ?? action);
    setErrorMsg(null);
    setNotice(null);
    try {
      const { res, json } = await post({ phase: "preview", action, factorId: factor?.id }, "Preview rescue action (no change)", false);
      if (!res.ok) setErrorMsg(json.messageDescription ?? "Preview refused.");
      else setPreview({ ...(json as unknown as PendingPreview), action, factor });
    } finally {
      setBusyAction(null);
      void loadAudit();
    }
  };

  /** Step 2 of 2: run the previewed action with its single-use confirmation. */
  const confirmPreview = async (typedUserName: string) => {
    if (!caller || !preview) return;
    setBusyAction(preview.factor?.id ?? preview.action);
    setErrorMsg(null);
    try {
      const { res, json } = await post(
        {
          phase: "execute",
          action: preview.action,
          factorId: preview.factor?.id,
          confirmationId: preview.confirmationId,
          typedUserName,
        },
        preview.request,
        true
      );
      if (!res.ok || !json.ok) {
        setErrorMsg(json.messageDescription ?? "Action blocked or failed.");
        if (res.status === 409 && json.messageId === "VS_CONFIRM_TYPED_NAME") return; // let them retype
        setPreview(null);
        return;
      }
      setNotice(String(json.message));
      setPreview(null);
      await loadCallerFactors(caller.id, true);
      if (preview.action === "unlock_user") void searchCallers(query);
    } finally {
      setBusyAction(null);
      void loadAudit();
    }
  };

  return {
    isDemo,
    safeMode,
    tenantLabel,
    query,
    setQuery,
    users,
    loadingUsers,
    selectedUserId,
    setSelectedUserId,
    caller,
    factors,
    factorsAccessible,
    factorsWarning,
    loadingFactors,
    verification,
    setVerification,
    problems,
    callerVerified,
    busyAction,
    preview,
    setPreview,
    audit,
    errorMsg,
    notice,
    searchCallers,
    loadCallerFactors,
    requestPreview,
    confirmPreview,
  };
}

export type RescueState = ReturnType<typeof useRescueState>;
