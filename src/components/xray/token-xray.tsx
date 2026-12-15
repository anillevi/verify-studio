"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileCode,
  Info,
  KeyRound,
  Loader2,
  Play,
  Radio,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Terminal,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { ProtocolSequenceDiagram } from "@/components/xray/protocol-sequence-diagram";
import { studioFetch } from "@/lib/studio-fetch";
import type {
  LiveOidcRunResult,
  VerifyApplicationSummary,
  XRayDiagnostic,
  XRayInspectionResult,
} from "@/lib/types";
import { cn, formatRelativeCountdown } from "@/lib/utils";

type XRayMode = "live" | "paste";
type SelectedArtifact = "id_token" | "access_token" | "userinfo";

export function TokenXRay() {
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
      opts?: { expectedClientId?: string; requestedScopes?: string[] }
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
  }, [handoff, clearHandoff, inspectValue]);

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

  return (
    <div className="space-y-6">
      {/* Borderless Architectural Masthead + Connected Segmented Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Token X-Ray Debugger
          </h1>
          <p className="text-sm text-muted-foreground max-w-[62ch]">
            Run live OIDC Authorization Code + PKCE flows, verify JWT signatures against live JWKS,
            and inspect SAML 2.0 assertions.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Token X-Ray mode"
          className="inline-flex items-center rounded-md border border-border-strong bg-surface-sunken p-0.5 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "live"}
            onClick={() => setMode("live")}
            className={cn(
              "px-3.5 py-1.5 rounded-sm text-[13px] font-medium transition-colors duration-150 cursor-pointer",
              mode === "live"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Live OIDC flow runner
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paste"}
            onClick={() => setMode("paste")}
            className={cn(
              "px-3.5 py-1.5 rounded-sm text-[13px] font-medium transition-colors duration-150 cursor-pointer",
              mode === "paste"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Manual paste inspector
          </button>
        </div>
      </div>

      {/* Collapsible Interactive Protocol Sequence Diagram */}
      <ProtocolSequenceDiagram steps={liveRun?.trace ?? []} runKey={liveRunKey} />

      {/* Split-Screen Debugger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Live Flow Runner OR Manual Paste */}
        <div className="xl:col-span-5 space-y-4">
          {mode === "live" ? (
            <>
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-1.5">
                      OIDC PKCE Flow Launcher
                      <ConceptPopover term="pkce" />
                    </CardTitle>
                    <Badge variant={demoMode ? "warning" : "info"} className="text-[10px]">
                      {demoMode ? "Demo Run" : activeTenant?.label ?? "Live"}
                    </Badge>
                  </div>
                  <CardDescription>
                    Auto-generates S256 <code className="font-mono">code_verifier</code>,{" "}
                    <code className="font-mono">state</code>, and{" "}
                    <code className="font-mono">nonce</code>. Callback:{" "}
                    <code className="font-mono text-foreground">
                      http://localhost:10100/api/xray/callback
                    </code>
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label>Select OIDC Application from Tenant</Label>
                    <Select value={selectedAppId} onValueChange={handleSelectApp}>
                      <SelectTrigger className="text-xs">
                        <SelectValue placeholder="Choose an OIDC app or enter manually..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__manual__">Manual Client ID / Secret Entry</SelectItem>
                        {apps.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} {a.clientId ? `(${a.clientId.slice(0, 12)}…)` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="xray-client-id">Client ID</Label>
                    <Input
                      id="xray-client-id"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      placeholder="OIDC Application client_id"
                      className="font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="xray-client-secret">
                      Client Secret <span className="text-muted-foreground">(optional for public PKCE apps)</span>
                    </Label>
                    <Input
                      id="xray-client-secret"
                      type="password"
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                      placeholder="Leave blank for public SPAs"
                      className="font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="xray-scopes" className="flex items-center gap-1.5">
                      Requested Scopes
                      <ConceptPopover term="nonce" label="nonce & state" />
                    </Label>
                    <Input
                      id="xray-scopes"
                      value={scopesInput}
                      onChange={(e) => setScopesInput(e.target.value)}
                      placeholder="openid profile email"
                      className="font-mono text-xs"
                    />
                    <GuidedCallout>
                      Try removing <code className="font-mono">openid</code> and re-running to see
                      why IBM Verify omits <code className="font-mono">id_token</code> in pure
                      OAuth 2.0 flows!
                    </GuidedCallout>
                  </div>

                  {demoMode ? (
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1.5">
                        Demo Access Token Format
                        <ConceptPopover term="opaque_vs_jwt" />
                      </Label>
                      <Select
                        value={demoAccessFormat}
                        onValueChange={(v) => setDemoAccessFormat(v as "jwt" | "opaque")}
                      >
                        <SelectTrigger className="text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="jwt">JWT Access Token (RS256 signed)</SelectItem>
                          <SelectItem value="opaque">Opaque Reference Token (Verify default)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}

                  {liveError ? (
                    <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{liveError}</span>
                    </div>
                  ) : null}

                  <Button
                    className="w-full"
                    onClick={() => void handleRunLiveFlow()}
                    disabled={runningLive || !clientId.trim()}
                  >
                    {runningLive ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    {demoMode
                      ? "Run Simulated Verify PKCE Flow"
                      : "Launch IBM Verify /authorize Flow"}
                  </Button>
                </CardContent>
              </Card>

              {/* Captured Artifacts & Protocol Trace Drawer */}
              {liveRun ? (
                <Card>
                  <CardHeader className="pb-2.5">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground">
                        Captured Flow Artifacts
                      </CardTitle>
                      <Badge variant="success" className="text-[10px]">
                        {liveRun.isDemo ? "Demo Verified" : "Live Capture"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={!liveRun.idToken}
                        onClick={() => handleSelectArtifact("id_token")}
                        className={cn(
                          "rounded-md p-2.5 text-left transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                          selectedArtifact === "id_token"
                            ? "border-2 border-border-selected bg-surface-selected"
                            : "border border-border bg-card hover:bg-secondary/60"
                        )}
                      >
                        <div className="text-xs font-semibold">id_token</div>
                        <div className="text-[10px] text-muted-foreground">
                          {liveRun.idToken ? "Who user is" : "Not issued"}
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={!liveRun.accessToken}
                        onClick={() => handleSelectArtifact("access_token")}
                        className={cn(
                          "rounded-md p-2.5 text-left transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                          selectedArtifact === "access_token"
                            ? "border-2 border-border-selected bg-surface-selected"
                            : "border border-border bg-card hover:bg-secondary/60"
                        )}
                      >
                        <div className="text-xs font-semibold">access_token</div>
                        <div className="text-[10px] text-muted-foreground">
                          {liveRun.accessToken ? "API access" : "None"}
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={!liveRun.userinfo}
                        onClick={() => setSelectedArtifact("userinfo")}
                        className={cn(
                          "rounded-md p-2.5 text-left transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                          selectedArtifact === "userinfo"
                            ? "border-2 border-border-selected bg-surface-selected"
                            : "border border-border bg-card hover:bg-secondary/60"
                        )}
                      >
                        <div className="text-xs font-semibold">/userinfo</div>
                        <div className="text-[10px] text-muted-foreground">
                          {liveRun.userinfo ? "Profile JSON" : "Unavailable"}
                        </div>
                      </button>
                    </div>

                    {/* Collapsible Protocol Trace (PKCE verifier, challenge, state, nonce) */}
                    <div className="rounded-md border border-border overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setTraceDrawerOpen((v) => !v)}
                        className="w-full px-3 py-2 bg-muted/40 flex items-center justify-between text-xs font-medium cursor-pointer hover:bg-muted/70"
                      >
                        <span className="flex items-center gap-1.5">
                          <Terminal className="h-3.5 w-3.5 text-primary" />
                          Protocol Trace (PKCE, state, nonce &amp; timings)
                        </span>
                        {traceDrawerOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {traceDrawerOpen ? (
                        <div className="p-3 space-y-2 text-[11px] font-mono bg-background/70 border-t border-border">
                          <TraceRow label="code_verifier" value={liveRun.codeVerifier} />
                          <TraceRow label="code_challenge (S256)" value={liveRun.codeChallenge} />
                          <TraceRow label="state" value={liveRun.state} />
                          <TraceRow label="nonce" value={liveRun.nonce} />
                          <div className="pt-2 border-t border-border/60 space-y-1">
                            {liveRun.trace.map((t) => (
                              <div key={t.id} className="flex items-center justify-between text-[10px]">
                                <span className="text-muted-foreground truncate">
                                  {t.stepNumber}. {t.title}
                                </span>
                                <span className="text-primary shrink-0 ml-2">
                                  {t.durationMs ?? 0}ms
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </>
          ) : (
            /* Manual Paste / Offline Inspector — Recessed Instrument Panel */
            <div className="rounded-lg border border-border bg-surface-sunken p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] flex items-center gap-2">
                  Manual paste inspector
                  <ConceptPopover term="jwks" />
                </h2>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  Paste any raw JWT, opaque access token, or Base64/XML{" "}
                  <code className="font-mono text-foreground">SAMLResponse</code> to decode and
                  verify instantly.
                </p>
              </div>

              {/* Clean Select Sample Loader (no button wall) */}
              <div className="space-y-1.5">
                <Label className="text-[13px]">Load a sample payload</Label>
                <Select
                  value=""
                  onValueChange={(val) => {
                    if (
                      val === "valid_id" ||
                      val === "expired_id" ||
                      val === "opaque_at" ||
                      val === "saml"
                    ) {
                      void loadSampleToken(val);
                    }
                  }}
                >
                  <SelectTrigger className="bg-card text-[13px]">
                    <SelectValue
                      placeholder={
                        loadingSample ? "Loading sample token..." : "Choose a sample OIDC or SAML token..."
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="valid_id">Valid Verify OIDC ID token (RS256)</SelectItem>
                    <SelectItem value="expired_id">Expired Verify OIDC ID token</SelectItem>
                    <SelectItem value="opaque_at">Opaque Verify access token</SelectItem>
                    <SelectItem value="saml">Verify SAML 2.0 assertion (Base64)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Textarea
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                rows={10}
                placeholder="eyJhbGciOiJSUzI1NiIsImtpZCI6Ii4uLiJ9... or Base64 SAMLResponse / <samlp:Response>..."
                className="font-mono text-xs leading-relaxed bg-surface-terminal text-surface-terminal-foreground border-[#24324d] placeholder:text-[#7a8cad]"
              />

              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPasteInput("");
                    setInspection(null);
                  }}
                >
                  Clear
                </Button>
                <Button
                  type="button"
                  onClick={() => void inspectValue(pasteInput)}
                  disabled={inspecting || !pasteInput.trim()}
                >
                  {inspecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Radio className="h-4 w-4" />
                  )}
                  Inspect token / SAML
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANE: X-Ray Visual Breakdown Panel */}
        <div className="xl:col-span-7 space-y-4">
          {mode === "live" && selectedArtifact === "userinfo" && liveRun?.userinfo ? (
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle>/userinfo Endpoint Response</CardTitle>
                  <CardDescription>
                    Live Cloud Directory profile attributes retrieved using{" "}
                    <code className="font-mono">Authorization: Bearer &lt;access_token&gt;</code>
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void copyText("userinfo", JSON.stringify(liveRun.userinfo, null, 2))
                  }
                >
                  {copiedKey === "userinfo" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy JSON
                </Button>
              </CardHeader>
              <CardContent>
                <pre className="rounded-lg border border-border bg-background p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{JSON.stringify(liveRun.userinfo, null, 2)}</code>
                </pre>
              </CardContent>
            </Card>
          ) : inspecting ? (
            <Card className="p-12 text-center space-y-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
              <p className="text-xs text-muted-foreground">
                Decoding payload &amp; verifying cryptographic trust against Verify JWKS...
              </p>
            </Card>
          ) : inspectError ? (
            <Card className="border-red-500/30 bg-red-500/5 p-5 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {inspectError}
            </Card>
          ) : !inspection ? (
            <Card className="border-dashed p-10 text-center space-y-3">
              <Radio className="h-8 w-8 text-muted-foreground/50 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">Ready for X-Ray Inspection</h2>
                <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                  Run a live (or Demo Mode) OIDC PKCE flow on the left, or switch to{" "}
                  <strong className="text-foreground">Manual Paste</strong> to inspect any JWT or
                  SAML 2.0 assertion instantly.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button size="sm" onClick={() => void handleRunLiveFlow()}>
                  <Play className="h-3.5 w-3.5" />
                  Quick Demo OIDC Flow
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadSampleToken("saml")}
                >
                  <FileCode className="h-3.5 w-3.5" />
                  Load Sample SAML 2.0
                </Button>
              </div>
            </Card>
          ) : (
            <>
              {/* 1. Signature & Trust Verification Banner */}
              {inspection.kind === "jwt" && inspection.signatureVerification ? (
                <Card
                  className={cn(
                    inspection.signatureVerification.status === "verified" ||
                      inspection.signatureVerification.status === "demo-verified"
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : inspection.signatureVerification.status === "invalid"
                        ? "border-red-500/40 bg-red-500/5"
                        : "border-amber-500/40 bg-amber-500/5"
                  )}
                >
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {inspection.signatureVerification.status === "verified" ||
                        inspection.signatureVerification.status === "demo-verified" ? (
                          <Badge variant="success" className="text-xs py-1 px-2.5">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified Signature
                          </Badge>
                        ) : inspection.signatureVerification.status === "invalid" ? (
                          <Badge variant="destructive" className="text-xs py-1 px-2.5">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Invalid Signature
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-xs py-1 px-2.5">
                            <ShieldQuestion className="h-3.5 w-3.5" />
                            Unverified
                          </Badge>
                        )}

                        {inspection.signatureVerification.algorithm ? (
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            alg: {inspection.signatureVerification.algorithm}
                          </Badge>
                        ) : null}

                        {inspection.signatureVerification.kid ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-background/70 border border-border rounded px-2 py-0.5">
                            <KeyRound className="h-3 w-3 text-primary" />
                            kid: {inspection.signatureVerification.kid}
                            <ConceptPopover term="kid" />
                          </span>
                        ) : null}

                        <ConceptPopover
                          term="asymmetric_verification"
                          label="How JWKS works"
                        />
                      </div>

                      {countdown ? (
                        <Badge
                          variant={countdown.isExpired ? "destructive" : "outline"}
                          className="font-mono text-[11px]"
                        >
                          <Clock className="h-3 w-3" />
                          {countdown.label}
                        </Badge>
                      ) : null}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {inspection.signatureVerification.message}
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              {/* SAML Summary Banner */}
              {inspection.kind === "saml" && inspection.samlSummary ? (
                <Card className="border-amber-500/35 bg-amber-500/5">
                  <CardContent className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">SAML 2.0 Assertion</Badge>
                        <Badge
                          variant={
                            inspection.samlSummary.signaturePresent ? "success" : "destructive"
                          }
                        >
                          {inspection.samlSummary.signaturePresent
                            ? "XML Signature Present"
                            : "Unsigned XML"}
                        </Badge>
                      </div>
                      {inspection.samlSummary.statusCode ? (
                        <span className="font-mono text-[11px] text-emerald-400">
                          {inspection.samlSummary.statusCode.split(":").pop()}
                        </span>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
                      {inspection.samlSummary.nameId ? (
                        <div>
                          <span className="text-foreground font-medium">NameID: </span>
                          <code className="font-mono">{inspection.samlSummary.nameId}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.destination ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">Destination: </span>
                          <code className="font-mono">{inspection.samlSummary.destination}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.audience ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">Audience: </span>
                          <code className="font-mono">{inspection.samlSummary.audience}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.authnContext ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">AuthnContext: </span>
                          <code className="font-mono">
                            {inspection.samlSummary.authnContext.split(":").pop()}
                          </code>
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* 2. Verify SaaS Diagnostics Engine */}
              <Card>
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-sm flex items-center justify-between">
                    <span>IBM Verify SaaS Diagnostics Engine</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {inspection.diagnostics.length} checks
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {inspection.diagnostics.map((d) => (
                    <DiagnosticCard key={d.id} diagnostic={d} />
                  ))}
                </CardContent>
              </Card>

              {/* 3. Claim-to-Source Mapping Table */}
              {inspection.claims.length > 0 ? (
                <Card>
                  <CardHeader className="pb-2.5">
                    <CardTitle className="text-sm">
                      {inspection.kind === "saml"
                        ? "SAML Subject & Attribute Mapping Table"
                        : "Claim-to-Source Mapping Table"}
                    </CardTitle>
                    <CardDescription>
                      Decoded claims mapped to their likely IBM Security Verify Cloud Directory
                      source and OIDC scope requirement.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border text-left text-muted-foreground">
                            <th className="pb-2 pr-3 font-medium">Claim / Attribute</th>
                            <th className="pb-2 pr-3 font-medium">Decoded Value</th>
                            <th className="pb-2 pr-3 font-medium">Likely Verify Source</th>
                            <th className="pb-2 font-medium">Scope</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {inspection.claims.map((row) => (
                            <tr key={row.name} className="align-top hover:bg-secondary/20">
                              <td className="py-2.5 pr-3">
                                <div className="font-mono font-semibold text-primary">
                                  {row.name}
                                </div>
                                <div className="text-[10px] text-muted-foreground max-w-[180px] leading-snug mt-0.5">
                                  {row.plainEnglish}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[11px] break-all max-w-[240px]">
                                <div className="text-foreground">{row.displayValue}</div>
                                {row.formattedTimestamp ? (
                                  <div className="text-[10px] text-emerald-400 light:text-emerald-700 mt-0.5">
                                    {row.formattedTimestamp}
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-2.5 pr-3 text-[11px] text-muted-foreground">
                                {row.verifySource}
                              </td>
                              <td className="py-2.5">
                                {row.scopeRequirement ? (
                                  <Badge variant="secondary" className="font-mono text-[10px]">
                                    {row.scopeRequirement}
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground text-[10px]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* 4. Raw Decoded JSON / SAML XML Inspector */}
              <Card>
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-sm">Raw Decoded Structure</CardTitle>
                </CardHeader>
                <CardContent>
                  {inspection.kind === "jwt" ? (
                    <Tabs defaultValue="payload">
                      <TabsList>
                        <TabsTrigger value="payload">Payload JSON</TabsTrigger>
                        <TabsTrigger value="header">Protected Header</TabsTrigger>
                        <TabsTrigger value="raw">Raw JWT</TabsTrigger>
                      </TabsList>
                      <TabsContent value="payload">
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto max-h-[360px] leading-relaxed">
                          <code>{JSON.stringify(inspection.payload, null, 2)}</code>
                        </pre>
                      </TabsContent>
                      <TabsContent value="header">
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                          <code>{JSON.stringify(inspection.header, null, 2)}</code>
                        </pre>
                      </TabsContent>
                      <TabsContent value="raw">
                        <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-[#9fb0cc] p-4 text-xs font-mono break-all leading-relaxed">
                          {inspection.raw}
                        </div>
                      </TabsContent>
                    </Tabs>
                  ) : inspection.kind === "saml" && inspection.samlSummary ? (
                    <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto max-h-[400px] leading-relaxed">
                      <code>{inspection.samlSummary.formattedXml}</code>
                    </pre>
                  ) : (
                    <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-[#9fb0cc] p-4 text-xs font-mono break-all leading-relaxed">
                      {inspection.raw}
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TraceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] text-primary">{label}</span>
      <span className="text-[11px] text-muted-foreground break-all">{value}</span>
    </div>
  );
}

function DiagnosticCard({ diagnostic }: { diagnostic: XRayDiagnostic }) {
  const styles = {
    pass: {
      box: "border-emerald-500/25 bg-emerald-500/8",
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />,
      title: "text-emerald-400 light:text-emerald-700",
    },
    warning: {
      box: "border-amber-500/30 bg-amber-500/10",
      icon: <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />,
      title: "text-amber-400 light:text-amber-700",
    },
    error: {
      box: "border-red-500/30 bg-red-500/10",
      icon: <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />,
      title: "text-red-400 light:text-red-700",
    },
    info: {
      box: "border-blue-500/25 bg-blue-500/10",
      icon: <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />,
      title: "text-blue-400 light:text-blue-700",
    },
  }[diagnostic.severity];

  return (
    <div className={cn("rounded-md border p-3 text-xs space-y-1", styles.box)}>
      <div className="flex items-start gap-2">
        {styles.icon}
        <div className="space-y-1 min-w-0">
          <div className={cn("font-semibold", styles.title)}>{diagnostic.title}</div>
          <p className="text-foreground/90 leading-relaxed">{diagnostic.explanation}</p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            <strong className="text-foreground/80">Why it matters:</strong>{" "}
            {diagnostic.whyItMatters}
          </p>
          {diagnostic.fix ? (
            <div className="pt-1 text-[11px] text-foreground">
              <strong className="text-primary">How to fix in Verify:</strong> {diagnostic.fix}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
