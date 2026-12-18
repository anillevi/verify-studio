"use client";

/**
 * Read-only data the wizard needs from the tenant: directory attributes
 * (GET /v1.0/attributes, for claim mapping and NameID ids) and the existing
 * application list (GET /v1.0/applications, for the dry-run name check).
 */
import { afterCommit } from "@/hooks/use-resource";
import { useCallback, useEffect, useState } from "react";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { VerifyApplicationSummary, VerifyDirectoryAttribute } from "@/lib/types";

export function useWizardLoaders(sandbox: boolean, safeMode: boolean) {
  const { activeTenant } = useStudio();
  const [directoryAttributes, setDirectoryAttributes] = useState<VerifyDirectoryAttribute[]>([]);
  const [attributesLoading, setAttributesLoading] = useState(false);
  const [existingApps, setExistingApps] = useState<VerifyApplicationSummary[]>([]);

  const qs = sandbox || !activeTenant ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant.id)}`;

  const tenantLabel = activeTenant?.label;
  const reloadApps = useCallback(async () => {
    try {
      const res = await studioFetch(`/api/verify/applications?${qs}`, {
        cache: "no-store",
        verifyLabel: "GET /v1.0/applications",
        demoMode: sandbox,
        safeMode,
        tenantLabel,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { applications?: VerifyApplicationSummary[] };
      setExistingApps(data.applications ?? []);
    } catch {
      // The name check is advisory; keep the previous list.
    }
  }, [qs, sandbox, safeMode, tenantLabel]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await null; // state changes after the effect, not inside it
      if (cancelled) return;
      setAttributesLoading(true);
      try {
        const res = await studioFetch(`/api/verify/attributes?${qs}`, {
          cache: "no-store",
          verifyLabel: "GET /v1.0/attributes",
          demoMode: sandbox,
          safeMode,
          tenantLabel,
        });
        const data = await res.json();
        if (!cancelled && res.ok) setDirectoryAttributes(data.attributes ?? []);
      } catch {
        // Keep current list
      } finally {
        if (!cancelled) setAttributesLoading(false);
      }
    })();
    const cancelApps = afterCommit(reloadApps);
    return () => {
      cancelled = true;
      cancelApps();
    };
  }, [qs, sandbox, safeMode, tenantLabel, reloadApps]);

  return { directoryAttributes, attributesLoading, existingApps, reloadApps };
}
