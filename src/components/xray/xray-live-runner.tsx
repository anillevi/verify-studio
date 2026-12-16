"use client";

/** Live OIDC flow runner and captured artifacts (extracted from token-xray.tsx, unchanged). */
import React from "react";
import { AlertCircle, ChevronDown, ChevronRight, Loader2, Play, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { cn } from "@/lib/utils";
import { useXRay } from "@/components/xray/xray-context";

export function XRayLiveRunner() {
  const { activeTenant, demoMode, apps, selectedAppId, clientId, setClientId, clientSecret, setClientSecret, scopesInput, setScopesInput, demoAccessFormat, setDemoAccessFormat, runningLive, liveError, liveRun, selectedArtifact, setSelectedArtifact, traceDrawerOpen, setTraceDrawerOpen, handleSelectApp, handleRunLiveFlow, handleSelectArtifact } = useXRay();
  return (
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
                      <SelectTrigger className="text-xs" aria-label="OIDC application">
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
                        <SelectTrigger className="text-xs" aria-label="Demo access token format">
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
