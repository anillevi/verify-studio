"use client";

/** All Token X-Ray state and handlers (extracted from token-xray.tsx, unchanged). */
import { afterCommit } from "@/hooks/use-resource";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { LiveOidcRunResult, VerifyApplicationSummary, XRayInspectionResult } from "@/lib/types";
import { formatRelativeCountdown } from "@/lib/utils";
import { useXRayAppLoader } from "@/components/xray/use-xray-app-loader";

export type XRayMode = "live" | "paste";
export type SelectedArtifact = "id_token" | "access_token" | "userinfo";

export function useXRayState() {
  const searchParams = useSearchParams();
  const { activeTenant, demoMode, safeMode, handoff, clearHandoff } = useStudio();

  const [mode, setMode] = useState<XRayMode>("live");

  // Live OIDC Runner state
  const [apps, setApps] = useState<VerifyApplicationSummary[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string>("__manual__");
  const [appName, setAppName] = useState(() =>
    demoMode ? "Partner Portal SPA (React + Vite)" : "OIDC Test App"
  );
  const [clientId, setClientId] = useState(() =>
    demoMode ? "7a4e91c2-3b8f-49d1-a210-reactspa001" : ""
  );
  const [clientSecret, setClientSecret] = useState("");
  const [scopesInput, setScopesInput] = useState("openid profile email");
  const [demoAccessFormat, setDemoAccessFormat] = useState<"jwt" | "opaque">("jwt");

  const [runningLive, setRunningLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveRun, setLiveRun] = useState<LiveOidcRunResult | null>(null);
  const [liveRunKey, setLiveRunKey] = useState<string>("");
  const [selectedArtifact, setSelectedArtifact] = useState<SelectedArtifact>("id_token");
  const [traceDrawerOpen, setTraceDrawerOpen] = useState(false);

  // Manual Paste Inspector state
  const [pasteInput, setPasteInput] = useState("");
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  // Shared Right-Pane Inspection Result
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<XRayInspectionResult | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Live 1s ticking clock for JWT expiry countdown
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const inspectValue = useCallback(
    async (
      raw: string,
      opts?: { expectedClientId?: string; requestedScopes?: string[]; caseId?: string }
    ) => {
      if (!raw.trim()) {
        setInspection(null);
        return;
      }
      setInspecting(true);
      setInspectError(null);
      try {
        const res = await studioFetch("/api/xray/inspect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          verifyLabel: "Token X-Ray Inspect + JWKS Verify",
          demoMode: demoMode || !activeTenant,
          safeMode,
          tenantLabel: activeTenant?.label,
          body: JSON.stringify({
            input: raw,
            tenantId: activeTenant?.id,
            demoMode: demoMode || !activeTenant,
            expectedClientId: opts?.expectedClientId,
            requestedScopes: opts?.requestedScopes,
            caseId: opts?.caseId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setInspectError(data.messageDescription || "Inspection failed");
          setInspection(null);
        } else {
          setInspection(data.inspection as XRayInspectionResult);
        }
      } catch (err) {
        setInspectError(err instanceof Error ? err.message : "Failed to inspect token");
      } finally {
        setInspecting(false);
      }
    },
    [activeTenant, demoMode, safeMode]
  );

  // Consume typed Inter-Module Handoff Bus (from Wizard Step 4 or Workbench Apps table)
  useEffect(() => {
    if (!handoff) return;
    return afterCommit(() => {
      if (handoff.kind === "app-to-xray") {
        if (handoff.protocol === "oidc") {
          setMode("live");
          setSelectedAppId("__manual__");
          setAppName(handoff.appName);
          if (handoff.clientId) setClientId(handoff.clientId);
          if (handoff.clientSecret) setClientSecret(handoff.clientSecret);
          if (handoff.scopes?.length) setScopesInput(handoff.scopes.join(" "));
        } else {
          setMode("paste");
        }
        clearHandoff();
      } else if (handoff.kind === "token-to-xray") {
        setMode("paste");
        setPasteInput(handoff.rawToken);
        void inspectValue(handoff.rawToken);
        clearHandoff();
      }
    });
  }, [handoff, clearHandoff, inspectValue]);

  useXRayAppLoader({ activeTenant, demoMode, safeMode, setApps, setSelectedAppId, setAppName, setClientId, setClientSecret });

  // Listen for popup OIDC callback postMessage
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== "verify-studio:xray-callback") return;
      setRunningLive(false);
      const payload = event.data.payload as {
        ok: boolean;
        runResult?: LiveOidcRunResult;
        errorDescription?: string;
      };
      if (!payload.ok || !payload.runResult) {
        setLiveError(payload.errorDescription || "OIDC authentication failed.");
        return;
      }
      const run = payload.runResult;
      setLiveRun(run);
      setLiveRunKey(String(Date.now()));
      setLiveError(null);
      if (run.idToken) {
        setSelectedArtifact("id_token");
        void inspectValue(run.idToken, {
          expectedClientId: run.clientId,
          requestedScopes: run.scopes,
        });
      } else if (run.accessToken) {
        setSelectedArtifact("access_token");
        void inspectValue(run.accessToken, {
          expectedClientId: run.clientId,
          requestedScopes: run.scopes,
        });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [inspectValue]);

  // Support fallback full-tab redirect via ?runId=
  useEffect(() => {
    const runId = searchParams.get("runId");
    if (!runId) return;
    async function loadByRunId() {
      const res = await fetch(`/api/xray/result?runId=${encodeURIComponent(runId!)}`);
      if (!res.ok) return;
      const data = await res.json();
      const run = data.runResult as LiveOidcRunResult;
      setLiveRun(run);
      setLiveRunKey(runId!);
      if (run.idToken) {
        setSelectedArtifact("id_token");
        void inspectValue(run.idToken, {
          expectedClientId: run.clientId,
          requestedScopes: run.scopes,
        });
      } else if (run.accessToken) {
        setSelectedArtifact("access_token");
        void inspectValue(run.accessToken, {
          expectedClientId: run.clientId,
          requestedScopes: run.scopes,
        });
      }
    }
    void loadByRunId();
  }, [searchParams, inspectValue]);

  const handleSelectApp = (id: string) => {
    setSelectedAppId(id);
    if (id === "__manual__") return;
    const found = apps.find((a) => a.id === id);
    if (found) {
      setAppName(found.name);
      setClientId(found.clientId ?? "");
      setClientSecret("");
    }
  };

  const handleRunLiveFlow = async () => {
    setRunningLive(true);
    setLiveError(null);
    const scopes = scopesInput
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    try {
      const res = await studioFetch("/api/xray/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        verifyLabel: "OIDC PKCE Start (/authorize)",
        demoMode: demoMode || !activeTenant,
        safeMode,
        tenantLabel: activeTenant?.label,
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          demoMode: demoMode || !activeTenant,
          appName,
          clientId,
          clientSecret: clientSecret || undefined,
          scopes,
          accessTokenFormat: demoAccessFormat,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLiveError(data.messageDescription || "Unable to initiate OIDC PKCE flow.");
        setRunningLive(false);
        return;
      }

      if (data.mode === "demo" && data.runResult) {
        const run = data.runResult as LiveOidcRunResult;
        setLiveRun(run);
        setLiveRunKey(String(Date.now()));
        setRunningLive(false);
        if (run.idToken) {
          setSelectedArtifact("id_token");
          void inspectValue(run.idToken, {
            expectedClientId: run.clientId,
            requestedScopes: run.scopes,
          });
        } else if (run.accessToken) {
          setSelectedArtifact("access_token");
          void inspectValue(run.accessToken, {
            expectedClientId: run.clientId,
            requestedScopes: run.scopes,
          });
        }
        return;
      }

      // Live Verify tenant: open /authorize in a popup window
      if (data.authorizeUrl) {
        const popup = window.open(
          data.authorizeUrl,
          "verify-studio-oidc-popup",
          "width=560,height=720,menubar=no,toolbar=no,status=no"
        );
        if (!popup) {
          // Popup blocked — fallback to direct navigation
          window.location.href = data.authorizeUrl;
        }
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Failed to start OIDC run");
      setRunningLive(false);
    }
  };

  const handleSelectArtifact = (artifact: SelectedArtifact) => {
    setSelectedArtifact(artifact);
    if (!liveRun) return;
    if (artifact === "id_token" && liveRun.idToken) {
      void inspectValue(liveRun.idToken, {
        expectedClientId: liveRun.clientId,
        requestedScopes: liveRun.scopes,
      });
    } else if (artifact === "access_token" && liveRun.accessToken) {
      void inspectValue(liveRun.accessToken, {
        expectedClientId: liveRun.clientId,
        requestedScopes: liveRun.scopes,
      });
    }
  };

  const loadSampleToken = async (
    sampleType: "valid_id" | "expired_id" | "opaque_at" | "saml"
  ) => {
    setLoadingSample(sampleType);
    try {
      const res = await fetch("/api/verify/demo-samples", { cache: "no-store" });
      const data = await res.json();
      let tokenStr = "";
      if (sampleType === "valid_id") tokenStr = data.validIdToken;
      else if (sampleType === "expired_id") tokenStr = data.expiredIdToken;
      else if (sampleType === "opaque_at") tokenStr = data.opaqueAccessToken;
      else if (sampleType === "saml") tokenStr = data.samlBase64;

      setMode("paste");
      setPasteInput(tokenStr);
      void inspectValue(tokenStr);
    } finally {
      setLoadingSample(null);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {}
  };

  const expValue =
    inspection?.kind === "jwt" && typeof inspection.payload?.exp === "number"
      ? inspection.payload.exp
      : null;
  const countdown = expValue ? formatRelativeCountdown(expValue, nowMs) : null;

  return {
    activeTenant,
    demoMode,
    safeMode,
    mode,
    setMode,
    apps,
    setApps,
    selectedAppId,
    setSelectedAppId,
    appName,
    setAppName,
    clientId,
    setClientId,
    clientSecret,
    setClientSecret,
    scopesInput,
    setScopesInput,
    demoAccessFormat,
    setDemoAccessFormat,
    runningLive,
    setRunningLive,
    liveError,
    setLiveError,
    liveRun,
    setLiveRun,
    liveRunKey,
    setLiveRunKey,
    selectedArtifact,
    setSelectedArtifact,
    traceDrawerOpen,
    setTraceDrawerOpen,
    pasteInput,
    setPasteInput,
    loadingSample,
    setLoadingSample,
    inspecting,
    setInspecting,
    inspection,
    setInspection,
    inspectError,
    setInspectError,
    nowMs,
    copiedKey,
    setCopiedKey,
    inspectValue,
    handleSelectApp,
    handleRunLiveFlow,
    handleSelectArtifact,
    loadSampleToken,
    copyText,
    expValue,
    countdown,
  };
}
