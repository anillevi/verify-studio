"use client";

/**
 * Who may sign in to an application: shows current entitlements
 * (GET /v1.0/owner/applications/{id}/entitlements) and lets the admin add or
 * remove groups, or switch birthright access (POST, same path).
 */
import React, { useState } from "react";
import { useResource } from "@/hooks/use-resource";
import { Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { VerifyApplicationSummary } from "@/lib/types";

interface Entitlement {
  id: string;
  assignee: { subjectId: string; subjectType: string; displayName?: string };
}

interface Group {
  id: string;
  displayName: string;
}

export function AppAccessEditor({ app, locked, onSaved }: { app: VerifyApplicationSummary; locked: boolean; onSaved: () => void }) {
  const { activeTenant, demoMode, safeMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const [addGroup, setAddGroup] = useState("");
  const [writeError, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchOpts = { cache: "no-store" as const, demoMode: sandbox, safeMode, tenantLabel: activeTenant?.label };

  type Access = { birthRightAccess?: boolean; entitlements?: Entitlement[] };
  const access = useResource(`${app.id}?${tenantQs}`, async (signal) => {
    const res = await studioFetch(`/api/verify/applications/${encodeURIComponent(app.id)}/entitlements?${tenantQs}`, {
      ...fetchOpts,
      signal,
      verifyLabel: `GET /v1.0/owner/applications/${app.id}/entitlements`,
    });
    const data = (await res.json()) as Access & { messageDescription?: string };
    if (!res.ok) throw new Error(data.messageDescription ?? `Couldn't read entitlements (HTTP ${res.status}).`);
    return data;
  });
  const load = access.reload;
  const loaded = access.data !== undefined;
  const entitlements = access.data?.entitlements ?? [];
  // Optimistic toggle: shown at once, put back if the save fails, dropped once the reload lands.
  const [birthrightOverride, setBirthrightOverride] = useState<{ for: Access | undefined; value: boolean } | null>(null);
  const birthright = birthrightOverride && birthrightOverride.for === access.data ? birthrightOverride.value : Boolean(access.data?.birthRightAccess);
  const setBirthright = (value: boolean) => setBirthrightOverride({ for: access.data, value });
  const error = writeError ?? access.error ?? null;

  const groupsRes = useResource(tenantQs, async (signal) => {
    const res = await studioFetch(`/api/verify/directory/users?resource=groups&${tenantQs}`, { ...fetchOpts, signal, verifyLabel: "GET /v2.0/Groups" });
    return res.ok ? (((await res.json()) as { groups?: Group[] }).groups ?? []) : [];
  });
  const groups = groupsRes.data ?? [];

  const update = async (body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const res = await studioFetch(`/api/verify/applications/${encodeURIComponent(app.id)}/entitlements`, {
        ...fetchOpts,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        verifyLabel: `POST /v1.0/owner/applications/${app.id}/entitlements`,
        mutatesTenant: true,
        body: JSON.stringify({ tenantId: activeTenant?.id, demoMode: sandbox, update: body }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { messageDescription?: string };
        setError(d.messageDescription ?? `Update failed (HTTP ${res.status}).`);
        return false;
      }
      await load();
      onSaved();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const entitledGroupIds = new Set(entitlements.filter((e) => e.assignee.subjectType === "group").map((e) => e.assignee.subjectId));

  return (
    <section className="space-y-2" aria-labelledby="edit-access" data-testid="app-access-editor">
      <h3 id="edit-access" className="text-sm font-semibold flex items-center gap-1.5">
        <Users className="h-4 w-4" /> Who may sign in
      </h3>
      {!loaded && !error ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading" /> : null}
      {error ? <p className="text-xs text-red-500">{error}</p> : null}
      {loaded ? (
        <>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={birthright}
              disabled={locked || busy}
              onChange={(e) => {
                const next = e.target.checked;
                setBirthright(next);
                void update({ birthRightAccess: next }).then((ok) => {
                  if (!ok) setBirthright(!next);
                });
              }}
              data-testid="access-birthright"
            />
            Everyone in the directory (birthright access)
          </label>
          <ul className="text-xs space-y-1" data-testid="access-list">
            {entitlements.length === 0 ? <li className="text-muted-foreground">No users or groups entitled individually.</li> : null}
            {entitlements.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2" data-entitled={e.assignee.subjectId}>
                <span>
                  {e.assignee.displayName ?? e.assignee.subjectId}{" "}
                  <span className="text-muted-foreground">({e.assignee.subjectType})</span>
                </span>
                <Button size="sm" variant="ghost" disabled={locked || busy} onClick={() => void update({ deletions: [e.id] })}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2 items-center text-xs">
            <select
              className="flex-1 rounded-md border border-input bg-background px-2 py-1.5"
              value={addGroup}
              onChange={(e) => setAddGroup(e.target.value)}
              aria-label="Group to entitle"
              data-testid="access-add-group"
            >
              <option value="">Choose a group…</option>
              {groups
                .filter((g) => !entitledGroupIds.has(g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.displayName}
                  </option>
                ))}
            </select>
            <Button
              size="sm"
              disabled={locked || busy || !addGroup}
              onClick={() => {
                void update({ additions: [{ assignee: { subjectId: addGroup, subjectType: "group" } }] });
                setAddGroup("");
              }}
              data-testid="access-add-group-save"
            >
              Entitle group
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
