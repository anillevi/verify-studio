"use client";

/** Loads the tenant's OIDC applications for the X-Ray app selector (extracted from use-xray-state, unchanged). */
import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { studioFetch } from "@/lib/studio-fetch";
import type { TenantProfilePublic, VerifyApplicationSummary } from "@/lib/types";

type Setter<T> = Dispatch<SetStateAction<T>>;

export function useXRayAppLoader({
  activeTenant,
  demoMode,
  safeMode,
  setApps,
  setSelectedAppId,
  setAppName,
  setClientId,
  setClientSecret,
}: {
  activeTenant: TenantProfilePublic | null | undefined;
  demoMode: boolean;
  safeMode: boolean;
  setApps: Setter<VerifyApplicationSummary[]>;
  setSelectedAppId: Setter<string>;
  setAppName: Setter<string>;
  setClientId: Setter<string>;
  setClientSecret: Setter<string>;
}) {
  // Load tenant's OIDC applications for dropdown selector
  useEffect(() => {
    let cancelled = false;
    async function loadOidcApps() {
      if (!activeTenant) return;
      try {
        const qs = demoMode
          ? "demoMode=true"
          : `tenantId=${encodeURIComponent(activeTenant.id)}`;
        const res = await studioFetch(`/api/verify/applications?${qs}`, {
          cache: "no-store",
          verifyLabel: "GET /v1.0/applications (OIDC list)",
          demoMode,
          safeMode,
          tenantLabel: activeTenant.label,
        });
        if (!res.ok) return;
        const data = await res.json();
        const oidcApps = ((data.applications ?? []) as VerifyApplicationSummary[]).filter(
          (a) => a.protocol === "oidc"
        );
        if (!cancelled) {
          setApps(oidcApps);
          if (oidcApps.length > 0) {
            // Preserve a matching app if handed off from Workbench or Wizard
            setClientId((currentCid) => {
              const matched = oidcApps.find((a) => a.clientId && a.clientId === currentCid);
              if (matched) {
                setSelectedAppId(matched.id);
                setAppName(matched.name);
                return currentCid;
              }
              setSelectedAppId(oidcApps[0].id);
              setAppName(oidcApps[0].name);
              setClientSecret("");
              return oidcApps[0].clientId ?? "";
            });
          } else if (!demoMode) {
            setSelectedAppId("__manual__");
            setAppName("OIDC Test App");
            setClientId((prev) =>
              prev === "7a4e91c2-3b8f-49d1-a210-reactspa001" ? "" : prev
            );
          }
        }
      } catch {}
    }
    void loadOidcApps();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenant?.id, demoMode]);
}
