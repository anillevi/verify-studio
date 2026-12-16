"use client";

/**
 * Read-only data the wizard needs from the tenant: directory attributes
 * (GET /v1.0/attributes, for claim mapping and NameID ids) and the existing
 * application list (GET /v1.0/applications, for the dry-run name check).
 */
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

  const reloadApps = useCallback(async () => {
    try {
      const res = await studioFetch(`/api/verify/applications?${qs}`, {
        cache: "no-store",
        verifyLabel: "GET /v1.0/applications",
        demoMode: sandbox,
        safeMode,
        tenantLabel: activeTenant?.label,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { applications?: VerifyApplicationSummary[] };
      setExistingApps(data.applications ?? []);
    } catch {
      // The name check is advisory; keep the previous list.
    }
  }, [qs, sandbox, safeMode, activeTenant?.label]);

  useEffect(() => {
    let cancelled = false;
    setAttributesLoading(true);
    void (async () => {
      try {
        const res = await studioFetch(`/api/verify/attributes?${qs}`, {
          cache: "no-store",
          verifyLabel: "GET /v1.0/attributes",
          demoMode: sandbox,
          safeMode,
          tenantLabel: activeTenant?.label,
        });
        const data = await res.json();
        if (!cancelled) setDirectoryAttributes(data.attributes ?? data.fallbackAttributes ?? []);
      } catch {
        // Keep current list
      } finally {
        if (!cancelled) setAttributesLoading(false);
      }
    })();
    void reloadApps();
    return () => {
      cancelled = true;
    };
  }, [qs, sandbox, safeMode, activeTenant?.label, reloadApps]);

  return { directoryAttributes, attributesLoading, existingApps, reloadApps };
}
