"use client";

/**
 * Group picker for "Assign specific users/groups". Groups come from the
 * tenant's SCIM directory (GET /v2.0/Groups), so the learner picks real
 * groups instead of typing ids.
 */
import React, { useEffect, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { studioFetch } from "@/lib/studio-fetch";
import { useStudio } from "@/components/providers/studio-provider";
import { useWizard } from "@/components/wizard/wizard-context";

interface GroupOption {
  id: string;
  displayName: string;
  memberCount: number;
}

export function GroupPicker() {
  const { activeTenant } = useStudio();
  const { config, setConfig, demoMode, safeMode } = useWizard();
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sandbox = demoMode || !activeTenant;
    const qs = new URLSearchParams({ resource: "groups" });
    if (sandbox) qs.set("demoMode", "true");
    else qs.set("tenantId", activeTenant.id);
    void (async () => {
      try {
        const res = await studioFetch(`/api/verify/directory/users?${qs.toString()}`, {
          cache: "no-store",
          verifyLabel: "GET /v2.0/Groups",
          demoMode: sandbox,
          safeMode,
          tenantLabel: activeTenant?.label,
        });
        const data = (await res.json()) as {
          groups?: { id: string; displayName: string; members?: unknown[]; memberCount?: number }[];
          messageDescription?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.messageDescription ?? `Couldn't load groups (HTTP ${res.status}).`);
          return;
        }
        setGroups(
          (data.groups ?? []).map((g) => ({
            id: g.id,
            displayName: g.displayName,
            memberCount: g.memberCount ?? g.members?.length ?? 0,
          }))
        );
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load groups.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTenant, demoMode, safeMode]);

  const toggle = (id: string) => {
    const has = config.assignedGroups.includes(id);
    setConfig({
      ...config,
      assignedGroups: has ? config.assignedGroups.filter((g) => g !== id) : [...config.assignedGroups, id],
    });
  };

  return (
    <fieldset className="rounded-lg border border-border p-3 space-y-2" data-testid="wizard-group-picker">
      <legend className="px-1 text-xs font-semibold flex items-center gap-1.5">
        <Users className="h-3.5 w-3.5" /> Groups that may sign in
      </legend>
      {loading ? (
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading groups…
        </p>
      ) : error ? (
        <p className="text-xs text-red-400">{error}</p>
      ) : groups.length === 0 ? (
        <p className="text-xs text-muted-foreground">This tenant has no groups yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {groups.map((g) => (
            <label key={g.id} className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={config.assignedGroups.includes(g.id)}
                onChange={() => toggle(g.id)}
                data-testid={`wizard-group-${g.id}`}
              />
              <span className="font-medium">{g.displayName}</span>
              <span className="text-muted-foreground">({g.memberCount} members)</span>
            </label>
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        After the app is created, Verify Studio calls{" "}
        <code className="font-mono">POST /v1.0/owner/applications/{"{id}"}/entitlements</code> to entitle these
        groups.
      </p>
    </fieldset>
  );
}
